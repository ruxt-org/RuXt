"use strict";
// RuXt Control Center: the installed RuXt app, served by the helper. Overview, AI Servers (the same
// list and actions as RuXt Settings › AI Servers, read through the helper), Live Monitor, Doctor.
// The helper keeps the check history (/control/history), so the Live Monitor is full when the app opens.
// One layout with a Mac and a Windows skin (index.html sets html.os-mac / html.os-win).
// AI server logos: ai-logos.js, the same file RuXt Settings uses.

const TABS = [
  ["overview", "Overview", "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"],
  ["ai", "AI Servers", "m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4z"],
  ["monitor", "Live Monitor", "M2 13h5l3-8 4 14 3-8 2 2h3"],
  ["reconnect", "Doctor", "M4 10a8 8 0 1 1 1 7M4 4v6h6"]
];
// Same groups, names and order as Settings › AI Servers.
const GROUPS = [
  ["cli", "CLI", "CLI AI servers"],
  ["desktop", "Desktop", "Desktop AI servers"],
  ["local", "Local", "Local and private"],
  ["api", "API", "API services"]
];
const GRID_LIMIT = 14;
const $ = (selector) => document.querySelector(selector);
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const httpPage = /^https?:$/.test(location.protocol);
const MODES = ["standalone", "minimal-ui", "fullscreen", "window-controls-overlay"];
// RuXt for Mac shows this page in its own window. It starts the helper by itself, so it needs no steps by hand.
const macApp = navigator.userAgent.includes("RuXtMac");
// Every guide is on docs.ruxt.org. The AI servers page has one part for each group.
const GUIDES = "https://docs.ruxt.org/";
const guideFor = (group) => `${GUIDES}ai-servers.html${["cli", "desktop", "local", "api"].includes(group) ? `#${group}` : ""}`;
// Windows: RuXt opens this page in a window of its own. "store" is the Microsoft Store app; "1" is the website version, where
// the Control Center can still be installed, so it gets a place in the Start menu.
const ownWindow = new URLSearchParams(location.search).get("window") || "";
const inApp = () => macApp || ownWindow === "store" || ownWindow === "app" ? true : ownWindow ? false : navigator.standalone === true || MODES.some((mode) => matchMedia(`(display-mode: ${mode})`).matches);
const isWin = document.documentElement.classList.contains("os-win");
// RuXt.exe ("app": the Windows ZIP and Setup.exe) and the Microsoft Store app ("store") start RuXt themselves when opened,
// and bring their own Node.js and Python, so the hand steps for the browser version don't apply there.
const winApp = ownWindow === "app" || ownWindow === "store";
const REPAIR = "In Windows Settings › Apps › Installed apps › RuXt › Advanced options, press Repair. Your agents, chats and settings stay.";
const COMPUTER = isWin ? "this PC" : "this Mac";
const LOGOS = window.RuxtAiLogos || null;

let tab = "overview";
let status = null;          // /control/status (null = helper offline)
let ai = null;              // /control/ai
let checked = false;
let group = "cli";
let pick = "";
let keyOpen = "";
let working = "";
let monRange = 3600;
let mon = null;             // /control/history
let query = "";             // AI Servers search
let onlyConnected = true;   // AI Servers: only the ones set up on this computer
let dragId = "";            // line-up chip being dragged
const openKeys = {};        // <details> left open, kept across repaints
try { onlyConnected = localStorage.getItem("ruxt.onlyConnected") !== "0"; } catch (_) {}
let recoveryOS = null;
let lastRoot = "";
let history = [];
const showAll = {};
const painted = {};
try { lastRoot = localStorage.getItem("ruxt.lastRoot") || ""; } catch (_) {}

const dashboardUrl = () => status?.url || "";
const catalog = () => ai?.catalog || [];
const item = (id) => catalog().find((row) => row.id === id) || null;
const online = () => Boolean(status?.dashboard && ai?.online);
// A helper from before 0.2.11 keeps running after an update until it restarts (next login):
// it has no check history, line-up saving or Doctor details, so those wait until it restarts.
const modernHelper = () => Boolean(status && "helperSince" in status);
const lastMs = (key) => history[history.length - 1]?.[key];

function tell(text) { $("#feedback").textContent = text; }
function btn(label, action, value = "", cls = "", off = false, extra = "") {
  return `<button type="button" class="${cls}" data-action="${action}" data-value="${esc(value)}"${off ? " disabled" : ""}${extra}>${esc(label)}</button>`;
}
// Paint a region only when its markup changed, so polling doesn't flicker or steal focus.
function paint(selector, html) {
  if (painted[selector] === html) return;
  painted[selector] = html;
  $(selector).innerHTML = html;
}

// ---------- logos ----------
const initials = (name) => {
  const words = String(name || "?").replace(/\(.*?\)/g, "").split(/[\s.-]+/).filter(Boolean);
  return words.length > 1 ? words[0][0] + words[1][0] : (words[0] || "?").slice(0, 2);
};
// The AI server's logo on its own tile (RuXt's logo set), or its initials.
function mark(row, size, tile = true) {
  const id = typeof row === "string" ? row : row?.id;
  const name = typeof row === "string" ? (item(row)?.name || row) : row?.name;
  const logo = LOGOS?.logoOf(id);
  const radius = size < 30 ? (isWin ? 5 : 7) : size < 50 ? (isWin ? 6 : 10) : "";
  const style = `width:${size}px;height:${size}px;${radius !== "" ? `border-radius:${radius}px;` : ""}`;
  const cls = `mark${tile ? " is-tile" : ""}${logo && /^#f/i.test(logo.bg) ? " is-light" : ""}`;
  if (!logo) return `<span class="${cls}" style="${style}font-size:${Math.round(size * 0.36)}px" aria-hidden="true">${esc(initials(name))}</span>`;
  return `<span class="${cls}" style="${style}background:${logo.bg};color:${logo.fg}" aria-hidden="true">${LOGOS.svg(id, size, "logo")}</span>`;
}

