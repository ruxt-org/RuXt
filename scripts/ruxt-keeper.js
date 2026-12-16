#!/usr/bin/env node
/**
 * Tiny always-on helper for non-technical recovery (macOS + Windows).
 * RuXt dashboard stays on :1234. This keeper listens on :17432 so the
 * Desktop "Open RuXt.html" door can start / restart the bridge with one click.
 */
const http = require("http");
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { portState, busyMessage } = require("./port-check.cjs");
const localGuard = require("../lib/local-guard");

const PROJECT_DIR = path.resolve(__dirname, "..");
const KEEPER_PORT = Number(process.env.RUXT_KEEPER_PORT || 17432);
const DASH_PORT = Number(process.env.RUXT_PORT || 1234);
const PID_FILE = path.join(PROJECT_DIR, "data", "ruxt-keeper.pid");
const BRIDGE_PID_FILE = path.join(PROJECT_DIR, "data", "ruxt-bridge.pid");
const LOG_FILE = path.join(PROJECT_DIR, "data", "ruxt-keeper.log");
const BRIDGE_LOG = path.join(PROJECT_DIR, "data", "ruxt-bridge.log");
const IS_WIN = process.platform === "win32";
// Only RuXt's own pages on this computer may use the helper; other websites are refused.
const KEEPER_ORIGINS = localGuard.originsFor(DASH_PORT, KEEPER_PORT);
// A launcher page opened from disk sends the origin "null"; it may only ask for health and start the dashboard.
const FILE_PAGE_ROUTES = new Set(["GET /health", "GET /status", "POST /start", "OPTIONS /health", "OPTIONS /status", "OPTIONS /start"]);

function cors(res) {
  const origin = res.req.headers.origin;
  if (origin) res.setHeader("Access-Control-Allow-Origin", origin); // only reached by allowed origins
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function send(res, code, body) {
  cors(res);
  const payload = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
  res.end(payload);
}

function probe(url, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.on("timeout", () => { req.destroy(); resolve(false); });
    req.on("error", () => resolve(false));
  });
}

function runNpmInstall() {
  return new Promise((resolve, reject) => {
    const child = spawn(IS_WIN ? "npm.cmd" : "npm", ["install"], {
      cwd: PROJECT_DIR,
      stdio: ["ignore", "pipe", "pipe"],
      shell: IS_WIN
    });
    let out = "";
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.stderr.on("data", (chunk) => { out += chunk; });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(out.trim());
      else reject(new Error(out.trim() || `npm install failed (${code})`));
    });
  });
}

function readPid(file) {
  try {
    const pid = Number(fs.readFileSync(file, "utf8").trim());
    return Number.isFinite(pid) && pid > 0 ? pid : null;
  } catch (_) {
    return null;
  }
}

function pidAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (_) {
    return false;
  }
}

