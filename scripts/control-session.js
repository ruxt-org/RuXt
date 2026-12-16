// Started in a visible Terminal / PowerShell window by the local keeper.
const fs = require("fs");
const path = require("path");
const {spawnSync} = require("child_process");
const root = path.resolve(__dirname,"..");
const [ticket] = process.argv.slice(2);
if (!/^[0-9a-f-]{36}$/.test(ticket || "")) process.exit(2);
const file = path.join(root,"data","control-session-"+ticket+".json");
const job = JSON.parse(fs.readFileSync(file,"utf8"));
if (job.phase !== "Opening project") process.exit(1);
function update(phase) {
  const temp = file+".new";
  fs.writeFileSync(temp,JSON.stringify({...job,pid:process.pid,phase}),{mode:0o600});
  fs.renameSync(temp,file);
}
function spawnArgsFor(bin, args) {
  if (process.platform !== "win32" || !/\.(cmd|bat)$/i.test(String(bin || ""))) return { cmd: bin, args, opts: { stdio: "inherit" } };
  try {
    const text = fs.readFileSync(bin, "utf8");
    const match = text.match(/"%~?dp0%?\\?([^"]+?\.(?:c?js|mjs))"/i);
    if (match) return { cmd: process.execPath, args: [path.join(path.dirname(bin), match[1].replace(/^\\/, "")), ...args], opts: { stdio: "inherit" } };
    const exe = text.match(/"%~?dp0%?\\?((?![\\/]?node\.exe")[^"]+?\.exe)"/i);
    if (exe) return { cmd: path.join(path.dirname(bin), exe[1].replace(/^\\/, "")), args, opts: { stdio: "inherit" } };
  } catch {}
  return { cmd: bin, args, opts: { stdio: "inherit", shell: true } };
}
try {
  process.chdir(job.cwd);
  update(job.action === "recover" ? "Setup request submitted" : "Tool session opened");
  const target = spawnArgsFor(job.bin, job.args);
  const child = spawnSync(target.cmd, target.args, target.opts);
  update(child.status === 0 ? "Tool session finished" : "Tool session ended. Check the connection or retry.");
} catch { update("Tool session failed to start."); }
