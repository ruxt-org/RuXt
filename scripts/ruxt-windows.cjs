'use strict';
// Installs or removes RuXt on Windows. Run by "Install RuXt.bat" and "Uninstall RuXt.bat".
//   node ruxt-windows.cjs install     copies this unzipped RuXt to %USERPROFILE%\RuXt\workspace and starts it
//   node ruxt-windows.cjs uninstall   saves a backup if wanted, then removes RuXt
//   node ruxt-windows.cjs store       Microsoft Store version: RuXt.exe in the app package runs this on every start
// Every step is shown in the window. RuXt is asked to close by itself; other programs are never closed.
// The Windows ZIP brings Node.js, Python and the database part in the folders beside ruxt-workspace. Then nothing is
// downloaded and no other program is installed: they go into the RuXt folder (.node and .python).
// Without those folders (the create-ruxt command) npm gets the database part, and winget gets Python if it is missing.
// The Windows ZIP also has ruxt-app: RuXt.exe (release/windows/control-center.c), the Control Center as a real app.
// It goes to %USERPROFILE%\RuXt\app and is what the Start menu, Installed apps and .ruxt files use.
// The uninstaller runs from a copy in the temporary folder, so this file uses nothing else from RuXt.
// RuXt-Setup.exe (release/windows/setup.c, also what winget runs) unpacks the Windows ZIP and runs "install" with
// RUXT_YES=1 and RUXT_SETUP=1.
// The "create-ruxt" command (release/create-ruxt) runs it too, with RUXT_YES=1: an AI tool is at the keyboard, so
// nothing waits for an answer, and RUXT_START_ALONE=1: RuXt must stay open when that tool closes.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const env = process.env;
// Node.js may have been installed a moment ago, so Windows does not know its place in this window yet.
env.PATH = path.dirname(process.execPath) + path.delimiter + (env.PATH || '');
const USER = env.USERPROFILE || os.homedir();
const HOME = path.resolve(env.RUXT_HOME || path.join(USER, 'RuXt'));
const WS = path.join(HOME, 'workspace');
const VENV = path.join(HOME, '.venv');
const PORT = Number(env.RUXT_WORKSPACE_PORT) || 12345;
const HELPER_PORT = Number(env.RUXT_HELPER_PORT) || 54321;
const DASHBOARD = `http://127.0.0.1:${PORT}`;
const HELPER = `http://127.0.0.1:${HELPER_PORT}`;
const VENV_PYTHON = path.join(VENV, 'Scripts', 'python.exe');
// Node versions the database part (better-sqlite3) has a ready-made Windows build for.
const NODE_OK = [22, 24, 25, 26];
const inside = (file, folder) => path.resolve(file).toLowerCase().startsWith(path.resolve(folder).toLowerCase() + path.sep);

const say = (text = '') => console.log(text);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const exists = (file) => fs.existsSync(file);
const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const mentions = (text, folder) => String(text || '').toLowerCase().includes(folder.toLowerCase());
class Stop extends Error {}
// The Node.js an uninstall moved out of the RuXt folder. "Uninstall RuXt.bat" deletes it, and so does the next run of this file.
const SPARE_NODE = 'ruxt-old-node-';
function clearSpareNode() {
  for (const name of fs.readdirSync(os.tmpdir())) if (name.startsWith(SPARE_NODE)) { try { fs.unlinkSync(path.join(os.tmpdir(), name)); } catch (_) {} }
}

let lines = null;
const waiting = [];
const nobodyAnswers = () => env.RUXT_YES === '1' || Boolean(lines?.closed);
function ask(question) {
  if (env.RUXT_YES === '1') { say(question); return Promise.resolve(''); }
  if (!lines) {
    lines = { queue: [], closed: false };
    const reader = require('node:readline').createInterface({ input: process.stdin });
    reader.on('line', (line) => (waiting.length ? waiting.shift()(line) : lines.queue.push(line)));
    reader.on('close', () => { lines.closed = true; while (waiting.length) waiting.shift()(''); });
  }
  process.stdout.write(question);
  if (lines.queue.length) return Promise.resolve(lines.queue.shift());
  return lines.closed ? Promise.resolve('') : new Promise((resolve) => waiting.push(resolve));
}

async function getJson(url, options = {}) {
  try {
    const reply = await fetch(url, { signal: AbortSignal.timeout(options.timeout || 2500), ...options });
    return { status: reply.status, body: await reply.json().catch(() => ({})) };
  } catch (_) { return null; }
}
const dashboard = async () => { const reply = await getJson(`${DASHBOARD}/api/version`); return reply ? { ...reply.body, status: reply.status } : null; };
const helper = async () => { const reply = await getJson(`${HELPER}/status`); return reply?.body?.helper ? reply.body : null; };

// ---- stopping RuXt -------------------------------------------------------------------------

// The program listening on one of RuXt's own ports, when it is RuXt's "offline" page.
function listenerOn(port) {
  const out = spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8', windowsHide: true }).stdout || '';
  for (const line of out.split(/\r?\n/)) {
    const part = line.trim().split(/\s+/);
    if (part.length >= 5 && part[1].endsWith(`:${port}`) && /:0$/.test(part[2]) && Number(part.at(-1)) > 0) return Number(part.at(-1));
  }
  return 0;
}
function endProcess(pid) {
  if (!pid || pid === process.pid) return;
  try { process.kill(pid); } catch (_) {}
}
// Stops this RuXt. Newer ones close by themselves when asked; for older ones the process numbers RuXt itself reports are ended.
// Returns false when RuXt on these ports runs from another folder.
async function stopRuXt(folder) {
  await closeApp(folder);
  const info = await helper();
  if (info) {
    if (info.workspaceRoot && !same(info.workspaceRoot, folder)) return false;
    const reply = await getJson(`${HELPER}/exit`, { method: 'POST', timeout: 30000 });
    if (reply?.status !== 200) {
      await getJson(`${HELPER}/stop`, { method: 'POST', timeout: 30000 });
      endProcess(Number(info.helperPid));
    }
    for (let i = 0; i < 20 && await helper(); i += 1) await wait(300);
  }
  for (let i = 0; i < 5; i += 1) {
    const now = await dashboard();
    if (!now) break;
    if (now.stub) endProcess(listenerOn(PORT));
    else if (now.app === 'ruxt-dashboard') endProcess(Number(now.pid));
    await wait(500);
  }
  return true;
}
async function portsFree() {
  for (const port of [PORT, HELPER_PORT]) {
    for (let i = 0; listenerOn(port); i += 1) {
      if (i === 10) throw new Stop(`Another program is using port ${port}, which RuXt needs. Restart the PC, then run this again.`);
      await wait(500);
    }
  }
}