function killPid(pid) {
  if (!pid) return;
  try {
    if (IS_WIN) {
      spawn("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    } else {
      process.kill(pid, "SIGTERM");
    }
  } catch (_) {}
}

function startNodeDetached(scriptRel, pidFile, logFile, extraEnv = {}) {
  fs.mkdirSync(path.dirname(pidFile), { recursive: true });
  const logFd = fs.openSync(logFile, "a");
  const child = spawn(process.execPath, [path.join(PROJECT_DIR, scriptRel)], {
    cwd: PROJECT_DIR,
    env: { ...process.env, ...extraEnv },
    detached: true,
    stdio: ["ignore", logFd, logFd],
    windowsHide: true
  });
  fs.closeSync(logFd);
  child.unref();
  fs.writeFileSync(pidFile, String(child.pid));
  return child.pid;
}

async function ensureDeps() {
  if (!fs.existsSync(path.join(PROJECT_DIR, "node_modules"))) {
    await runNpmInstall();
  }
}

async function status() {
  const dashboard = await portState(DASH_PORT) === "ruxt";
  const tools = dashboard ? await probe(`http://127.0.0.1:${DASH_PORT}/api/tools`) : false;
  const workspace = dashboard ? await probe(`http://127.0.0.1:${DASH_PORT}/api/workspace`) : false;
  return {
    ok: true,
    keeper: true,
    platform: process.platform,
    port: DASH_PORT,
    dashboard,
    tools,
    workspace,
    bridge: dashboard && tools,
    dashboardUrl: `http://localhost:${DASH_PORT}/`
  };
}

async function startBridgeProcess() {
  await ensureDeps();
  const holder = await portState(DASH_PORT);
  if (holder === "ruxt") return status();
  if (holder === "other") throw new Error(busyMessage(DASH_PORT));
  const existing = readPid(BRIDGE_PID_FILE);
  if (existing && pidAlive(existing) && await probe(`http://127.0.0.1:${DASH_PORT}/`)) {
    return status();
  }
  startNodeDetached("server.js", BRIDGE_PID_FILE, BRIDGE_LOG, { PORT: String(DASH_PORT) });
  for (let i = 0; i < 20; i += 1) {
    await new Promise((r) => setTimeout(r, 250));
    if (await probe(`http://127.0.0.1:${DASH_PORT}/`)) return status();
  }
  throw new Error(`Bridge did not come up on :${DASH_PORT}. Check data/ruxt-bridge.log`);
}

async function stopBridgeProcess() {
  const pid = readPid(BRIDGE_PID_FILE);
  killPid(pid);
  try { fs.unlinkSync(BRIDGE_PID_FILE); } catch (_) {}
  // Also try bash stop script on mac/linux for older sessions.
  if (!IS_WIN) {
    try {
      spawn("bash", [path.join(PROJECT_DIR, "scripts", "stop-bridge.sh")], {
        cwd: PROJECT_DIR,
        stdio: "ignore"
      });
    } catch (_) {}
  }
  await new Promise((r) => setTimeout(r, 400));
}

function commandPath(bin) {
  try {
    const { execFileSync } = require("child_process");
    const out = execFileSync(IS_WIN ? "where" : "which", [bin], { encoding: "utf8" }).trim().split(/\r?\n/)[0];
    return out && fs.existsSync(out) ? out : null;
  } catch (_) {
    return null;
  }
}

function firstExisting(paths) {
  for (const item of paths) {
    if (item && fs.existsSync(item)) return item;
  }
  return null;
}

function probeCliVersion(bin, args = ["--version"]) {
  try {
    const { execFileSync } = require("child_process");
    const out = execFileSync(bin, args, {
      encoding: "utf8",
      timeout: 4000,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"]
    }).trim();
    return out.split(/\r?\n/)[0].slice(0, 120) || "ready";
  } catch (_) {
    return null;
  }
}

function detectCodingTools() {
  const codexBin = firstExisting([
    process.env.CODEX_BIN,
    "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex",
    commandPath("codex")
  ].filter(Boolean));
  const agentBin = firstExisting([commandPath("agent")].filter(Boolean));
  const cursorCli = firstExisting([
    "/Applications/Cursor.app/Contents/Resources/app/bin/cursor",
    commandPath("cursor")
  ].filter(Boolean));
  // CLI only — GUI .app / .exe alone does not count as "connected".
  return {
    codex: codexBin ? { id: "codex", name: "Codex", path: codexBin, kind: "cli" } : null,
    cursor: (cursorCli || agentBin)
      ? { id: "cursor", name: "Cursor", path: cursorCli || agentBin, agentBin, kind: "cli" }
      : null
  };
}

function connectToolsCliOnly() {
  const tools = detectCodingTools();
  const connected = [];
  const missing = [];

  if (tools.codex) {
    const version = probeCliVersion(tools.codex.path) || probeCliVersion(tools.codex.path, ["-h"]);
    if (version) {
      connected.push({
        id: "codex",
        name: "Codex",
        path: tools.codex.path,
        detail: `CLI connected · ${version}`,
        openApp: false
      });
    } else {
      missing.push({ id: "codex", name: "Codex", detail: "CLI found but did not respond" });
    }
  } else {
    missing.push({ id: "codex", name: "Codex", detail: "Install Codex CLI (apps can stay closed)" });
  }

  if (tools.cursor) {
    const bin = tools.cursor.agentBin || tools.cursor.path;
    const version = probeCliVersion(bin) || probeCliVersion(bin, ["-h"]);
    if (version) {
      connected.push({
        id: "cursor",
        name: "Cursor",
        path: bin,
        detail: `CLI connected · ${version}`,
        openApp: false
      });
    } else {
      missing.push({ id: "cursor", name: "Cursor", detail: "CLI found but did not respond" });
    }
  } else {
    missing.push({ id: "cursor", name: "Cursor", detail: "Install Cursor CLI (apps can stay closed)" });
  }

  const state = {
    ok: true,
    openApps: false,
    connectedAt: Date.now(),
    connected,
    missing,
    message: connected.length
      ? "Coding tools connected via CLI. Codex/Cursor windows were not opened."
      : "No coding CLI detected. Install Cursor or Codex, then connect again."
  };
  try {
    fs.writeFileSync(path.join(PROJECT_DIR, "data", "ruxt-tool-connection.json"), JSON.stringify(state, null, 2));
  } catch (_) {}
  return state;
}

function connectOneTool(toolId) {
  const id = String(toolId || "").toLowerCase();
  const result = connectToolsCliOnly();
  const connected = result.connected.filter((tool) => tool.id === id);
  const missing = result.missing.filter((tool) => tool.id === id);
  return {
    ...result,
    connected,
    missing,
    tool: id,
    message: connected.length ? `${connected[0].name} connected via CLI.` : (missing[0]?.detail || `Could not connect ${id}.`)
  };
}

const ACTIVATE_PROMPT = [
  "The user started RuXt from the installed Chrome/Edge web app.",
  "Run ./scripts/activate-project.sh without opening GUI apps if possible.",
  "Keep http://localhost:1234 reserved for RuXt.",
  "When the dashboard responds, stop."
].join(" ");

function runToolActivate(tool) {
  const logFd = fs.openSync(path.join(PROJECT_DIR, "data", "ruxt-tool-start.log"), "a");
  if (tool.id === "cursor") {
    const agent = tool.agentBin || (String(tool.path || "").endsWith("agent") ? tool.path : commandPath("agent"));
    const cursorCli = tool.path && !String(tool.path).endsWith(".app") ? tool.path : commandPath("cursor");
    const bin = agent || cursorCli;
    if (!bin) {
      throw new Error("Cursor CLI not found. Install the Cursor CLI — you do not need to open the Cursor app.");
    }
    const args = agent
      ? ["-p", "--force", "--workspace", PROJECT_DIR, ACTIVATE_PROMPT]
      : ["agent", "-p", "--force", "--workspace", PROJECT_DIR, ACTIVATE_PROMPT];
    const child = spawn(bin, args, {
      cwd: PROJECT_DIR,
      detached: true,
      stdio: ["ignore", logFd, logFd],
      windowsHide: true
    });
    child.unref();
    return { mode: "cursor-cli", tool: "cursor", openApp: false };
  }
  if (tool.id === "codex") {
    const child = spawn(tool.path, ["exec", ACTIVATE_PROMPT], {
      cwd: PROJECT_DIR,
      detached: true,
      stdio: ["ignore", logFd, logFd],
      windowsHide: true
    });
    child.unref();
    return { mode: "codex-cli", tool: "codex", openApp: false };
  }
  throw new Error("No coding CLI available");
}

async function startWithCodingTool(preferred) {
  const tools = detectCodingTools();
  let tool = null;
  if (preferred === "codex") tool = tools.codex;
  else if (preferred === "cursor") tool = tools.cursor;
  else tool = tools.cursor || tools.codex;
  if (!tool) {
    return {
      ok: false,
      error: "Install Cursor or Codex CLI on this computer. You do not need to open those apps — RuXt connects in the background.",
      tools
    };
  }
  let direct = null;
  try { direct = await startBridgeProcess(); } catch (_) {}
  const via = runToolActivate(tool);
  const connection = connectToolsCliOnly();
  return {
    ok: true,
    via,
    tool: { id: tool.id, name: tool.name },
    direct,
    connection,
    message: `${tool.name} CLI is handling start in the background (app window not opened).`,
    dashboardUrl: `http://localhost:${DASH_PORT}/`,
    tools
  };
}

const LAUNCHER_DIR = path.join(PROJECT_DIR, "launcher");
const LAUNCHER_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".zip": "application/zip",
  ".md": "text/markdown; charset=utf-8"
};

