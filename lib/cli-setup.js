'use strict';
// User-started setup for AI command-line tools: install from each vendor's official installer,
// then sign in through Terminal. Nothing here runs on its own: every job starts from a click
// in Settings → AI Servers. Only the fixed commands in CATALOG can run; no input from the page
// is ever put into a command.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const HOME = os.homedir();
const WIN = process.platform === 'win32';
const USER_BIN = path.join(HOME, '.local', 'bin');
// npm --prefix puts Windows command wrappers in the prefix folder itself, not in its bin folder.
const NPM_PREFIX = path.join(HOME, '.local');

// The tools, their official installers and sign-in commands live in lib/ai-catalog.js.
const CATALOG = require('./ai-catalog').SETUP_TOOLS;

// Make commands installed to the user's folders findable by RuXt, even when RuXt was started without them on PATH.
function ensureUserPaths(env = process.env) {
  const extra = [...require('./ai-catalog').EXTRA_BIN_DIRS, USER_BIN, path.join(HOME, '.cursor', 'bin'), path.dirname(process.execPath),
    ...(WIN ? [NPM_PREFIX, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'cursor-agent')].filter(Boolean) : ['/opt/homebrew/bin', '/usr/local/bin'])];
  // Windows keeps PATH as "Path"; use whichever the environment has.
  const key = WIN ? (Object.keys(env).find((name) => name.toUpperCase() === 'PATH') || 'Path') : 'PATH';
  const parts = String(env[key] || '').split(path.delimiter).filter(Boolean);
  for (const dir of extra.reverse()) if (!parts.some((part) => WIN ? part.toLowerCase() === dir.toLowerCase() : part === dir)) parts.unshift(dir);
  for (const dir of require('./ai-catalog').FOUND_BIN_DIRS) if (!parts.includes(dir)) parts.push(dir);
  env[key] = parts.join(path.delimiter);
  return env[key];
}

// The first of these commands that a sign-in window would find, or ''. A link to a deleted file does not count.
function findCommand(names, env = process.env) {
  const own = { ...env };
  const dirs = ensureUserPaths(own).split(path.delimiter).filter(Boolean);
  for (const name of names) {
    for (const dir of dirs) {
      for (const file of WIN ? [`${name}.exe`, `${name}.cmd`, `${name}.bat`] : [name]) {
        try {
          const full = path.join(dir, file);
          if (!fs.statSync(full).isFile()) continue;
          fs.accessSync(full, fs.constants.X_OK);
          return name;
        } catch (_) {}
      }
    }
  }
  return '';
}

// [command, leading args, extra spawn options] that start npm.
function npmCommand() {
  if (WIN) {
    // Start npm's own script with this Node, so no cmd.exe is needed; fall back to npm.cmd (fixed arguments only).
    const cli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
    return fs.existsSync(cli) ? [process.execPath, [cli], {}] : ['npm.cmd', [], { shell: true }];
  }
  const beside = path.join(path.dirname(process.execPath), 'npm');
  return [fs.existsSync(beside) ? beside : 'npm', [], {}];
}

