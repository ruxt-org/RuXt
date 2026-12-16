'use strict';
// RuXt.exe, the Windows app (release/windows/control-center.c), is installed in <RuXt>\app, beside the workspace.
// Settings › Updates replaces only the workspace, so each workspace brings its own RuXt.exe in windows-app\
// (scripts/package-fresh.sh). This puts it in place when it differs: at every start of RuXt and right after an update.
// Only for an installed Windows app: the PWA version, the Store app, the Mac and the dev copy have no <RuXt>\app\RuXt.exe.
// Windows can't overwrite a running program but can rename it, so a file in use (an open Control Center) is moved
// aside as <name>.old-<time> and removed the next time. The open window keeps running; the next start is the new one.
const fs = require('fs');
const path = require('path');

function syncWindowsApp(workspace, { platform = process.platform, log = () => {} } = {}) {
  if (platform !== 'win32') return { changed: [] };
  const from = path.join(workspace, 'windows-app');
  const to = path.join(workspace, '..', 'app');
  if (!fs.existsSync(path.join(from, 'RuXt.exe')) || !fs.existsSync(path.join(to, 'RuXt.exe'))) return { changed: [] };
  for (const name of fs.readdirSync(to)) {
    if (/\.old-\d+$/.test(name)) { try { fs.unlinkSync(path.join(to, name)); } catch (_) {} }
  }
  const changed = [];
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    try {
      if (fs.existsSync(target) && fs.readFileSync(source).equals(fs.readFileSync(target))) continue;
      if (fs.existsSync(target)) {
        try { fs.unlinkSync(target); } catch (_) { fs.renameSync(target, `${target}.old-${Date.now()}`); }
      }
      fs.copyFileSync(source, target);
      changed.push(entry.name);
    } catch (error) {
      log(`The new ${entry.name} could not be put in place: ${error.message}`);
    }
  }
  if (changed.length) log(`Windows app updated: ${changed.join(', ')}`);
  return { changed };
}

module.exports = { syncWindowsApp };