function serveLauncher(req, res, pathname) {
  let rel = decodeURIComponent(pathname || "/");
  if (rel === "/" || rel === "") rel = "/index.html";
  const filePath = path.normalize(path.join(LAUNCHER_DIR, rel.replace(/^\/+/, "")));
  if (!filePath.startsWith(LAUNCHER_DIR + path.sep) && filePath !== LAUNCHER_DIR) {
    send(res, 403, { error: "Forbidden" });
    return true;
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) return false;
  const ext = path.extname(filePath).toLowerCase();
  cors(res);
  res.writeHead(200, { "Content-Type": LAUNCHER_TYPES[ext] || "application/octet-stream", "Cache-Control": "no-cache", "Content-Security-Policy": "frame-ancestors 'self'" });
  fs.createReadStream(filePath).pipe(res);
  return true;
}

function shouldProxyDashboard(pathname) {
  if (pathname === "/workspace" || pathname.startsWith("/workspace/")) return true;
  if (pathname.startsWith("/api/")) return true;
  if (pathname.startsWith("/agents/")) return true;
  if (pathname.startsWith("/outputs/")) return true;
  return false;
}

function dashboardProxyTarget(pathname, search) {
  let targetPath = pathname;
  if (pathname === "/workspace") targetPath = "/";
  else if (pathname.startsWith("/workspace/")) targetPath = pathname.slice("/workspace".length) || "/";
  return { path: `${targetPath}${search || ""}`, url: `http://127.0.0.1:${DASH_PORT}${targetPath}${search || ""}` };
}