function createCliSetup({ catalog = CATALOG, log = null, onChange = () => {}, onSignIn = () => {}, timeoutMs = 10 * 60 * 1000, signInMs = 30 * 60 * 1000, env = process.env } = {}) {
  const jobs = new Map(); // id -> { id, status, log[], startedAt, endedAt, exitCode, error, child }
  const say = (level, msg, data) => { try { log?.[level]?.('cli-setup', msg, data); } catch (_) {} };

  function publicJob(job) {
    if (!job) return null;
    const { child, timer, ...rest } = job;
    return { ...rest, log: job.log.slice(-60) };
  }

  function catalogView() {
    return Object.fromEntries(Object.entries(catalog).map(([id, item]) => [id, {
      name: item.name, vendor: item.vendor, site: item.site,
      installCommand: item.install?.display || '',
      signIn: item.signIn ? { command: item.signIn.script, steps: item.signIn.steps } : null,
      keyNote: item.keyNote || ''
    }]));
  }

  function status() {
    return { catalog: catalogView(), jobs: Object.fromEntries([...jobs.entries()].map(([id, job]) => [id, publicJob(job)])) };
  }

  function install(id) {
    const item = catalog[id];
    if (!item) throw new Error('RuXt has no installer for this tool.');
    if (!item.install) throw new Error(`Install ${item.name} from its website: ${item.site}`);
    if (WIN && item.install.kind === 'shell') throw new Error(`${item.name} has no Windows installer RuXt can run. Install it from ${item.site}`);
    const running = jobs.get(id);
    if (running?.status === 'running') return publicJob(running);
    if ([...jobs.values()].some((job) => job.status === 'running')) throw new Error('Another install is still running. Wait for it to finish first.');
    fs.mkdirSync(WIN ? NPM_PREFIX : USER_BIN, { recursive: true });
    const childEnv = { ...env };
    ensureUserPaths(childEnv);
    for (const key of Object.keys(childEnv)) if (/^(CLAUDECODE|CLAUDE_CODE_|CLAUDE_AGENT_)/.test(key)) delete childEnv[key];
    const npm = npmCommand();
    const [bin, args, extraOptions = {}] = item.install.kind === 'npm'
      ? [npm[0], [...npm[1], 'install', '-g', '--prefix', NPM_PREFIX, '--no-fund', '--no-audit', item.install.pkg], npm[2]]
      : item.install.kind === 'powershell'
        ? ['powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', item.install.script]]
        : ['/bin/bash', ['-c', item.install.script]];
    const job = { id, name: item.name, status: 'running', command: item.install.display, log: [], startedAt: Date.now(), endedAt: null, exitCode: null, error: '' };
    jobs.set(id, job);
    const add = (chunk) => {
      // eslint-disable-next-line no-control-regex
      const text = String(chunk).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\r/g, '\n');
      for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) job.log.push(line.slice(0, 400));
      if (job.log.length > 400) job.log.splice(0, job.log.length - 400);
    };
    say('info', `Installing ${item.name}`, { command: item.install.display });
    let child;
    try {
      child = spawn(bin, args, { cwd: HOME, env: childEnv, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, ...extraOptions });
    } catch (error) {
      job.status = 'failed'; job.error = error.message; job.endedAt = Date.now(); onChange(id, publicJob(job));
      return publicJob(job);
    }
    job.child = child;
    child.stdout.on('data', add);
    child.stderr.on('data', add);
    job.timer = setTimeout(() => { if (job.status === 'running') { job.error = 'The installer took longer than 10 minutes, so RuXt stopped it.'; child.kill('SIGTERM'); } }, timeoutMs);
    const finish = (code, err) => {
      if (job.status !== 'running') return;
      clearTimeout(job.timer);
      job.exitCode = code;
      job.endedAt = Date.now();
      if (job.cancelled) { job.status = 'cancelled'; job.error = 'Install stopped.'; }
      // "curl … | bash" ends without an error even when the download failed, so look for the command itself.
      else if (code === 0 && !err && (!item.commands?.length || findCommand(item.commands, env))) job.status = 'done';
      else {
        job.status = 'failed';
        const text = job.log.join('\n');
        job.error = job.error || (err ? `Could not start the installer: ${err.message}` : explainFailure(text, item, code === 0));
      }
      delete job.child;
      say(job.status === 'done' ? 'info' : 'warn', `${item.name} install ${job.status}`, { exitCode: code, error: job.error });
      onChange(id, publicJob(job));
    };
    child.on('error', (err) => finish(null, err));
    child.on('close', (code) => finish(code, null));
    onChange(id, publicJob(job));
    return publicJob(job);
  }

  function cancel(id) {
    const job = jobs.get(id);
    if (!job || job.status !== 'running') return publicJob(job);
    job.cancelled = true;
    try { job.child?.kill('SIGTERM'); } catch (_) {}
    return publicJob(job);
  }

  // One sign-in window per tool: { dir, startedAt, link, state: 'waiting' | 'ended', ok }.
  const signIns = new Map();

  // The tool's sign-in link, once it has one. Only a plain https address is ever passed on.
  function readLink(file) {
    try {
      const url = new URL(fs.readFileSync(file, 'utf8').trim());
      return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
    } catch (_) { return ''; }
  }
  function lookAt(id, session) {
    if (session.state === 'ended') return;
    session.link = readLink(path.join(session.dir, 'link')) || session.link;
    let ended = '';
    try { ended = fs.readFileSync(path.join(session.dir, 'ended'), 'utf8').trim(); } catch (_) {}
    if (!ended && Date.now() - session.startedAt < signInMs) return;
    session.state = 'ended';
    session.ok = ended === '0';
    session.link = '';
    clearInterval(session.timer);
    fs.rm(session.dir, { recursive: true, force: true }, () => {});
    if (signIns.get(id) === session) { try { onSignIn(id, session.ok); } catch (_) {} }
  }
  function signInState(id) {
    const session = signIns.get(id);
    if (!session) return { state: 'none', ok: false, link: '', host: '' };
    lookAt(id, session);
    return { state: session.state, ok: Boolean(session.ok), link: session.link, host: session.link ? new URL(session.link).hostname : '' };
  }

  // Opens Terminal with the tool's own sign-in command. The user signs in there; RuXt never sees the password.
  // The browser page the tool opens can stay behind other windows, so its link is also kept for a button in RuXt:
  // tools that open it with the system's own command go through a small stand-in that notes the link first,
  // and tools that print it go through lib/sign-in-link.js.
  function openSignIn(id, { opener } = {}) {
    const item = catalog[id];
    if (!item?.signIn) throw new Error(item?.keyNote || 'This tool has no sign-in step.');
    // Without the tool, the window could only say "command not found", and no sign-in page would ever open.
    const found = item.commands?.length ? findCommand(item.commands, env) : '';
    if (item.commands?.length && !found) throw new Error(`${item.name}’s command-line tool is not installed on this computer yet. Install it first, then sign in.`);
    // Some tools install under a second name; run the one that is here.
    const first = item.signIn.script.split(' ')[0];
    const script = found && item.commands.includes(first) ? item.signIn.script.replace(first, found) : item.signIn.script;
    // Folders left behind when RuXt was restarted during a sign-in.
    try {
      for (const name of fs.readdirSync(os.tmpdir())) {
        if (!name.startsWith('ruxt-sign-in-')) continue;
        const old = path.join(os.tmpdir(), name);
        if (Date.now() - fs.statSync(old).mtimeMs > 24 * 60 * 60 * 1000) fs.rmSync(old, { recursive: true, force: true });
      }
    } catch (_) {}
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `ruxt-sign-in-${id}-`)); // only this user can read it
    const session = { dir, startedAt: Date.now(), link: '', state: 'waiting', ok: false, timer: null };
    signIns.set(id, session);
    const linkTool = path.join(__dirname, 'sign-in-link.js');
    const started = () => {
      session.timer = setInterval(() => lookAt(id, session), 1000);
      session.timer.unref?.();
      say('info', `Opened sign-in for ${item.name}`);
      return { ok: true, steps: item.signIn.steps, command: (WIN && item.signIn.winScript) || script };
    };
    if (WIN) {
      // Windows: a .cmd file opened in a new Command Prompt window.
      const file = path.join(dir, 'sign-in.cmd');
      const echoLine = (text) => `echo ${String(text).replace(/[\^&|<>()%!"]/g, (ch) => (ch === '%' ? '%%' : '^' + ch))}`;
      const quoted = (text) => `"${String(text).replace(/%/g, '%%')}"`;
      const command = item.signIn.winScript || `call ${script}`;
      // The sign-in itself is its own file, so its result is known even when its output goes through sign-in-link.js.
      const login = path.join(dir, 'login.cmd');
      const result = quoted(path.join(dir, 'result'));
      const ended = quoted(path.join(dir, 'ended'));
      fs.writeFileSync(login, ['@echo off', command, `if errorlevel 1 ((echo 1)>${result}) else ((echo 0)>${result})`, ''].join('\r\n'));
      fs.writeFileSync(file, [
        '@echo off',
        'chcp 65001 >nul',
        `set "PATH=${ensureUserPaths({ Path: env.Path || env.PATH || '' }).replace(/"/g, '').replace(/%/g, '%%')}"`,
        'cls',
        echoLine(`RuXt · Sign in to ${item.name}`),
        echoLine(item.signIn.steps.replace(/Terminal/g, 'this window')),
        'echo.',
        // "call" so the window comes back here after a .cmd tool finishes.
        item.signIn.printsLink || item.signIn.printsLinkWin ? `call ${quoted(login)} 2>&1 | ${quoted(process.execPath)} ${quoted(linkTool)} ${quoted(path.join(dir, 'link'))}` : `call ${quoted(login)}`,
        'echo.',
        echoLine('You can close this window and go back to RuXt.'),
        // Last line on purpose: RuXt removes this folder, with this file in it, once it sees "ended".
        `if exist ${result} (move /y ${result} ${ended} >nul) else if exist ${quoted(dir)} ((echo 1)>${ended})`,
        ''
      ].join('\r\n'));
      const run = opener || ((target) => {
        const child = spawn('cmd.exe', ['/c', 'start', '"RuXt sign-in"', 'cmd.exe', '/k', `"${target}"`], { stdio: 'ignore', detached: true, windowsVerbatimArguments: true, windowsHide: false });
        child.on('error', () => {});
        child.unref();
      });
      run(file);
      return started();
    }
    const sq = (text) => `'${String(text).replace(/'/g, `'\\''`)}'`;
    const openName = process.platform === 'darwin' ? 'open' : 'xdg-open';
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, openName), [
      '#!/bin/bash',
      '# Notes the sign-in link for RuXt, then opens it the normal way.',
      'for last in "$@"; do :; done',
      `case "$last" in https://*) [ -d ${sq(dir)} ] && printf '%s' "$last" > ${sq(path.join(dir, 'link.new'))} && mv ${sq(path.join(dir, 'link.new'))} ${sq(path.join(dir, 'link'))} ;; esac`,
      `exec /usr/bin/${openName} "$@"`,
      ''
    ].join('\n'), { mode: 0o700 });
    const file = path.join(dir, 'sign-in.command');
    const command = item.signIn.printsLink ? `{ ${script}; } 2>&1 | ${sq(process.execPath)} ${sq(linkTool)} ${sq(path.join(dir, 'link'))}` : script;
    fs.writeFileSync(file, [
      '#!/bin/bash',
      'set -o pipefail',
      `ended() { [ -d ${sq(dir)} ] && echo "$1" > ${sq(path.join(dir, 'ended'))}; }`,
      "trap 'ended 1; exit 1' HUP TERM INT", // the window was closed, or Ctrl+C
      `export PATH=${sq(bin)}:"${ensureUserPaths({ PATH: env.PATH }).replace(/["$`\\]/g, '')}"`,
      'clear',
      `echo "RuXt · Sign in to ${item.name}"`,
      `echo "${item.signIn.steps.replace(/"/g, '\\"')}"`,
      'echo "No browser page? Go back to RuXt and press “Open the sign-in page”."',
      'echo ""',
      command,
      'ended $?',
      'echo ""',
      'echo "You can close this window and go back to RuXt."',
      ''
    ].join('\n'), { mode: 0o700 });
    const run = opener || ((target) => {
      const child = process.platform === 'darwin'
        ? spawn('open', ['-a', 'Terminal', target], { stdio: 'ignore' })
        : spawn('x-terminal-emulator', ['-e', target], { stdio: 'ignore', detached: true });
      child.on('error', () => {});
      child.unref();
    });
    run(file);
    return started();
  }

  return { status, install, cancel, openSignIn, signInState, catalog };
}

function explainFailure(text, item, finished = false) {
  if (/EACCES|EPERM|permission denied|Access is denied/i.test(text)) return `${WIN ? 'Windows' : 'macOS'} refused permission to write the files. Try again, or install it from the vendor’s page.`;
  if (/running scripts is disabled|ExecutionPolicy/i.test(text)) return 'Windows blocked the PowerShell installer. Install it from the vendor’s page instead.';
  if (/command not found: npm|npm: command not found|ENOENT.*npm/i.test(text)) return 'npm (part of Node.js) was not found, so this tool could not be installed.';
  if (/Could not resolve host|ENOTFOUND|network|ETIMEDOUT|ECONNRESET/i.test(text)) return 'The download failed. Check your internet connection and try again.';
  if (/curl: \(\d+\)/i.test(text)) return 'The installer could not be downloaded. Check your internet connection and try again.';
  if (finished) return `The installer finished, but the ${item.name} command is not on this computer. Try again, or install it from ${item.site}`;
  const last = text.split('\n').filter(Boolean).slice(-1)[0] || '';
  return `${item.name} could not be installed${last ? `: ${last.slice(0, 200)}` : '.'}`;
}

module.exports = { createCliSetup, ensureUserPaths, CATALOG, USER_BIN };
