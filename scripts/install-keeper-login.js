#!/usr/bin/env node
// Register the dashboard keeper so it starts at login and can start RuXt
// when the dashboard on port 1234 is not running.
//   node scripts/install-keeper-login.js install
//   node scripts/install-keeper-login.js uninstall
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const root = path.resolve(__dirname, "..");
const keeper = path.join(root, "scripts", "ruxt-keeper.js");
const nodeBin = process.execPath;
const dashPort = process.env.RUXT_PORT || "1234";
const keeperPort = process.env.RUXT_KEEPER_PORT || "17432";
const label = "org.ruxt.dashboard-keeper";

function run(cmd, args) {
  return spawnSync(cmd, args, { encoding: "utf8" });
}

function plistPath() {
  return path.join(os.homedir(), "Library", "LaunchAgents", `${label}.plist`);
}

function xml(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function installMac() {
  const dir = path.join(os.homedir(), "Library", "LaunchAgents");
  const logs = path.join(os.homedir(), "Library", "Logs", "RuXt");
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(logs, { recursive: true });
  const file = plistPath();
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${label}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${xml(nodeBin)}</string>
    <string>${xml(keeper)}</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${xml(root)}</string>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>EnvironmentVariables</key>
  <dict>
    <key>RUXT_PORT</key>
    <string>${dashPort}</string>
    <key>RUXT_KEEPER_PORT</key>
    <string>${keeperPort}</string>
    <key>PATH</key>
    <string>${xml([path.join(os.homedir(), ".local/bin"), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"].join(":"))}</string>
  </dict>
  <key>StandardOutPath</key>
  <string>${xml(path.join(logs, "dashboard-keeper-stdout.log"))}</string>
  <key>StandardErrorPath</key>
  <string>${xml(path.join(logs, "dashboard-keeper-stderr.log"))}</string>
</dict>
</plist>
`;
  fs.writeFileSync(file, body);
  const uid = process.getuid();
  run("launchctl", ["bootout", `gui/${uid}/${label}`]);
  const boot = run("launchctl", ["bootstrap", `gui/${uid}`, file]);
  if (boot.status !== 0) {
    const load = run("launchctl", ["load", "-w", file]);
    if (load.status !== 0) throw new Error((boot.stderr || load.stderr || "launchctl failed").trim());
  }
  return { ok: true, kind: "launchagent", target: file, keeperPort, dashboardPort: dashPort };
}

function uninstallMac() {
  const file = plistPath();
  const uid = process.getuid();
  run("launchctl", ["bootout", `gui/${uid}/${label}`]);
  run("launchctl", ["unload", "-w", file]);
  if (fs.existsSync(file)) fs.unlinkSync(file);
  return { ok: true, kind: "launchagent" };
}

function installLinux() {
  const dir = path.join(os.homedir(), ".config", "systemd", "user");
  fs.mkdirSync(dir, { recursive: true });
  const unit = path.join(dir, "ruxt-dashboard-keeper.service");
  fs.writeFileSync(unit, `[Unit]
Description=RuXt dashboard keeper (start the dashboard when it is stopped)
After=default.target

[Service]
Type=simple
ExecStart=${nodeBin} ${keeper}
WorkingDirectory=${root}
Restart=on-failure
RestartSec=2
Environment=RUXT_PORT=${dashPort}
Environment=RUXT_KEEPER_PORT=${keeperPort}

[Install]
WantedBy=default.target
`);
  run("systemctl", ["--user", "daemon-reload"]);
  const enabled = run("systemctl", ["--user", "enable", "--now", "ruxt-dashboard-keeper.service"]);
  if (enabled.status !== 0) throw new Error((enabled.stderr || "systemctl failed").trim());
  return { ok: true, kind: "systemd-user", target: unit, keeperPort, dashboardPort: dashPort };
}

function uninstallLinux() {
  run("systemctl", ["--user", "disable", "--now", "ruxt-dashboard-keeper.service"]);
  const unit = path.join(os.homedir(), ".config", "systemd", "user", "ruxt-dashboard-keeper.service");
  if (fs.existsSync(unit)) fs.unlinkSync(unit);
  run("systemctl", ["--user", "daemon-reload"]);
  return { ok: true, kind: "systemd-user" };
}

function installWindows() {
  const startup = path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "Microsoft", "Windows", "Start Menu", "Programs", "Startup");
  fs.mkdirSync(startup, { recursive: true });
  const vbs = path.join(startup, "RuXtDashboardKeeper.vbs");
  const cmd = `""${nodeBin}"" ""${keeper}""`;
  fs.writeFileSync(vbs, [
    'Set sh = CreateObject("WScript.Shell")',
    `sh.Environment("Process")("RUXT_PORT") = "${dashPort}"`,
    `sh.Environment("Process")("RUXT_KEEPER_PORT") = "${keeperPort}"`,
    `sh.CurrentDirectory = "${root.replace(/"/g, '""')}"`,
    `sh.Run "${cmd.replace(/"/g, '""')}", 0, False`,
    ""
  ].join("\r\n"));
  return { ok: true, kind: "startup", target: vbs, keeperPort, dashboardPort: dashPort };
}

function uninstallWindows() {
  const startup = path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "Microsoft", "Windows", "Start Menu", "Programs", "Startup");
  const vbs = path.join(startup, "RuXtDashboardKeeper.vbs");
  if (fs.existsSync(vbs)) fs.unlinkSync(vbs);
  return { ok: true, kind: "startup" };
}

function main() {
  const action = process.argv[2] || "install";
  if (!fs.existsSync(keeper)) throw new Error(`Missing keeper: ${keeper}`);
  let result;
  if (process.platform === "darwin") result = action === "uninstall" ? uninstallMac() : installMac();
  else if (process.platform === "win32") result = action === "uninstall" ? uninstallWindows() : installWindows();
  else result = action === "uninstall" ? uninstallLinux() : installLinux();
  process.stdout.write(JSON.stringify(result));
}

try {
  main();
} catch (error) {
  process.stderr.write(JSON.stringify({ ok: false, error: error.message || String(error) }));
  process.exit(1);
}
