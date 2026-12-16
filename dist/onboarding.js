/* Workspace onboarding: a two-pane setup card that follows the active theme. */
(function () {
  const STEP_KEY = "ruxt-onboarding-step-v2";
  const DISMISS_KEY = "ruxt-update-dismissed";
  const TITLES = {
    1: "Your name",
    2: "Your AI",
    3: "Get ready",
    4: "Sign in",
    6: "Add RuXt",
    7: "Memory key",
    8: "If RuXt stops",
    9: "Final check"
  };
  // Step ids are stored in settings, so new steps get new ids instead of renumbering.
  const KEY_STEP = 7;
  const GUIDE_STEP = 8;
  const CHECK_STEP = 9;  // shown in the list only: the final check opens over the dashboard when setup is done (app.js)
  const GUIDE_ZIP = "./ruxt-repair-guide.zip";
  let helperBase = "http://127.0.0.1:54321";
  // Microsoft Store version and Mac app: the Control Center is already the app, so setup has no install step for it.
  let store = false;

  // The dashboard knows its helper's port (54321 in a normal install).
  async function loadHelperBase() {
    try {
      const response = await fetch("/api/version", { cache: "no-store" });
      const payload = await response.json();
      store = Boolean(payload.store || payload.macApp || payload.winApp);
      const port = Number(payload.helperPort);
      if (Number.isInteger(port) && port > 0) helperBase = `http://127.0.0.1:${port}`;
    } catch (_) {}
  }
  const PROVIDERS = [
    { id: "codex-cli", title: "ChatGPT", subtitle: "Use your ChatGPT account." },
    { id: "claude", title: "Claude", subtitle: "Use your Claude account." },
    { id: "gemini", title: "Gemini", subtitle: "Use your Gemini account." },
    { id: "cursor", title: "Cursor", subtitle: "Use your Cursor account." },
    { id: "antigravity", title: "Antigravity", subtitle: "Use your Antigravity account." },
    { id: "aider", title: "Aider", subtitle: "Use Aider on this computer." },
    { id: "qoder", title: "Qoder", subtitle: "Use your Qoder account." },
    { id: "qwen", title: "Qwen", subtitle: "Use your Qwen account." },
    { id: "copilot", title: "GitHub Copilot", subtitle: "Use your GitHub account." },
    { id: "droid", title: "Droid", subtitle: "Use Droid on this computer." },
    { id: "continue", title: "Continue", subtitle: "Use your Continue account." },
    { id: "kiro", title: "Kiro", subtitle: "Use your Kiro account." },
    { id: "auggie", title: "Auggie", subtitle: "Use your Auggie account." },
    { id: "kilo", title: "Kilo", subtitle: "Use your Kilo account." },
    { id: "cline", title: "Cline", subtitle: "Use your Cline account." },
    { id: "api", title: "A cloud key", subtitle: "Paste a key from Gemini, ChatGPT, Claude, or Groq." }
  ];
  let ctx = null;
  let step = 1;

  function esc(value) {
    return ctx?.escapeHtml ? ctx.escapeHtml(value) : String(value ?? "");
  }

  function ob() {
    ctx.state.settings.onboarding = ctx.state.settings.onboarding || { complete: false, step: 1, provider: "" };
    return ctx.state.settings.onboarding;
  }

  function providerId() {
    if (ob().provider) return ob().provider;
    // A new RuXt already has the AI tool that installed it as default: show it as chosen.
    const preset = ctx?.state?.settings?.tools?.defaultProvider;
    return preset && preset !== "auto" && ctx.aiCatalog?.pickable?.(catItem(preset)) ? preset : "";
  }

  // The AI list is the same one Settings → AI Servers shows (ctx.aiCatalog, from app.js).
  function catItem(id) {
    return id ? ctx?.aiCatalog?.item?.(id) || null : null;
  }

  function groupOf(id) {
    return catItem(id)?.group || (String(id).startsWith("api-") ? "api" : "cli");
  }

  function usesKey(id) {
    return groupOf(id) === "api";
  }

  // Desktop apps with an engine and running local servers need no install or sign-in.
  // A desktop app that isn't ready runs through its command-line tool (ChatGPT app → Codex CLI).
  function readyAsIs(id) {
    const group = groupOf(id);
    if (group === "local") return true;
    if (group !== "desktop") return false;
    const item = catItem(id);
    if (!item?.twin) return true;
    // The app's engine signs in through its command-line tool (ChatGPT app → ~/.codex); not signed in means not ready.
    if (catItem(item.twin)?.setup?.signedIn === false) return false;
    return item.status === "connected" && item.poweredBy !== "";
  }

  // The command-line tool setup installs and signs in for the chosen server.
  function cliFor(id) {
    const item = catItem(id);
    return item?.group === "desktop" && item.twin ? item.twin : id;
  }

  // Setup checks again every few seconds while a step waits on something outside the browser
  // (an install in another tab, a sign-in window), and moves on by itself.
  let watchTimer = 0;
  // Set by Back, so a step that is already done stays put instead of moving on again.
  let wentBack = false;
  let setupShown = false;
  function stopWatching() { clearTimeout(watchTimer); watchTimer = 0; lookNow = null; }
  function watch(forStep, check, every = 4000) {
    stopWatching();
    let busy = false;
    const tick = async () => {
      if (busy || step !== forStep || !document.getElementById("onboarding-root")) return;
      let done = false;
      busy = true;
      try { done = await check(); } catch (_) {}
      busy = false;
      if (!done && step === forStep) watchTimer = setTimeout(tick, every);
    };
    watchTimer = setTimeout(tick, every);
    lookNow = () => { clearTimeout(watchTimer); tick(); };
  }
  // Back in RuXt from the sign-in page or an installer: look right away. Browsers slow down hidden pages.
  let lookNow = null;
  addEventListener("focus", () => { if (watchTimer) lookNow?.(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && watchTimer) lookNow?.(); });

  function visibleSteps() {
    const id = providerId();
    // Once setup has shown the get-ready or sign-in step, keep counting them so "Step 5 of 7" doesn't jump to "4 of 5".
    if (step === 3 || step === 4) setupShown = true;
    const end = store ? [GUIDE_STEP, CHECK_STEP] : [GUIDE_STEP, 6, CHECK_STEP];
    if (id && readyAsIs(id) && !setupShown) return [1, KEY_STEP, 2, ...end];
    return usesKey(id) ? [1, KEY_STEP, 2, 4, ...end] : [1, KEY_STEP, 2, 3, 4, ...end];
  }

  function progress(current) {
    const steps = visibleSteps();
    const index = Math.max(0, steps.indexOf(current));
    return { current: index + 1, total: steps.length };
  }

  function standalone() {
    return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  }

  async function save() {
    try { localStorage.setItem(STEP_KEY, String(ob().step || 1)); } catch (_) {}
    await ctx.saveState(true);
  }

  function root() {
    let el = document.getElementById("onboarding-root");
    if (!el) {
      el = document.createElement("div");
      el.id = "onboarding-root";
      document.body.appendChild(el);
    }
    return el;
  }

  function remove() {
    document.getElementById("onboarding-root")?.remove();
  }

  async function tools(fresh = false) {
    const response = await fetch(fresh ? "/api/tools?fresh=1" : "/api/tools", { cache: "no-store" });
    if (!response.ok) throw new Error("RuXt couldn't check this computer. Try again.");
    return response.json();
  }

  function toolRow(payload, id) {
    return (payload.tools || []).find((tool) => tool.id === id) || null;
  }

  window.RuxtOnboarding = {
    shouldRun(state) {
      const force = new URLSearchParams(location.search).get("setup") === "1";
      const settings = state.settings || {};
      const record = settings.onboarding || {};
      if (force) return true;
      if (record.complete) return false;
      const name = String(settings.profile?.personal?.preferredName || settings.profile?.preferredName || "").trim();
      const hasTeam = Array.isArray(state.agents) && state.agents.length > 0;
      // Older installs with a name and a team skip setup, unless setup is part-way through
      // (for example, the user moved from Safari to Chrome to finish installing).
      const inProgress = Number(record.step) > 1;
      if (name && hasTeam && !inProgress) {
        settings.onboarding = { complete: true, step: 0, provider: record.provider || settings.tools?.defaultProvider || "" };
        return false;
      }
      return true;
    },

    async run(next) {
      ctx = next;
      const record = ob();
      if (new URLSearchParams(location.search).get("setup") === "1") record.complete = false;
      // The workspace's own record decides. The browser's copy can outlive the install:
      // after an uninstall and reinstall it would resume a fresh RuXt half-way through setup.
      const saved = Number(record.step) || 1;
      if (saved === 1) { try { localStorage.removeItem(STEP_KEY); } catch (_) {} }
      step = TITLES[saved] && saved !== CHECK_STEP ? saved : saved === 5 ? 6 : 1;
      if (step <= 2 && record.provider === "cursor") record.provider = "";
      if (record.provider === "api") record.provider = "";
      await ctx.aiCatalog?.refresh?.().catch?.(() => {});
      record.step = step;
      registerWorker();
      await loadHelperBase();
      if (store && step === 6) step = record.step = GUIDE_STEP;
      await render();
    },

    // The installed RuXt app is the Control Center. Its install page is on the helper's address.
    async promptInstall() {
      await loadHelperBase();
      window.open(`${helperBase}/install.html`, "ruxt-install");
    },

    showUpdate(info) {
      const remote = String(info?.remoteVersion || "");
      let dismissed = "";
      try { dismissed = localStorage.getItem(DISMISS_KEY) || ""; } catch (_) {}
      if (!remote || dismissed === remote || document.getElementById("ruxt-update-banner")) return;
      const bar = document.createElement("div");
      bar.id = "ruxt-update-banner";
      bar.className = "ruxt-update-banner";
      bar.innerHTML = `<p>RuXt <strong>${esc(remote)}</strong> is on the website. You have <strong>${esc(info.localVersion || "?")}</strong>.</p>
        <div class="onboarding-actions">
          <button type="button" class="outline" id="ruxt-update-later">Later</button>
          <button type="button" class="new-agent" id="ruxt-update-now">Update</button>
        </div>`;
      const header = document.querySelector("main > header");
      if (header) header.insertAdjacentElement("afterend", bar);
      else document.body.prepend(bar);
      bar.querySelector("#ruxt-update-later")?.addEventListener("click", () => {
        try { localStorage.setItem(DISMISS_KEY, remote); } catch (_) {}
        bar.remove();
      });
      bar.querySelector("#ruxt-update-now")?.addEventListener("click", () => {
        document.getElementById("installUpdateBtn")?.click();
      });
    }
  };

  let installedNote = false;

  // The Control Center app tells the helper when it's installed (or opened as the app).
  async function controlCenterInstalled() {
    try {
      const response = await fetch(`${helperBase}/status`, { cache: "no-store", signal: AbortSignal.timeout(4000) });
      const payload = await response.json();
      return { reachable: true, installed: Boolean(payload.appInstalled) };
    } catch (_) {
      return { reachable: false, installed: false };
    }
  }

  function registerWorker() {
    if (!("serviceWorker" in navigator)) return;
    // Network-first worker: only shows RuXt's "starting" page when RuXt doesn't answer at all.
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }

  const STEP_RAIL = {
    1: { label: "Your name", note: "So RuXt knows you" },
    2: { label: "Your AI", note: "What your agents use" },
    3: { label: "Get ready", note: "Check this computer" },
    4: { label: "Sign in", note: "Connect your account" },
    6: { label: "Install", note: "Open it like an app" },
    7: { label: "Memory key", note: "Keep a safe copy" },
    8: { label: "If RuXt stops", note: "What to do" },
    9: { label: "Final check", note: "Birthday card, website or invitation" }
  };
  const ICON = {
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7"/></svg>',
    down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19.5h14"/></svg>',
    key: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="15" r="3.5"/><path d="M10.5 12.5L19 4m-3 3l2.5 2.5M14 9l2 2"/></svg>',
    user: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5c1.4-3.3 4-5 7-5s5.6 1.7 7 5"/></svg>',
    lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 017 0v2.5"/></svg>',
    copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5V6a1.5 1.5 0 00-1.5-1.5H6A1.5 1.5 0 004.5 6v8A1.5 1.5 0 006 15.5h2.5"/></svg>',
    eye: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></svg>',
    ext: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4.5h5.5V10M19.5 4.5L11 13M17 14v4.5a1.5 1.5 0 01-1.5 1.5h-10A1.5 1.5 0 014 18.5v-10A1.5 1.5 0 015.5 7H10"/></svg>',
    warn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4l9 15.5H3L12 4z"/><path d="M12 10v4.2M12 17v.2"/></svg>'
  };

  function ownerName() {
    return String(ctx.state.settings.profile?.personal?.preferredName || ctx.state.settings.profile?.preferredName || "").trim();
  }

  function stepTitle(current) {
    const name = labelFor(providerId());
    if (current === 1) return "What should we call you?";
    if (current === 2) return "Pick the AI your agents use";
    if (current === 3) return `Get ${name} ready`;
    if (current === 4) return usesKey(providerId()) ? "Add your cloud key" : `Sign in to ${name}`;
    if (current === KEY_STEP) return "Save your memory key";
    if (current === GUIDE_STEP) return "If RuXt ever stops";
    return canInstall() ? "Install the RuXt Control Center" : "Finish in Chrome or Edge";
  }

  // Text color for buttons filled with the theme accent (dark text on bright accents).
  function readableOn(color) {
    const value = String(color || "").trim();
    let rgb = null;
    const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      const h = hex[1].length === 3 ? hex[1].split("").map((c) => c + c).join("") : hex[1];
      rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    } else {
      const m = value.match(/rgba?\(([^)]+)\)/i);
      if (m) rgb = m[1].split(/[ ,/]+/).slice(0, 3).map(Number);
    }
    if (!rgb || rgb.some((n) => Number.isNaN(n))) return "#fff";
    const lum = rgb.map((c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
    const L = 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2];
    return L > 0.4 ? "#0b0d12" : "#fff";
  }

  function rail(current) {
    const steps = visibleSteps();
    const at = steps.indexOf(current);
    return steps.map((s, i) => {
      const meta = s === 4 && usesKey(providerId()) ? { label: "Your key", note: "Saved on this computer" } : STEP_RAIL[s];
      const state = i < at ? "done" : i === at ? "current" : "next";
      return `<li class="ob-rail-item is-${state}"${state === "current" ? ' aria-current="step"' : ""}>
        <span class="ob-rail-dot">${state === "done" ? ICON.check : i + 1}</span>
        <span class="ob-rail-text"><b>${esc(meta.label)}</b><small>${esc(meta.note)}</small></span>
      </li>`;
    }).join("");
  }

  async function render() {
    stopWatching();
    const back = wentBack;
    wentBack = false;
    ob().step = step;
    await save();
    const prog = progress(step);
    const host = root();
    // Installing the Control Center app is required. Already installed (or sent back by its
    // install page): setup is done.
    if (store && step === 6) { await finish(); return; }
    const params = new URLSearchParams(location.search);
    if (step === 6 && (params.get("installed") === "1" || params.get("helper") === "installed" || (await controlCenterInstalled()).installed)) {
      installedNote = true;
      await finish();
      return;
    }
    const name = ownerName();
    host.innerHTML = `<div class="onboarding-overlay"><section class="onboarding-card" role="dialog" aria-modal="true" aria-labelledby="ob-title">
      <aside class="ob-side">
        <div class="ob-brand"><img src="./ruxt-mark.png" alt="" width="28" height="28" /><span>RuXt</span></div>
        <p class="ob-hello">Hi, <span id="ob-hello-name">${esc(name || "there")}</span>.</p>
        <p class="ob-tagline">Let's set up your AI crew. It takes about two minutes.</p>
        <ol class="ob-rail">${rail(step)}</ol>
        <p class="ob-side-foot">${ICON.lock}<span>Your files are kept on this computer.</span></p>
      </aside>
      <div class="ob-main">
        <div class="ob-progress" role="progressbar" aria-valuemin="1" aria-valuemax="${prog.total}" aria-valuenow="${prog.current}"><span style="width:${(prog.current / prog.total) * 100}%"></span></div>
        <p class="onboarding-step">Step ${prog.current} of ${prog.total}</p>
        <h2 id="ob-title">${esc(stepTitle(step))}</h2>
        <div id="ob-body" class="ob-body"><p class="hint">Checking…</p></div>
      </div>
    </section></div>`;
    host.style.setProperty("--ob-on-accent", readableOn(getComputedStyle(host).getPropertyValue("--ob-accent")));
    const body = host.querySelector("#ob-body");
    if (step === 1) body.innerHTML = nameStep();
    else if (step === 2) aiStep(body);
    else if (step === 3) await prereqStep(body, back);
    else if (step === 4) await connectStep(body, back);
    else if (step === KEY_STEP) await keyStep(body);
    else if (step === GUIDE_STEP) body.innerHTML = guideStep();
    else if (canInstall()) body.innerHTML = installStep();
    else await otherBrowserStep(body);
    if (step === 6) watchInstall();
    wire(body);
    body.querySelector("#ob-name, #ob-api-key")?.focus();
  }

  function actions(inner) {
    return `<div class="onboarding-actions">${inner}</div>`;
  }

  function nameStep() {
    return `<p class="hint">RuXt uses it to greet you and to sign the work your agents do for you.</p>
      <label class="ob-field"><span>First name</span><input id="ob-name" type="text" maxlength="60" autocomplete="given-name" value="${esc(ownerName())}" placeholder="e.g. Maya" /></label>
      <p class="hint ob-note" id="ob-name-note" role="alert"></p>
      ${actions(`<span></span><button type="button" class="ob-primary" id="ob-next">Continue</button>`)}`;
  }

  let aiFilter = "all";
  function aiList() {
    const markup = ctx.aiCatalog?.markup;
    return markup ? markup(providerId(), aiFilter) : `<p class="hint">RuXt couldn't list AI servers. Try again.</p>`;
  }

  function aiStep(body) {
    const current = providerId();
    let seen = "";
    const signature = () => (ctx.state.aiCatalog || []).map((item) => `${item.id}:${item.status}:${item.installed ? 1 : 0}:${item.hasKey ? 1 : 0}`).join("|");
    watch(2, async () => {
      await ctx.aiCatalog?.refresh?.(true);
      const now = signature();
      if (seen && now !== seen) refreshAiList(body);
      seen = now;
      return false;
    }, 6000);
    body.innerHTML = `<p class="hint">These are the AI servers RuXt found and can use, the same list as Settings → AI Servers. Choose the one your agents should use.</p>
      <p class="hint ob-small">What you ask, and the files an agent needs for it, are sent to the AI you choose. AI can make mistakes, so check important work. You can change the AI any time in Settings. ${link("https://ruxt.org/privacy-policy/", "Privacy")}</p>
      <div class="ai-catalog ob-ai-catalog" id="ob-ai-list">${aiList()}</div>
      ${actions(`<button type="button" class="ob-ghost" id="ob-back">Back</button><button type="button" class="ob-primary" id="ob-next" ${current && ctx.aiCatalog?.pickable?.(catItem(current)) ? "" : "disabled"}>Continue</button>`)}`;
  }

  function refreshAiList(body) {
    const list = body.querySelector("#ob-ai-list");
    if (!list) return;
    const scroller = body;
    const top = scroller.scrollTop;
    list.innerHTML = aiList();
    scroller.scrollTop = top;
  }

  function statusCard(ok, title, detail, icon) {
    return `<div class="ob-status ${ok ? "is-ok" : "is-todo"}">
      <span class="ob-status-icon">${icon || (ok ? ICON.check : ICON.down)}</span>
      <span class="ob-status-text"><strong>${esc(title)}</strong><span>${esc(detail)}</span></span>
    </div>`;
  }

  // The command-line tool itself, not the app: Claude's row points at Claude.app when its CLI is missing.
  const cliInstalled = (tool) => tool?.setup ? Boolean(tool.setup.cliInstalled) : Boolean(tool?.path || tool?.installed);
  const link = (href, text) => href ? `<a class="ob-link" href="${esc(href)}" target="_blank" rel="noopener">${esc(text)} ${ICON.ext}</a>` : "";

  async function prereqStep(body, back = false) {
    const id = providerId();
    const cli = cliFor(id);
    let payload = {};
    try { payload = await tools(true); } catch (error) { body.innerHTML = `<p class="hint">${esc(error.message)}</p>${actions(`<button type="button" class="ob-ghost" id="ob-back">Back</button>`)}`; return; }
    const tool = toolRow(payload, cli);
    const ready = cliInstalled(tool);
    if (ready && !back) { step = signedIn(tool) ? GUIDE_STEP : 4; if (step === GUIDE_STEP) return connected(); return render(); }
    const name = labelFor(id);
    const app = catItem(id)?.group === "desktop" ? catItem(id) : null;
    const cliItem = catItem(cli) || {};
    const appRow = app ? `<div class="ob-check-row">${statusCard(Boolean(app.installed), `${app.name} app`, app.installed ? "On this computer" : "Optional. Your agents work without it.")}${app.installed ? "" : `<div class="ob-row-links">${link(app.site, `Download ${app.name}`)}</div>`}</div>` : "";
    const cliName = app ? `${app.name} command-line tool` : name;
    body.innerHTML = `<p class="hint">${app ? `Your agents use ${esc(app.name)} through its command-line tool${cliItem.vendor && cliItem.vendor !== app.name ? ` (${esc(cliItem.vendor)})` : ""}.` : `RuXt needs ${esc(name)} on this computer to run your agents.`} ${ready ? "" : "Links open in a separate window. This page moves on by itself when it's installed."}</p>
      ${appRow}
      <div class="ob-check-row">${statusCard(ready, cliName, ready ? "Installed on this computer" : "Not on this computer yet. RuXt can add it for you.")}${ready ? "" : `<div class="ob-row-links">${link("https://docs.ruxt.org/ai-servers.html#cli", "Install guide")}</div>`}</div>
      <p class="hint ob-note" id="ob-wait" role="status">${ready ? "" : `<span class="ob-pulse" aria-hidden="true"></span>Waiting for ${esc(cliName)}…`}</p>
      <pre class="onboarding-log" id="ob-log" hidden></pre>
      ${actions(`<button type="button" class="ob-ghost" id="ob-back">Back</button>
        ${ready ? `<button type="button" class="ob-primary" id="ob-next">Continue</button>`
          : `<span class="ob-actions-right">${cliItem.canInstall === false ? "" : `<button type="button" class="ob-primary" id="ob-install-cli">${ICON.down}Add it for me</button>`}</span>`}`)}`;
    if (ready) return;
    // An install started earlier is still running: show it again instead of offering a new one.
    const job = await setupJob(cli);
    if (job?.status === "running") followInstall(body);
    watch(3, async () => {
      const latest = toolRow(await tools(true), cli);
      if (!cliInstalled(latest)) return false;
      step = signedIn(latest) ? GUIDE_STEP : 4;
      await ctx.aiCatalog?.refresh?.(true);
      await render();
      return true;
    });
  }

  async function connectStep(body, back = false) {
    const id = providerId();
    if (usesKey(id)) {
      const item = catItem(id) || {};
      const has = Boolean(item.hasKey);
      body.innerHTML = `<p class="hint">Paste your ${esc(labelFor(id))} key. It is saved in this computer's keychain and never shown again.${item.site ? ` <a class="ob-link" href="${esc(item.site)}" target="_blank" rel="noopener">Get a key ↗</a>` : ""}</p>
        ${has ? statusCard(true, labelFor(id), "A key is already saved. Paste a new one to replace it.") : ""}
        <input type="hidden" id="ob-api-id" value="${esc(id)}" />
        <label class="ob-field"><span>API key</span><span class="ob-key-row"><input id="ob-api-key" type="password" autocomplete="off" placeholder="Paste your key" /><button type="button" class="ob-ghost" id="ob-save-key">Save</button></span></label>
        <p class="hint ob-note" id="ob-api-note"></p>
        ${actions(`<button type="button" class="ob-ghost" id="ob-back">Back</button><button type="button" class="ob-primary" id="ob-next" ${has ? "" : "disabled"}>Continue</button>`)}`;
      return;
    }
    let payload = {};
    try { payload = await tools(true); } catch (error) { body.innerHTML = `<p class="hint">${esc(error.message)}</p>${actions(`<button type="button" class="ob-ghost" id="ob-back">Back</button>`)}`; return; }
    const cli = cliFor(id);
    const tool = toolRow(payload, cli);
    const ready = signedIn(tool);
    const name = labelFor(id);
    if (ready && !back) return connected();
    // Nothing to sign in to until the tool itself is here.
    if (!cliInstalled(tool)) { step = 3; return render(); }
    if (!ready) {
      watch(4, async () => {
        const latest = toolRow(await tools(true), cli);
        if (!signedIn(latest)) return false;
        await connected();
        return true;
      });
    }
    body.innerHTML = `<p class="hint">${ready ? `RuXt found your ${esc(name)} account.` : `Sign in opens in a separate window. This page moves on by itself when ${esc(name)} is connected.`}</p>
      ${statusCard(ready, name, ready ? "Signed in and ready for your agents" : "Not signed in yet", ready ? ICON.check : ICON.user)}
      ${ready ? "" : `<button type="button" class="ob-primary ob-wide" id="ob-signin">Sign in to ${esc(name)}</button>`}
      <div id="ob-signin-link" hidden></div>
      <pre class="onboarding-log" id="ob-log" hidden></pre>
      ${actions(`<button type="button" class="ob-ghost" id="ob-back">Back</button><button type="button" class="${ready ? "ob-primary" : "ob-ghost"}" id="ob-next" ${ready ? "" : "disabled"}>Continue</button>`)}`;
  }

  function installStep() {
    return `<p class="hint">RuXt needs this app on your computer. It keeps RuXt running, starts it again when it's closed, and shows the same AI servers as RuXt Settings.</p>
      <div class="ob-install">
        <div class="ob-app-tile" aria-hidden="true"><img src="./ruxt-mark.png" alt="" width="44" height="44" /><span>Control Center</span></div>
        <ul class="ob-points">
          <li>${ICON.check}<span>Opens in its own window, in your Dock, Launchpad or Start menu</span></li>
          <li>${ICON.check}<span>Starts RuXt for you when it's closed</span></li>
          <li>${ICON.check}<span>Your data stays on this computer</span></li>
        </ul>
      </div>
      <p class="hint ob-note" id="ob-wait" role="status"><span class="ob-pulse" aria-hidden="true"></span>Press Install Control Center, then choose <b>Install</b> on the page that opens. The final check follows by itself.</p>
      ${actions(`<button type="button" class="ob-ghost" id="ob-back">Back</button><button type="button" class="ob-primary" id="ob-open-helper">${ICON.down}Install Control Center</button>`)}`;
  }

  // Setup waits on the helper hearing that the Control Center app is installed.
  function watchInstall() {
    watch(6, async () => {
      const state = await controlCenterInstalled();
      const note = document.querySelector("#ob-wait");
      if (!state.reachable && note) note.textContent = "The RuXt helper isn't answering, so setup can't see the install yet. It keeps checking.";
      if (!state.installed) return false;
      installedNote = true;
      await finish();
      return true;
    }, 3000);
  }

  // Chrome, Edge and other Chromium browsers can install apps; Safari and Firefox can't.
  function canInstall() {
    return "onbeforeinstallprompt" in window;
  }

  function browserName() {
    const ua = navigator.userAgent;
    if (/Firefox\//.test(ua)) return "Firefox";
    if (/Safari\//.test(ua) && !/Chrome|Chromium|Edg\//.test(ua)) return "Safari";
    return "This browser";
  }

  function dashboardAddress() {
    return `http://127.0.0.1:${location.port || "80"}`;
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (_) {}
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (_) {}
    area.remove();
    return ok;
  }

  function flash(button, text) {
    if (!button) return;
    const before = button.dataset.label || button.innerHTML;
    button.dataset.label = before;
    button.innerHTML = `${ICON.check}${esc(text)}`;
    button.classList.add("is-done");
    clearTimeout(button._flash);
    button._flash = setTimeout(() => { button.innerHTML = before; button.classList.remove("is-done"); }, 2000);
  }

  function maskKey(key) {
    return key.length > 14 ? `${key.slice(0, 9)}${"•".repeat(22)}${key.slice(-4)}` : "•".repeat(key.length);
  }

  let memoryKey = "";
  async function keyStep(body) {
    try {
      const response = await fetch("/api/uam/key", { cache: "no-store" });
      const payload = await response.json();
      memoryKey = String(payload.key || "");
      if (!response.ok || !memoryKey) throw new Error();
    } catch (_) {
      body.innerHTML = `<p class="hint">RuXt couldn't read your memory key just now. You can copy it later from Settings → Memory.</p>
        ${actions(`<button type="button" class="ob-ghost" id="ob-back">Back</button><button type="button" class="ob-primary" id="ob-next">Continue</button>`)}`;
      return;
    }
    const saved = Boolean(ob().keySaved);
    body.innerHTML = `<p class="hint">Your agents' memories are locked with this key. You'll need it to move RuXt to a new computer or restore a backup. If this computer is lost, the key is lost with it.</p>
      <div class="ob-keybox">
        <span class="ob-keybox-icon">${ICON.key}</span>
        <code id="ob-key-text" data-shown="false">${esc(maskKey(memoryKey))}</code>
        <span class="ob-keybox-actions">
          <button type="button" class="ob-iconbtn" id="ob-key-show">${ICON.eye}Show</button>
          <button type="button" class="ob-iconbtn" id="ob-key-copy">${ICON.copy}Copy</button>
          <button type="button" class="ob-iconbtn" id="ob-key-download">${ICON.down}Download</button>
        </span>
      </div>
      <div class="ob-callout">${ICON.warn}<span>Keep it in a password manager or print it. Don't email it or paste it into chats. Anyone with this key and your RuXt folder can read your agents' memories.</span></div>
      <label class="ob-check"><input type="checkbox" id="ob-key-saved"${saved ? " checked" : ""} /> I saved my key somewhere safe</label>
      ${actions(`<button type="button" class="ob-ghost" id="ob-back">Back</button><button type="button" class="ob-primary" id="ob-next"${saved ? "" : " disabled"}>Continue</button>`)}`;
  }

  function guideStep() {
    if (store) return `<div class="ob-auto">${ICON.check}<span>Most of the time you won't need anything. The RuXt app starts the dashboard again for you.</span></div>
      <ul class="ob-has">
        <li><i>1</i><div><b>Open the RuXt app</b><span>It starts RuXt if it is off</span></div></li>
        <li><i>2</i><div><b>Press Start RuXt or open Doctor</b><span>Doctor shows what is wrong</span></div></li>
        <li><i>3</i><div><b>Still stuck?</b><span>Follow the guide with pictures</span></div></li>
      </ul>
      <a class="ob-link" href="https://docs.ruxt.org/restart-local-ruxt/" target="_blank" rel="noopener">Open the guide at docs.ruxt.org ${ICON.ext}</a>
      ${actions(`<button type="button" class="ob-ghost" id="ob-back">Back</button><button type="button" class="ob-primary" id="ob-next">Continue</button>`)}`;
    return `<div class="ob-auto">${ICON.check}<span>Most of the time you won't need anything. The RuXt app restarts the dashboard for you.</span></div>
      <p class="hint">For the rare time it doesn't, save this guide now. It opens offline, so it still works while RuXt is down.</p>
      <div class="ob-guide">
        <div class="ob-zip" aria-hidden="true"><img src="./ruxt-mark.png" alt="" /><span>ZIP</span></div>
        <div class="ob-guide-text"><strong>RuXt Repair Guide</strong><small>ruxt-repair-guide.zip · about 300 KB · Mac and Windows</small></div>
        <a class="ob-primary ob-download" id="ob-guide-download" href="${GUIDE_ZIP}" download="ruxt-repair-guide.zip">${ICON.down}Download</a>
      </div>
      <ul class="ob-has">
        <li><i>1</i><div><b>Press Start in the RuXt app</b><span>10 seconds</span></div></li>
        <li><i>2</i><div><b>Double-click the Start file</b><span>No typing</span></div></li>
        <li><i>3</i><div><b>Step-by-step with pictures</b><span>For Mac and Windows</span></div></li>
        <li><i>4</i><div><b>Fixes for common errors</b><span>And how to keep your data safe</span></div></li>
      </ul>
      <a class="ob-link" href="https://docs.ruxt.org/restart-local-ruxt/" target="_blank" rel="noopener">Also online at docs.ruxt.org ${ICON.ext}</a>
      ${actions(`<button type="button" class="ob-ghost" id="ob-back">Back</button><button type="button" class="${ob().guideSaved ? "ob-primary" : "ob-ghost"}" id="ob-next">${ob().guideSaved ? "Continue" : "Skip for now"}</button>`)}`;
  }

  async function helperBrowsers() {
    try {
      const response = await fetch(`${helperBase}/browsers`, { cache: "no-store" });
      if (!response.ok) return [];
      const payload = await response.json();
      return Array.isArray(payload.browsers) ? payload.browsers : [];
    } catch (_) {
      return [];
    }
  }

  async function otherBrowserStep(body) {
    const found = await helperBrowsers();
    const address = dashboardAddress();
    const cards = found.map((item) => `<div class="ob-browser">
        <span class="ob-browser-icon is-${esc(item.id)}" aria-hidden="true"></span>
        <div><strong>${esc(item.name)}</strong><span>Found on this computer</span></div>
        <button type="button" class="ob-primary" data-open-browser="${esc(item.id)}">Open in ${esc(item.short || item.name)}</button>
      </div>`).join("");
    body.innerHTML = `<p class="hint">${esc(browserName())} can't install apps, and RuXt needs its Control Center app. Open RuXt in Chrome or Microsoft Edge to finish. Your setup so far is saved.</p>
      ${cards}
      ${cards ? `<div class="ob-or">or copy the address</div>` : ""}
      <div class="ob-addr"><code id="ob-address">${esc(address)}</code><button type="button" class="ob-iconbtn" id="ob-copy-address">${ICON.copy}Copy</button></div>
      <p class="hint ob-small">Paste it into the address bar of Chrome or Edge and press Enter.${cards ? "" : ` No Chrome or Edge? <a class="ob-link" href="https://www.google.com/chrome/" target="_blank" rel="noopener">Get Chrome ${ICON.ext}</a> · <a class="ob-link" href="https://www.microsoft.com/edge" target="_blank" rel="noopener">Get Edge ${ICON.ext}</a>`}</p>
      <p class="hint ob-note" id="ob-open-note" role="status"></p>
      ${actions(`<button type="button" class="ob-ghost" id="ob-back">Back</button>`)}`;
  }

  async function openInBrowser(body, id, button) {
    const note = body.querySelector("#ob-open-note");
    if (button) button.disabled = true;
    try {
      const response = await fetch(`${helperBase}/open-in-browser`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ browser: id, target: "dashboard" })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) throw new Error(payload.error || "");
      if (note) note.textContent = `Opened in ${payload.name || "the browser"}. Finish setup there; you can close this window.`;
    } catch (_) {
      if (note) note.textContent = "That didn't open. Copy the address instead.";
    } finally {
      if (button) button.disabled = false;
    }
  }

  function labelFor(id) {
    return ctx?.aiCatalog?.name?.(id) || PROVIDERS.find((item) => item.id === id)?.title || id;
  }

  function wire(body) {
    body.querySelector("#ob-ai-list")?.addEventListener("click", (event) => {
      const pick = event.target.closest("[data-ai-pick]");
      const filter = event.target.closest("[data-ai-filter]");
      if (!pick && !filter) return;
      event.preventDefault();
      if (filter) aiFilter = filter.dataset.aiFilter || "all";
      if (pick) ob().provider = pick.dataset.aiPick;
      refreshAiList(body);
      const nextButton = body.querySelector("#ob-next");
      if (nextButton) nextButton.disabled = !providerId();
      // The rail and step count change with the kind of server chosen.
      const host = document.getElementById("onboarding-root");
      const prog = progress(step);
      host?.querySelector(".ob-rail")?.replaceChildren(...new DOMParser().parseFromString(`<ol>${rail(step)}</ol>`, "text/html").body.firstChild.children);
      const label = host?.querySelector(".onboarding-step");
      if (label) label.textContent = `Step ${prog.current} of ${prog.total}`;
    });
    body.querySelector("#ob-back")?.addEventListener("click", () => {
      wentBack = true;
      const steps = visibleSteps();
      const index = steps.indexOf(step);
      step = steps[Math.max(0, index - 1)] || 1;
      render();
    });
    body.querySelector("#ob-next")?.addEventListener("click", () => next(body));
    body.querySelector("#ob-install-cli")?.addEventListener("click", () => installCli(body));
    body.querySelector("#ob-signin")?.addEventListener("click", () => signIn(body));
    body.querySelector("#ob-save-key")?.addEventListener("click", () => saveKey(body));
    body.querySelector("#ob-open-helper")?.addEventListener("click", async () => {
      // The Control Center's install page lives on the helper's address (its own app).
      const target = `${helperBase}/install.html`;
      const opened = window.open(target, "ruxt-install");
      const note = body.querySelector("#ob-wait");
      if (!opened) { location.href = target; return; }
      if (note) note.innerHTML = `<span class="ob-pulse" aria-hidden="true"></span>The install page opened in a new tab. Choose <b>Install</b> there. The final check follows by itself.`;
    });
    body.querySelector("#ob-finish")?.addEventListener("click", () => finish());
    body.querySelector("#ob-key-show")?.addEventListener("click", (event) => {
      const text = body.querySelector("#ob-key-text");
      const shown = text.dataset.shown === "true";
      text.textContent = shown ? maskKey(memoryKey) : memoryKey;
      text.dataset.shown = String(!shown);
      event.currentTarget.innerHTML = `${ICON.eye}${shown ? "Show" : "Hide"}`;
    });
    body.querySelector("#ob-key-copy")?.addEventListener("click", async (event) => {
      const button = event.currentTarget;
      if (await copyText(memoryKey)) flash(button, "Copied");
    });
    body.querySelector("#ob-key-download")?.addEventListener("click", (event) => {
      const text = [
        "RuXt memory key",
        "",
        memoryKey,
        "",
        "Your agents' memories on this computer are locked with this key.",
        "Keep this file somewhere safe, such as a password manager. Don't email it or share it.",
        "To use it on a new computer: RuXt → Settings → Memory → paste the key.",
        "",
        `Saved ${new Date().toLocaleString()}`
      ].join("\n");
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
      link.download = "ruxt-memory-key.txt";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      flash(event.currentTarget, "Downloaded");
    });
    body.querySelector("#ob-key-saved")?.addEventListener("change", (event) => {
      ob().keySaved = event.target.checked;
      const nextButton = body.querySelector("#ob-next");
      if (nextButton) nextButton.disabled = !event.target.checked;
    });
    body.querySelector("#ob-guide-download")?.addEventListener("click", () => {
      ob().guideSaved = true;
      const nextButton = body.querySelector("#ob-next");
      if (nextButton) { nextButton.className = "ob-primary"; nextButton.textContent = "Continue"; }
      save();
    });
    body.querySelectorAll("[data-open-browser]").forEach((button) => {
      button.addEventListener("click", () => openInBrowser(body, button.dataset.openBrowser, button));
    });
    body.querySelector("#ob-copy-address")?.addEventListener("click", async (event) => {
      const button = event.currentTarget;
      if (await copyText(body.querySelector("#ob-address")?.textContent || "")) flash(button, "Copied");
    });
    body.querySelector("#ob-name")?.addEventListener("input", (event) => {
      const hello = document.getElementById("ob-hello-name");
      if (hello) hello.textContent = event.target.value.trim() || "there";
      const note = body.querySelector("#ob-name-note");
      if (note) note.textContent = "";
    });
    body.querySelector("#ob-name")?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") { event.preventDefault(); next(body); }
    });
  }

  async function next(body) {
    if (step === 1) {
      const field = body.querySelector("#ob-name");
      const name = field?.value.trim();
      if (!name) {
        const note = body.querySelector("#ob-name-note");
        if (note) note.textContent = "Type your first name to continue.";
        field?.focus();
        return;
      }
      ctx.setOwnerName(name);
      if (ctx.state.settings.profile) ctx.state.settings.profile.namePromptDismissed = false;
      step = KEY_STEP;
      return render();
    }
    if (step === KEY_STEP) {
      if (memoryKey && !ob().keySaved) return;
      step = 2;
      return render();
    }
    if (step === GUIDE_STEP) {
      step = 6;
      return render();
    }
    if (step === 2) {
      setupShown = false;
      const chosen = providerId();
      if (!chosen || !ctx.aiCatalog?.pickable?.(catItem(chosen))) return;
      const prefs = ctx.state.settings.tools = ctx.state.settings.tools || {};
      ob().provider = chosen;
      prefs.defaultProvider = chosen;
      prefs.providerEnabled = { ...(prefs.providerEnabled || {}), [chosen]: true };
      const order = Array.isArray(prefs.providerPriority) ? prefs.providerPriority : [];
      prefs.providerPriority = [chosen, ...order.filter((id) => id !== chosen)];
      step = readyAsIs(chosen) ? GUIDE_STEP : usesKey(chosen) ? 4 : 3;
      if (step === 3) {
        // Skip what's already done: the tool may be installed, or installed and signed in.
        const tool = toolRow(await tools(true).catch(() => ({})), cliFor(chosen));
        if (cliInstalled(tool)) {
          if (signedIn(tool)) return connected();
          step = 4;
        }
      }
      return render();
    }
    if (step === 3) {
      step = 4;
      return render();
    }
    if (step === 4) {
      if (!usesKey(providerId())) {
        const payload = await tools(true).catch(() => null);
        const tool = payload && toolRow(payload, cliFor(providerId()));
        if (!signedIn(tool)) return;
      }
      return connected();
    }
  }

  async function installCli(body) {
    const log = body.querySelector("#ob-log");
    const button = body.querySelector("#ob-install-cli");
    if (button) button.disabled = true;
    if (log) { log.hidden = false; log.textContent = "Adding…"; }
    const response = await fetch("/api/tools/setup/install", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: cliFor(providerId()) })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.error) {
      if (button) button.disabled = false;
      if (log) log.textContent = `${payload.error || "That didn't start."} You can use the install guide instead.`;
      return;
    }
    await followInstall(body);
  }

  // Stays with an install until it ends, however long the download takes.
  async function followInstall(body) {
    const log = body.querySelector("#ob-log");
    const button = body.querySelector("#ob-install-cli");
    const wait = body.querySelector("#ob-wait");
    if (button) { button.disabled = true; button.textContent = "Adding…"; }
    if (log) { log.hidden = false; log.textContent = log.textContent || "Adding…"; }
    if (wait) wait.textContent = "Adding it now. This can take a few minutes on a slow connection.";
    const job = await pollJob(cliFor(providerId()), log);
    if (step !== 3 || !log?.isConnected) return;
    if (job?.status === "failed" || job?.status === "cancelled") {
      if (button) { button.disabled = false; button.textContent = "Try again"; }
      if (wait) wait.textContent = `${job.error || "That didn't finish."} You can also use the install guide. This page moves on when it's installed.`;
      return;
    }
    await render();
  }

  // Installed isn't enough: a CLI that reports it needs sign-in can't run tasks for the user's account yet.
  function signedIn(tool) {
    if (!tool || tool.needsSignIn || tool.setup?.signedIn === false) return false;
    return Boolean(tool.taskCapable || (tool.setup?.cliInstalled && tool.setup?.signedIn));
  }

  async function signIn(body) {
    const button = body.querySelector("#ob-signin");
    const log = body.querySelector("#ob-log");
    if (button) { button.disabled = true; button.textContent = "Waiting for sign-in…"; }
    if (log) { log.hidden = false; log.textContent = "Finish signing in in the window that opened. This page moves on when that's done."; }
    const response = await fetch("/api/tools/setup/sign-in", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: cliFor(providerId()) })
    });
    const started = await response.json().catch(() => ({}));
    if (!response.ok || started.error) {
      if (button) { button.disabled = false; button.textContent = `Sign in to ${labelFor(providerId())}`; }
      if (log) log.textContent = started.error || "Sign-in could not be opened.";
      return;
    }
    // The browser page can stay behind other windows: offer its link here, and look again as soon as the window is done.
    const box = body.querySelector("#ob-signin-link");
    const show = (now) => {
      if (step !== 4 || !box?.isConnected) return;
      box.hidden = false;
      box.innerHTML = `${ctx.aiCatalog?.signInLinkHtml?.(now, "ob-primary ob-wide ob-signin-link") || ""}<p class="hint">${ctx.aiCatalog?.signInHelp?.(now) || ""}</p>`;
    };
    ctx.aiCatalog?.watchSignIn?.(cliFor(providerId()), (now) => {
      if (now.state === "waiting") { show(now); return; }
      if (step !== 4 || !box?.isConnected) return;
      box.hidden = true;
      if (button) { button.disabled = false; button.textContent = `Sign in to ${labelFor(providerId())}`; }
      if (log) log.textContent = now.ok ? "The sign-in window is finished. Checking…" : "The sign-in window was closed before it finished. Press the button to try again.";
      lookNow?.();
    });
    // The step's watcher moves on when sign-in completes; the button comes back in case the window was closed.
    setTimeout(() => {
      if (step !== 4 || !button?.isConnected) return;
      button.disabled = false; button.textContent = `Open sign-in again`;
    }, 20000);
  }

  // The AI is installed and signed in. Desktop apps that are ready now stay the default;
  // otherwise their command-line tool is.
  async function connected() {
    const id = providerId();
    await ctx.aiCatalog?.refresh?.(true);
    const prefs = ctx.state.settings.tools = ctx.state.settings.tools || {};
    const use = catItem(id)?.status === "connected" ? id : cliFor(id);
    prefs.defaultProvider = use;
    prefs.providerEnabled = { ...(prefs.providerEnabled || {}), [use]: true };
    const order = Array.isArray(prefs.providerPriority) ? prefs.providerPriority : [];
    prefs.providerPriority = [use, ...order.filter((item) => item !== use)];
    step = GUIDE_STEP;
    return render();
  }

  // The tool's install job, or null when there is none. Undefined when RuXt did not answer.
  async function setupJob(id) {
    try {
      const payload = await (await fetch("/api/tools/setup", { cache: "no-store" })).json();
      return payload.jobs?.[id] || null;
    } catch (_) { return undefined; }
  }

  // Waits until the install ends, or the user leaves the page. The server itself stops an install after 10 minutes.
  async function pollJob(id, log) {
    while (log?.isConnected) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const job = await setupJob(id);
      if (job === undefined) continue;
      if (job?.log?.length) log.textContent = job.log.slice(-8).join("\n");
      if (job?.status !== "running") return job;
    }
    return null;
  }

  async function saveKey(body) {
    const id = body.querySelector("#ob-api-id")?.value;
    const key = body.querySelector("#ob-api-key")?.value.trim();
    const note = body.querySelector("#ob-api-note");
    if (!key) { if (note) note.textContent = "Paste your key first."; return; }
    const response = await fetch("/api/ai/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, key })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.error) { if (note) note.textContent = payload.error || "That key could not be saved."; return; }
    if (note) note.textContent = payload.connected === false ? `Saved, but ${labelFor(id)} didn't answer: ${payload.error || "check the key"}.` : "Saved.";
    const next = body.querySelector("#ob-next");
    if (next) { next.disabled = false; next.className = "ob-primary"; }
    ctx.state.settings.tools = ctx.state.settings.tools || {};
    ctx.state.settings.tools.defaultProvider = id;
    await ctx.aiCatalog?.refresh?.(true).catch?.(() => {});
  }

  async function installKeeper() {
    const note = document.getElementById("ob-keeper-note");
    if (note) note.textContent = "The start helper stays on http://127.0.0.1:54321. It starts this dashboard on port 12345 when the app is closed.";
  }

  async function finish() {
    ob().complete = true;
    ob().step = 0;
    if (ob().check !== "done") ob().check = "waiting";  // passed once, it never comes back
    try { localStorage.removeItem(STEP_KEY); } catch (_) {}
    await save();
    remove();
    if (installedNote) {
      installedNote = false;
      ctx.toast?.("The RuXt Control Center is installed. Open it any time from your Dock, Launchpad or Start menu.");
    }
    // The dashboard behind setup was drawn before the user gave their name and AI.
    try { ctx.onDone?.(); } catch (_) {}
  }

  registerWorker();
})();
