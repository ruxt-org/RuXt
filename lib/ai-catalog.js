'use strict';
// Every AI tool RuXt knows about, in four groups shown in Settings → AI Servers:
//   cli     — command-line AI tools. "runner" ones can run agent tasks; the rest are listed only.
//   local   — chat model servers on this computer (text answers).
//   api     — cloud AI services reached with the user's own API key (text answers).
//   desktop — desktop apps RuXt can open, for the user to carry on by hand.
// A command-line tool is a runner only when its official docs describe a run-one-prompt mode,
// a way to refuse actions for questions, and a way to allow them for full tasks.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = os.homedir();
const npm = (pkg) => ({ kind: 'npm', pkg, display: process.platform === 'win32' ? `npm.cmd install -g --prefix "%USERPROFILE%\\.local" ${pkg}` : `npm install -g --prefix ~/.local ${pkg}` });
const sh = (script) => ({ kind: 'shell', script, display: script });
// Windows: the vendor's official PowerShell installer.
const ps = (script) => ({ kind: 'powershell', script, display: script });

// Folders where installers commonly put their commands (besides PATH).
const WIN = process.platform === 'win32';
const EXTRA_BIN_DIRS = [
  ...(WIN ? [process.env.APPDATA && path.join(process.env.APPDATA, 'npm'), process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs'),
    // Codex's own Windows installer puts codex.exe here.
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'OpenAI', 'Codex', 'bin'),
    path.join(HOME, 'scoop', 'shims'), process.env.ProgramData && path.join(process.env.ProgramData, 'chocolatey', 'bin')].filter(Boolean) : []),
  path.join(HOME, '.local', 'bin'), path.join(HOME, '.opencode', 'bin'), path.join(HOME, '.bun', 'bin'),
  path.join(HOME, '.npm-global', 'bin'), path.join(HOME, '.qoder', 'bin'), path.join(HOME, '.factory', 'bin'),
  path.join(HOME, '.amp', 'bin'), path.join(HOME, '.kiro', 'bin'), path.join(HOME, '.cargo', 'bin'),
  '/opt/homebrew/bin', '/usr/local/bin'
];

// The RuXt command (release/create-ruxt) writes ~/RuXt/.ai-tools.json: which AI tool installed RuXt, the folder it
// is in (it may be one RuXt would not look in, such as nvm's) and whether the tool itself said it is signed in.
const INSTALLER_NOTE = path.join(process.env.RUXT_HOME || path.resolve(__dirname, '..', '..'), '.ai-tools.json');
function installerNote() {
  try {
    const note = JSON.parse(fs.readFileSync(INSTALLER_NOTE, 'utf8'));
    const tools = note?.tools && typeof note.tools === 'object' ? note.tools : {};
    return { installedWith: typeof note?.installedWith === 'string' ? note.installedWith : '', tools };
  } catch (_) { return { installedWith: '', tools: {} }; }
}
// Adds those folders to the end of EXTRA_BIN_DIRS. Returns true when there was a new one.
function addInstallerDirs() {
  let added = false;
  for (const { dir } of Object.values(installerNote().tools).slice(0, 20).map((item) => item || {})) {
    if (typeof dir !== 'string' || !path.isAbsolute(dir) || dir.includes(path.delimiter) || EXTRA_BIN_DIRS.includes(dir)) continue;
    try { if (!fs.statSync(dir).isDirectory()) continue; } catch (_) { continue; }
    EXTRA_BIN_DIRS.push(dir);
    added = true;
  }
  return added;
}
addInstallerDirs();

