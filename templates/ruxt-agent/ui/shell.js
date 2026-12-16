// Shared project-chat renderer. The package supplies its identity, actions and result content.
window.mountProjectChat = function (config) {
  const root = document.querySelector("#agent-shell");
  const q = selector => root.querySelector(selector);
  const node = (tag, cls, text) => Object.assign(document.createElement(tag), {className: cls || "", textContent: text || ""});
  const button = (label, fn, cls) => {
    const el = node("button", cls, label);
    el.type = "button";
    el.onclick = fn;
    return el;
  };
  const key = config.key + "-projects-v1";
  const taskKey = key + "-active-task";
  let trackedTask;
  try { trackedTask = JSON.parse(localStorage.getItem(taskKey)); } catch {}
  let projects;
  try { projects = JSON.parse(localStorage.getItem(key)); } catch {}
  const fresh = () => ({id: crypto.randomUUID(), title: config.projectTitle, turns: []});
  if (!Array.isArray(projects) || !projects.length) projects = [fresh()];
  projects.forEach(p => { p.turns = Array.isArray(p.turns) ? p.turns.map(turn => turn.pending && !trackedTask ? {...turn, pending:false, reply:"The previous task was interrupted before a response arrived. You can ask again."} : turn) : []; });
  let project = projects.find(p => p.id === localStorage.getItem(key + "-active")) || projects[0];
  let action, actionLabel = "", allowEmpty = false, query = "", all = false, archive = false, manage = false;
  let taskTokens = 0;
  let taskUsageSource = "none";
  let resumeTimer = null;
  let leaving = false;
  window.addEventListener("pagehide", () => { leaving = true; }, {once:true});
  const save = () => {
    try { localStorage.setItem(key, JSON.stringify(projects)); localStorage.setItem(key + "-active", project.id); }
    catch { q("[data-agent-detail]").textContent = "Browser storage is full. This chat is available for this session."; }
  };
  const formatTokens = value => `${Math.max(0, Math.round(Number(value) || 0)).toLocaleString()} tokens`;
  function renderTaskUsage(task) {
    if (!task) return;
    const usage = task.usage && typeof task.usage === "object" ? task.usage : {};
    const total = Number(usage.totalTokens ?? (Number(task.planningTokenEstimate || 0) + Number(task.executionTokenEstimate || 0)));
    if (!Number.isFinite(total)) return;
    taskTokens = Math.max(0, Math.round(total));
    taskUsageSource = usage.source === "provider" ? "provider" : "estimated";
    const label = taskUsageSource === "provider" ? "Task usage" : "Estimated task usage";
    const usageLabel = q("[data-token-label]");
    const composerLabel = q("[data-composer-usage-label]");
    const usageValue = q("[data-token-usage]");
    const composerValue = q("[data-composer-tokens]");
    if (usageLabel) usageLabel.textContent = label;
    if (composerLabel) composerLabel.textContent = label;
    if (usageValue) usageValue.textContent = formatTokens(taskTokens);
    if (composerValue) composerValue.textContent = formatTokens(taskTokens);
  }
  // "Working" comes from real state (a pending turn or a tracked task), so any status text works.
  // Texts that describe an idle or finished state always show stopped.
  const IDLE_STATUS = /^(waiting for you|stopped|please |lost contact|could not|cannot|error)/i;
  function setRuntimeStatus(text) {
    const busy = Boolean(trackedTask?.id) || Boolean(project?.turns?.some(turn => turn.pending));
    const working = !IDLE_STATUS.test(String(text || "")) && (busy || /working|scanning|explaining|processing|loading|thinking/i.test(String(text)));
    const pill = q("[data-agent-pill]");
    const state = q("[data-agent-state]");
    const detail = q("[data-agent-detail]");
    const animation = q("[data-work-animation]");
    const composerLive = q("[data-composer-live]");
    const composerState = q("[data-composer-state]");
    if (state) state.textContent = working ? "Working" : "Stopped";
    if (detail) detail.textContent = working ? String(text) : (text || "Waiting for you · no work running");
    if (pill) pill.classList.toggle("working", working);
    if (animation) animation.hidden = !working;
    if (composerState) composerState.textContent = working ? "Agent working" : "Agent stopped";
    if (composerLive) composerLive.hidden = !working && taskTokens === 0;
  }
  function clearTrackedTask(taskId) {
    if (taskId && trackedTask?.id !== taskId) return;
    trackedTask = null;
    if (resumeTimer) { window.clearInterval(resumeTimer); resumeTimer = null; }
    try { localStorage.removeItem(taskKey); } catch {}
  }
  // Recovery never waits forever: it gives up with a clear reply when the Dashboard cannot be reached
  // or no longer knows the task for LOST_AFTER_MS, or when a "running" task reports nothing for longer
  // than any task may run (a server that stopped mid-task leaves such rows behind).
  const LOST_AFTER_MS = 30 * 1000;
  const SILENT_AFTER_MS = 16 * 60 * 1000;
  function giveUpTrackedTask(pending, reply) {
    const saved = trackedTask || {};
    clearTrackedTask(saved.id || null);
    if (pending) api.record(saved.ask || pending.ask, reply, {title:"AI response unavailable", caption:"Nothing was changed.", ...(saved.resultContext || {}), aiTaskId:saved.id || null});
    else setRuntimeStatus("Waiting for you · no work running");
    return true;
  }
  async function resumeTrackedTask() {
    let lastSeen = Date.now();
    let busy = false;
    const poll = async () => {
      // One check at a time, and decide what is pending only after the fetch: another check
      // (or the agent's own watcher) may have recorded the answer meanwhile.
      if (busy) return false;
      busy = true;
      try { return await check(); } finally { busy = false; }
    };
    const check = async () => {
      let rows;
      try { rows = await (await fetch("/api/tasks", {cache:"no-store"})).json(); }
      catch (_) {
        if (Date.now() - lastSeen > LOST_AFTER_MS) return giveUpTrackedTask([...project.turns].reverse().find(turn => turn.pending), `This page cannot reach the RuXt Dashboard at ${location.host}. It may have stopped or restarted. Open the agent from your running Dashboard and ask again.`);
        setRuntimeStatus("Working · reconnecting to RuXt…"); return false;
      }
      const pending = [...project.turns].reverse().find(turn => turn.pending);
      try {
        rows = Array.isArray(rows) ? rows : [];
        if (!trackedTask?.id) {
          if (!pending) return true;
          const candidate = rows.filter(item => item.agent === config.key && String(item.prompt || "").includes(pending.ask) && Date.now() - Number(item.createdAt || 0) < 15 * 60 * 1000).sort((a,b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))[0];
          if (candidate) trackedTask = {id:String(candidate.id), ask:pending.ask};
          else if (Date.now() - lastSeen > LOST_AFTER_MS) return giveUpTrackedTask(pending, "RuXt has no task for this request, so no answer will arrive. You can ask again.");
          else { setRuntimeStatus("Agent working"); return false; }
        }
        const task = rows.find(item => item.id === trackedTask.id);
        if (!task) {
          if (Date.now() - lastSeen > LOST_AFTER_MS) return giveUpTrackedTask(pending, "The RuXt Dashboard no longer knows this task (it was probably restarted), so its answer cannot arrive. You can ask again.");
          setRuntimeStatus("Agent working"); return false;
        }
        lastSeen = Date.now();
        const silentFor = Date.now() - Number(task.updatedAt || task.createdAt || Date.now());
        if (!task.done && ["running","queued","pending"].includes(task.status) && silentFor > SILENT_AFTER_MS) return giveUpTrackedTask(pending, "RuXt still lists this task as running, but it has reported nothing for over 16 minutes (its worker probably stopped when the Dashboard restarted). You can ask again.");
        renderTaskUsage(task);
        const done = task.done || ["completed","failed","interrupted","cancelled"].includes(task.status);
        if (!done) { setRuntimeStatus(task.lastStatus ? "Working · "+task.lastStatus : (trackedTask.statusText || "Agent working")); return false; }
        const saved = trackedTask;
        clearTrackedTask(task.id);
        if (pending) {
          const provider = task.executionProvider || task.providerName || task.provider || "RuXt routing";
          const ok = task.status === "completed";
          const reply = ok ? (task.result || "The AI server finished without a readable answer.") : "The selected AI server could not answer. "+(task.result || "The task did not complete.");
          api.record(saved.ask || task.prompt || pending.ask, reply, {title:saved.title || (ok ? config.name+" answer" : "AI response unavailable"), caption:saved.caption || (ok ? "AI answer from "+provider : "No local file change was performed."), ...(saved.resultContext || {}), aiTaskId:task.id, taskUsage:task.usage || null});
        } else setRuntimeStatus("Waiting for you · no work running");
        return true;
      } catch (_) { setRuntimeStatus(trackedTask?.statusText || "Agent working"); return false; }
    };
    if (await poll()) return;
    if (resumeTimer) window.clearInterval(resumeTimer);
    resumeTimer = window.setInterval(async () => { if (await poll() && resumeTimer) { window.clearInterval(resumeTimer); resumeTimer = null; } }, 1000);
  }
  async function loadRuntimeOptions() {
    const serverSelect = q("[data-ai-server]");
    const modelSelect = q("[data-ai-model]");
    if (!serverSelect || !modelSelect) return;
    try {
      const toolsPayload = await (await fetch("/api/tools", {cache:"no-store"})).json();
      const connected = (toolsPayload.tools || []).filter(tool => tool.connected || tool.installed).map(tool => ({value:tool.id, label:tool.name || tool.id}));
      const serverOptions = [{value:"", label:"Default · RuXt routing"}, ...connected];
      serverSelect.replaceChildren(...serverOptions.map(item => new Option(item.label, item.value)));
      const localPayload = await (await fetch("/api/local-models", {cache:"no-store"})).json();
      const models = (localPayload.providers || []).flatMap(provider => (provider.models || []).map(model => ({value:model.id || model.name, label:model.name || model.id})));
      modelSelect.replaceChildren(...[{value:"", label:"Default model"}, {value:"auto", label:"Automatic"}, ...models].map(item => new Option(item.label, item.value)));
      q("[data-runtime-note]").textContent = connected.length + " system connection" + (connected.length === 1 ? "" : "s") + " available";
    } catch (_) {
      q("[data-runtime-note]").textContent = "RuXt routing available";
    }
  }
  let selectedFields = [];
  function renderWorkflowFields(fields) {
    const box = q("[data-workflow-fields]");
    if (!box) return;
    box.replaceChildren();
    const structured = fields.length > 1 || fields.some(field => field.type === "secret");
    box.hidden = !structured;
    const composerInput = q(".input-shell input");
    if (composerInput) composerInput.hidden = structured;
    if (!structured) return;
    for (const field of fields) {
      const label = document.createElement("label");
      if (field.required) label.classList.add("required");
      label.textContent = field.label || field.id;
      const control = document.createElement(field.type === "textarea" ? "textarea" : "input");
      control.dataset.workflowField = field.id;
      control.name = field.id;
      control.placeholder = field.label || field.id;
      if (field.type === "secret") control.type = "password";
      control.required = Boolean(field.required);
      label.append(control);
      box.append(label);
    }
  }
  function readSelectedInputs(text) {
    if (!selectedFields.length) return {ok:true, values:{}, structured:false};
    const structured = selectedFields.length > 1 || selectedFields.some(field => field.type === "secret");
    if (!structured) return {ok:true, values:{[selectedFields[0].id]:text}, structured:false};
    const values = {};
    let ok = true;
    for (const field of selectedFields) {
      const control = q(`[data-workflow-field="${CSS.escape(field.id)}"]`);
      const value = String(control?.value || "");
      if (field.required && !value.trim()) { ok = false; if (control) control.setAttribute("aria-invalid", "true"); }
      else if (control) control.removeAttribute("aria-invalid");
      values[field.id] = value;
    }
    if (!ok) setRuntimeStatus("Please complete the required fields before sending.");
    return {ok, values, structured:true};
  }
  function clear() {
    action = null;
    actionLabel = "";
    allowEmpty = false;
    selectedFields = [];
    renderWorkflowFields([]);
    q(".prompt-chip").hidden = true;
    q(".composer input").disabled = q("[type=submit]").disabled = false;
    q(".composer input").value = "";
    q(".composer input").placeholder = "Ask anything or choose an action";
  }
  function select(label, placeholder, submit, options = {}) {
    action = submit;
    actionLabel = options.askLabel || label;
    allowEmpty = Boolean(options.allowEmpty);
    selectedFields = Array.isArray(options.fields) ? options.fields : [];
    renderWorkflowFields(selectedFields);
    q(".prompt-label").textContent = label;
    q(".prompt-chip").hidden = false;
    q(".composer input").disabled = q("[type=submit]").disabled = false;
    q(".composer input").placeholder = placeholder;
    q(".composer input").focus();
  }
  function switchTo(p) {
    config.closeTool?.();
    project = p;
    clear();
    root.querySelectorAll(".shown").forEach(el => el.classList.remove("shown"));
    save(); render();
  }
  function library() {
    let visible = projects.filter(p => !!p.archived === archive && p.title.toLowerCase().includes(query)).sort((a,b) => Number(!!b.pinned)-Number(!!a.pinned));
    if (!all && !query && !archive) visible = visible.slice(0,6);
    q(".chatlist").replaceChildren();
    for (const p of visible) {
      const entry = button((p.pinned ? "◆ " : "") + p.title, () => switchTo(p), "chat-entry");
      entry.setAttribute("aria-current", String(p === project));
      q(".chatlist").append(entry);
      if (manage) {
        for (const [field,label] of [["pinned",p.pinned?"Unpin":"Pin"],["archived",p.archived?"Restore":"Archive"]]) {
          q(".chatlist").append(button(label, () => { p[field] = !p[field]; save(); library(); }));
        }
      }
    }
    q("[data-chat-count]").textContent = projects.filter(p=>!p.archived).length + " active";
    q("[data-archive-count]").textContent = projects.filter(p=>p.archived).length;
    q("[data-manage-note]").hidden = !manage;
    q("[data-view-all]").firstChild.textContent = all ? "Show recent chats " : "View all chats ";
  }
  function message(who,text) {
    const div = node("div","message"+(who==="You"?" user":""));
    div.append(node("div","speaker",who),document.createTextNode(text));
    q(".history").append(div);
  }
  function actions(place, result) {
    place.replaceChildren();
    for (const item of config.actions(result)) {
      const btn = button("", () => { q(".details").classList.remove("shown"); item.run(api,result); }, "action-card");
      btn.append(node("span","action-icon",item.icon),node("span","",item.label)); place.append(btn);
    }
  }
  function moves(result) {
    const box=node("section","studio-actions"), grid=node("div","action-grid");
    box.append(node("div","sub",config.moves),grid); actions(grid,result); q(".history").append(box);
  }
  function resultCard(turn) {
    const card=node("article","result"), info=node("div","result-info"), feedback=node("div","feedback-lina"), stars=node("span","stars");
    const visual=config.preview?.(turn.result);
    if (visual) card.append(visual);
    info.append(node("h3","",turn.result.title),node("span","sub",turn.result.caption));
    for(let n=1;n<=5;n++) {
      const star=button(n<=turn.rating?"★":"☆",()=>{turn.rating=n;save();render();});
      star.setAttribute("aria-label","Rate "+n+" out of 5"); stars.append(star);
    }
    feedback.append(node("span","sub","Rate this result"),stars); info.append(feedback); card.append(info); q(".history").append(card);
  }
  function render() {
    q("[data-title]").textContent=project.title; q(".history").replaceChildren(); message(config.name,config.greeting);
    let latest;
    if (!project.turns.length) moves(null);
    for (const turn of project.turns) {
      message("You",turn.ask); message(config.name,turn.reply);
      if (turn.pending) continue;
      if(turn.result) { latest=turn.result; resultCard(turn); }
      moves(latest);
    }
    actions(q(".actions"),latest); q(".summary").hidden=!latest; q(".summary p").textContent=latest?.caption||"";
    library();
  }
  function conversation() {
    const last = project.turns[project.turns.length - 1] || {};
    return {priorPrompt:last.ask || "", priorReply:last.reply || "", latestResult:last.result || null, turns:project.turns.slice(-6)};
  }
  const api = {select, context:conversation, projectId(){return project.id;}, status(text){setRuntimeStatus(text);}, isLeaving(){return leaving;}, hasActiveTask(){return Boolean(trackedTask?.id);}, runtime(){return {provider:q("[data-ai-server]")?.value || "", model:q("[data-ai-model]")?.value || ""};}, trackTask(taskId, metadata = {}) {
    trackedTask = {id:String(taskId), ...metadata};
    try { localStorage.setItem(taskKey, JSON.stringify(trackedTask)); } catch {}
    setRuntimeStatus(metadata.statusText || "Agent working");
    // Poll now, not only after a reload, so the answer appears live. One poller at a time.
    if (resumeTimer) { window.clearInterval(resumeTimer); resumeTimer = null; }
    resumeTrackedTask();
  }, finishTask(taskId) { clearTrackedTask(taskId ? String(taskId) : null); }, begin(ask) {
    const text = String(ask || "Selected action").trim();
    taskTokens = 0;
    taskUsageSource = "none";
    q("[data-token-label]").textContent = "Task usage";
    q("[data-composer-usage-label]").textContent = "Task usage";
    q("[data-token-usage]").textContent = "0 tokens";
    q("[data-composer-tokens]").textContent = "0 tokens";
    project.turns.push({ask:text, reply:"I’m working on that now…", pending:true});
    if(project.turns.length===1) project.title=text.slice(0,64);
    clear(); setRuntimeStatus("Agent working"); save(); render(); q(".composer").scrollIntoView({block:"nearest"});
  }, record(ask,reply,result) {
    if (result?.taskUsage) renderTaskUsage({usage:result.taskUsage});
    setRuntimeStatus("Waiting for you · no work running");
    clearTrackedTask(result?.aiTaskId);
    const pending = [...project.turns].reverse().find(turn => turn.pending && (!ask || turn.ask === ask)) || project.turns[project.turns.length - 1];
    if (pending?.pending) { pending.ask = ask || pending.ask; pending.reply = reply; pending.result = result; delete pending.pending; }
    else project.turns.push({ask,reply,result});
    if(project.turns.length===1)project.title=result?.title||ask.slice(0,64);
    clear(); save(); render(); q(".composer").scrollIntoView({block:"nearest"});
  }};
  q("#initials").textContent=config.initials; q("#agentName").textContent=config.name; q("#role").textContent=config.role;
  document.title=config.name+" · "+config.role;
  q("#capabilities").replaceChildren(...config.capabilities.map(text=>node("li","",text)));
  q(".prompt-close").onclick=clear;
  q("form").onsubmit=e=>{e.preventDefault();const text=q(".composer input").value.trim();const fields=readSelectedInputs(text);if(action && fields.ok && (text || allowEmpty || fields.structured || selectedFields.length)){const displayText=(fields.structured && !text) ? (actionLabel || "Selected action") : (text || actionLabel || "Selected action");const run=action;api.begin(displayText);run(text,fields.values);}else if(text && config.freeform){const context=conversation();api.begin(text);config.freeform(text,api,context);}};
  q("[data-chat-search]").oninput=e=>{query=e.target.value.toLowerCase();library();};
  q("[data-view-all]").onclick=()=>{all=!all;archive=false;library();};
  q("[data-archive-toggle]").onclick=()=>{archive=!archive;library();};
  q("[data-manage]").onclick=()=>{manage=!manage;library();};
  q("[data-new]").onclick=()=>{const p=fresh();projects.unshift(p);archive=false;query=q("[data-chat-search]").value="";switchTo(p);};
  root.querySelectorAll("[data-toggle]").forEach(b=>b.onclick=()=>{const rail=q("."+b.dataset.toggle),open=!rail.classList.contains("shown");root.querySelectorAll(".shown").forEach(el=>el.classList.remove("shown"));rail.classList.toggle("shown",open);});
  clear(); setRuntimeStatus("Waiting for you · no work running"); render(); loadRuntimeOptions(); resumeTrackedTask(); return api;
};