// ---- files ---------------------------------------------------------------------------------

// Windows keeps a folder locked for a moment after a program using it closes.
async function rename(from, to, tries = 12) {
  for (let i = 1; ; i += 1) {
    try { fs.renameSync(from, to); return; } catch (error) {
      if (i >= tries) throw error;
      await wait(Math.min(300 * i, 1500));
    }
  }
}
// Plain copy and delete, file by file. Node's own cpSync and rmSync can end the whole program on an
// unreadable file or an unusual folder name, and then RuXt could not be put back.
function copy(from, to, skip = '') {
  if (!fs.statSync(from).isDirectory()) { fs.copyFileSync(from, to); return; }
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) if (name !== skip) copy(path.join(from, name), path.join(to, name), skip);
}
function removeOnce(item) {
  let info;
  try { info = fs.lstatSync(item); } catch (_) { return; }
  if (info.isDirectory()) {
    for (const name of fs.readdirSync(item)) removeOnce(path.join(item, name));
    fs.rmdirSync(item);
    return;
  }
  // Windows refuses to delete read-only files.
  try { fs.unlinkSync(item); } catch (_) { fs.chmodSync(item, 0o666); fs.unlinkSync(item); }
}
async function remove(folder) {
  for (let i = 1; exists(folder) && i <= 6; i += 1) {
    try { removeOnce(folder); } catch (_) { await wait(400 * i); }
  }
  return !exists(folder);
}
// Bring the user's own files into the new copy: data (chats, settings, memory), outputs, and agents RuXt doesn't ship.
function keepUserFiles(old) {
  for (const name of ['data', 'outputs']) {
    if (!exists(path.join(old, name))) continue;
    removeOnce(path.join(WS, name));
    copy(path.join(old, name), path.join(WS, name));
  }
  if (exists(path.join(old, 'agents'))) {
    fs.mkdirSync(path.join(WS, 'agents'), { recursive: true });
    for (const name of fs.readdirSync(path.join(old, 'agents'))) {
      if (!exists(path.join(WS, 'agents', name))) copy(path.join(old, 'agents', name), path.join(WS, 'agents', name));
    }
  }
  const owner = 'ruxt-owner.json';
  if (exists(path.join(old, owner)) && !exists(path.join(WS, owner))) fs.copyFileSync(path.join(old, owner), path.join(WS, owner));
}

// ---- Python and npm ------------------------------------------------------------------------