// Tools the user installed earlier can be anywhere their own terminal looks: folders of Node.js version managers, pnpm,
// Homebrew and others. RuXt started from the Finder, the Dock or Windows sign-in doesn't get that list, so it looks itself.
// These folders come after all others, so what worked before stays the same.
const FOUND_BIN_DIRS = [];
function addFoundDirs(dirs) {
  let added = false;
  for (const dir of dirs) {
    if (!dir || !path.isAbsolute(dir) || dir.includes(path.delimiter) || /["\r\n]/.test(dir) || EXTRA_BIN_DIRS.includes(dir) || FOUND_BIN_DIRS.includes(dir)) continue;
    try { if (!fs.statSync(dir).isDirectory()) continue; } catch (_) { continue; }
    FOUND_BIN_DIRS.push(dir);
    added = true;
  }
  return added;
}
function managerDirs(env = process.env) {
  const list = (dir) => { try { return fs.readdirSync(dir).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })); } catch (_) { return []; } };
  const versions = (dir, ...rest) => list(dir).map((name) => path.join(dir, name, ...rest));
  const prefix = (() => { try { return (fs.readFileSync(path.join(HOME, '.npmrc'), 'utf8').match(/^\s*prefix\s*=\s*(.+?)\s*$/m)?.[1] || '').replace(/^["']|["']$/g, '').replace(/^~|\$\{?HOME\}?/, HOME); } catch (_) { return ''; } })();
  const at = (...parts) => path.join(HOME, ...parts);
  if (WIN) {
    const local = env.LOCALAPPDATA || at('AppData', 'Local'), roaming = env.APPDATA || at('AppData', 'Roaming');
    return [prefix, env.NVM_SYMLINK, env.PNPM_HOME, path.join(local, 'Microsoft', 'WinGet', 'Links'), path.join(local, 'Microsoft', 'WindowsApps'), path.join(local, 'Volta', 'bin'), path.join(local, 'pnpm'),
      path.join(local, 'Yarn', 'bin'), path.join(env.ProgramFiles || 'C:\\Program Files', 'nodejs'), at('.volta', 'bin'), at('.claude', 'local'), at('.deno', 'bin'), at('go', 'bin'),
      ...versions(path.join(env.NVM_HOME || path.join(roaming, 'nvm'))), ...versions(path.join(roaming, 'fnm', 'node-versions'), 'installation')];
  }
  return [prefix && path.join(prefix, 'bin'), env.PNPM_HOME, at('.volta', 'bin'), at('.asdf', 'shims'), at('.local', 'share', 'mise', 'shims'), at('Library', 'pnpm'), at('.local', 'share', 'pnpm'), at('.yarn', 'bin'),
    at('.config', 'yarn', 'global', 'node_modules', '.bin'), at('.claude', 'local'), at('.deno', 'bin'), at('go', 'bin'), at('.pyenv', 'shims'), at('n', 'bin'), at('.npm', 'bin'), at('bin'), '/opt/local/bin', '/home/linuxbrew/.linuxbrew/bin',
    ...versions(path.join(env.NVM_DIR || at('.nvm'), 'versions', 'node'), 'bin'), ...versions(at('Library', 'Application Support', 'fnm', 'node-versions'), 'installation', 'bin'), ...versions(at('.local', 'share', 'fnm', 'node-versions'), 'installation', 'bin'),
    ...versions(at('Library', 'Python'), 'bin')];
}
// Output of a command, or '' when it fails or takes too long. In its own session, so a shell can't touch RuXt's terminal.
function quietly(cmd, args, env, ms = 8000) {
  return new Promise((resolve) => {
    let out = '';
    let child;
    try { child = require('child_process').spawn(cmd, args, { env, stdio: ['ignore', 'pipe', 'ignore'], detached: !WIN, windowsHide: true }); } catch (_) { resolve(''); return; }
    const timer = setTimeout(() => { try { if (WIN) child.kill(); else process.kill(-child.pid, 'SIGKILL'); } catch (_) {} resolve(''); }, ms);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (text) => { if (out.length < 4e6) out += text; });
    child.on('error', () => { clearTimeout(timer); resolve(''); });
    child.on('close', () => { clearTimeout(timer); resolve(out); });
  });
}
async function terminalDirs(env = process.env) {
  if (WIN) {
    // The folders in Windows' own settings now, not those from when RuXt started.
    const keys = ['HKCU\\Environment', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'];
    const texts = await Promise.all(keys.map((key) => quietly('reg', ['query', key, '/v', 'Path'], env)));
    return texts.flatMap((text) => (text.match(/^\s*Path\s+REG_(?:EXPAND_)?SZ\s+(.*)$/mi)?.[1] || '').split(';')).map((dir) => expandWin(dir.trim().replace(/^"|"$/g, ''), env));
  }
  let shell = env.SHELL || '';
  try { shell = shell || os.userInfo().shell; } catch (_) {}
  if (!/\/(zsh|bash|fish|sh|ksh|dash)$/.test(shell)) shell = process.platform === 'darwin' ? '/bin/zsh' : '/bin/bash';
  const out = await quietly(shell, ['-i', '-l', '-c', 'printf "<ruxt>%s</ruxt>" "$PATH"'], { ...env, TERM: 'dumb', DISABLE_AUTO_UPDATE: 'true', HISTFILE: '/dev/null' });
  return (out.match(/<ruxt>([^]*?)<\/ruxt>/)?.[1] || '').split(':');
}
// Mac apps outside the usual folders, from Spotlight: file name -> full path.
const foundApps = new Map();
async function findMacApps() {
  if (process.platform !== 'darwin') return false;
  const before = foundApps.size;
  const wanted = new Set([...LOCAL.flatMap((item) => item.app || []), ...DESKTOP.flatMap((item) => item.apps || [])]);
  for (const full of (await quietly('/usr/bin/mdfind', ["kMDItemContentType == 'com.apple.application-bundle'"], process.env)).split('\n')) {
    const name = path.basename(full);
    if (wanted.has(name) && !foundApps.has(name) && !/^\/(Volumes|System|private|Library)\/|\/\.Trash\/|\/(node_modules|DerivedData|Caches|target|build|dist)\/|\.app\/./.test(full)) foundApps.set(name, full);
  }
  return foundApps.size !== before;
}
let lastLook = 0;
let looking = null;
// Looks again at most every "every" milliseconds. Resolves to true when there is something new.
function lookForTools(every = 30000) {
  if (looking) return looking;
  if (Date.now() - lastLook < every) return Promise.resolve(false);
  looking = (async () => {
    const quick = addFoundDirs(managerDirs());
    const [dirs, apps] = await Promise.all([terminalDirs().catch(() => []), findMacApps().catch(() => false)]);
    return [quick, addFoundDirs(dirs), apps].some(Boolean);
  })().finally(() => { lastLook = Date.now(); looking = null; });
  return looking;
}

// args({ prompt, run, model }) → argv. run = the task may edit files and run commands.
const CLI = [
  // Built in before this catalog; their runners live in server.js.
  { id: 'codex-cli', name: 'ChatGPT', vendor: 'Codex CLI', runner: true, builtIn: true, bins: ['codex'], site: 'https://developers.openai.com/codex/cli',
    install: npm('@openai/codex'), signIn: { script: 'codex login', printsLink: true, steps: 'A browser window opens. Sign in with your ChatGPT account, then come back here.' } },
  { id: 'cursor', name: 'Cursor', vendor: 'Cursor Agent CLI', runner: true, builtIn: true, site: 'https://cursor.com/cli',
    install: sh('curl https://cursor.com/install -fsS | bash'), installWin: ps("irm 'https://cursor.com/install?win32=true' | iex"),
    signIn: { winScript: 'where cursor-agent >nul 2>nul & if errorlevel 1 (call agent login) else (call cursor-agent login)', printsLinkWin: true, script: 'if command -v cursor-agent >/dev/null 2>&1; then cursor-agent login; else agent login; fi', steps: 'A browser window opens. Sign in to Cursor, then come back here.' } },
  { id: 'claude', name: 'Claude', vendor: 'Claude Code CLI', runner: true, builtIn: true, site: 'https://docs.claude.com/en/docs/claude-code/setup',
    install: npm('@anthropic-ai/claude-code'), signIn: { script: 'claude', steps: 'Follow the sign-in steps in Terminal. When you see the Claude prompt, type /exit and come back here.' } },
  { id: 'antigravity', name: 'Antigravity', vendor: 'Google', runner: true, builtIn: true, site: 'https://antigravity.google/docs/cli',
    install: sh('curl -fsSL https://antigravity.google/cli/install.sh | bash'), installWin: ps('irm https://antigravity.google/cli/install.ps1 | iex'),
    signIn: { script: 'agy', steps: 'Sign in with your Google account in Terminal. When it is ready, close the Antigravity session and come back here.' } },
  { id: 'gemini', name: 'Gemini CLI', vendor: 'Google', runner: true, builtIn: true, site: 'https://github.com/google-gemini/gemini-cli',
    install: npm('@google/gemini-cli'), signIn: { script: 'gemini', steps: 'Choose “Login with Google” in Terminal and finish in your browser. Then type /quit and come back here.' } },
  { id: 'aider', name: 'Aider', vendor: 'Aider', runner: true, builtIn: true, site: 'https://aider.chat/docs/install.html',
    install: sh('curl -LsSf https://aider.chat/install.sh | sh'), installWin: ps('irm https://aider.chat/install.ps1 | iex'),
    keyNote: 'Aider has no sign-in. It uses an API key from your AI provider (for example OPENAI_API_KEY or ANTHROPIC_API_KEY) set in your shell.' },

  // New runners.
  { id: 'qoder', name: 'Qoder CLI', vendor: 'Qoder', runner: true, bins: ['qoder', 'qodercli'], site: 'https://docs.qoder.com/cli/quickstart',
    install: sh('curl -fsSL https://qoder.com/install | bash'), installWin: ps('irm https://qoder.com/install.ps1 | iex'),
    signIn: { script: 'qoder', steps: 'In Terminal, type /login and finish in your browser. Then type /exit and come back here.' },
    args: ({ prompt, run }) => ['-p', prompt, ...(run ? ['--yolo'] : [])] },
  { id: 'qwen', name: 'Qwen Code', vendor: 'Alibaba Qwen', runner: true, bins: ['qwen'], site: 'https://qwenlm.github.io/qwen-code-docs/',
    signIn: { script: 'qwen', steps: 'Follow the sign-in steps in Terminal, then type /quit and come back here.' },
    args: ({ prompt, run, model }) => ['-p', prompt, ...(run ? ['--yolo'] : []), ...(model ? ['-m', model] : [])] },
  { id: 'copilot', name: 'GitHub Copilot CLI', vendor: 'GitHub', runner: true, bins: ['copilot'], site: 'https://docs.github.com/en/copilot/how-tos/use-copilot-agents/use-copilot-cli',
    install: sh('curl -fsSL https://gh.io/copilot-install | bash'), installWin: npm('@github/copilot'),
    signIn: { script: 'copilot login', steps: 'Follow the GitHub sign-in steps in Terminal and your browser, then come back here.' },
    args: ({ prompt, run }) => ['--prompt', prompt, ...(run ? ['--allow-all'] : [])] },
  { id: 'droid', name: 'Factory Droid', vendor: 'Factory', runner: true, bins: ['droid'], site: 'https://docs.factory.com/cli/droid-exec/overview',
    keyNote: 'Droid signs in with an API key: set FACTORY_API_KEY in your shell.',
    args: ({ prompt, run, model }) => ['exec', ...(run ? ['--auto', 'medium'] : []), ...(model ? ['-m', model] : []), prompt] },
  { id: 'continue', name: 'Continue CLI', vendor: 'Continue', runner: true, bins: ['cn'], site: 'https://docs.continue.dev/cli/quickstart',
    install: sh('curl -fsSL https://raw.githubusercontent.com/continuedev/continue/main/extensions/cli/scripts/install.sh | bash'), installWin: npm('@continuedev/cli'),
    signIn: { script: 'cn login', steps: 'A browser window opens. Sign in to Continue, then come back here.' },
    args: ({ prompt, run, model }) => ['-p', prompt, ...(run ? ['--auto'] : ['--readonly']), ...(model ? ['--model', model] : [])] },
  { id: 'kiro', name: 'Kiro CLI', vendor: 'Kiro', runner: true, bins: ['kiro-cli'], site: 'https://kiro.dev/docs/cli/',
    install: sh('curl -fsSL https://cli.kiro.dev/install | bash'), installWin: ps('irm https://cli.kiro.dev/install.ps1 | iex'),
    signIn: { script: 'kiro-cli', steps: 'Follow the sign-in steps in Terminal, then close the session and come back here.' },
    args: ({ prompt, run, model }) => ['chat', '--no-interactive', ...(run ? ['--trust-all-tools'] : []), ...(model ? ['--model', model] : []), prompt] },
  { id: 'auggie', name: 'Auggie', vendor: 'Augment Code', runner: true, bins: ['auggie'], site: 'https://docs.augmentcode.com/cli/overview',
    install: npm('@augmentcode/auggie'),
    signIn: { script: 'auggie auth login', steps: 'Follow the sign-in steps in Terminal and your browser, then come back here.' },
    args: ({ prompt, run, model }) => ['--print', ...(run ? [] : ['--tools', 'read']), ...(model ? ['--model', model] : []), prompt],
    clean: (text) => text.replace(/\n?Request ID:.*$/i, '').trim() },
  { id: 'kilo', name: 'Kilo Code CLI', vendor: 'Kilo Code', runner: true, bins: ['kilo'], site: 'https://kilo.ai/docs/cli',
    install: npm('@kilocode/cli'),
    signIn: { script: 'kilo auth', steps: 'Follow the steps in Terminal to connect your AI provider, then come back here.' },
    args: ({ prompt, run }) => ['run', ...(run ? ['--auto'] : []), prompt] },
  { id: 'cline', name: 'Cline CLI', vendor: 'Cline', runner: true, bins: ['cline'], site: 'https://docs.cline.bot/cline-cli/overview',
    install: npm('cline'),
    signIn: { script: 'cline auth', steps: 'Follow the steps in Terminal to choose your AI provider and sign in, then come back here.' },
    args: ({ prompt, run, model }) => [...(run ? [] : ['--plan']), ...(model ? ['-m', model] : []), prompt] },

  // Listed only: no documented safe run-one-prompt mode yet.
  { id: 'opencode', name: 'OpenCode', vendor: 'OpenCode', runner: false, bins: ['opencode'], site: 'https://opencode.ai/docs/cli/', why: 'its docs don’t describe a way to refuse or allow actions when run by another app' },
  { id: 'amp', name: 'Amp', vendor: 'Sourcegraph', runner: false, bins: ['amp'], site: 'https://ampcode.com/manual', why: 'its run-one-prompt mode isn’t confirmed in its docs yet' },
  { id: 'goose', name: 'Goose', vendor: 'Block', runner: false, bins: ['goose'], site: 'https://block.github.io/goose/', why: 'its run-one-prompt mode isn’t confirmed in its docs yet' },
  { id: 'crush', name: 'Crush', vendor: 'Charm', runner: false, bins: ['crush'], site: 'https://github.com/charmbracelet/crush', why: 'its run-one-prompt mode isn’t confirmed in its docs yet' },
  { id: 'vibe', name: 'Mistral Vibe', vendor: 'Mistral AI', runner: false, bins: ['vibe'], site: 'https://github.com/mistralai/mistral-vibe', why: 'its run-one-prompt mode isn’t confirmed in its docs yet' },
  { id: 'grok-cli', name: 'Grok CLI', vendor: 'Community (not xAI)', runner: false, bins: ['grok'], site: 'https://github.com/superagent-ai/grok-cli', why: 'it has no way to refuse actions for questions' },
  { id: 'openhands', name: 'OpenHands CLI', vendor: 'All Hands AI', runner: false, bins: ['openhands'], site: 'https://docs.openhands.dev/', why: 'it always approves every action when run by another app, and is no longer maintained' },
  { id: 'plandex', name: 'Plandex', vendor: 'Plandex', runner: false, bins: ['plandex', 'pdx'], site: 'https://github.com/plandex-ai/plandex', why: 'it has no run-one-prompt mode' }
];

// Chat model servers on this computer. Ollama and LM Studio endpoints come from settings.
const LOCAL = [
  { id: 'ollama', name: 'Ollama', vendor: 'Ollama', type: 'ollama', endpoint: 'http://127.0.0.1:11434', site: 'https://ollama.com/download', app: 'Ollama.app', win: ['%LOCALAPPDATA%\\Programs\\Ollama\\ollama app.exe', '%LOCALAPPDATA%\\Programs\\Ollama\\ollama.exe'] },
  { id: 'lmstudio', name: 'LM Studio', vendor: 'LM Studio', type: 'openai', endpoint: 'http://127.0.0.1:1235/v1', site: 'https://lmstudio.ai', app: 'LM Studio.app', win: ['%LOCALAPPDATA%\\Programs\\LM Studio\\LM Studio.exe', '%LOCALAPPDATA%\\Programs\\lm-studio\\LM Studio.exe', '%USERPROFILE%\\.lmstudio\\bin\\lms.exe'] },
  { id: 'jan', name: 'Jan', vendor: 'Menlo', type: 'openai', endpoint: 'http://127.0.0.1:1337/v1', site: 'https://jan.ai', app: 'Jan.app', win: ['%LOCALAPPDATA%\\Programs\\jan\\Jan.exe', '%LOCALAPPDATA%\\Programs\\Jan\\Jan.exe'] },
  { id: 'llamacpp', name: 'llama.cpp server', vendor: 'ggml', type: 'openai', endpoint: 'http://127.0.0.1:8080/v1', site: 'https://github.com/ggml-org/llama.cpp' },
  { id: 'vllm', name: 'vLLM', vendor: 'vLLM', type: 'openai', endpoint: 'http://127.0.0.1:8000/v1', site: 'https://docs.vllm.ai' },
  { id: 'gpt4all', name: 'GPT4All', vendor: 'Nomic', type: 'openai', endpoint: 'http://127.0.0.1:4891/v1', site: 'https://www.nomic.ai/gpt4all', app: 'GPT4All.app', win: ['%USERPROFILE%\\gpt4all\\bin\\chat.exe', '%ProgramFiles%\\gpt4all\\bin\\chat.exe'] },
  { id: 'msty', name: 'Msty', vendor: 'Msty', type: 'ollama', endpoint: 'http://127.0.0.1:10000', site: 'https://msty.app', app: 'Msty.app', win: ['%LOCALAPPDATA%\\Programs\\Msty\\Msty.exe', '%LOCALAPPDATA%\\Programs\\MstyStudio\\MstyStudio.exe'] }
];

// Cloud services with an OpenAI-compatible chat API. The user's key is kept in the macOS Keychain.
const API = [
  { id: 'api-openai', name: 'OpenAI API', vendor: 'OpenAI', endpoint: 'https://api.openai.com/v1', site: 'https://platform.openai.com/api-keys' },
  { id: 'api-anthropic', name: 'Anthropic API', vendor: 'Anthropic', endpoint: 'https://api.anthropic.com/v1', site: 'https://console.anthropic.com/settings/keys', anthropic: true, anthropicVersion: '2026-10-21' },
  { id: 'api-gemini', name: 'Google Gemini API', vendor: 'Google', endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai', site: 'https://aistudio.google.com/apikey' },
  { id: 'api-openrouter', name: 'OpenRouter', vendor: 'OpenRouter', endpoint: 'https://openrouter.ai/api/v1', site: 'https://openrouter.ai/keys', blurb: 'One key for hundreds of models.' },
  { id: 'api-groq', name: 'Groq', vendor: 'Groq', endpoint: 'https://api.groq.com/openai/v1', site: 'https://console.groq.com/keys' },
  { id: 'api-mistral', name: 'Mistral API', vendor: 'Mistral AI', endpoint: 'https://api.mistral.ai/v1', site: 'https://console.mistral.ai/api-keys' },
  { id: 'api-deepseek', name: 'DeepSeek API', vendor: 'DeepSeek', endpoint: 'https://api.deepseek.com/v1', site: 'https://platform.deepseek.com/api_keys' },
  { id: 'api-xai', name: 'xAI API', vendor: 'xAI', endpoint: 'https://api.x.ai/v1', site: 'https://console.x.ai' },
  { id: 'api-together', name: 'Together AI', vendor: 'Together AI', endpoint: 'https://api.together.ai/v1', site: 'https://api.together.ai/settings/api-keys' },
  { id: 'api-fireworks', name: 'Fireworks AI', vendor: 'Fireworks', endpoint: 'https://api.fireworks.ai/inference/v1', site: 'https://fireworks.ai/account/api-keys' },
  { id: 'api-perplexity', name: 'Perplexity API', vendor: 'Perplexity', endpoint: 'https://api.perplexity.ai', site: 'https://console.perplexity.ai/settings/api-keys', noModelList: true, models: ['sonar', 'sonar-pro'] }
];

// Desktop apps. Each can become an AI server:
//   engine — the app carries its own agent engine that RuXt runs (ChatGPT → Codex engine, Claude → Claude Code).
//   twin   — the app's matching command-line tool; once it is set up, the app's row is powered by it.
// opensFolders: RuXt can open an agent's folder in it.
const DESKTOP = [
  { id: 'codex', name: 'ChatGPT', vendor: 'OpenAI', apps: ['ChatGPT.app'], site: 'https://chatgpt.com/download', opensFolders: false, engine: 'chatgpt', runner: true, win: ['%LOCALAPPDATA%\\Programs\\ChatGPT\\ChatGPT.exe'], winStore: ['OpenAI.ChatGPT-Desktop_', 'OpenAI.ChatGPT_'], twin: 'codex-cli' },
  { id: 'app-claude', name: 'Claude', vendor: 'Anthropic', apps: ['Claude.app'], site: 'https://claude.ai/download', opensFolders: false, engine: 'claude-app', runner: true, twin: 'claude', win: ['%LOCALAPPDATA%\\AnthropicClaude\\claude.exe', '%LOCALAPPDATA%\\Programs\\Claude\\Claude.exe'], winStore: ['Claude_', 'AnthropicPBC.Claude_'] },
  { id: 'app-antigravity', name: 'Antigravity editor', vendor: 'Google', apps: ['Antigravity.app', 'Antigravity IDE.app'], site: 'https://antigravity.google/download', opensFolders: true, twin: 'antigravity', win: ['%LOCALAPPDATA%\\Programs\\Antigravity\\Antigravity.exe', '%ProgramFiles%\\Antigravity\\Antigravity.exe'] },
  { id: 'app-cursor', name: 'Cursor', vendor: 'Cursor app', apps: ['Cursor.app'], site: 'https://cursor.com/download', opensFolders: true, twin: 'cursor', win: ['%LOCALAPPDATA%\\Programs\\cursor\\Cursor.exe', '%ProgramFiles%\\Cursor\\Cursor.exe'] },
  { id: 'windsurf', name: 'Windsurf', vendor: 'Windsurf', apps: ['Windsurf.app'], site: 'https://windsurf.com/download', opensFolders: true, win: ['%LOCALAPPDATA%\\Programs\\Windsurf\\Windsurf.exe', '%ProgramFiles%\\Windsurf\\Windsurf.exe'] },
  { id: 'app-vscode', name: 'VS Code', vendor: 'Microsoft', apps: ['Visual Studio Code.app'], site: 'https://code.visualstudio.com/download', opensFolders: true, twin: 'copilot', win: ['%LOCALAPPDATA%\\Programs\\Microsoft VS Code\\Code.exe', '%ProgramFiles%\\Microsoft VS Code\\Code.exe'] },
  { id: 'app-qoder', name: 'Qoder', vendor: 'Qoder', apps: ['Qoder.app'], site: 'https://qoder.com/download', opensFolders: true, twin: 'qoder', win: ['%LOCALAPPDATA%\\Programs\\Qoder\\Qoder.exe', '%ProgramFiles%\\Qoder\\Qoder.exe'] },
  { id: 'app-trae', name: 'Trae', vendor: 'ByteDance', apps: ['Trae.app'], site: 'https://www.trae.ai/download', opensFolders: true, win: ['%LOCALAPPDATA%\\Programs\\Trae\\Trae.exe', '%ProgramFiles%\\Trae\\Trae.exe'] },
  { id: 'app-kiro', name: 'Kiro', vendor: 'Kiro', apps: ['Kiro.app'], site: 'https://kiro.dev/downloads/', opensFolders: true, twin: 'kiro', win: ['%LOCALAPPDATA%\\Programs\\Kiro\\Kiro.exe', '%ProgramFiles%\\Kiro\\Kiro.exe'] },
  { id: 'app-zed', name: 'Zed', vendor: 'Zed Industries', apps: ['Zed.app'], site: 'https://zed.dev/download', opensFolders: true, win: ['%LOCALAPPDATA%\\Programs\\Zed\\Zed.exe', '%ProgramFiles%\\Zed\\Zed.exe'] },
  { id: 'app-jetbrains', name: 'JetBrains IDEs', vendor: 'JetBrains', apps: ['IntelliJ IDEA.app', 'IntelliJ IDEA CE.app', 'PyCharm.app', 'PyCharm CE.app', 'WebStorm.app', 'GoLand.app', 'Rider.app'], site: 'https://www.jetbrains.com/toolbox-app/', opensFolders: true, win: ['%ProgramFiles%\\JetBrains\\*\\bin\\*64.exe', '%LOCALAPPDATA%\\JetBrains\\Toolbox\\bin\\jetbrains-toolbox.exe'] },
  { id: 'app-warp', name: 'Warp', vendor: 'Warp', apps: ['Warp.app'], site: 'https://www.warp.dev', opensFolders: true, win: ['%LOCALAPPDATA%\\Programs\\Warp\\warp.exe', '%ProgramFiles%\\Warp\\warp.exe'] },
  { id: 'app-void', name: 'Void', vendor: 'Void', apps: ['Void.app'], site: 'https://voideditor.com', opensFolders: true, win: ['%LOCALAPPDATA%\\Programs\\Void\\Void.exe', '%ProgramFiles%\\Void\\Void.exe'] },
  { id: 'app-anythingllm', name: 'AnythingLLM', vendor: 'Mintplex Labs', apps: ['AnythingLLM.app'], site: 'https://anythingllm.com/desktop', opensFolders: false, win: ['%LOCALAPPDATA%\\Programs\\AnythingLLM\\AnythingLLM.exe', '%LOCALAPPDATA%\\Programs\\anythingllm-desktop\\AnythingLLM.exe'] }
];

const byId = new Map([...CLI.map((t) => [t.id, { ...t, group: 'cli' }]), ...LOCAL.map((t) => [t.id, { ...t, group: 'local' }]), ...API.map((t) => [t.id, { ...t, group: 'api' }]), ...DESKTOP.map((t) => [t.id, { ...t, group: 'desktop' }])]);
const RUNNER_SPECS = new Map(CLI.filter((t) => t.runner && t.args).map((t) => [t.id, t]));
// Tools RuXt can install and sign in to from the panel (official installers only).
// commands: the names a tool's installer adds; RuXt checks them after an install and before a sign-in.
const BUILT_IN_COMMANDS = { cursor: ['cursor-agent', 'agent'], claude: ['claude'], antigravity: ['agy'], gemini: ['gemini'], aider: ['aider'] };
// The Microsoft Store doesn't allow running downloaded scripts: there, tools with only a script installer open their website.
const storeInstall = (item) => (process.env.RUXT_STORE === '1' && item?.kind !== 'npm' ? null : item);
const SETUP_TOOLS = Object.fromEntries(CLI.filter((t) => t.install || t.signIn || t.keyNote).map((t) => [t.id, { name: t.name, vendor: t.vendor, site: t.site, install: storeInstall(process.platform === 'win32' ? (t.installWin || (t.install?.kind === 'npm' ? t.install : null)) : t.install) || null, signIn: t.signIn || null, keyNote: t.keyNote || '', commands: t.bins || BUILT_IN_COMMANDS[t.id] || [] }]));

// Where a desktop app lives on this computer. Mac: an .app bundle in an Applications folder.
// Windows: the app's .exe in its usual install folder (a * matches one folder level),
// or a Microsoft Store package folder under %LOCALAPPDATA%\Packages.
function expandWin(template, env) {
  return template.replace(/%([^%]+)%/g, (all, name) => env[name] || env[Object.keys(env).find((key) => key.toLowerCase() === name.toLowerCase())] || all);
}
function findDesktopApp(item, { platform = process.platform, env = process.env, home = HOME, fs = require('fs') } = {}) {
  const exists = (file) => { try { fs.accessSync(file); return true; } catch (_) { return false; } };
  const list = (dir) => { try { return fs.readdirSync(dir); } catch (_) { return []; } };
  if (platform === 'darwin') {
    const dirs = ['/Applications', path.join(home, 'Applications'), '/Applications/Setapp', '/Applications/Utilities'];
    for (const app of item.apps || []) for (const dir of dirs) { const full = path.join(dir, app); if (exists(full)) return { path: full, appName: path.basename(app, '.app'), kind: 'app' }; }
    for (const app of item.apps || []) { const full = foundApps.get(app); if (full && exists(full)) return { path: full, appName: path.basename(app, '.app'), kind: 'app' }; }
    return null;
  }
  if (platform === 'win32') {
    const sep = '\\';
    for (const template of item.win || []) {
      const parts = expandWin(template, env).split(/[\\/]/);
      if (parts.some((part) => /^%.+%$/.test(part))) continue;
      let found = [parts[0] + sep];
      for (const part of parts.slice(1)) {
        found = found.flatMap((base) => part.includes('*')
          ? list(base).filter((name) => new RegExp('^' + part.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i').test(name)).map((name) => base.replace(/\\$/, '') + sep + name)
          : [base.replace(/\\$/, '') + sep + part]);
      }
      const hit = found.find(exists);
      if (hit) return { path: hit, appName: item.name, kind: 'exe' };
    }
    const packages = env.LOCALAPPDATA ? env.LOCALAPPDATA.replace(/\\$/, '') + sep + 'Packages' : '';
    for (const prefix of item.winStore || []) {
      const name = packages && list(packages).find((entry) => entry.toLowerCase().startsWith(prefix.toLowerCase()));
      if (name) return { path: packages + sep + name, appName: item.name, kind: 'store', family: name };
    }
  }
  return null;
}

module.exports = { installerNote, addInstallerDirs, findDesktopApp, expandWin, CLI, LOCAL, API, DESKTOP, byId, RUNNER_SPECS, SETUP_TOOLS, EXTRA_BIN_DIRS, FOUND_BIN_DIRS, lookForTools };
