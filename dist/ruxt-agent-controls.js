/*
 * RuXt agent controls — Inbox, Settings and Close drawn inside an agent's own UI.
 *
 * An agent opts in by placing an empty element where the buttons should go,
 * usually in its header next to its main action:
 *
 *   <div data-ruxt-controls></div>
 *
 * The dashboard injects this script into every agent UI. Without a marked spot
 * the controls go at the right end of the agent's top bar when it has one;
 * otherwise the dashboard keeps its floating buttons. Opt out of automatic
 * placement with <meta name="ruxt-controls" content="floating">, or set
 * data-ruxt-controls="off" on a spot to keep the floating buttons.
 *
 * Theme: the buttons read the agent's own colors (the background behind the
 * spot and the most colorful button in the same header) and build a 3D face,
 * lip and glow from them, in light or dark. They re-read the colors when the
 * agent switches theme. To pick the color yourself, set --ruxt-ctl-accent on
 * the spot or on :root. The buttons sit in a shadow root; restyle them with
 * [data-ruxt-controls]::part(control), ::part(control-close) or ::part(badge).
 */
(function () {
  if (window.__ruxtAgentControls) return;
  window.__ruxtAgentControls = true;
  if (window.parent === window) return;

  const host = window.parent;
  const origin = window.location.origin;
  const ICONS = {
    inbox: '<svg class="ruxt-ico" width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path class="ruxt-env" d="M3.5 6.5h17v11.5h-17z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path class="ruxt-flap" d="m3.8 7 8.2 6.2L20.2 7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    settings: '<svg class="ruxt-ico" width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z" stroke="currentColor" stroke-width="1.8"/><path d="M19.4 13a7.8 7.8 0 0 0 .05-2l2-1.15-2-3.46-2.2.7a7.9 7.9 0 0 0-1.73-1L15.2 3.5h-6.4l-.32 2.44a7.9 7.9 0 0 0-1.73 1l-2.2-.7-2 3.46L4.55 11a7.8 7.8 0 0 0 0 2l-2 1.15 2 3.46 2.2-.7a7.9 7.9 0 0 0 1.73 1l.32 2.44h6.4l.32-2.44a7.9 7.9 0 0 0 1.73-1l2.2.7 2-3.46-2-1.15Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    close: '<svg class="ruxt-ico" width="15" height="15" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3 3l8 8M11 3 3 11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
  };
  const LABELS = { inbox: "Inbox", settings: "Agent settings", close: "Close · save Messages & Threads" };
  const buttons = {};
  let badge = null;
  let slotEl = null;

  /* ---------- colour helpers ---------- */
  function parseColor(value) {
    if (!value) return null;
    const text = String(value).trim();
    let m = text.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i);
    if (m) {
      const a = m[4] == null ? 1 : (m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]));
      return { r: +m[1], g: +m[2], b: +m[3], a };
    }
    m = text.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/i);
    if (m) {
      const a = m[4] == null ? 1 : (m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]));
      return { r: m[1] * 255, g: m[2] * 255, b: m[3] * 255, a };
    }
    m = text.match(/^#([0-9a-f]{3,8})$/i);
    if (m) {
      let hex = m[1];
      if (hex.length <= 4) hex = hex.split("").map((c) => c + c).join("");
      const n = parseInt(hex.slice(0, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6), 16) / 255 : 1;
      return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a };
    }
    return null;
  }
  // Resolve any CSS colour (names, oklch, var()) through the browser.
  function resolveColor(value) {
    const direct = parseColor(value);
    if (direct) return direct;
    const probe = document.createElement("span");
    probe.style.color = value;
    probe.style.display = "none";
    document.documentElement.appendChild(probe);
    const out = parseColor(getComputedStyle(probe).color);
    probe.remove();
    return out;
  }
  const mix = (a, b, t) => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t, a: 1 });
  const css = (c, alpha = 1) => `rgba(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)},${alpha})`;
  const luminance = (c) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const hsl = (c) => {
    const r = c.r / 255, g = c.g / 255, b = c.b / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
    const s = max === min ? 0 : (l > 0.5 ? (max - min) / (2 - max - min) : (max - min) / (max + min));
    return { s, l };
  };
  const WHITE = { r: 255, g: 255, b: 255, a: 1 };
  const BLACK = { r: 0, g: 0, b: 0, a: 1 };

  function firstGradientColor(image) {
    if (!image || image === "none") return null;
    const m = image.match(/(rgba?\([^)]*\)|color\(srgb[^)]*\)|#[0-9a-f]{3,8})/i);
    return m ? parseColor(m[1]) : null;
  }

  function backgroundBehind(el) {
    for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
      const style = getComputedStyle(node);
      const color = parseColor(style.backgroundColor);
      if (color && color.a > 0.35) return color;
      const grad = firstGradientColor(style.backgroundImage);
      if (grad && grad.a > 0.35) return grad;
    }
    return WHITE;
  }

  function findAccent(slot) {
    const forced = getComputedStyle(slot).getPropertyValue("--ruxt-ctl-accent").trim();
    if (forced) { const c = resolveColor(forced); if (c) return c; }
    const scope = slot.closest("header, nav, [role=banner], .top, .topbar, .header") || slot.parentElement || document.body;
    let best = null, bestScore = 0;
    const consider = (color, weight) => {
      if (!color || color.a < 0.5) return;
      const { s, l } = hsl(color);
      if (l < 0.12 || l > 0.9) return;
      const score = s * weight * (1 - Math.abs(l - 0.5));
      if (score > bestScore) { bestScore = score; best = color; }
    };
    scope.querySelectorAll("button, a, [role=button], .main, .primary, .btn").forEach((node) => {
      if (slot.contains(node)) return;
      const style = getComputedStyle(node);
      consider(parseColor(style.backgroundColor), 1.2);
      consider(firstGradientColor(style.backgroundImage), 1.1);
      consider(parseColor(style.borderTopColor), 0.5);
    });
    if (best) return best;
    const root = getComputedStyle(document.documentElement);
    for (const name of ["--accent", "--primary", "--brand", "--main", "--blue", "--ink"]) {
      const value = root.getPropertyValue(name).trim();
      if (value) consider(resolveColor(value), 1);
    }
    if (best) return best;
    const link = document.querySelector("a[href]");
    if (link) consider(parseColor(getComputedStyle(link).color), 1);
    return best || { r: 76, g: 110, b: 245, a: 1 };
  }

  function applyTheme() {
    if (!slotEl) return;
    const bg = backgroundBehind(slotEl.parentElement || slotEl);
    const accent = findAccent(slotEl);
    const dark = luminance(bg) < 0.22;
    const vars = dark ? {
      top: mix(mix(bg, WHITE, 0.16), accent, 0.32),
      bottom: mix(mix(bg, WHITE, 0.05), accent, 0.2),
      lip: mix(bg, BLACK, 0.6),
      rim: mix(mix(bg, WHITE, 0.25), accent, 0.45),
      ink: mix(WHITE, accent, 0.12),
      gloss: 0.18
    } : {
      top: mix(WHITE, accent, 0.05),
      bottom: mix(WHITE, accent, 0.17),
      lip: mix(accent, BLACK, 0.18),
      rim: mix(WHITE, accent, 0.38),
      ink: mix(accent, BLACK, 0.38),
      gloss: 0.9
    };
    const s = slotEl.style;
    s.setProperty("--ruxt-accent", css(accent));
    s.setProperty("--ruxt-face-top", css(vars.top));
    s.setProperty("--ruxt-face-bottom", css(vars.bottom));
    s.setProperty("--ruxt-lip", css(vars.lip, dark ? 1 : 0.85));
    s.setProperty("--ruxt-rim", css(vars.rim));
    s.setProperty("--ruxt-ink", css(vars.ink));
    s.setProperty("--ruxt-gloss", `rgba(255,255,255,${vars.gloss})`);
    s.setProperty("--ruxt-glow", css(accent, dark ? 0.55 : 0.4));
    slotEl.dataset.ruxtTone = dark ? "dark" : "light";
  }
  let themeQueued = false;
  function queueTheme() {
    if (themeQueued) return;
    themeQueued = true;
    requestAnimationFrame(() => { themeQueued = false; applyTheme(); });
  }

  /* ---------- styles ---------- */
  // The buttons live in a shadow root so an agent's own button rules (even
  // `#app button`) cannot flatten them; CSS variables still inherit inward.
  function addStyles(root) {
    const style = document.createElement("style");
    style.id = "ruxt-agent-controls-style";
    style.textContent = `
:host{display:inline-flex;align-items:center;gap:var(--ruxt-ctl-gap,9px);flex:none;padding:2px 0 5px;perspective:400px}
.ruxt-ctl{--sz:var(--ruxt-ctl-size,38px);position:relative;isolation:isolate;width:var(--sz);height:var(--sz);display:inline-grid;place-items:center;padding:0;margin:0;
  border:1px solid var(--ruxt-rim);border-radius:var(--ruxt-ctl-radius,12px);color:var(--ruxt-ink);cursor:pointer;font:inherit;overflow:visible;
  background:linear-gradient(180deg,var(--ruxt-face-top),var(--ruxt-face-bottom));
  box-shadow:inset 0 1px 0 var(--ruxt-gloss),inset 0 -2px 0 rgba(0,0,0,.07),0 3px 0 var(--ruxt-lip),0 7px 14px -6px var(--ruxt-glow);
  transform:translateY(-1px);transition:transform .16s cubic-bezier(.3,1.6,.5,1),box-shadow .16s ease,color .2s ease,background .2s ease;-webkit-tap-highlight-color:transparent}
.ruxt-ctl::before{content:"";position:absolute;inset:1px 1px 52% 1px;border-radius:calc(var(--ruxt-ctl-radius,12px) - 2px) calc(var(--ruxt-ctl-radius,12px) - 2px) 40% 40%/calc(var(--ruxt-ctl-radius,12px) - 2px) calc(var(--ruxt-ctl-radius,12px) - 2px) 8px 8px;
  background:linear-gradient(180deg,var(--ruxt-gloss),rgba(255,255,255,0));opacity:.55;pointer-events:none;z-index:-1}
:host([data-ruxt-tone=dark]) .ruxt-ctl::before{opacity:.9}
.ruxt-ctl::after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;overflow:hidden;
  background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.55) 46%,transparent 62%) -140% 0/220% 100% no-repeat;opacity:0}
.ruxt-ctl:hover{transform:translateY(-3px) rotateX(8deg);box-shadow:inset 0 1px 0 var(--ruxt-gloss),inset 0 -2px 0 rgba(0,0,0,.07),0 5px 0 var(--ruxt-lip),0 12px 22px -6px var(--ruxt-glow)}
.ruxt-ctl:hover::after{opacity:1;animation:ruxt-shine .7s ease forwards}
.ruxt-ctl:active{transform:translateY(2px);transition-duration:.05s;box-shadow:inset 0 2px 4px rgba(0,0,0,.14),0 0 0 var(--ruxt-lip),0 2px 6px -3px var(--ruxt-glow)}
.ruxt-ctl:focus-visible{outline:2px solid var(--ruxt-accent);outline-offset:3px}
.ruxt-ico{display:block;filter:drop-shadow(0 1px 0 var(--ruxt-gloss));transition:transform .35s cubic-bezier(.3,1.6,.5,1)}
:host([data-ruxt-tone=dark]) .ruxt-ico{filter:drop-shadow(0 1px 0 rgba(0,0,0,.45))}
.ruxt-ctl-settings:hover .ruxt-ico{transform:rotate(90deg)}
.ruxt-ctl-close:hover .ruxt-ico{transform:rotate(90deg) scale(1.08)}
.ruxt-ctl-inbox:hover .ruxt-ico{animation:ruxt-bob .55s ease}
.ruxt-flap{transform-origin:12px 7px;transition:transform .3s ease}
.ruxt-ctl-inbox[aria-expanded=true] .ruxt-flap{transform:scaleY(-1)}
.ruxt-ctl[aria-expanded=true]{color:var(--ruxt-accent);transform:translateY(1px);box-shadow:inset 0 2px 5px rgba(0,0,0,.16),0 1px 0 var(--ruxt-lip),0 0 0 3px var(--ruxt-glow)}
.ruxt-ctl-close:hover{color:#fff;border-color:#c7353a;background:linear-gradient(180deg,#ff7a7e,#e5484d);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.55),inset 0 -2px 0 rgba(0,0,0,.1),0 5px 0 #a8262b,0 12px 22px -6px rgba(229,72,77,.55)}
.ruxt-ctl-close:active{box-shadow:inset 0 2px 4px rgba(0,0,0,.25),0 0 0 #a8262b}
.ruxt-ctl.is-saving{color:var(--ruxt-accent)}
.ruxt-ctl.is-saving .ruxt-ico{animation:ruxt-spin 1s linear infinite}
.ruxt-ctl:disabled{cursor:wait;opacity:.8}
.ruxt-ctl-badge{position:absolute;top:-8px;right:-8px;z-index:2;min-width:19px;height:19px;padding:0 5px;box-sizing:border-box;border-radius:999px;
  background:linear-gradient(180deg,#ff6b70,#e5484d);border:1.5px solid #fff;color:#fff;font:700 10px/16px system-ui,-apple-system,sans-serif;text-align:center;
  box-shadow:0 2px 0 #a8262b,0 4px 8px -2px rgba(229,72,77,.6);text-shadow:0 1px 0 rgba(0,0,0,.25)}
:host([data-ruxt-tone=dark]) .ruxt-ctl-badge{border-color:rgba(0,0,0,.6)}
.ruxt-ctl-badge.pop{animation:ruxt-pop .45s cubic-bezier(.3,1.8,.5,1)}
.ruxt-ctl-badge[hidden]{display:none}
@keyframes ruxt-shine{to{background-position:140% 0}}
@keyframes ruxt-bob{0%,100%{transform:translateY(0)}30%{transform:translateY(-3px) rotate(-6deg)}60%{transform:translateY(1px) rotate(4deg)}}
@keyframes ruxt-pop{0%{transform:scale(.4)}100%{transform:scale(1)}}
@keyframes ruxt-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.ruxt-ctl,.ruxt-ico,.ruxt-flap{transition:none!important;animation:none!important}.ruxt-ctl:hover::after{animation:none;opacity:0}}
`;
    root.appendChild(style);
  }

  /* ---------- buttons ---------- */
  function makeButton(action) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `ruxt-ctl ruxt-ctl-${action}`;
    button.setAttribute("part", `control control-${action}`);
    button.title = LABELS[action];
    button.setAttribute("aria-label", LABELS[action]);
    button.innerHTML = ICONS[action];
    button.addEventListener("click", () => host.postMessage({ type: "ruxt:control", action }, origin));
    buttons[action] = button;
    return button;
  }

  function optedOut() {
    const meta = document.querySelector('meta[name="ruxt-controls"]');
    return Boolean(meta && /^(off|floating|none)$/i.test(String(meta.content || "").trim()));
  }

  // No marked spot: put the controls at the right end of the agent's top bar,
  // so every agent gets them however it was made. Only a visible, full-width,
  // row-direction flex bar at the top of the page qualifies; anything else
  // keeps the dashboard's floating buttons.
  function autoSlot() {
    if (optedOut()) return null;
    const vw = window.innerWidth || document.documentElement.clientWidth;
    const selectors = "header, [role=banner], .top, .topbar, .top-bar, .app-header, .appbar, .header, .navbar, .toolbar, nav";
    for (const el of document.querySelectorAll(selectors)) {
      const rect = el.getBoundingClientRect();
      if (rect.top > 48 || rect.height < 28 || rect.height > 340 || rect.width < vw * 0.55) continue;
      const style = getComputedStyle(el);
      if (!/flex/.test(style.display) || style.flexDirection.startsWith("column") || style.visibility === "hidden") continue;
      const spot = document.createElement("div");
      spot.setAttribute("data-ruxt-controls", "auto");
      spot.style.marginLeft = "auto";
      spot.style.flex = "none";
      // Tall hero headers: pin the controls to the top-right corner.
      if (rect.height > 110) spot.style.alignSelf = "flex-start";
      // Headers that spread items apart (space-between) would shift when a
      // new item joins; group the spot with the last item instead.
      const last = el.lastElementChild;
      if (/space-(between|around|evenly)/.test(style.justifyContent) && last && el.children.length > 1) {
        const group = document.createElement("div");
        group.setAttribute("data-ruxt-controls-group", "");
        group.style.cssText = `display:flex;align-items:${rect.height > 110 ? "flex-start" : "center"};gap:10px;flex:none`;
        spot.style.marginLeft = "";
        spot.style.alignSelf = "";
        el.insertBefore(group, last);
        group.append(last, spot);
        return spot;
      }
      el.appendChild(spot);
      return spot;
    }
    return null;
  }

  function mount(allowAuto) {
    let slot = document.querySelector("[data-ruxt-controls]");
    if (slot && slot.getAttribute("data-ruxt-controls") === "off") return true;
    if (!slot && allowAuto) slot = autoSlot();
    if (!slot) return false;
    if (slot.dataset.ruxtMounted) return true;
    slot.dataset.ruxtMounted = "1";
    slotEl = slot;
    slot.classList.add("ruxt-controls");
    slot.setAttribute("role", "toolbar");
    slot.setAttribute("aria-label", "RuXt controls");
    const root = slot.shadowRoot || slot.attachShadow({ mode: "open" });
    root.replaceChildren();
    addStyles(root);
    const inbox = makeButton("inbox");
    inbox.setAttribute("aria-expanded", "false");
    badge = document.createElement("b");
    badge.className = "ruxt-ctl-badge";
    badge.setAttribute("part", "badge");
    badge.hidden = true;
    inbox.appendChild(badge);
    slot.replaceChildren();
    root.append(inbox, makeButton("settings"), makeButton("close"));
    applyTheme();
    // Re-read colours when the agent changes theme or finishes styling itself.
    const watch = new MutationObserver(queueTheme);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme", "data-mode"] });
    if (document.body) watch.observe(document.body, { attributes: true, attributeFilter: ["class", "style", "data-theme", "data-mode"] });
    window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", queueTheme);
    window.addEventListener("load", queueTheme);
    setTimeout(queueTheme, 400);
    host.postMessage({ type: "ruxt:controls-mounted" }, origin);
    return true;
  }

  window.addEventListener("message", (event) => {
    if (event.source !== host || event.origin !== origin) return;
    const data = event.data;
    if (!data || data.type !== "ruxt:controls-state" || !buttons.inbox) return;
    const unread = Number(data.unread || 0);
    const text = unread > 99 ? "99+" : String(unread);
    if (unread > 0 && (badge.hidden || badge.textContent !== text)) {
      badge.classList.remove("pop");
      void badge.offsetWidth;
      badge.classList.add("pop");
    }
    badge.hidden = unread <= 0;
    badge.textContent = text;
    buttons.inbox.setAttribute("aria-expanded", data.inboxOpen ? "true" : "false");
    buttons.close.classList.toggle("is-saving", Boolean(data.saving));
    Object.values(buttons).forEach((button) => { button.disabled = Boolean(data.saving); });
  });

  if (!mount(false)) {
    // Agents that build their header with JavaScript get their spot a moment
    // later. A marked spot always wins; automatic placement waits briefly so a
    // spot rendered by the agent's own script is not pre-empted.
    let allowAuto = false;
    let queued = false;
    const observer = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; if (mount(allowAuto)) observer.disconnect(); });
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    // Headers drawn late (canvas apps, slow scripts) get further tries.
    [700, 1500, 3000, 6000].forEach((ms) => setTimeout(() => {
      allowAuto = true;
      if (!slotEl && mount(true)) observer.disconnect();
    }, ms));
    setTimeout(() => observer.disconnect(), 15000);
  }

  /* ---------- AI Server and Model pickers in the agent's own rail ----------
   * Agent UIs that show <select data-ai-server> and <select data-ai-model>
   * (usually in the right rail's status card) get them from RuXt: only the AI
   * Servers that are available, "System default · …" first, the real models
   * of the chosen server, and a change is saved to the agent like Settings.
   */
  (function brainPickers() {
    let brain = null;
    try { brain = host.ruxtAgentBrain; } catch (_) { return; }
    if (!brain || typeof brain.read !== "function") return;
    let serverSelect = null;
    let modelSelect = null;
    let info = null;
    let busy = 0;
    let retries = 0;
    const last = new WeakMap();
    const changed = () => (serverSelect && last.get(serverSelect) !== serverSelect.innerHTML) || (modelSelect && last.get(modelSelect) !== modelSelect.innerHTML);
    // Something rewrote a picker while RuXt was filling it: fill again (a few times at most).
    const recheck = () => { if (!busy && changed() && retries < 6) { retries += 1; apply(); } };
    const remember = (select) => { if (select) last.set(select, select.innerHTML); };

    async function fillModels(server, model) {
      if (!modelSelect) return;
      busy += 1;
      try { await brain.fillModels(modelSelect, server, model); } catch (_) {}
      busy -= 1;
      remember(modelSelect);
      recheck();
    }
    async function apply() {
      if (!serverSelect) return;
      busy += 1;
      try {
        info = await brain.read();
        if (!info) return;
        const options = [new Option(info.systemLabel, ""), ...info.servers.map((item) => new Option(item.label, item.id))];
        if (info.server !== "auto" && !info.servers.some((item) => item.id === info.server)) options.push(new Option(`${info.savedLabel || info.server} — not available`, info.server));
        serverSelect.replaceChildren(...options);
        serverSelect.value = info.server === "auto" ? "" : info.server;
        serverSelect.title = "Choose which AI Server this agent uses. System default follows Settings → AI Servers.";
        const label = serverSelect.closest("label")?.firstChild;
        if (label?.nodeType === 3 && /ai\s*(helper|server)/i.test(label.textContent)) label.textContent = "AI Server";
        remember(serverSelect);
        const note = document.querySelector("[data-runtime-note]");
        if (note) note.textContent = `${info.servers.length} AI Server${info.servers.length === 1 ? "" : "s"} available`;
      } finally { busy -= 1; }
      await fillModels(info?.server || "auto", info?.model || "auto");
    }
    // The agent's own script may fill these pickers later; put RuXt's list back.
    const guard = new MutationObserver(() => recheck());
    function attach() {
      const server = document.querySelector("select[data-ai-server]");
      if (!server || server === serverSelect) return Boolean(serverSelect);
      serverSelect = server;
      modelSelect = document.querySelector("select[data-ai-model]");
      serverSelect.addEventListener("change", async () => {
        if (!info) return;
        const value = serverSelect.value || "auto";
        info.server = value; info.model = "auto";
        await brain.save(info.agentId, { server: value });
        fillModels(value, "");
      });
      modelSelect?.addEventListener("change", () => {
        if (!info || info.server === "auto") return;
        info.model = modelSelect.value || "auto";
        brain.save(info.agentId, { model: modelSelect.value });
      });
      [serverSelect, modelSelect].forEach((select) => { if (select) guard.observe(select, { childList: true }); });
      apply();
      return true;
    }
    if (!attach()) {
      const find = new MutationObserver(() => { if (attach()) find.disconnect(); });
      find.observe(document.documentElement, { childList: true, subtree: true });
      setTimeout(() => find.disconnect(), 20000);
    }
  })();
})();