function realPython(exe, args = []) {
  // Windows puts a "python" in WindowsApps that only opens the Store.
  if (/\\WindowsApps\\/i.test(exe)) return null;
  const run = spawnSync(exe, [...args, '-c', 'import sys,venv; print("%d.%d|%s" % (sys.version_info[0], sys.version_info[1], sys.executable))'], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
  const found = /^(\d+)\.(\d+)\|(.+)$/m.exec(String(run.stdout || '').trim());
  if (run.status !== 0 || !found || Number(found[1]) !== 3 || Number(found[2]) < 10 || /\\WindowsApps\\/i.test(found[3])) return null;
  return { exe: found[3].trim(), version: `${found[1]}.${found[2]}` };
}
function findPython() {
  const local = env.LOCALAPPDATA || path.join(USER, 'AppData', 'Local');
  const programs = env.ProgramFiles || 'C:\\Program Files';
  const tries = [['py', ['-3']], [path.join(local, 'Programs', 'Python', 'Launcher', 'py.exe'), ['-3']]];
  // A Python that the RuXt command put in RuXt's own folder.
  tries.push([path.join(HOME, '.python', 'python.exe'), []]);
  for (const name of ['Python313', 'Python312', 'Python314', 'Python311', 'Python310']) {
    tries.push([path.join(local, 'Programs', 'Python', name, 'python.exe'), []], [path.join(programs, name, 'python.exe'), []]);
  }
  tries.push(['python', []], ['python3', []]);
  for (const [exe, args] of tries) {
    if (path.isAbsolute(exe) && !exists(exe)) continue;
    const found = realPython(exe, args);
    if (found) return found;
  }
  return null;
}
async function needPython() {
  let python = findPython();
  if (python) return python;
  say('  RuXt needs Python, and it is not on this PC.');
  const site = 'Install Python 3.12 from https://www.python.org/downloads/ then run this again.';
  if (!/^(y|yes|)$/i.test((await ask('  Install it now with Windows’ own app installer (winget)? [Y/n] ')).trim())) throw new Stop(site);
  const run = spawnSync('winget', ['install', '--exact', '--id', 'Python.Python.3.12', '--source', 'winget', '--accept-package-agreements', '--accept-source-agreements'], { stdio: 'inherit' });
  if (run.error) throw new Stop(`Windows’ app installer (winget) is not on this PC. ${site}`);
  python = findPython();
  if (!python) throw new Stop(`Python could not be installed. ${site}`);
  return python;
}
function npmInstall(folder) {
  const options = { cwd: folder, stdio: 'inherit' };
  const args = ['install', '--omit=dev', '--no-fund', '--no-audit'];
  const cli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  const run = exists(cli) ? spawnSync(process.execPath, [cli, ...args], options) : spawnSync(`npm.cmd ${args.join(' ')}`, { ...options, shell: true });
  if (run.status !== 0) throw new Stop('RuXt’s parts could not be downloaded. Check the internet connection, then run this again.');
  checkDatabase(folder, process.execPath);
}
function checkDatabase(folder, node) {
  const test = spawnSync(node, ['-e', "const D=require('better-sqlite3');new D(':memory:').prepare('select 1').get()"], { cwd: folder, encoding: 'utf8' });
  // Smart App Control and company rules stop files without a known signature. RuXt does not work around them.
  if (/Application Control|blocked by|group policy/i.test(String(test.stderr || ''))) throw new Stop(`Windows blocked a part of RuXt on this PC (Smart App Control or a company rule). Nothing was changed.\n  Please send a picture of this window to ${env.RUXT_STORE === '1' ? 'https://ruxt.org/support/' : 'the person who gave you RuXt'}.`);
  if (test.status !== 0) throw new Stop(`RuXt’s database part does not start on this PC:\n  ${String(test.stderr || '').trim().split('\n').filter((line) => /error/i.test(line))[0] || 'unknown reason'}`);
}

// ---- the parts in the Windows ZIP ------------------------------------------------------------

const PART_FILE = 'ruxt-part.txt'; // says which version a part is and where it came from
const partName = (folder) => { try { return fs.readFileSync(path.join(folder, PART_FILE), 'utf8').trim(); } catch (_) { return ''; } };
function bundledParts(source) {
  const beside = path.dirname(source);
  const node = path.join(beside, 'ruxt-node'), python = path.join(beside, 'ruxt-python');
  return exists(path.join(node, 'node.exe')) && exists(path.join(python, 'python.exe')) && exists(path.join(source, 'node_modules'))
    ? [{ from: node, to: path.join(HOME, '.node') }, { from: python, to: path.join(HOME, '.python') }] : null;
}
// Puts the new parts in place and returns a function that brings the old ones back.
async function placeParts(parts) {
  const undo = [];
  const back = async () => { for (const step of undo.reverse()) { try { await step(); } catch (_) {} } };
  try {
    for (const { to } of parts) {
      if (exists(to)) {
        try { await rename(to, `${to}.old`); } catch (_) {
          // An AI tool may be using it right now. The same version can stay.
          if (partName(to) && partName(to) === partName(`${to}.new`)) { await remove(`${to}.new`); continue; }
          throw new Stop(`Windows says a program still uses ${to}. Close your AI tools, then run this again.`);
        }
        undo.push(() => rename(`${to}.old`, to));
      }
      await rename(`${to}.new`, to);
      undo.push(() => remove(to));
    }
    // RuXt's Python environment must belong to the Python that was just put in place.
    if (exists(VENV)) { await rename(VENV, `${VENV}.old`); undo.push(() => rename(`${VENV}.old`, VENV)); }
    undo.push(() => remove(VENV));
    makeVenv(path.join(HOME, '.python', 'python.exe'));
  } catch (error) { await back(); throw error; }
  return back;
}
// ---- RuXt.exe, the Control Center app ----
const appFolderOf = (folder) => path.join(path.dirname(path.resolve(folder)), 'app');
const APP_DIR = path.join(HOME, 'app');
const APP_EXE = path.join(APP_DIR, 'RuXt.exe');
const bundledApp = (source) => { const from = path.join(path.dirname(source), 'ruxt-app'); return exists(path.join(from, 'RuXt.exe')) ? from : ''; };
// Puts RuXt.exe and its files in place. Windows can't replace a running program but can move it, so a file
// that is in use is moved aside first and removed at the next install.
function placeApp(from) {
  try {
    fs.mkdirSync(APP_DIR, { recursive: true });
    for (const name of fs.readdirSync(APP_DIR)) if (/\.old-\d+$/.test(name)) { try { fs.unlinkSync(path.join(APP_DIR, name)); } catch (_) {} }
    for (const name of fs.readdirSync(from)) {
      const to = path.join(APP_DIR, name);
      if (exists(to)) { try { fs.unlinkSync(to); } catch (_) { fs.renameSync(to, `${to}.old-${Date.now()}`); } }
      fs.copyFileSync(path.join(from, name), to);
    }
    return true;
  } catch (error) {
    say(`  The RuXt app could not be added (${error.message}). RuXt works without it.`);
    return false;
  }
}
// Closes an open RuXt.exe window of this RuXt the way its close button does. Nothing is forced.
async function closeApp(folder) {
  const pid = Number(readText(path.join(appFolderOf(folder), 'RuXt.pid')));
  if (!pid || pid === process.pid) return;
  const task = spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true });
  if (!/^"RuXt\.exe"/i.test(String(task.stdout || '').trim())) return;
  spawnSync('taskkill', ['/PID', String(pid)], { windowsHide: true });
  for (let i = 0; i < 20; i += 1) {
    try { process.kill(pid, 0); } catch (_) { return; }
    await wait(250);
  }
}
async function clearSpares(...endings) {
  for (const name of ['.node', '.python', '.venv']) for (const end of endings) await remove(path.join(HOME, name + end));
}
function makeVenv(python) {
  // RuXt uses no extra Python packages, so pip is left out.
  const run = spawnSync(python, ['-m', 'venv', '--without-pip', VENV], { encoding: 'utf8', windowsHide: true });
  if (run.status !== 0 || !exists(VENV_PYTHON)) throw new Stop(`Python could not prepare RuXt’s folder: ${String(run.stderr || run.stdout || run.error?.message || '').trim().slice(0, 300)}`);
}

