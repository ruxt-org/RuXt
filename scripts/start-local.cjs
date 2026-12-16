"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const { setTimeout: delay } = require("node:timers/promises");

const root = path.resolve(__dirname, "..");
const dashboardPort = String(process.env.RUXT_WORKSPACE_PORT || process.env.PORT || process.env.RUXT_PORT || "12345");
const helperPort = String(process.env.RUXT_HELPER_PORT || "54321");
const dashboardUrl = `http://127.0.0.1:${dashboardPort}/`;
const helperUrl = `http://127.0.0.1:${helperPort}/`;

async function ready(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
    if (!response.ok) return false;
    if (url.endsWith("/api/version")) {
      const body = await response.json().catch(() => ({}));
      return Boolean(body && body.build && !body.stub && !body.offline);
    }
    return true;
  } catch {
    return false;
  }
}

function spawnDetached(command, args, env, logName) {
  const log = path.join(root, "data", logName);
  fs.mkdirSync(path.dirname(log), { recursive: true });
  const fd = fs.openSync(log, "a");
  const child = spawn(command, args, {
    cwd: root,
    detached: true,
    windowsHide: true,
    stdio: ["ignore", fd, fd],
    env
  });
  child.on("error", (error) => console.error(`Could not start ${path.basename(command)}: ${error.message}`));
  child.unref();
  fs.closeSync(fd);
}

function pythonCommand() {
  const home = process.env.RUXT_HOME || path.join(process.env.HOME || process.env.USERPROFILE || "", "RuXt");
  const venv = process.platform === "win32"
    ? path.join(home, ".venv", "Scripts", "python.exe")
    : path.join(home, ".venv", "bin", "python");
  if (fs.existsSync(venv)) return venv;
  return process.platform === "win32" ? "python" : "python3";
}

// Windows refuses to start npm.cmd directly, so run npm's own script with this Node.
function installPackages() {
  const options = { cwd: root, stdio: "inherit" };
  const args = ["install", "--omit=dev"];
  if (process.platform !== "win32") return spawnSync("npm", args, options);
  const cli = path.join(path.dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js");
  return fs.existsSync(cli)
    ? spawnSync(process.execPath, [cli, ...args], options)
    : spawnSync("npm.cmd", args, { ...options, shell: true });
}

async function waitForDashboard() {
  for (let i = 0; i < 40; i += 1) {
    if (await ready(dashboardUrl + "api/version")) return true;
    await delay(500);
  }
  return false;
}

async function main() {
  if (Number(process.versions.node.split(".")[0]) < 20) {
    throw Error("Install Node.js 20 or newer and run this command again.");
  }
  if (!fs.existsSync(path.join(root, "node_modules", "better-sqlite3"))) {
    console.log("Installing dashboard packages…");
    const result = installPackages();
    if (result.error) throw Error(`npm could not start: ${result.error.message}. Reinstall Node.js from https://nodejs.org and try again.`);
    if (result.status !== 0) throw Error("npm install failed. See the message above.");
  }

  const env = {
    ...process.env,
    PORT: dashboardPort,
    RUXT_PORT: dashboardPort,
    RUXT_WORKSPACE_PORT: dashboardPort,
    RUXT_HELPER_PORT: helperPort,
    RUXT_WORKSPACE_ROOT: root
  };
  const helperScript = path.join(root, "helper", "ruxt_helper.py");
  const helperRunning = await ready(helperUrl + "status");

  if (!(await ready(dashboardUrl + "api/version"))) {
    if (helperRunning) {
      console.log("Asking the helper to start the dashboard…");
      await fetch(helperUrl + "start", { method: "POST" }).catch(() => null);
    } else {
      console.log(`Starting the dashboard on port ${dashboardPort}…`);
      spawnDetached(process.execPath, ["server.js"], env, "ruxt-bridge.log");
    }
    if (!(await waitForDashboard())) {
      throw Error("The dashboard did not become ready. See data/ruxt-bridge.log.");
    }
  }

  if (fs.existsSync(helperScript) && !(await ready(helperUrl + "status"))) {
    console.log(`Starting the helper on port ${helperPort}…`);
    spawnDetached(pythonCommand(), ["-u", helperScript], {
      ...env,
      RUXT_HOME: process.env.RUXT_HOME || path.join(process.env.HOME || process.env.USERPROFILE || "", "RuXt")
    }, "ruxt-helper.log");
  }

  console.log("Dashboard: " + dashboardUrl);
  console.log("Helper: " + helperUrl);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
