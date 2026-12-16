'use strict';
// Windows: opens a RuXt agent package (.ruxt) in RuXt. Starts RuXt if needed, hands the file to
// the dashboard's agent inbox and opens the Add Agent screen. Used by the .ruxt file type.
// Usage: node scripts\open-ruxt-package.cjs [--port 12345] [--helper-port 54321] <file.ruxt>...
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
let port = 12345, helperPort = 0;
const files = [];
for (let i = 2; i < process.argv.length; i += 1) {
  if (process.argv[i] === '--port') port = Number(process.argv[i += 1]) || port;
  else if (process.argv[i] === '--helper-port') helperPort = Number(process.argv[i += 1]) || 0;
  else files.push(process.argv[i]);
}
const base = `http://localhost:${port}`;
const up = () => fetch(`${base}/api/version`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false);

(async () => {
  if (!files.length) throw Error('Choose a .ruxt agent package to open.');
  console.log('Opening the agent in RuXt...');
  if (!(await up())) {
    console.log('Starting RuXt first...');
    if (helperPort) await fetch(`http://127.0.0.1:${helperPort}/start`, { method: 'POST', signal: AbortSignal.timeout(90000) }).catch(() => {});
    if (!(await up())) spawnSync(process.execPath, [path.join(__dirname, 'start-local.cjs')], { env: { ...process.env, RUXT_PORT: String(port) }, stdio: 'inherit', windowsHide: true });
    if (!(await up())) throw Error('RuXt didn’t start. Open the RuXt folder and double-click Start RuXt.');
  }
  // RuXt accepts changes only with its local session cookie, which a page load hands out.
  const cookie = (await fetch(`${base}/`)).headers.getSetCookie().map((item) => item.split(';')[0]).join('; ');
  for (const file of files) {
    const name = path.basename(file).replace(/[^A-Za-z0-9._-]/g, '_');
    const reply = await fetch(`${base}/api/agent-inbox?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', Cookie: cookie, Origin: base }, body: fs.readFileSync(file) });
    const result = await reply.json().catch(() => ({}));
    if (!reply.ok || !/^\/[^/\\]/.test(String(result.open || ''))) throw Error(`Couldn’t open ${path.basename(file)}: ${result.error || `RuXt answered ${reply.status}`}`);
    const child = spawn(process.platform === 'win32' ? 'explorer.exe' : 'open', [base + result.open], { detached: true, stdio: 'ignore' });
    child.on('error', () => {});
    child.unref();
  }
})().catch((error) => {
  console.error(`\n${error.message}\n\nPress Enter to close this window.`);
  process.exitCode = 1;
  process.stdin.once('data', () => process.exit(1));
});