// ---- install -------------------------------------------------------------------------------

// Registers RuXt to start when you sign in to Windows, and starts it now.
async function startRuXt() {
  // Settings an AI tool or npm gives only to its own commands must not reach RuXt.
  const own = Object.fromEntries(Object.entries(env).filter(([name]) => !/^(npm_|CLAUDECODE$|CLAUDE_CODE_|CODEX_(?!HOME$|BIN$)|CURSOR_(?!API_KEY$)|RUXT_YES$)/i.test(name)));
  // Use RuXt's own Node.js, not the one in the unzipped folder, which may be deleted later.
  const ownNode = path.join(HOME, '.node');
  if (exists(path.join(ownNode, 'node.exe'))) {
    const key = Object.keys(own).find((name) => name.toUpperCase() === 'PATH') || 'PATH';
    own[key] = [ownNode, ...String(own[key] || '').split(path.delimiter).filter((item) => item && !same(item, path.dirname(process.execPath)))].join(path.delimiter);
  }
  const settings = { ...own, RUXT_HOME: HOME, RUXT_WORKSPACE_ROOT: WS, RUXT_WORKSPACE_PORT: String(PORT), RUXT_HELPER_PORT: String(HELPER_PORT), PYTHONUTF8: '1' };
  const run = spawnSync(VENV_PYTHON, [path.join(WS, 'helper', 'install_autostart.py'), 'install', '--workspace', WS], { cwd: WS, env: settings, encoding: 'utf8', windowsHide: true });
  if (run.status !== 0) say(`  RuXt could not be set to start with Windows: ${String(run.stderr || run.error?.message || '').trim().slice(0, 300)}`);
  for (let i = 0; i < 40 && !(await helper()); i += 1) await wait(300);
  if (!(await helper())) return false;
  const started = await getJson(`${HELPER}/start`, { method: 'POST', timeout: 90000 });
  if (started?.body?.error) say(`  ${started.body.error}`);
  for (let i = 0; i < 60; i += 1) {
    const now = await dashboard();
    if (now?.build && !now.stub) return true;
    await wait(500);
  }
  return false;
}
function openBrowser(url) {
  if (env.RUXT_NO_BROWSER === '1') return;
  const places = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean);
  const exe = [['Google', 'Chrome', 'Application', 'chrome.exe'], ['Microsoft', 'Edge', 'Application', 'msedge.exe']]
    .flatMap((parts) => places.map((place) => path.join(place, ...parts))).find(exists);
  const child = exe ? spawn(exe, [url], { detached: true, stdio: 'ignore' }) : spawn('explorer.exe', [url], { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
}

async function install() {
  const source = path.resolve(__dirname, '..');
  const version = fs.readFileSync(path.join(source, 'VERSION'), 'utf8').trim();
  say(`RuXt ${version}`);
  say(`It will be installed in ${HOME}`);
  say();
  if (exists(path.join(source, 'scripts', 'package-fresh.sh'))) throw new Stop('This is a RuXt development copy, so it is not installed from here.');
  if (same(source, WS)) throw new Stop('RuXt is already installed here. To install it again, download the RuXt ZIP and run Install RuXt from it.');
  if (!NODE_OK.includes(Number(process.versions.node.split('.')[0]))) throw new Stop(`RuXt does not work with Node.js ${process.versions.node} on Windows. Install Node.js 24 from https://nodejs.org/ then run this again.`);

  const installed = readText(path.join(WS, 'VERSION'));
  if (env.RUXT_SETUP === '1' && installed && newer(installed, version)) throw new Stop(`This PC already has RuXt ${installed}, which is newer than this one (${version}). Nothing was changed.`);

  const parts = bundledParts(source);
  let python = null;
  if (parts) {
    say('1 of 5  Checking the parts in this folder');
    for (const { from } of parts) say(`  ${partName(from).split('\n')[0]}`);
    if (!realPython(path.join(parts[1].from, 'python.exe'))) throw new Stop('Windows did not start Python, which RuXt needs. Nothing was installed. Please send a picture of this window to the person who gave you RuXt.');
  } else {
    say('1 of 5  Checking Python');
    python = await needPython();
    say(`  Python ${python.version} and Node.js ${process.versions.node} are ready.`);
  }

  // The new copy is finished completely before the installed RuXt is touched.
  say('2 of 5  Copying RuXt');
  const fresh = path.join(HOME, 'workspace.new');
  fs.mkdirSync(HOME, { recursive: true });
  if (!(await remove(fresh))) throw new Stop(`Could not empty ${fresh}. Close programs that use it, then run this again.`);
  copy(source, fresh, parts ? '' : 'node_modules');

  if (parts) {
    say('3 of 5  Copying its parts (this can take a minute)');
    await clearSpares('.new');
    for (const { from, to } of parts) copy(from, `${to}.new`);
    checkDatabase(fresh, path.join(HOME, '.node.new', 'node.exe'));
  } else {
    say('3 of 5  Getting RuXt’s parts (this can take a few minutes)');
    npmInstall(fresh);
  }

  say('4 of 5  Putting RuXt in place');
  if (!(await stopRuXt(WS))) throw new Stop('Another RuXt is running from a different folder. Close it, then run this again.');
  await portsFree();
  if (!parts && (!exists(VENV_PYTHON) || !realPython(VENV_PYTHON))) {
    await remove(VENV);
    makeVenv(python.exe);
  }
  let old = '';
  if (exists(WS)) {
    const aside = path.join(HOME, `workspace.bak-install-${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}`);
    for (;;) {
      try { await rename(WS, aside); old = aside; break; } catch (error) {
        say(`  Windows says a program still uses ${WS}.`);
        if (/^(n|no)$/i.test((await ask('  Close windows that show RuXt files, then press Enter to try again (or type N to stop). ')).trim()) || nobodyAnswers()) {
          await startRuXt();
          throw new Stop('RuXt was not changed. Restart the PC, then run this again.');
        }
      }
    }
  }
  let partsBack = async () => {};
  try {
    if (parts) { await clearSpares('.old'); partsBack = await placeParts(parts); }
    await rename(fresh, WS);
    if (old) keepUserFiles(old);
  } catch (error) {
    await partsBack();
    if (old) {
      await remove(WS);
      await rename(old, WS);
      await startRuXt();
      throw new Stop(`The new version could not be put in place, so your RuXt was put back as it was. (${error.message})`);
    }
    throw error;
  }
  if (old) {
    say('  Your chats, settings, agents and files were kept.');
    say(`  The previous version is in ${old}`);
    for (const name of fs.readdirSync(HOME)) if (name.startsWith('workspace.bak-install-') && !same(path.join(HOME, name), old)) await remove(path.join(HOME, name));
  }

  if (parts) await clearSpares('.old', '.new');

  say('5 of 5  Starting RuXt');
  if (!(await startRuXt())) throw new Stop(`RuXt is installed but did not start. Open ${path.join(WS, 'launcher')} and double-click Start RuXt. If that fails, send the file ${path.join(env.LOCALAPPDATA || '', 'RuXt', 'logs', 'helper.log')}.`);
  const app = bundledApp(source) && placeApp(bundledApp(source)) ? APP_EXE : '';
  addFileType(app);
  addAppEntry(version, app);
  const inStartMenu = addStartMenu(app);
  say();
  say(`RuXt is running: ${DASHBOARD}`);
  say('It starts by itself when you sign in to Windows. You can turn that off in Task Manager > Startup apps.');
  if (inStartMenu) say('To open RuXt again, choose RuXt in the Start menu.');
  say('To remove RuXt later: Settings > Workspace > Uninstall RuXt.');
  if (env.RUXT_NO_BROWSER !== '1') {
    // RuXt.exe shows the Control Center and opens the dashboard in Chrome or Edge itself, so it is not opened twice.
    if (app) { const child = spawn(app, [], { detached: true, stdio: 'ignore' }); child.on('error', () => {}); child.unref(); }
    else await getJson(`${HELPER}/open-control-center`, { method: 'POST', timeout: 10000 });
  }
  if (!app) openBrowser(`${DASHBOARD}/`);
}

// ---- Microsoft Store version ---------------------------------------------------------------

// The app package is read-only and holds node\\, python\\ and app\\ (this copy of RuXt, with node_modules). RuXt works in
// %USERPROFILE%\\RuXt\\workspace, because agents need a normal folder for their files. Node.js, Python and node_modules
// always run from the package, so every program file RuXt brings stays covered by the Store's signature.
const STORE_MARK = 'ruxt-store.txt'; // in the workspace: which Store version it came from
const ASK_FIRST = 10; // RuXt.exe asks before it replaces a RuXt that was installed another way
const readText = (file) => { try { return fs.readFileSync(file, 'utf8').trim(); } catch (_) { return ''; } };
const newer = (a, b) => { const [x, y] = [a, b].map((v) => v.split('.').map(Number)); for (let i = 0; i < 3; i += 1) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

async function startStoreRuXt(app) {
  if (!(await helper())) {
    const python = ['pythonw.exe', 'python.exe'].map((name) => path.join(app, '..', 'python', name)).find(exists);
    if (!python) throw new Stop('A part of RuXt is missing. In Windows Settings > Apps > RuXt > Advanced options, press Repair.');
    const child = spawn(python, [path.join(WS, 'helper', 'ruxt_helper.py')], { cwd: WS, detached: true, stdio: 'ignore', windowsHide: true, env: {
      ...env, RUXT_STORE: '1', RUXT_NODE: process.execPath, NODE_PATH: path.join(app, 'node_modules'), RUXT_HOME: HOME, RUXT_WORKSPACE_ROOT: WS,
      RUXT_WORKSPACE_PORT: String(PORT), RUXT_HELPER_PORT: String(HELPER_PORT), PYTHONUTF8: '1', PYTHONDONTWRITEBYTECODE: '1' } });
    child.on('error', () => {});
    child.unref();
    for (let i = 0; i < 60 && !(await helper()); i += 1) await wait(250);
    if (!(await helper())) return false;
  }
  await getJson(`${HELPER}/start`, { method: 'POST', timeout: 90000 });
  for (let i = 0; i < 60; i += 1) {
    const now = await dashboard();
    if (now?.build && !now.stub) return true;
    await wait(500);
  }
  return false;
}
async function storePutInPlace(app, old) {
  checkDatabase(app, process.execPath);
  const fresh = path.join(HOME, 'workspace.new');
  fs.mkdirSync(HOME, { recursive: true });
  if (!(await remove(fresh))) throw new Stop(`Could not empty ${fresh}. Restart the PC, then open RuXt again.`);
  copy(app, fresh, 'node_modules');
  if (!(await stopRuXt(WS))) throw new Stop('Another RuXt is running from a different folder. Close it, then open RuXt again.');
  await portsFree();
  let aside = '';
  if (old) {
    aside = path.join(HOME, `workspace.bak-install-${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}`);
    try { await rename(WS, aside); } catch (_) {
      await remove(fresh);
      throw new Stop(`Windows says a program still uses ${WS}. Close windows that show RuXt files, then open RuXt again.`);
    }
  }
  try {
    await rename(fresh, WS);
    if (aside) keepUserFiles(aside);
    fs.writeFileSync(path.join(WS, STORE_MARK), `${readText(path.join(app, 'VERSION'))}\n`);
  } catch (error) {
    if (aside) { await remove(WS); await rename(aside, WS); }
    throw new Stop(`The new version could not be put in place, so your RuXt was put back as it was. (${error.message})`);
  }
  removeFileType(WS, true); // the Store version has its own, which this one would hide
  removeAppEntry(WS, true);
  removeLoginStart(WS); // the sign-in start of a RuXt installed another way; the Store version has its own in Startup apps
  await remove(APP_DIR); // RuXt.exe of the ZIP version: the Store version has its own
  for (const name of fs.readdirSync(HOME)) if (name.startsWith('workspace.bak-install-') && name !== path.basename(aside)) await remove(path.join(HOME, name));
}
async function store() {
  const app = path.resolve(__dirname, '..');
  const version = readText(path.join(app, 'VERSION'));
  const quiet = process.argv.includes('--background');
  const file = process.argv.slice(3).find((item) => !item.startsWith('--'));
  const old = exists(WS) ? (readText(path.join(WS, 'VERSION')) || '0.0.0') : '';
  const mark = old ? readText(path.join(WS, STORE_MARK)) : '';
  // A development copy must never be replaced.
  if (exists(path.join(WS, 'scripts', 'package-fresh.sh'))) throw new Stop(`${WS} is a RuXt development copy. Nothing was changed.`);
  if (!old || mark !== version) {
    if (old && !mark) {
      if (quiet) return; // never take over another RuXt without asking
      if (env.RUXT_STORE_OK !== '1') { process.exitCode = ASK_FIRST; return; }
    }
    if (old && newer(old, version)) throw new Stop(`This PC already has RuXt ${old}, which is newer than this one (${version}). Nothing was changed. Update RuXt in the Microsoft Store, then open it again.`);
    await storePutInPlace(app, old);
  }
  if (!(await startStoreRuXt(app))) throw new Stop(`RuXt did not start. Restart the PC and open it again. If that does not help, write to https://ruxt.org/support/ and add the file ${path.join(HOME, 'logs', 'workspace-server.log')}.`);
  if (quiet || env.RUXT_NO_BROWSER === '1') return;
  if (file) { const run = spawnSync(process.execPath, [path.join(WS, 'scripts', 'open-ruxt-package.cjs'), '--port', String(PORT), file], { encoding: 'utf8', windowsHide: true, input: '\n' }); if (run.status) throw new Stop(String(run.stderr || '').split('Press Enter')[0].trim()); return; }
  // The app window is the Control Center; RuXt itself (the dashboard) opens in the browser. RuXt.exe of the Store package
  // (release/windows/control-center.c) is that window itself and sets RUXT_STORE_APP; only an older RuXt.exe needs the helper to open one.
  if (env.RUXT_STORE_APP !== '1') await getJson(`${HELPER}/open-control-center`, { method: 'POST', timeout: 10000 });
  await getJson(`${HELPER}/open-app`, { method: 'POST', timeout: 90000 });
}

// ---- uninstall -----------------------------------------------------------------------------

const reg = (...args) => spawnSync('reg', args, { encoding: 'utf8', windowsHide: true });
function downloadsFolder() {
  const out = reg('query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders', '/v', '{374DE290-123F-4565-9164-39C4925E467B}').stdout || '';
  const value = /REG_(?:EXPAND_)?SZ\s+(.+)/.exec(out)?.[1]?.trim().replace(/%([^%]+)%/g, (all, name) => env[name] || all);
  return value && exists(value) ? value : path.join(USER, 'Downloads');
}
function removeLoginStart(folder) {
  let other = false;
  const startup = path.join(env.APPDATA || path.join(USER, 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
  for (const name of ['RuXtHelper.cmd', 'RuXtHelper.vbs', 'RuXtDashboardKeeper.vbs']) {
    const file = path.join(startup, name);
    if (!exists(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    if (mentions(text, folder) || mentions(text, HOME)) { fs.rmSync(file, { force: true }); say('  It no longer starts with Windows.'); } else other = true;
  }
  const task = spawnSync('schtasks', ['/Query', '/TN', 'RuXtHelper', '/XML'], { encoding: 'utf8', windowsHide: true });
  if (task.status === 0) {
    if (mentions(task.stdout, HOME)) spawnSync('schtasks', ['/Delete', '/TN', 'RuXtHelper', '/F'], { windowsHide: true }); else other = true;
  }
  return other;
}
// .ruxt files get the RuXt agent icon and open in RuXt: this user's own file types only, written with Windows' own "reg".
// With the RuXt app, a double-click runs RuXt.exe, so Windows names RuXt as the program that opens them.
function addFileType(app = '') {
  const now = reg('query', 'HKCU\\Software\\Classes\\RuXt.AgentPackage\\shell\\open\\command', '/ve').stdout || '';
  if (/open-ruxt-package|RuXt\.exe/i.test(now) && !mentions(now, HOME)) return; // another RuXt on this PC opens them
  // With the installed Node.js, not the one in the download folder: the file type keeps its address.
  const own = path.join(HOME, '.node', 'node.exe');
  const run = spawnSync(exists(own) ? own : process.execPath, [path.join(WS, 'scripts', 'register-file-type.cjs'), '--port', String(PORT), '--helper-port', String(HELPER_PORT), ...(app ? ['--app', app] : [])], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  if (run.status === 0) say('  RuXt agent files (.ruxt) now have the RuXt icon and open in RuXt.');
  else say('  The icon for RuXt agent files (.ruxt) could not be set. RuXt works without it.');
}
function removeFileType(folder, quiet = false) {
  const classes = 'HKCU\\Software\\Classes\\';
  const command = reg('query', `${classes}RuXt.AgentPackage\\shell\\open\\command`, '/ve').stdout || '';
  if (!mentions(command, folder) && !mentions(command, appFolderOf(folder))) return;
  for (const ext of ['.ruxt', '.\u{1F530}']) {
    if ((reg('query', classes + ext, '/ve').stdout || '').includes('RuXt.AgentPackage')) reg('delete', classes + ext, '/f');
  }
  reg('delete', `${classes}RuXt.AgentPackage`, '/f');
  if (!quiet) say('  RuXt agent files (.ruxt) no longer open in RuXt.');
}
// RuXt in Windows Settings > Apps > Installed apps, for this user only. winget also finds RuXt there.
const APP_ENTRY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\RuXt';
function addAppEntry(version, app = '') {
  const bat = path.join(WS, 'launcher', 'Uninstall RuXt.bat');
  const cmd = env.ComSpec || env.COMSPEC || 'C:\\Windows\\System32\\cmd.exe';
  const values = {
    DisplayName: 'RuXt', DisplayVersion: version, Publisher: 'RuXt contributors', InstallLocation: HOME, DisplayIcon: app ? `${app},0` : path.join(WS, 'launcher', 'ruxt.ico'),
    URLInfoAbout: 'https://ruxt.org/', UninstallString: `"${cmd}" /d /s /c ""${bat}""`,
    // Asks nothing. It always saves a backup to Downloads first.
    QuietUninstallString: `"${cmd}" /d /s /c ""${bat}" /quiet"`
  };
  let ok = true;
  for (const [name, value] of Object.entries(values)) ok = reg('add', APP_ENTRY, '/v', name, '/t', 'REG_SZ', '/d', value, '/f').status === 0 && ok;
  for (const name of ['NoModify', 'NoRepair']) ok = reg('add', APP_ENTRY, '/v', name, '/t', 'REG_DWORD', '/d', '1', '/f').status === 0 && ok;
  if (!ok) say('  RuXt could not be added to the Installed apps list of Windows. RuXt works without it.');
}
// The "RuXt" icon in the Start menu. The shortcut file is written here directly, in Microsoft's published format
// ([MS-SHLLINK]), so the install needs no PowerShell or VBScript. It opens RuXt.exe, or without it "Start RuXt.bat"
// in a minimized window, the same as the shortcut RuXt-Setup.exe makes.
const startMenuLink = () => path.join(env.APPDATA || path.join(USER, 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'RuXt.lnk');
function shortcutBytes({ target, folder, icon, name, minimized = true }) {
  const number = (size, value) => { const out = Buffer.alloc(size); out.writeUIntLE(value, 0, size); return out; };
  const header = Buffer.alloc(76);
  header.writeUInt32LE(76, 0);
  Buffer.from('0114020000000000c000000000000046', 'hex').copy(header, 4);
  header.writeUInt32LE(0x2 | 0x4 | 0x10 | 0x40 | 0x80, 20); // target, name, working folder, icon, two-byte text
  header.writeUInt32LE(0x20, 24); // an ordinary file
  header.writeUInt32LE(minimized ? 7 : 1, 60); // start minimized, or as a normal window
  const volume = Buffer.concat([number(4, 17), number(4, 3), number(4, 0), number(4, 16), number(1, 0)]); // a fixed disk
  const plain = Buffer.from(`${target.replace(/[^\x20-\x7e]/g, '?')}\0\0`, 'latin1'); // the path, then an empty ending
  const wide = Buffer.from(`${target}\0\0`, 'utf16le');
  const pathAt = 36 + volume.length;
  const wideAt = pathAt + plain.length;
  const info = Buffer.concat([...[wideAt + wide.length, 36, 1, 36, pathAt, 0, wideAt - 1, wideAt, wideAt + wide.length - 2].map((value) => number(4, value)), volume, plain, wide]);
  const text = (value) => Buffer.concat([number(2, value.length), Buffer.from(value, 'utf16le')]);
  return Buffer.concat([header, info, text(name), text(folder), text(icon), number(4, 0)]);
}
function addStartMenu(app = '') {
  const link = startMenuLink();
  try {
    // A RuXt.lnk that belongs to something else stays as it is.
    if (exists(link) && ![0, 1].some((at) => mentions(fs.readFileSync(link).subarray(at).toString('utf16le'), HOME))) return false;
    fs.mkdirSync(path.dirname(link), { recursive: true });
    fs.writeFileSync(link, app
      ? shortcutBytes({ target: app, folder: APP_DIR, icon: app, name: 'RuXt Control Center', minimized: false })
      : shortcutBytes({ target: path.join(WS, 'launcher', 'Start RuXt.bat'), folder: WS, icon: path.join(WS, 'launcher', 'ruxt.ico'), name: 'Open RuXt' }));
    return true;
  } catch (_) {
    say('  RuXt could not be added to the Start menu. RuXt works without it.');
    return false;
  }
}
function removeAppEntry(folder, quiet = false) {
  if (mentions(reg('query', APP_ENTRY, '/v', 'UninstallString').stdout, folder)) {
    reg('delete', APP_ENTRY, '/f');
    if (!quiet) say('  It is no longer in the Installed apps list.');
  }
  // The Start menu shortcut. A shortcut holds its address as two-byte text.
  const link = startMenuLink();
  try {
    const bytes = fs.readFileSync(link);
    if ([bytes, bytes.subarray(1)].some((part) => mentions(part.toString('utf16le'), folder) || mentions(part.toString('utf16le'), appFolderOf(folder)))) fs.unlinkSync(link);
  } catch (_) {}
}
function looksLikeRuXt(folder) {
  const never = [USER, path.parse(USER).root, env.ProgramFiles, env['ProgramFiles(x86)'], env.WINDIR, env.APPDATA, env.LOCALAPPDATA].filter(Boolean);
  if (never.some((item) => same(item, folder))) return false;
  return exists(path.join(folder, 'workspace', 'helper', 'ruxt_helper.py')) || exists(path.join(folder, 'workspace', 'server.js')) || (exists(path.join(folder, '.venv')) && path.basename(folder).toLowerCase() === 'ruxt');
}

async function uninstall() {
  const folder = path.resolve(env.RUXT_WORKSPACE_ROOT || WS);
  if (Number(env.RUXT_UNINSTALL_DELAY) > 0) await wait(Number(env.RUXT_UNINSTALL_DELAY) * 1000);
  say(`Remove RuXt from ${HOME}`);
  if (exists(path.join(folder, 'scripts', 'package-fresh.sh'))) throw new Stop('This is a RuXt development copy. Nothing was removed.');
  if (!exists(HOME)) throw new Stop('RuXt is not installed there. Nothing was removed.');
  if (!looksLikeRuXt(HOME) || !same(path.dirname(folder), HOME)) throw new Stop(`${HOME} does not look like an installed RuXt. Nothing was removed.`);
  let backup = env.RUXT_UNINSTALL_BACKUP !== '0';
  if (env.RUXT_UNINSTALL_YES !== '1') {
    say();
    say('This removes RuXt and everything in it: your agents, chats, settings, memory key, saved AI keys,');
    say('and the files your agents made. Your AI tools and browsers stay, and so do a Node.js and Python you installed yourself.');
    if (exists(path.join(HOME, '.node', 'node.exe'))) say('RuXt’s own Node.js goes too. An AI tool you still want to use may then need Node.js from https://nodejs.org/');
    say();
    if (env.RUXT_UNINSTALL_BACKUP === undefined) backup = !/^(n|no)$/i.test((await ask('Save a backup of your agents, chats and files to Downloads first? [Y/n] ')).trim());
    if ((await ask('Type UNINSTALL to remove RuXt: ')).trim() !== 'UNINSTALL') { say('Cancelled. Nothing was removed.'); return; }
  }
  say('Closing RuXt...');
  const other = !(await stopRuXt(folder));
  if (other) say('  Another RuXt is running from a different folder. It stays.');
  let saved = '';
  if (backup) {
    say('Saving the backup...');
    const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString();
    saved = env.RUXT_UNINSTALL_BACKUP_TO || path.join(downloadsFolder(), `RuXt-backup-${now.slice(0, 10)}-${now.slice(11, 16).replace(':', '')}.zip`);
    // Older versions can't make this backup themselves, so "Uninstall RuXt" names the copy it came with.
    const tool = [env.RUXT_BACKUP_TOOL, path.join(folder, 'helper', 'ruxt_helper.py')].filter(Boolean).map((file) => path.resolve(file))
      .find((file) => exists(file) && fs.readFileSync(file, 'utf8').includes('"--backup-to"'));
    const python = exists(VENV_PYTHON) ? VENV_PYTHON : findPython()?.exe;
    const run = python && tool
      ? spawnSync(python, [tool, '--backup-to', saved], { cwd: os.tmpdir(), encoding: 'utf8', windowsHide: true, env: { ...env, RUXT_HOME: HOME, RUXT_WORKSPACE_ROOT: folder, PYTHONUTF8: '1' } })
      : { status: 1, stderr: tool ? 'Python is missing.' : 'This version is too old: use Uninstall RuXt from the newest ZIP on agent.ruxt.org.' };
    if (run.status !== 0 || !exists(saved) || !fs.statSync(saved).size) {
      if (!other) await startRuXt();
      throw new Stop(`The backup could not be saved, so RuXt was not removed. ${String(run.stderr || run.error?.message || '').trim().split('\n').pop().slice(0, 300)}\n  You can copy the folders data, agents and outputs from ${folder} yourself, then run this again without a backup.`);
    }
    say(`  Saved: ${saved}`);
  }
  say('Removing...');
  const hadApp = exists(path.join(appFolderOf(folder), 'RuXt.exe'));
  const otherLogin = removeLoginStart(folder);
  removeFileType(folder);
  removeAppEntry(folder);
  // Windows can't delete a running program but can move it: this is RuXt's own Node.js, running this file.
  if (inside(process.execPath, HOME)) { try { fs.renameSync(process.execPath, path.join(os.tmpdir(), `${SPARE_NODE}${process.pid}.exe`)); } catch (_) {} }
  if (!(await remove(HOME))) {
    const left = `${HOME}.old.${Date.now()}`;
    try { await rename(HOME, left, 4); say(`  Some files were in use. Delete ${left} after restarting the PC.`); } catch (_) { throw new Stop(`Some files in ${HOME} are still in use. Restart the PC, then delete that folder.`); }
  }
  if (!other && !otherLogin && env.LOCALAPPDATA) await remove(path.join(env.LOCALAPPDATA, 'RuXt'));
  say();
  say('RuXt is removed.');
  if (saved) say(`Your backup: ${saved}`);
  if (env.RUXT_STORE === '1') say('Now remove the app: Windows Settings > Apps > Installed apps > RuXt > Uninstall.');
  else if (!hadApp) say('If you installed the RuXt app from Chrome or Edge: open it, press the ... menu at the top, then Uninstall RuXt.');
}

const job = { install, uninstall, store }[process.argv[2]];
(async () => {
  if (!job || process.platform !== 'win32') throw new Stop('This file installs or removes RuXt on Windows: use "Install RuXt" or "Uninstall RuXt".');
  try { clearSpareNode(); } catch (_) {}
  await job();
})().catch(async (error) => {
  // Half-copied parts of a stopped install are of no use. The installed RuXt is not touched here.
  if (job === install) { await clearSpares('.new'); await remove(path.join(HOME, 'workspace.new')); }
  say();
  say(error instanceof Stop ? error.message : `Something went wrong: ${error.stack || error}`);
  process.exitCode = 1;
}).finally(async () => {
  if (env.RUXT_PAUSE === '1') { say(); await ask('Press Enter to close this window. '); }
  // The uninstaller's temporary copy removes itself.
  if (/^ruxt-uninstall/.test(path.basename(__filename))) fs.rmSync(__filename, { force: true });
  process.exit();
});