function proxyToDashboard(req, res, pathname, search) {
  const target = dashboardProxyTarget(pathname, search);
  const headers = { ...req.headers, host: `127.0.0.1:${DASH_PORT}` };
  delete headers["accept-encoding"]; // simplify streaming/proxy
  const opts = {
    hostname: "127.0.0.1",
    port: DASH_PORT,
    path: target.path,
    method: req.method,
    headers
  };
  const upstream = http.request(opts, (up) => {
    const outHeaders = { ...up.headers };
    // Allow embedding inside the RuXt PWA shell on this same origin.
    delete outHeaders["x-frame-options"];
    delete outHeaders["content-security-policy"];
    delete outHeaders["content-security-policy-report-only"];
    res.writeHead(up.statusCode || 502, outHeaders);
    up.pipe(res);
  });
  upstream.on("error", async () => {
    if (!res.headersSent) {
      send(res, 503, {
        error: "Dashboard offline. Open Reconnect RuXt to start the bridge.",
        dashboardUrl: `http://127.0.0.1:${KEEPER_PORT}/workspace/`
      });
    } else {
      res.end();
    }
  });
  req.pipe(upstream);
}

let busy = null;

async function startBridge() {
  if (busy) return busy;
  busy = startBridgeProcess().finally(() => { busy = null; });
  return busy;
}

