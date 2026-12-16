// Workflow-driven agent adapter. The package workflow owns buttons, inputs, and transitions.
(async () => {
  const manifest = await (await fetch("../manifest.json", {cache:"no-store"})).json();

  async function readJson(url) {
    const response = await fetch(url, {cache:"no-store"});
    if (!response.ok) throw Error(`${response.status} ${response.statusText}`);
    return response.json();
  }

  async function loadWorkflow() {
    const candidates = [
      `/api/agent/${encodeURIComponent(manifest.slug)}/workflow`,
      "../workflow.rwxb"
    ];
    let lastError;
    for (const url of candidates) {
      try {
        const spec = await readJson(url);
        const actions = Array.isArray(spec.actions) ? spec.actions : spec.steps;
        if (!Array.isArray(actions) || !actions.length) throw Error("The workflow contains no actions.");
        return {...spec, actions};
      } catch (error) { lastError = error; }
    }
    throw Error(`Could not load workflow.rwxb: ${lastError?.message || "unknown error"}`);
  }

  const workflow = await loadWorkflow();
  const iconFor = action => action.icon || (action.kind === "guide" ? "◌" : "✦");
  const openWindow = action => window.parent.postMessage({type:"ruxt:open-window", windowId:action.window}, location.origin);

  function availableActions(result) {
    const phase = result ? "completed" : "initial";
    let actions = workflow.actions.filter(action => action.when === phase);
    const previousId = result?.workflowActionId;
    if (previousId) {
      const previous = workflow.actions.find(action => action.id === previousId);
      if (Array.isArray(previous?.next) && previous.next.length) {
        const allowed = new Set(previous.next);
        actions = actions.filter(action => allowed.has(action.id));
      }
    }
    return actions;
  }

  function workflowInputs(action) {
    return Array.isArray(action.inputs) ? action.inputs : [];
  }

  function inputValues(action, text, values) {
    const fields = workflowInputs(action);
    if (!fields.length) return {};
    if (fields.length === 1 && !Object.prototype.hasOwnProperty.call(values || {}, fields[0].id)) {
      return {...values, [fields[0].id]:text};
    }
    return values || {};
  }

  async function runWorkflowAction(action, text, values, api, context) {
    if (action.window && action.kind === "guide" && !workflowInputs(action).length) {
      openWindow(action);
      api.finishTask();
      api.record(action.label, `Opened ${action.label}.`, {title:action.label, caption:"The tool stays connected to this project chat.", workflowActionId:action.id});
      return;
    }
    const projectId = api.projectId();
    const previousTaskId = context.latestResult?.aiTaskId || null;
    const response = await fetch(`/api/agent/${encodeURIComponent(manifest.slug)}/workflow/run`, {
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({
        actionId:action.id,
        projectId,
        previousTaskId,
        inputs:inputValues(action, text, values),
        provider:api.runtime().provider || null,
        model:api.runtime().model || null
      })
    });
    const started = await response.json();
    if (!response.ok || !started.id) throw Error(started.error || "RuXt could not start this workflow action.");
    api.trackTask(started.id, {
      ask:text || action.label,
      title:action.label,
      caption:`Workflow action: ${action.label}`,
      statusText:`Working · ${action.label}`,
      resultContext:{workflowActionId:action.id, workflowLabel:action.label}
    });
  }

  async function askRuxt(prompt, api, context) {
    api.status("Working on your request…");
    const previous = context.priorReply ? `Previous answer from this project chat:\n${context.priorReply}\n\n` : "";
    const response = await fetch("/api/tasks", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({
      prompt:previous+"New user request:\n"+prompt,
      agent:manifest.slug,
      mode:"ask",
      provider:api.runtime().provider||null,
      model:api.runtime().model||null,
      projectId:api.projectId()
    })});
    const started = await response.json();
    if (!response.ok || !started.id) throw Error(started.error || "RuXt did not return an AI task.");
    api.trackTask(started.id,{ask:prompt,title:"AI response",statusText:"Working on your request…"});
  }

  mountProjectChat({
    name:manifest.agent.name,
    role:manifest.agent.role,
    key:manifest.slug,
    initials:manifest.agent.name.split(" ").slice(0,2).map(word=>word[0]).join(""),
    projectTitle:"New project",
    greeting:"What would you like to work on?",
    capabilities:manifest.capabilities,
    moves:"Choose an action",
    actions(result) {
      return availableActions(result).map(action => ({
        label:action.label,
        icon:iconFor(action),
        run:api => {
          const fields = workflowInputs(action);
          const required = fields.some(field => field.required);
          const placeholder = fields.length === 1
            ? (fields[0].label || "Add details…")
            : (fields.length ? "Complete the fields below…" : "Add an optional note…");
          api.select(action.label, placeholder, (text, values) => {
            const context = api.context();
            runWorkflowAction(action, text, values, api, context).catch(error => {
              if (api.isLeaving()) return;
              api.finishTask();
              api.record(action.label, `This workflow action could not start. ${error.message}`, {
                title:"Workflow action unavailable",
                caption:"No project change was performed.",
                workflowActionId:action.id
              });
            });
          }, {allowEmpty:!required, fields});
        }
      }));
    },
    freeform:(prompt,api,context)=>askRuxt(prompt,api,context).catch(error=>{
      if(api.isLeaving()||(api.hasActiveTask()&&/failed to fetch|network/i.test(error.message)))return;
      api.finishTask();
      api.record(prompt,"The selected AI server could not answer. "+error.message,{title:"AI response unavailable",caption:"No local file change was performed."});
    })
  });
})().catch(error => {
  const root = document.querySelector("#agent-shell");
  if (root) {
    const detail = root.querySelector("[data-agent-detail]");
    if (detail) detail.textContent = "Workflow unavailable · " + error.message;
    const state = root.querySelector("[data-agent-state]");
    if (state) state.textContent = "Needs setup";
  }
  console.error(error);
});
