'use strict';
// Windows: make .ruxt (and .🔰) agent packages show the RuXt icon and open in RuXt on double-click.
// Writes this user's own file types only, so no admin rights are needed.
// Usage: node scripts\register-file-type.cjs [--port 12345] [--helper-port 54321] [--app <RuXt.exe>] [--remove]
// With --app, a double-click runs the RuXt app (RuXt.exe "file"), which shows its own name and icon in Open with.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const option = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? Number(process.argv[i + 1]) || fallback : fallback; };
const dev = fs.existsSync(path.join(__dirname, 'package-fresh.sh'));
const port = option('--port', dev ? 1234 : 12345);
const helperPort = option('--helper-port', dev ? 0 : 54321);
const appAt = process.argv.indexOf('--app');
const app = appAt > 0 && fs.existsSync(process.argv[appAt + 1] || '') ? path.resolve(process.argv[appAt + 1]) : '';
const classes = 'HKCU\\Software\\Classes\\';
const type = 'RuXt.AgentPackage';
const reg = (...args) => spawnSync('reg', args, { encoding: 'utf8', windowsHide: true });
const set = (key, value) => { const run = reg('add', key, '/ve', '/d', value, '/f'); if (run.status !== 0) throw Error(String(run.stderr || run.error?.message || 'Windows refused the change').trim()); };

try {
  if (process.platform !== 'win32') throw Error('This file is for Windows. On a Mac, run scripts/register-file-type.sh');
  for (const ext of ['.ruxt', '.\u{1F530}']) {
    if (!process.argv.includes('--remove')) set(classes + ext, type);
    else if ((reg('query', classes + ext, '/ve').stdout || '').includes(type)) reg('delete', classes + ext, '/f');
  }
  if (process.argv.includes('--remove')) {
    reg('delete', classes + type, '/f');
    console.log('RuXt file type removed.');
  } else {
    set(classes + type, 'RuXt agent package');
    set(`${classes}${type}\\DefaultIcon`, `"${path.join(root, 'launcher', 'file-icons', 'ruxt-agent.ico')}",0`);
    set(`${classes}${type}\\shell\\open\\command`, app ? `"${app}" "%1"`
      : `"${process.execPath}" "${path.join(__dirname, 'open-ruxt-package.cjs')}" --port ${port} --helper-port ${helperPort} "%1"`);
    console.log(`Done: .ruxt files open in RuXt (port ${port}). The new icon may show only after you sign in to Windows again.`);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