async function restartBridge() {
  if (busy) return busy;
  busy = (async () => {
    await stopBridgeProcess();
    return startBridgeProcess();
  })().finally(() => { busy = null; });
  return busy;
}

const control = require("./control-center")({port:DASH_PORT,keeperPort:KEEPER_PORT,detectCodingTools,commandPath,startBridge});
const server = http.createServer(async (req, res) => {
  const fromFile = req.headers.origin === "null" && FILE_PAGE_ROUTES.has(`${req.method} ${req.url.split("?")[0]}`);
  const refused = fromFile
    ? localGuard.refusal({ method: req.method, headers: { host: req.headers.host } })
    : localGuard.refusal(req, KEEPER_ORIGINS);
  if (refused) { res.writeHead(403, { "Content-Type": "application/json" }); return res.end(JSON.stringify({ error: refused })); }
  if (req.url.startsWith("/control/")) return control(req,res,new URL(req.url,"http://localhost"));
  cors(res);
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }
  const url = new URL(req.url || "/", `http://127.0.0.1:${KEEPER_PORT}`);
  try {
    if (req.method === "GET" && (url.pathname === "/health" || url.pathname === "/status")) {
      const current = await status();
      if (req.headers.origin !== "null") current.codingTools = detectCodingTools();
      current.appUrl = `http://127.0.0.1:${KEEPER_PORT}/`;
      return send(res, 200, current);
    }
    if (req.method === "GET" && url.pathname === "/tools") {
      return send(res, 200, { ok: true, codingTools: detectCodingTools(), connection: connectToolsCliOnly() });
    }
    if (req.method === "POST" && url.pathname === "/start") {
      return send(res, 200, await startBridge());
    }
    if (req.method === "POST" && (url.pathname === "/restart" || url.pathname === "/restart-bridge")) {
      return send(res, 200, await restartBridge());
    }
    if (req.method === "POST" && url.pathname === "/connect-tools") {
      return send(res, 200, connectToolsCliOnly());
    }
    if (req.method === "POST" && url.pathname === "/connect-tool") {
      return send(res, 200, connectOneTool(url.searchParams.get("tool")));
    }
    if (req.method === "POST" && (url.pathname === "/start-with-tool" || url.pathname === "/start-via-tool")) {
      let body = "";
      for await (const chunk of req) body += chunk;
      let preferred = "auto";
      try { preferred = JSON.parse(body || "{}").tool || "auto"; } catch (_) {}
      return send(res, 409, {error:"Use Guided setup in the AI Tools tab. RuXt checks bridge health before opening a project."});
    }
    if (url.pathname === "/workspace") {
      res.writeHead(302, { Location: "/workspace/" });
      return res.end();
    }
    // Same-origin dashboard for the Chrome/Edge PWA (iframe stays on :17432).
    if (shouldProxyDashboard(url.pathname)) {
      return proxyToDashboard(req, res, url.pathname, url.search);
    }
    if (req.method === "GET" && serveLauncher(req, res, url.pathname)) return;
    send(res, 404, { error: "Not found" });
  } catch (error) {
    send(res, 500, { error: error.message || "Keeper failed" });
  }
});

fs.mkdirSync(path.dirname(PID_FILE), { recursive: true });
server.listen(KEEPER_PORT, "127.0.0.1", () => {
  fs.writeFileSync(PID_FILE, String(process.pid));
  const line = `[ruxt-keeper] listening on http://127.0.0.1:${KEEPER_PORT} (${os.platform()}, dashboard :${DASH_PORT})\n`;
  try { fs.appendFileSync(LOG_FILE, line); } catch (_) {}
  process.stdout.write(line);
});

function shutdown() {
  try { fs.unlinkSync(PID_FILE); } catch (_) {}
  server.close(() => process.exit(0));
  // An open Control Center keeps its connection alive; without this the stopped helper keeps answering it.
  server.closeAllConnections();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