// ---------- data ----------
async function getJson(url, timeout = 15000) {
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw Error(String(response.status));
  return response.json();
}
async function refreshStatus() {
  const started = performance.now();
  const was = checked ? Boolean(status) : null;
  try {
    if (!httpPage) throw Error();
    status = await getJson("/control/status", 8000);
    lastRoot = status.root || lastRoot;
    try { localStorage.setItem("ruxt.lastRoot", lastRoot); } catch (_) {}
  } catch (_) { status = null; }
  const helperMs = status ? Math.round(performance.now() - started) : null;
  let dashboardMs = null;
  if (status?.dashboard && dashboardUrl()) {
    const t = performance.now();
    try { await fetch(`${dashboardUrl()}api/version`, { mode: "no-cors", cache: "no-store", signal: AbortSignal.timeout(4000) }); dashboardMs = Math.round(performance.now() - t); } catch (_) {}
  }
  history.push({ t: Date.now(), dashboardMs, helperMs });
  history = history.filter((point) => Date.now() - point.t <= 3600000);
  checked = true;
  // Say so when the connection comes and goes, so the status line never goes stale.
  if (was === false && status) { tell("Reconnected to the RuXt helper."); refreshAi(true); }
  if (was === true && !status) tell("Lost the RuXt helper. See Doctor.");
  if (status && status.dashboard && !modernHelper()) finishHelperUpdate();
  if (status && (tab === "overview" || tab === "monitor")) await refreshHistory();
  render();
}
// After an in-place update the helper keeps running its old code (no AI list, no history). Restart
// RuXt once: the updated RuXt replaces an old helper by itself, and this app picks the new one up.
let renewing = false;
async function finishHelperUpdate() {
  if (renewing) return;
  try { if (sessionStorage.getItem("ruxt.helperRenew")) return; sessionStorage.setItem("ruxt.helperRenew", "1"); } catch (_) {}
  renewing = true;
  tell("Finishing the RuXt update: restarting RuXt so its helper updates too…");
  try { await fetch("/restart", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", body: "{}" }); } catch (_) { /* the old helper may go away mid-answer */ }
  for (let i = 0; i < 40; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    try {
      const fresh = await getJson("/control/status", 3000);
      if ("helperSince" in fresh) { status = fresh; renewing = false; tell("RuXt is updated and running."); refreshAi(true); render(true); return; }
    } catch (_) { /* the helper is restarting */ }
  }
  renewing = false;
  tell(`Restart ${COMPUTER} (or log out and back in) to finish the RuXt update.`);
}
async function refreshHistory() {
  if (!status || !modernHelper()) return;
  try { mon = await getJson(`/control/history?range=${tab === "monitor" ? monRange : 1800}`, 8000); } catch (_) {}
}
async function refreshAi(fresh = false) {
  if (!status) return;
  try { ai = await getJson(`/control/ai${fresh ? "?fresh=1" : ""}`, fresh ? 30000 : 12000); } catch (_) {}
  render();
}
async function post(path, body) {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", body: JSON.stringify(body || {}) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) throw Error(data.error || "That didn't work. Try again.");
  return data;
}

// ---------- shared pieces ----------
function counts(list = catalog()) {
  return {
    total: list.length,
    connected: list.filter((row) => row.status === "connected").length,
    onComputer: list.filter((row) => row.status === "available").length,
    unavailable: list.filter((row) => row.status === "unavailable").length
  };
}
const defaultId = () => ai?.defaultProvider || "";
function serverName(id) {
  const row = item(id);
  if (!row) return id || "First available";
  return row.group === "desktop" ? `${row.name} (Software)` : row.name;
}
// The order agents try AI servers in: the default, then RuXt's saved order (Settings › AI Servers).
function lineUp() {
  const ready = (row) => row && row.status === "connected" && row.enabled !== false && row.runner !== false && row.group !== "desktop";
  const ids = [defaultId(), ...(ai?.priority || []), ...catalog().map((row) => row.id)];
  const out = [];
  for (const id of ids) if (id && !out.includes(id) && ready(item(id))) out.push(id);
  return out;
}
const backups = () => lineUp().filter((id) => id !== defaultId()).slice(0, 2);
const jobRunning = (id) => ai?.jobs?.[id]?.status === "running";
function dur(ms) {
  const m = Math.max(0, Math.floor(ms / 60000));
  if (m < 1) return "under a minute";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h${m % 60 ? ` ${m % 60} min` : ""}`;
  return `${Math.floor(h / 24)} days ${h % 24} h`;
}
function ago(ms) {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  return s < 60 ? `${s} s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : new Date(ms).toLocaleString();
}
function runState() { return !checked ? "checking" : !status ? "offline" : status.dashboard ? "ready" : "stopped"; }

// ---------- frame: sidebar, status card, page bar ----------
function frame() {
  const connected = ai ? counts().connected : 0;
  paint("#tabs", TABS.map(([id, label, path]) => `<button type="button" data-tab="${id}" aria-pressed="${id === tab}" title="${label}"><span class="nav-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg></span><span class="lbl">${label}</span>${id === "ai" && connected ? `<span class="count" aria-label="${connected} connected">${connected}</span>` : ""}</button>`).join(""));
  const state = runState();
  const order = lineUp();
  const address = dashboardUrl().replace(/^https?:\/\//, "").replace(/\/$/, "");
  const ms = lastMs("dashboardMs");
  paint("#status-card", state === "checking" ? `<div class="state" title="Checking…"><i></i><span class="lbl">Checking…</span></div>`
    : state === "offline" ? `<div class="state is-offline" title="Helper offline"><i></i><span class="lbl">Helper offline</span></div><small>Doctor has the steps.</small>${btn("Open Doctor", "goto", "reconnect", "primary")}`
    : state === "stopped" ? `<div class="state is-stopped" title="RuXt is stopped"><i></i><span class="lbl">RuXt is stopped</span></div><small>Your work is safe on ${COMPUTER}.</small>${btn(working === "start" ? "Starting…" : "Start RuXt", "start", "", "primary", working === "start")}`
    : `<div class="state" title="RuXt is running"><i></i><span class="lbl">RuXt is running</span></div><small>${esc(address)}${ms != null ? ` · ${ms} ms` : ""}</small>
       ${ai && order.length ? `<div class="ready"><span class="stack-marks">${order.slice(0, 4).map((id) => mark(id, isWin ? 22 : 24)).join("")}</span>${order.length > 4 ? `<span class="more-n">+${order.length - 4}</span>` : ""}<span class="n">${order.length} ready</span></div>` : ""}
       ${btn("Open RuXt ↗", "open-ruxt", "", "primary")}`);
  paint("#side-foot", status?.version ? `${status.updateAvailable ? `<i class="upd" aria-hidden="true"></i>` : ""}<span>RuXt ${esc(status.version)}${status.updateAvailable ? ` · ${esc(status.latest)} is out` : ""}</span>${status.updateAvailable ? btn("Update", "update", "", "link") : ""}` : "");
  const off = !ai?.online || working === "check";
  const seg = GROUPS.map(([id, short]) => {
    const list = catalog().filter((row) => row.group === id);
    return `<button type="button" data-action="group" data-value="${id}" aria-pressed="${id === group && !query}">${short} <small>${list.filter((row) => row.status === "connected").length}/${list.length}</small></button>`;
  }).join("");
  const check = btn(working === "check" ? "Checking…" : isWin ? "⟳ Check again" : "Check again", "check", "", "", off);
  const tools = ai ? `<label class="search"><span aria-hidden="true">⌕</span><input id="ai-search" type="search" placeholder="Search ${catalog().length} AI servers" autocomplete="off" spellcheck="false" aria-label="Search AI servers"></label>
      <button type="button" class="chk" role="checkbox" aria-checked="${onlyConnected}" data-action="only"><i aria-hidden="true">${onlyConnected ? "✓" : ""}</i>Connected only</button>` : "";
  const bars = {
    overview: `<h1>Overview</h1><span class="sub">RuXt on ${COMPUTER}</span>${status?.dashboard ? `<span class="end">${btn("Copy address", "copy")}${btn("Open RuXt ↗", "open-ruxt", "", "primary")}</span>` : ""}`,
    ai: `<h1>AI Servers</h1><span class="sub">Same list as RuXt Settings</span><span class="end">${tools}${!isWin && ai ? `<span class="seg" role="group" aria-label="AI server groups">${seg}</span>` : ""}${check}</span>`,
    monitor: `<h1>Live Monitor</h1><span class="sub">Kept by the helper, so it's full when you open the app</span><span class="end groups">${RANGES.map(([n, label]) => btn(label, "range", n, "", monRange === n)).join("")}</span>`,
    reconnect: `<h1>Doctor</h1><span class="sub">Finds what's wrong and fixes it</span><span class="end">${btn("Check again", "refresh")}</span>`
  };
  const typing = document.activeElement?.id === "ai-search" ? document.activeElement : null;
  const caret = typing ? [typing.selectionStart, typing.selectionEnd] : null;
  paint("#page-bar", bars[tab]);
  const search = $("#ai-search");
  if (search && search !== typing) {
    search.value = query;
    // The bar was redrawn while typing: put the cursor back where it was.
    if (caret) { search.focus(); search.setSelectionRange(...caret); }
  }
  paint("#seg-row", isWin && tab === "ai" && ai ? `<div class="seg-row" role="group" aria-label="AI server groups">${seg}</div>` : "");
}

// ---------- Overview ----------
const ORB_TICK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7"/></svg>`;
const ORB_STOP = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7v10M15 7v10"/></svg>`;
// Each AI server that's on this computer but needs a step, with the one button that fixes it.
function needsAttention() {
  const list = [];
  for (const row of catalog()) {
    if (row.enabled === false) continue;
    const job = ai?.jobs?.[row.id];
    if (job?.status === "failed") { list.push([row, "The install didn't finish", "Try again", "install", row.id]); continue; }
    if (row.status !== "available") continue;
    if (row.group === "desktop") { if (row.twin && !row.poweredBy) list.push([row, `Needs ${row.twinName || "its CLI"} to run`, "Set up", "select", row.twin]); continue; }
    if (row.needsSignIn && row.canSignIn) list.push([row, `On ${COMPUTER}, not signed in`, "Sign in", "sign-in", row.id]);
    else if (row.group === "api") list.push([row, "Key saved but not answering", "Change key", "key-open", row.id]);
    else list.push([row, row.statusText || `On ${COMPUTER}, needs a step`, "See how", "select", row.id]);
  }
  return list;
}
function overview() {
  if (!status) return helperOffline();
  const up = status.dashboard;
  const def = item(defaultId());
  const c = counts();
  const order = lineUp();
  const attn = ai ? needsAttention() : [];
  const installed = inApp() || status.appInstalled;
  const good = up && def?.status === "connected";
  const hero = up
    ? `<div class="hero-big"><span class="orb">${ORB_TICK}</span><div class="grow"><h2>${good ? "Everything is working" : "RuXt is running"}</h2>
        <div class="facts"><span>RuXt at <b>${esc(dashboardUrl().replace(/^https?:\/\//, "").replace(/\/$/, ""))}</b></span>${status.upSince ? `<span>Running <b>${esc(dur(Date.now() - status.upSince))}</b></span>` : ""}${ai?.checkedAt ? `<span>AI checked <b>${esc(ago(ai.checkedAt))}</b></span>` : ""}</div>
        ${!good && ai ? `<p class="muted">${def ? `${esc(serverName(def.id))} isn't ready yet.` : "No AI server is ready yet."} Connect one in AI Servers.</p>` : ""}</div></div>`
    : `<div class="hero-big is-stopped"><span class="orb">${ORB_STOP}</span><div class="grow"><h2>RuXt is stopped</h2><div class="facts"><span>Start it here. Your work and settings are safe on ${COMPUTER}.</span></div></div>
        ${btn(working === "start" ? "Starting…" : "Start RuXt", "start", "", "primary", working === "start")}</div>`;
  const tileOf = (label, text, cls, action = "", value = "") => `<${action ? `button type="button" data-action="${action}" data-value="${value}"` : "div"} class="t"><i class="${cls}" aria-hidden="true"></i><span><b>${esc(label)}</b><small>${esc(text)}</small></span></${action ? "button" : "div"}>`;
  const ms = lastMs("dashboardMs");
  const tiles = `<div class="qt">
    ${tileOf("RuXt dashboard", up ? `Running${ms != null ? ` · ${ms} ms` : ""}` : "Stopped", up ? "" : "is-warn", up ? "" : "goto", "reconnect")}
    ${tileOf("Helper", modernHelper() ? `Running · up ${dur(Date.now() - status.helperSince)}` : "Running · restart it to finish the update", modernHelper() ? "" : "is-warn", modernHelper() ? "" : "goto", "reconnect")}
    ${tileOf("Control Center app", installed ? (inApp() ? "Installed · you're in it" : "Installed") : "Not installed · Install", installed ? "" : "is-warn", installed ? "" : "install-app")}
    ${tileOf("AI servers", !ai ? "Checking…" : `${c.connected} connected${attn.length ? ` · ${attn.length} to fix` : ""}`, !ai ? "is-wait" : attn.length || !c.connected ? "is-warn" : "", "goto", "ai")}</div>`;
  const rank = (id, i) => id === defaultId() ? `★ ${i + 1}` : String(i + 1);
  const role = (id, i) => id === defaultId() ? "Default" : i === 0 ? "Used first" : `Backup ${i}`;
  const lu = (id, i) => { const row = item(id); return `<button type="button" class="lu" data-action="select" data-value="${esc(id)}"><span class="rank">${rank(id, i)}</span>${mark(id, 44)}<b>${esc(serverName(id))}</b><small>${esc(role(id, i))}${row?.vendor && row.vendor !== row.name ? ` · ${esc(row.vendor)}` : ""}</small></button>`; };
  const lineup = `<section class="panel"><h2>Your AI line-up</h2><p class="muted">Agents use the first one that's ready, in this order.</p>
    ${!ai ? `<p class="muted">Reading your AI servers…</p>` : order.length ? `<div class="lineup">${order.slice(0, 3).map(lu).join(`<span class="arrow" aria-hidden="true">→</span>`)}</div>` : `<p class="muted">No AI server is connected yet.</p>`}
    <div class="actions">${btn(order.length > 1 ? "Change order" : "Connect AI servers", "goto", "ai")}${order.length > 3 ? `<span class="muted">+${order.length - 3} more after these</span>` : ""}</div></section>`;
  const attnRow = ([row, why, label, action, value]) => `<div class="attn">${mark(row, 34)}<div><b>${esc(serverName(row.id))}</b><small>${esc(why)}</small></div>${btn(label, action, value, "primary", (action !== "select" && (!online() || Boolean(working))))}</div>`;
  const attention = `<section class="panel"><h2>Needs attention${attn.length ? ` <span class="muted">· ${attn.length}</span>` : ""}</h2>
    ${!ai ? `<p class="muted">Checking…</p>` : attn.length ? attn.slice(0, 4).map(attnRow).join("") + (attn.length > 4 ? `<div class="actions">${btn(`${attn.length - 4} more in AI Servers →`, "goto", "ai", "link")}</div>` : "") : `<p class="all-good">${ORB_TICK}Nothing needs you right now.</p>`}</section>`;
  const live = `<section class="panel"><h2 class="split">Live <span class="muted">RuXt response, last 30 min</span></h2><canvas class="spark" data-src="dash" data-range="1800" aria-label="RuXt response time, last 30 minutes"></canvas></section>`;
  return `<div class="stack">${hero}${tiles}<div class="row2">${lineup}${attention}</div>${live}</div>`;
}

// ---------- AI Servers ----------
// The short line under each logo, and its light.
function tileState(row) {
  const order = lineUp();
  // Switched off in RuXt: RuXt then reports it as not connected, but it's still set up.
  if (row.enabled === false) return ["Off", "", ""];
  if (row.status === "connected") {
    if (row.id === defaultId()) return ["★ Default", "", "ok"];
    const at = order.indexOf(row.id);
    if (at > 0 && at <= 2) return [`Backup ${at}`, "", "ok"];
    return ["Connected", "", "ok"];
  }
  if (jobRunning(row.id)) return ["Installing…", "is-warn", "warn"];
  if (row.status === "available") {
    if (row.needsSignIn) return ["Sign in", "is-warn", "warn"];
    if (row.group === "api") return ["Add key", "is-warn", "warn"];
    if (row.group === "desktop" && row.twin && !row.poweredBy) return ["Set up its CLI", "is-warn", "warn"];
    return ["Needs a step", "is-warn", "warn"];
  }
  if (row.group === "api") return ["Add key", "", ""];
  return [row.canInstall ? "Install" : row.listedOnly ? "Listed" : "Get", "", ""];
}
function tile(row) {
  const [sub, subCls, light] = tileState(row);
  const cls = `app${row.status === "unavailable" ? " is-far" : ""}${row.enabled === false ? " is-off" : ""}`;
  return `<button type="button" class="${cls}" data-action="select" data-value="${esc(row.id)}" aria-current="${row.id === pick}" aria-label="${esc(row.name)}: ${esc(row.statusText || sub)}">
    ${mark(row, isWin ? 56 : 58)}${light ? `<span class="light is-${light}" aria-hidden="true"></span>` : ""}
    <span class="name">${esc(row.name)}</span><span class="sub ${subCls}">${esc(sub)}</span></button>`;
}
function sortRows(rows) {
  const order = lineUp();
  const rank = (row) => row.status === "connected" ? (order.includes(row.id) ? order.indexOf(row.id) : 50) : row.status === "available" || row.enabled === false ? 100 : 200;
  return [...rows].sort((a, b) => rank(a) - rank(b));
}
// Set up on this computer: connected, needs one step, or switched off.
const setUp = (row) => row.status === "connected" || row.status === "available" || row.enabled === false || jobRunning(row.id);
function lineupBar() {
  const order = lineUp();
  if (!order.length) return `<div class="order"><span class="order-label">LINE-UP</span><span class="muted">Connect an AI server and it appears here. Agents use the first one that's ready.</span></div>`;
  const old = !modernHelper();
  const off = !online() || Boolean(working) || old;
  const nth = (i) => `${i + 1}${["st", "nd", "rd"][i] || "th"}`;
  const chips = order.slice(0, 6).map((id, i) => `<button type="button" class="chip" draggable="${!off}" data-chip="${esc(id)}" data-action="select" data-value="${esc(id)}" aria-label="${esc(serverName(id))}, ${id === defaultId() ? "default" : `number ${i + 1}`}.${off ? "" : " Alt and arrow keys move it."}">${!off ? `<span class="grip" aria-hidden="true">⋮⋮</span>` : ""}${mark(id, 22)}<span><span class="n">${id === defaultId() ? "★ DEFAULT" : nth(i)}</span>${esc(serverName(id))}</span></button>`).join(`<span class="arrow" aria-hidden="true">→</span>`);
  const hint = old ? "restart the helper to change" : off ? "start RuXt to change" : "drag to reorder";
  const end = order.length < 2 ? "Connect another AI server for a backup." : old ? btn("Change order in RuXt ↗", "open-ruxt", "", "link") : off ? "" : "Saved to RuXt as you drop.";
  return `<div class="order" id="order"><span class="order-label">LINE-UP<small>${hint}</small></span>${chips}${order.length > 6 ? `<span class="muted">+${order.length - 6}</span>` : ""}
    <span class="end muted">${end}</span></div>`;
}
function aiView() {
  if (!status) return helperOffline();
  if (!ai) return `<section class="panel">Reading your AI servers from RuXt…</section>`;
  const all = catalog();
  if (!GROUPS.some(([id]) => id === group)) group = "cli";
  const label = GROUPS.find(([id]) => id === group)[2];
  const q = query.trim().toLowerCase();
  const base = q ? all.filter((row) => [row.name, row.vendor, row.id].some((v) => String(v || "").toLowerCase().includes(q))) : all.filter((row) => row.group === group);
  // A search looks through every AI server; "Connected only" applies to browsing a group.
  const filtered = onlyConnected && !q ? base.filter(setUp) : base;
  const rows = sortRows(filtered.length || q ? filtered : base);
  if (!rows.some((row) => row.id === pick) && !item(pick)) pick = rows[0]?.id || "";
  const showAllRows = showAll[group] || q || rows.length <= GRID_LIMIT + 1;
  const shown = showAllRows ? rows : rows.slice(0, GRID_LIMIT);
  const hidden = rows.length - shown.length;
  const note = !ai.online
    ? `<div class="offline-note"><span>RuXt is stopped. This is the last list it gave${ai.checkedAt ? ` (${esc(ago(ai.checkedAt))})` : ""}. Start RuXt to make changes.</span>${btn(working === "start" ? "Starting…" : "Start RuXt", "start", "", "primary", working === "start")}</div>` : "";
  const grid = rows.length
    ? `<div class="grid">${shown.map(tile).join("")}${hidden > 0 ? `<button type="button" class="app" data-action="show-all" data-value="${group}"><span class="more" aria-hidden="true">+</span><span class="name">${hidden} more</span><span class="sub">Show all</span></button>` : ""}</div>`
    : `<section class="panel muted">No AI server matches “${esc(query)}”.</section>`;
  const count = q
    ? `<p class="muted">${rows.length} match${rows.length === 1 ? "" : "es"} for “${esc(query)}” in all groups.</p>`
    : onlyConnected && filtered.length && filtered.length < base.length
      ? `<p class="muted">Showing ${filtered.length} of ${base.length} ${esc(label)}: the ones set up on ${COMPUTER}. ${btn("Show all", "only", "", "link")}</p>`
      : onlyConnected && !filtered.length ? `<p class="muted">None of the ${base.length} ${esc(label)} is set up on ${COMPUTER} yet, so all are shown.</p>` : "";
  const legend = `<div class="legend"><span><i style="background:var(--ok-dot)"></i>Connected</span><span><i style="background:var(--warn-dot)"></i>On ${COMPUTER}, needs a step</span><span>Faded: not on ${COMPUTER}</span></div>`;
  let extra = "";
  if (!q && group === "cli") {
    const apps = sortRows(all.filter((row) => row.group === "desktop" && row.installed)).slice(0, 4);
    const list = all.filter((row) => row.group === "desktop");
    if (apps.length) extra = `<div class="desk-head"><b>Desktop AI servers on ${COMPUTER}</b><span class="muted">${counts(list).connected} of ${list.length} connected · run through their CLI</span><span class="end">${btn("See all →", "group", "desktop", "link")}</span></div>
      <div class="desk">${apps.map((row) => { const [sub] = tileState(row); return `<button type="button" class="desk-card" data-action="select" data-value="${esc(row.id)}">${mark(row, 36)}<span><b>${esc(row.name)} <small>(Software)</small></b><span class="st ${row.status === "connected" ? "ok" : "warn"}">${isWin ? (row.status === "connected" ? "✓ " : "! ") : "● "}${esc(row.status === "connected" ? "Connected" : sub)}</span></span></button>`; }).join("")}</div>`;
  }
  if (!q && group === "local" && !counts(all.filter((row) => row.group === "local")).connected) {
    extra = `<section class="panel empty-card">${mark("ollama", 44)}<div class="grow"><b>Local and private · nothing connected yet</b><p class="muted">Run AI on ${COMPUTER} with no cloud. Install Ollama or LM Studio, start it, then press Check again.</p></div>
      <a class="control" href="https://ollama.com/download" target="_blank" rel="noopener">Get Ollama ↗</a><a class="control" href="https://lmstudio.ai/" target="_blank" rel="noopener">Get LM Studio ↗</a></section>`;
  }
  if (!q && group === "api" && !counts(all.filter((row) => row.group === "api")).connected) {
    extra = `<section class="panel empty-card"><div class="grow"><b>No API service connected yet</b><p class="muted">Pick a service above, then Add key. Keys stay in ${esc(ai.keyStore || "this computer's keychain")}, not in RuXt's files.</p></div></section>`;
  }
  return `<div class="ai-layout"><section class="ai-main">${note}${lineupBar()}${count}${grid}${legend}${extra}</section><aside class="ai-detail">${detail(item(pick))}</aside></div>`;
}
function detail(row) {
  if (!row) return `<p class="muted">Choose an AI server to see it here.</p>`;
  const yes = (text) => `<b class="ok">${esc(text)}</b>`;
  const no = (text) => `<b class="warn">${esc(text)}</b>`;
  const off = !online() || Boolean(working);
  const kv = [];
  kv.push(["Status", row.enabled === false ? `<b class="wait">Switched off</b>` : row.status === "connected" ? yes("Connected") : row.status === "available" ? no(`On ${COMPUTER}, not connected`) : `<b class="wait">Not available</b>`]);
  if (row.group === "cli" && row.setup) {
    kv.push(["Installed", row.setup.cliInstalled ? "<b>Yes</b>" : no("No")]);
    kv.push(["Signed in", row.setup.signedIn === true ? "<b>Yes</b>" : row.setup.signedIn === false ? no("Not yet") : `<b class="wait">Can't tell</b>`]);
  }
  if (row.group === "desktop") kv.push(["App", row.installed ? `<b>On ${COMPUTER}</b>` : no("Not installed")]);
  if (row.group === "desktop" && row.twin) kv.push(["Runs through", `<b>${esc(row.twinName || row.twin)}</b>`]);
  if (row.group === "api") kv.push(["API key", row.hasKey ? "<b>Saved</b>" : no("Not added")]);
  const at = lineUp().indexOf(row.id);
  if (at === 0) kv.push(["Role", yes("★ Default")]);
  else if (at > 0) kv.push(["Role", `<b>Backup ${at}</b>`]);
  if (row.status === "connected" || row.enabled === false) kv.push(["Agents can use it", `<button type="button" class="toggle" role="switch" aria-checked="${row.enabled !== false}" aria-label="Agents can use ${esc(row.name)}" data-action="enable" data-value="${esc(row.id)}"${off ? " disabled" : ""}></button>`]);
  const job = ai?.jobs?.[row.id];
  let buttons = "";
  if (row.group === "cli" && row.status === "unavailable" && row.canInstall) buttons += btn(jobRunning(row.id) ? "Installing…" : "Install for me", "install", row.id, "primary", off || jobRunning(row.id));
  if (jobRunning(row.id)) buttons += btn("Stop install", "cancel", row.id, "", !online());
  if (row.group === "cli" && row.needsSignIn && row.canSignIn) buttons += btn("Sign in", "sign-in", row.id, "primary", off);
  if (row.group === "desktop" && row.twin && !row.poweredBy) buttons += btn(`Set up ${row.twinName || "its CLI"}`, "select", row.twin, "primary");
  if (row.group === "api" && keyOpen !== row.id) buttons += btn(row.hasKey ? "Change key" : "Add key", "key-open", row.id, row.hasKey ? "" : "primary", off);
  if (row.status === "connected" && defaultId() !== row.id && row.group !== "desktop") buttons += btn("Make default", "default", row.id, "", off);
  if (row.group === "cli" && row.status === "connected" && row.canSignIn) buttons += btn("Sign in again", "sign-in", row.id, "", off);
  if (row.group === "desktop" && row.installed) buttons += btn(row.opensFolders ? "Open folder" : "Open app", "open", row.id, "", off);
  if (row.site && (row.group === "api" || row.status === "unavailable")) buttons += `<a class="control" href="${esc(row.site)}" target="_blank" rel="noopener">${row.group === "api" ? "Get a key" : "Get it"} ↗</a>`;
  buttons += `<a class="control" href="${guideFor(row.group)}" target="_blank" rel="noopener">Open guide ↗</a>`;
  const keyForm = row.group === "api" && keyOpen === row.id
    ? `<form class="keyform" data-key-form="${esc(row.id)}"><label>API key<input type="password" id="key-input" autocomplete="off" spellcheck="false" placeholder="${row.hasKey ? "Paste a new key to replace it" : "Paste your API key"}"></label>
       <span class="hint">Saved in ${esc(ai?.keyStore || "this computer's keychain")}, not in RuXt's files. Never shown again.</span>
       <div class="actions">${btn("Save key", "key-save", row.id, "primary", off)}${row.hasKey ? btn("Remove key", "key-remove", row.id, "", off) : ""}${btn("Close", "key-close", row.id, "link")}</div></form>` : "";
  const log = job?.log?.length ? `<pre class="log" aria-label="Install progress">${esc(job.log.slice(-8).join("\n"))}</pre>` : "";
  const after = row.group === "cli" && row.status !== "connected" ? " Install and sign-in open in their own window. This updates by itself." : "";
  const up = upPercent(row.id);
  return `<div class="who">${mark(row, 72)}<b>${esc(serverName(row.id))}</b><span class="muted">${esc([row.vendor !== row.name ? row.vendor : "", row.group === "cli" ? "CLI" : ""].filter(Boolean).join(" · "))}</span></div>
    <div class="kv">${kv.map(([k, v]) => `<div><span>${esc(k)}</span>${v}</div>`).join("")}${up != null ? `<div><span>Ready, last hour</span><b>${up}%</b></div>` : ""}</div>
    <p class="muted">${esc(row.statusText || "")}${after}</p>
    ${job?.status === "failed" ? `<p class="bad">${esc(job.error || "The install didn't finish.")}</p>` : ""}${log}${keyForm}
    <div class="buttons">${buttons}</div>`;
}

// ---------- Live Monitor ----------
const RANGES = [[300, "5 min"], [3600, "1 hour"], [86400, "24 hours"]];
const rangeName = (secs) => secs >= 86400 ? "24 hours" : secs >= 3600 ? `${secs / 3600} hour${secs > 3600 ? "s" : ""}` : `${secs / 60} min`;
function dashPoints(range) {
  const now = mon?.now || Date.now();
  return (mon?.dashboard || []).filter((p) => p[0] >= now - range * 1000);
}
function aiSeries(id, range) {
  const now = mon?.now || Date.now();
  return (mon?.ai?.[id] || []).filter((p) => p[0] >= now - range * 1000);
}
function upPercent(id, range = 3600) {
  const s = aiSeries(id, range);
  return s.length ? Math.round(1000 * s.filter((p) => p[1]).length / s.length) / 10 : null;
}
function stats(range) {
  const pts = dashPoints(range);
  const good = pts.filter((p) => p[1] != null).map((p) => p[1]);
  if (!pts.length) return null;
  return { up: Math.round(1000 * good.length / pts.length) / 10, avg: good.length ? Math.round(good.reduce((a, b) => a + b, 0) / good.length) : null, max: good.length ? Math.max(...good) : null, failed: pts.length - good.length };
}
function strip(id, range) {
  const s = aiSeries(id, range);
  const now = mon?.now || Date.now();
  const n = 40;
  const size = range * 1000 / n;
  const cells = [];
  for (let i = 0; i < n; i += 1) {
    const from = now - range * 1000 + i * size;
    const inside = s.filter((p) => p[0] >= from && p[0] < from + size);
    cells.push(!inside.length ? "n" : inside.every((p) => p[1]) ? "ok" : inside.some((p) => p[1]) ? "w" : "d");
  }
  const up = upPercent(id, range);
  return `<div class="strip">${mark(id, 22)}<span class="nm">${esc(serverName(id))}</span><span class="bar" aria-label="${esc(serverName(id))}: ready ${up ?? "?"}% of the time">${cells.map((c) => `<span class="${c}"></span>`).join("")}</span><span class="pc">${up != null ? `${up}%` : "–"}</span></div>`;
}
function when(t) {
  const d = new Date(t);
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return new Date().toDateString() === d.toDateString() ? time : `${d.toLocaleDateString([], { month: "short", day: "numeric" })} ${time}`;
}
function monitor() {
  if (!status) return helperOffline();
  if (!modernHelper()) return `<section class="panel"><h2>History starts after the helper restarts</h2><p class="muted">RuXt was updated, but its helper still runs the version from before. Restart ${COMPUTER}, or log out and back in, and the helper starts keeping RuXt's checks for this page. Nothing is lost.</p></section>`;
  const range = monRange;
  const st = stats(range);
  const ms = lastMs("dashboardMs");
  const ids = [...new Set([...lineUp(), ...Object.keys(mon?.ai || {}).filter((id) => item(id))])].slice(0, 8);
  const graph = `<section class="panel"><div class="split"><b>RuXt dashboard</b><b>${status.dashboard ? (ms != null ? `${ms} ms` : "Running") : "Stopped"}</b></div>
    <canvas class="big" data-src="dash" data-range="${range}" aria-label="RuXt response time, last ${rangeName(range)}"></canvas><div class="axis"><span>${rangeName(range)} ago</span><span>Now</span></div>
    <p class="muted">Red marks are checks where RuXt didn't answer. Gaps are times the helper wasn't running.</p></section>`;
  const glance = `<section class="panel glance"><h2>Last ${rangeName(range)}</h2>${!st ? `<p class="muted">Collecting the first readings…</p>` : `
    <div class="num"><b>${st.up}%</b><span>RuXt answering</span></div><div class="num"><b>${st.avg ?? "–"}<small> ms</small></b><span>Average response</span></div>
    <div class="num"><b>${st.max ?? "–"}<small> ms</small></b><span>Slowest</span></div><div class="num"><b>${st.failed}</b><span>Missed checks</span></div>`}</section>`;
  const strips = `<section class="panel"><h2>AI servers · last ${rangeName(range)}</h2>${!ids.length ? `<p class="muted">No AI server is connected yet.</p>` : !mon || !Object.keys(mon.ai || {}).length ? `<p class="muted">Collecting the first readings… AI servers are checked once a minute.</p>` : ids.map((id) => strip(id, range)).join("")}
    <div class="legend"><span><i style="background:var(--ok-dot)"></i>Ready</span><span><i style="background:var(--warn-dot)"></i>Partly</span><span><i style="background:#e0605a"></i>Not ready</span><span><i style="background:#d9dae3"></i>No checks</span></div></section>`;
  const events = (mon?.events || []).slice().reverse().slice(0, 12);
  const happened = `<section class="panel"><h2>What happened</h2>${events.length ? events.map((e) => `<div class="ev"><time>${esc(when(e.t))}</time><i class="is-${esc(e.kind)}" aria-hidden="true"></i><span>${esc(e.text)}</span></div>`).join("") : `<p class="muted">Nothing yet.</p>`}</section>`;
  return `<div class="stack"><div class="mon wide">${graph}${glance}</div><div class="mon">${strips}${happened}</div></div>`;
}
function draw() {
  for (const canvas of document.querySelectorAll("canvas[data-src]")) {
    const range = Number(canvas.dataset.range) * 1000;
    const now = mon?.now || Date.now();
    const points = dashPoints(range / 1000);
    const w = canvas.clientWidth; const h = canvas.clientHeight; const dpr = window.devicePixelRatio || 1;
    if (!w || !h) continue;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const ctx = canvas.getContext("2d"); ctx.scale(dpr, dpr);
    const vals = points.map((p) => p[1] || 0);
    const max = Math.max(10, ...vals) * 1.15;
    const big = canvas.classList.contains("big");
    if (!points.length) { ctx.fillStyle = "#aab0c8"; ctx.font = "12px system-ui"; ctx.fillText("Collecting the first readings…", 10, h / 2 + 4); continue; }
    if (big) { ctx.fillStyle = "#aab0c8"; ctx.font = "11px system-ui"; ctx.fillText(`${Math.round(max)} ms`, 6, 13); }
    const gap = Math.max(16000, 3 * range / 300);
    const xy = (p) => [w * (1 - (now - p[0]) / range), h - 6 - (h - (big ? 24 : 12)) * (p[1] || 0) / max];
    let run = [];
    const flush = () => {
      if (run.length > 1) {
        ctx.beginPath(); run.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.strokeStyle = "#6fd39b"; ctx.lineWidth = 2; ctx.stroke();
        ctx.lineTo(run[run.length - 1][0], h); ctx.lineTo(run[0][0], h); ctx.closePath(); ctx.fillStyle = "#6fd39b22"; ctx.fill();
      } else if (run.length === 1) { ctx.fillStyle = "#6fd39b"; ctx.fillRect(run[0][0] - 1, run[0][1] - 1, 3, 3); }
      run = [];
    };
    let last = null;
    for (const p of points) {
      if (p[1] == null) { flush(); const [x] = xy(p); ctx.fillStyle = "#ff6b6b"; ctx.fillRect(x - 1, h - 5, Math.max(3, w * 5000 / range), 4); last = null; continue; }
      if (last && p[0] - last[0] > gap) flush();
      run.push(xy(p)); last = p;
    }
    flush();
  }
}

// ---------- Doctor (was Reconnect) ----------
function recoveryGuide(wrap = true) {
  if (macApp) return wrap ? "" : `<p class="muted">Quit RuXt (⌘Q) and open it again from Applications. Your work and settings stay.</p>`;
  if (winApp) {
    const text = `<p class="muted">Close this window and open RuXt again from the Start menu: it starts RuXt by itself. Your work and settings stay.</p>
      <p class="muted">${ownWindow === "store" ? `Still not working? ${REPAIR}` : "Still not working? Restart the PC and open RuXt again, or run Install RuXt again: your agents and chats are kept."}</p>`;
    return wrap ? `<section class="panel details"><h2>Start RuXt again</h2>${text}</section>` : text;
  }
  const win = recoveryOS ? recoveryOS === "windows" : isWin || status?.platform === "win32";
  const command = win ? "py -3 \"$env:USERPROFILE\\RuXt\\workspace\\helper\\ruxt_helper.py\"" : "\"$HOME/RuXt/.venv/bin/python\" -u \"$HOME/RuXt/workspace/helper/ruxt_helper.py\"";
  const root = status?.root || lastRoot;
  const body = `${root ? `<div class="detected-path"><span>${status?.root ? "RuXt folder" : "Last RuXt folder seen"}</span><code>${esc(root)}</code><div class="actions">${btn("Open RuXt folder", "folder")}${btn("Copy folder path", "folder-path")}</div></div>` : ""}
    <div class="groups" role="group" aria-label="Operating system">${["macOS", "Windows"].map((name, i) => `<button type="button" data-action="os" data-value="${i ? "windows" : "mac"}" aria-pressed="${Boolean(i) === win}">${name}</button>`).join("")}</div>
    <ol><li>${root ? "Use <strong>Open RuXt folder</strong> above." : "Find your RuXt folder (it has <code>scripts</code> and <code>server.js</code>)."}</li>
      <li>${win ? "In File Explorer, open that folder, type <code>powershell</code> in the address bar and press Enter." : "In Finder, right-click that folder and choose <strong>Services › New Terminal at Folder</strong>."}</li>
      <li>Paste this command and press Enter.</li></ol>
    <div class="code"><code id="command">${esc(command)}</code></div>
    <div class="actions">${btn("Copy command", "command", "", "primary")}${httpPage ? btn("Check again", "refresh") : `<a class="control" href="http://127.0.0.1:54321/" target="_blank" rel="noopener">Open Control Center ↗</a>`}<a class="control" href="${GUIDES}restart-local-ruxt/" target="_blank" rel="noopener">Guide ↗</a></div>
    <p class="muted">When it says it's ready, you can close the window. ${httpPage ? "This app checks the connection by itself." : "Then open the Control Center to see live status."}</p>
    <p class="muted">If the computer can't find <code>node</code>, install <a href="https://nodejs.org/" target="_blank" rel="noopener">Node.js LTS</a>, then open the terminal in the folder again. The first start needs an internet connection.</p>`;
  return wrap ? `<section class="panel details"><h2>Start the helper by hand</h2>${body}</section>` : body;
}
function doctorChecks() {
  const up = status.dashboard;
  const port = status.port || "";
  const def = item(defaultId());
  const list = [];
  if (!modernHelper()) list.push(["warn", "Helper", "Running the version from before the update", "helper"]);
  else list.push(["ok", "Helper", `Running · up ${dur(Date.now() - status.helperSince)}`]);
  list.push(up ? ["ok", "RuXt dashboard", `Running on 127.0.0.1:${port}${status.upSince ? ` · up ${dur(Date.now() - status.upSince)}` : ""}`]
    : ["bad", "RuXt dashboard", `Not answering on 127.0.0.1:${port}`, "start"]);
  // An older helper doesn't report the port or Node.js: skip those checks rather than guess.
  if (status.portOwner) list.push(status.portOwner === "other" ? ["bad", `Port ${port}`, "Another program is using it, so RuXt can't start there.", "port"]
    : ["ok", `Port ${port}`, up ? "RuXt is using it" : "Free for RuXt"]);
  if ("node" in status) list.push(status.node ? ["ok", "Node.js", `${status.node} · found`] : ["bad", "Node.js", "Not found. RuXt needs it to run.", "node"]);
  list.push(status.pack !== false ? ["ok", "RuXt folder", status.root || "Found"] : ["bad", "RuXt folder", `Files are missing in ${status.root || "the RuXt folder"}.`, "pack"]);
  if (!up) list.push(["wait", `Default AI${def ? ` · ${serverName(def.id)}` : ""}`, "Checked once RuXt is running"]);
  else if (!ai) list.push(["wait", "Default AI", "Checking…"]);
  else if (!def) list.push(["warn", "Default AI", "None ready yet", "ai"]);
  else list.push(def.status === "connected" ? ["ok", `Default AI · ${serverName(def.id)}`, "Connected"] : ["warn", `Default AI · ${serverName(def.id)}`, def.statusText || "Not connected", "ai"]);
  return list;
}
function fixCard(problems) {
  const busy = Boolean(working);
  if (!problems.length) {
    return `<div class="fix is-good"><b class="fix-title">Nothing to fix</b><p class="muted">RuXt, the helper and your default AI are all working.</p>
      <p class="muted">Something still feels stuck? Restarting RuXt is safe: your agents, chats and settings stay as they are.</p>
      <div class="actions">${btn(working === "start" ? "Restarting…" : "Restart RuXt", "restart", "", "", busy)}<a class="control" href="https://docs.ruxt.org/restart-local-ruxt/" target="_blank" rel="noopener">Guide ↗</a></div></div>`;
  }
  const first = problems[0][3];
  const map = {
    start: ["RuXt stopped. Starting it again is safe: your agents, chats and settings stay as they are.", btn(working === "start" ? "Starting…" : "Fix it: start RuXt", "start", "", "primary big", busy)],
    port: [`Another program is using port ${status.port}. Quit it, or restart ${COMPUTER}, then press Check again.`, btn("Check again", "refresh", "", "primary big")],
    node: ownWindow === "store" ? [`A part of RuXt is missing. ${REPAIR}`, btn("Check again", "refresh", "", "primary big")]
      : ["Node.js isn't on this computer. Install the LTS version, then press Check again.", `<a class="control primary big" href="https://nodejs.org/" target="_blank" rel="noopener">Get Node.js LTS ↗</a>`],
    pack: ownWindow === "store" ? [`Some RuXt files are missing. ${REPAIR}`, btn("Check again", "refresh", "", "primary big")]
      : ["Some RuXt files are missing. Download RuXt again from ruxt.org and run its setup: your agents and settings are kept.", `<a class="control primary big" href="https://ruxt.org/" target="_blank" rel="noopener">Get RuXt ↗</a>`],
    ai: ["Your default AI server isn't ready. Open it in AI Servers to sign in, add its key or pick another one.", item(defaultId()) ? btn("Fix it: open AI Servers", "select", defaultId(), "primary big") : btn("Fix it: open AI Servers", "goto", "ai", "primary big")],
    helper: [`RuXt was updated, but its helper still runs the version from before, until it restarts. Restart ${COMPUTER}, or log out and back in, to finish the update. Nothing is lost.`, btn("Check again", "refresh", "", "primary big")]
  };
  const [text, button] = map[first] || map.start;
  return `<div class="fix"><b class="fix-title">${problems.length} problem${problems.length > 1 ? "s" : ""} found</b><p class="muted">${esc(text)}</p>${button}
    <p class="muted">Didn't work? Restart RuXt fully, or follow the guide.</p><div class="actions">${btn("Restart RuXt", "restart", "", "", busy)}<a class="control" href="https://docs.ruxt.org/restart-local-ruxt/" target="_blank" rel="noopener">Guide ↗</a></div></div>`;
}
function reconnect() {
  if (!status) return helperOffline();
  const checks = doctorChecks();
  const problems = checks.filter((c) => c[0] === "bad" || c[0] === "warn");
  const icon = { ok: "✓", bad: "!", warn: "!", wait: "–" };
  const rows = checks.map(([kind, name, text]) => `<div class="dc"><span class="ic is-${kind}" aria-hidden="true">${icon[kind]}</span><div><b>${esc(name)}</b><small>${esc(text)}</small></div></div>`).join("");
  const win = recoveryOS ? recoveryOS === "windows" : isWin || status?.platform === "win32";
  return `<div class="stack"><div class="doc"><section class="panel"><h2>Checks</h2>${rows}</section>${fixCard(problems)}</div>
    <details class="disclosure" data-open-key="hand"${openKeys.hand ? " open" : ""}><summary>Do it by hand<span>${macApp ? "Quit and open RuXt again" : winApp ? "Close and open RuXt again" : `${win ? "Windows" : "macOS"} steps · Open RuXt folder · copy the start command`}</span></summary><div class="details">${recoveryGuide(false)}</div></details>
    <a class="disclosure" href="${GUIDES}control-center.html#recover-a-stopped-workspace" target="_blank" rel="noopener">Control Center guide ↗<span>docs.ruxt.org</span></a></div>`;
}
function helperOffline() {
  if (!checked && httpPage) return `<section class="panel">Checking the RuXt helper…</section>`;
  // Set up before (a RuXt folder was seen): it's a reconnect, not a first start.
  const title = lastRoot ? "Restore your RuXt connection" : "The RuXt helper isn't running";
  const text = macApp ? "Your work and settings are still on this Mac. If this stays, quit RuXt (⌘Q) and open it again."
    : winApp ? "Your work and settings are still on this PC. If this stays, close this window and open RuXt again from the Start menu." : lastRoot ? "RuXt and its helper aren't answering. Your setup and work are still on this computer." : "Your work is safe. Start the helper with the steps below.";
  return `<div class="stack"><section class="panel recovery-hero"><h2>${title}</h2><p>${text} This app reconnects by itself once the helper is back.</p>
    <div class="actions">${btn("Try again", "refresh", "", "primary")}<a class="control" href="https://docs.ruxt.org/restart-local-ruxt/" target="_blank" rel="noopener">Guide to reconnect ↗</a></div></section>${recoveryGuide()}</div>`;
}

// ---------- render ----------
function render(force = false) {
  frame();
  const html = tab === "ai" ? aiView() : tab === "monitor" ? monitor() : tab === "reconnect" ? reconnect() : overview();
  // Polling must not wipe a key being typed.
  const typing = document.activeElement?.id === "key-input" || ($("#key-input")?.value || "");
  if (force) delete painted["#view"];
  if (dragId && !force) return;
  if (!typing || force) paint("#view", html);
  draw();
}
function go(id) { tab = id; keyOpen = ""; render(true); $("#view").scrollTop = 0; if (tab === "overview" || tab === "monitor") refreshHistory().then(() => render()); }

async function act(action, value) {
  try {
    if (action === "goto") return go(value);
    if (action === "group") { group = value; pick = ""; keyOpen = ""; tab = "ai"; return render(true); }
    if (action === "show-all") { showAll[value] = true; return render(true); }
    if (action === "select") { const row = item(value); if (row) { group = row.group; pick = row.id; tab = "ai"; } keyOpen = ""; return render(true); }
    if (action === "range") { monRange = Number(value); render(true); await refreshHistory(); return render(true); }
    if (action === "only") { onlyConnected = !onlyConnected; try { localStorage.setItem("ruxt.onlyConnected", onlyConnected ? "1" : "0"); } catch (_) {} return render(true); }
    if (action === "update") { await openRuxt(); return tell(`RuXt ${status?.latest || ""} is out. Update it in RuXt › Settings › Updates.`); }
    if (action === "os") { recoveryOS = value; return render(true); }
    if (action === "refresh") { await refreshStatus(); await refreshAi(); return tell(status ? "Checked just now." : "The helper isn't running."); }
    if (action === "copy" || action === "command") {
      const text = action === "copy" ? dashboardUrl() : $("#command")?.textContent || "";
      try { await navigator.clipboard.writeText(text); tell("Copied."); } catch (_) { tell("Select the text and copy it."); }
      return;
    }
    if (action === "open-ruxt") return openRuxt();
    if (action === "folder-path") {
      const root = status?.root || lastRoot;
      if (!root) return tell("The RuXt folder hasn't been found yet.");
      try { await navigator.clipboard.writeText(root); tell("RuXt folder path copied."); } catch (_) { tell("Select the folder path and copy it."); }
      return;
    }
    if (action === "folder") {
      const root = status?.root || lastRoot;
      if (!root) return tell("The RuXt folder hasn't been found yet.");
      const parts = root.replace(/\\/g, "/").split("/").filter(Boolean).map((part, i) => (i === 0 && /^[A-Za-z]:$/.test(part) ? part : encodeURIComponent(part)));
      const opened = window.open(`file:///${parts.join("/")}`, "_blank", "noopener");
      // RuXt.exe hands the folder to File Explorer itself, so window.open gives nothing back there.
      return tell(opened || winApp ? "Opened the RuXt folder." : "Copy the folder path and open it in Finder or File Explorer.");
    }
    if (action === "install-app") {
      if (!ownWindow) return location.assign("./install.html");
      // This window has no address bar, and browsers install apps only from a normal tab.
      for (const browser of ["chrome", "edge"]) {
        try { if ((await post("/open-in-browser", { browser, target: "install" })).ok) return tell("Opened the install page in your browser."); } catch (_) {}
      }
      return tell("Chrome or Edge wasn't found on this computer.");
    }
    if (action === "key-open") { keyOpen = keyOpen === value ? "" : value; pick = value; const row = item(value); if (row) group = row.group; tab = "ai"; render(true); setTimeout(() => $("#key-input")?.focus(), 0); return; }
    if (action === "key-close") { keyOpen = ""; return render(true); }
    if (working) return;
    if (action === "start" || action === "restart") {
      working = "start"; render(true); tell("Starting RuXt…");
      try { await post(action === "start" ? "/start" : "/restart"); } catch (error) { tell(error.message); }
      for (let i = 0; i < 20 && !status?.dashboard; i += 1) { await new Promise((r) => setTimeout(r, 1500)); await refreshStatus(); }
      working = ""; await refreshAi(true);
      return tell(status?.dashboard ? "RuXt is running." : "RuXt didn't start. Doctor has the steps.");
    }
    if (action === "check") { working = "check"; render(true); await refreshAi(true); working = ""; render(true); return tell("AI servers checked just now."); }
    const row = item(value);
    const name = row?.name || "The AI server";
    if (action === "order") {
      working = action; await post("/control/ai/order", { order: value });
      ai.priority = [...value, ...(ai.priority || []).filter((id) => !value.includes(id))]; ai.defaultProvider = value[0];
      render(true); tell(`Line-up saved: ${value.map(serverName).join(" → ")}.`);
    } else if (action === "default") {
      working = action; await post("/control/ai/default", { id: value });
      ai.priority = [value, ...(ai.priority || []).filter((id) => id !== value)]; ai.defaultProvider = value;
      render(true); tell(`${serverName(value)} is now the default AI server.`);
    }
    else if (action === "enable") { working = action; const on = row?.enabled === false; await post("/control/ai/enable", { id: value, on }); tell(`${name} switched ${on ? "on" : "off"}.`); }
    else if (action === "install") { working = action; render(true); await post("/control/ai/install", { id: value }); tell(`Installing ${name}…`); watchJob(value); }
    else if (action === "cancel") { await post("/control/ai/cancel", { id: value }); tell("Install stopped."); }
    else if (action === "sign-in") { working = action; await post("/control/ai/sign-in", { id: value }); tell(`A sign-in window opened for ${name}. This updates when you're signed in.`); watchSignIn(value); }
    else if (action === "open") { working = action; await post("/control/ai/open", { id: value }); tell(`Opened ${name}.`); }
    else if (action === "key-save" || action === "key-remove") {
      const input = $("#key-input");
      const key = input?.value.trim() || "";
      if (action === "key-save" && !key) return tell("Paste a key first.");
      working = action; tell(action === "key-save" ? "Checking the key…" : "Removing the key…");
      const data = await post(action === "key-save" ? "/control/ai/key" : "/control/ai/key-remove", action === "key-save" ? { id: value, key } : { id: value });
      if (input) input.value = "";
      keyOpen = "";
      tell(action === "key-remove" ? `${name} key removed.` : data.connected ? `${name} is connected.` : `Key saved, but ${name} didn't answer: ${data.error || "try again later"}.`);
    }
    working = "";
    await refreshAi(true);
  } catch (error) {
    working = "";
    tell(error.message || "That didn't work.");
    render(true);
  }
}
async function openRuxt() {
  try { await post("/open-app", {}); tell("Opened RuXt in your browser."); }
  catch (_) { if (dashboardUrl()) window.open(dashboardUrl(), "_blank", "noopener"); }
}
// Installs and sign-ins happen outside this window: check until they're done.
function watchJob(id) {
  let n = 0;
  const tick = async () => { await refreshAi(false); if (jobRunning(id) && n++ < 200) setTimeout(tick, 2000); else { await refreshAi(true); } };
  setTimeout(tick, 1500);
}
function watchSignIn(id) {
  let n = 0;
  const tick = async () => { await refreshAi(true); if (item(id)?.status !== "connected" && n++ < 60) setTimeout(tick, 4000); };
  setTimeout(tick, 4000);
}

document.addEventListener("click", (event) => {
  const tabButton = event.target.closest("#tabs button");
  if (tabButton) return go(tabButton.dataset.tab);
  const button = event.target.closest("button[data-action]");
  if (!button || button.disabled) return;
  event.preventDefault();
  act(button.dataset.action, button.dataset.value);
});
// AI Servers search: only the list repaints, so the box keeps focus while typing.
document.addEventListener("input", (event) => {
  if (event.target.id !== "ai-search") return;
  query = event.target.value;
  delete painted["#view"];
  render();
});
// Keep <details> open across repaints.
document.addEventListener("toggle", (event) => {
  const key = event.target.dataset?.openKey;
  if (key) openKeys[key] = event.target.open;
}, true);
// Line-up: drag a chip to reorder; Alt + arrow keys do the same from the keyboard.
function saveOrder(next) {
  const now = lineUp();
  if (next.join() === now.join()) return;
  act("order", [...next, ...now.filter((id) => !next.includes(id))]);
}
function moveChip(id, to) {
  const order = lineUp().filter((x) => x !== id);
  order.splice(Math.max(0, Math.min(order.length, to)), 0, id);
  saveOrder(order);
}
document.addEventListener("dragstart", (event) => {
  const chip = event.target.closest?.("[data-chip]");
  if (!chip) return;
  dragId = chip.dataset.chip;
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", dragId);
  setTimeout(() => chip.classList.add("drag"), 0);
});
document.addEventListener("dragover", (event) => {
  const chip = event.target.closest?.("[data-chip]");
  if (!dragId || !chip) return;
  event.preventDefault();
  const r = chip.getBoundingClientRect();
  const after = event.clientX > r.left + r.width / 2;
  document.querySelectorAll(".chip.drop-before, .chip.drop-after").forEach((el) => el.classList.remove("drop-before", "drop-after"));
  if (chip.dataset.chip !== dragId) chip.classList.add(after ? "drop-after" : "drop-before");
});
document.addEventListener("drop", (event) => {
  const chip = event.target.closest?.("[data-chip]");
  if (!dragId || !chip) return;
  event.preventDefault();
  const order = lineUp().filter((x) => x !== dragId);
  const at = order.indexOf(chip.dataset.chip);
  const r = chip.getBoundingClientRect();
  const id = dragId;
  dragId = "";
  if (at >= 0) moveChip(id, event.clientX > r.left + r.width / 2 ? at + 1 : at);
});
document.addEventListener("dragend", () => { if (dragId) { dragId = ""; render(true); } });
document.addEventListener("keydown", (event) => {
  const chip = event.target.closest?.("[data-chip]");
  if (!chip || !event.altKey || !["ArrowLeft", "ArrowRight"].includes(event.key) || working || !online()) return;
  event.preventDefault();
  const id = chip.dataset.chip;
  moveChip(id, lineUp().indexOf(id) + (event.key === "ArrowLeft" ? -1 : 1));
});
document.addEventListener("submit", (event) => {
  const form = event.target.closest("[data-key-form]");
  if (!form) return;
  event.preventDefault();
  act("key-save", form.dataset.keyForm);
});
$("#tabs").addEventListener("keydown", (event) => {
  const ids = TABS.map(([id]) => id);
  const at = ids.indexOf(event.target.closest("button")?.dataset.tab);
  if (at < 0) return;
  let next = at;
  if (event.key === "ArrowDown" || event.key === "ArrowRight") next = (at + 1) % ids.length;
  else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = (at + ids.length - 1) % ids.length;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = ids.length - 1;
  else return;
  event.preventDefault();
  go(ids[next]);
  $("#tabs").children[next].focus();
});

// Older links sent people here with ?install=1: the install page is /install.html.
if (new URLSearchParams(location.search).get("install") === "1") location.replace("./install.html");
// Tell the helper the app is installed, so RuXt setup can finish (and the Overview knows).
const reportInstalled = (how) => post("/control/installed", { how }).catch(() => {});
window.addEventListener("appinstalled", () => reportInstalled("installed"));
if (inApp()) reportInstalled("opened");
// The service worker keeps the browser app and the recovery pages available when the helper is down. The real app windows
// (RuXt.exe, the Store app, RuXt for Mac) start the helper themselves and are no web app: they drop an old worker instead.
const realApp = macApp || ownWindow === "app" || ownWindow === "store";
if (httpPage && "serviceWorker" in navigator) {
  if (realApp) navigator.serviceWorker.getRegistrations().then((all) => all.forEach((r) => r.unregister())).catch(() => {});
  else navigator.serviceWorker.register("./sw.js").catch(() => {});
}
window.addEventListener("resize", draw);
render();
refreshStatus().then(() => { tell(status ? "Connected to the RuXt helper." : "The RuXt helper isn't running. See Doctor."); return refreshAi(true); });
setInterval(refreshStatus, 5000);
setInterval(() => { if (!working) refreshAi(false); }, 10000);
