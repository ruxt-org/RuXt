'use strict';
// RuXt agent host contract "ruxt-host/1".
// RuXt (and the standalone host) only HOST an agent: threads, messages, AI tasks, files, UAM.
// What the agent does and how it looks stays in its package. This module adds four generic services:
//   1. task.events     – the AI helper's live events, normalized, so the agent UI can narrate its own work.
//   2. after-task hook – a package script RuXt runs when a task finishes, before it reports done (task.hookResult).
//   3. agent view      – serves an .html output under a sandbox CSP (play-test / preview).
//   4. agent scripts   – package scripts the agent UI may run on request (declared in manifest.host.scripts).
//   5. helper commands – the same command line and live steps for every AI helper (ChatGPT, Claude, Cursor, Gemini).
//   6. chat files      – files the user adds to a chat (uploads/ + uploads.json with what each file is for), and
//                        deleting a chat's folder (moved to outputs/<agent>/.deleted/, never erased at once).
//   7. web lookup    – an agent that asks for it (manifest permissions.webLookup) may run AI tasks that search the web;
//                        the user can switch it off per agent. Package scripts never get network.
// Scripts run in the package sandbox (lib/script-runner.js): package read-only, the task's output folder read/write.
// This file is shared byte-for-byte with the standalone host (handbook references/ruxt-host-lite/).
const fs = require('fs');
const path = require('path');
const { runScript } = require('./script-runner');

const CONTRACT = 'ruxt-host/1';
const MAX_EVENTS = 300;
const clip = (s, n) => { const x = String(s ?? '').trim(); return x.length > n ? `${x.slice(0, n - 1)}…` : x; };
const plainCmd = (c) => clip(String(c || '').replace(/^\/bin\/(?:ba|z)?sh\s+-l?c\s+(['"])([\s\S]*)\1$/, '$2'), 300);

// ---------- manifest.host ----------
const cache = new Map();
function readHost(agentDir) {
  const file = path.join(agentDir, 'manifest.json');
  let mtime = 0; try { mtime = fs.statSync(file).mtimeMs; } catch (_) { return null; }
  const hit = cache.get(file); if (hit && hit.mtime === mtime) return hit.host;
  let host = null;
  try {
    const man = JSON.parse(fs.readFileSync(file, 'utf8')); const h = man.host;
    if (h && h.contract === CONTRACT) {
      const script = (s) => {
        const p = String(s?.path || s || '');
        if (!/^scripts\/[A-Za-z0-9_./-]+\.(mjs|cjs|js)$/.test(p) || p.includes('..')) return null;
        return { path: p, timeoutMs: Math.min(300000, Math.max(1000, Number(s?.timeoutMs) || 30000)) };
      };
      const scripts = {};
      for (const [id, s] of Object.entries(h.scripts || {})) if (/^[a-z][a-z0-9-]{0,40}$/.test(id) && script(s)) scripts[id] = script(s);
      host = { contract: CONTRACT, events: h.events !== false, afterTask: h.afterTask ? script(h.afterTask) : null, scripts, view: h.view !== false, webLookup: man.permissions?.webLookup === true };
    }
  } catch (_) { host = null; }
  cache.set(file, { mtime, host });
  return host;
}

// ---------- 1. live events ----------
// One normalized shape for every AI helper. Codex JSON events are mapped item by item; helpers that only print
// text get a single "output" event, so the agent can still say it is working.
function normalizeEvent(e) {
  if (!e || typeof e !== 'object') return null;
  if (e.type === 'tool_call' || (e.type === 'system' && e.subtype === 'init') || e.type === 'assistant' || e.type === 'user' || e.type === 'result') return normalizeStream(e);
  if (e.type === 'thread.started') return { kind: 'start' };
  if (e.type === 'turn.started') return { kind: 'turn' };
  if (e.type === 'turn.completed') { const u = e.usage || {}; return { kind: 'done', usage: { input: Number(u.input_tokens || 0), output: Number(u.output_tokens || 0) } }; }
  if (e.type === 'turn.failed' || e.type === 'error') return { kind: 'error', message: clip(e.message || e.error?.message || 'Something went wrong.', 400) };
  const it = e.item || {};
  if (!it.type || !it.id) return null;
  const base = { id: `${it.type}:${it.id}`, done: e.type === 'item.completed' };
  switch (it.type) {
    case 'reasoning': return it.text ? { ...base, kind: 'thinking', text: clip(String(it.text).replace(/\*\*/g, ''), 600) } : null;
    case 'agent_message': return it.text ? { ...base, kind: 'message', text: clip(it.text, 1200) } : null;
    case 'command_execution': return { ...base, kind: 'command', command: plainCmd(it.command), exitCode: Number.isInteger(it.exit_code) ? it.exit_code : null, output: base.done ? clip(String(it.aggregated_output || '').trim().split('\n').slice(-4).join('\n'), 400) : undefined };
    case 'file_change': return { ...base, kind: 'files', files: (it.changes || []).slice(0, 20).map((c) => ({ name: path.basename(String(c.path || '')), kind: String(c.kind || 'update') })) };
    case 'todo_list': return { ...base, kind: 'plan', items: (it.items || []).slice(0, 20).map((x) => ({ text: clip(x.text, 160), done: Boolean(x.completed) })) };
    case 'web_search': return { ...base, kind: 'search', query: clip(it.query, 160) };
    case 'mcp_tool_call': return { ...base, kind: 'tool', tool: clip([it.server, it.tool].filter(Boolean).join(' · '), 80), failed: it.status === 'failed' };
    case 'error': return { ...base, kind: 'error', message: clip(it.message || 'Something went wrong.', 400) };
    default: return base.done ? { ...base, kind: 'step', step: clip(String(it.type).replace(/_/g, ' '), 60) } : null;
  }
}
// Claude Code and Cursor "stream-json" events, mapped to the same kinds as Codex.
const base = (p) => path.basename(String(p || ''));
function toolEvent(id, name, input = {}) {
  const n = String(name || '').replace(/ToolCall$/, '').toLowerCase();
  const ev = { id: `tool:${id}`, done: false };
  if (n === 'bash' || n === 'shell') return { ...ev, kind: 'command', command: plainCmd(input.command) };
  if (n === 'read') return { ...ev, kind: 'command', command: `cat ${base(input.file_path || input.path)}` };
  if (n === 'glob' || n === 'ls') return { ...ev, kind: 'command', command: `ls ${clip(input.pattern || input.path || '.', 80)}` };
  if (n === 'grep') return { ...ev, kind: 'command', command: `grep ${clip(input.pattern, 80)}` };
  if (['write', 'edit', 'multiedit', 'notebookedit', 'delete'].includes(n)) return { ...ev, done: true, kind: 'files', files: [{ name: base(input.file_path || input.path || input.notebook_path), kind: n === 'write' ? 'add' : n === 'delete' ? 'delete' : 'update' }] };
  if (n === 'todowrite' || n === 'todo' || n === 'updatetodos') return { ...ev, done: true, kind: 'plan', items: (input.todos || []).slice(0, 20).map((x) => ({ text: clip(x.content || x.text, 160), done: /completed|done/i.test(String(x.status || '')) })) };
  if (n === 'websearch' || n === 'web_search') return { ...ev, kind: 'search', query: clip(input.query, 160) };
  return { ...ev, kind: 'tool', tool: clip(name, 80) };
}
function normalizeStream(e) {
  if (e.type === 'system') return { kind: 'start' };
  if (e.type === 'result') { const u = e.usage || {}; return e.is_error ? { kind: 'error', message: clip(e.result || e.error || 'Something went wrong.', 400) } : { kind: 'done', usage: { input: Number(u.input_tokens || 0) + Number(u.cache_read_input_tokens || 0) + Number(u.cache_creation_input_tokens || 0), output: Number(u.output_tokens || 0) } }; }
  if (e.type === 'tool_call') { // Cursor
    const [name, call] = Object.entries(e.tool_call || {})[0] || [];
    if (!name) return null;
    if (e.subtype === 'started') return toolEvent(e.call_id, name, call?.args || {});
    const failed = Boolean(call?.result?.error || call?.result?.failure);
    return { id: `tool:${e.call_id}`, done: true, exitCode: failed ? 1 : 0, failed };
  }
  const content = Array.isArray(e.message?.content) ? e.message.content : [];
  if (e.type === 'assistant') return content.map((c, i) => {
    const id = e.message?.id ? `msg:${e.message.id}:${i}` : null;
    if (c.type === 'text' && String(c.text || '').trim()) return { ...(id ? { id } : {}), done: true, kind: 'message', text: clip(c.text, 1200) };
    if (c.type === 'thinking' && String(c.thinking || '').trim()) return { ...(id ? { id } : {}), done: true, kind: 'thinking', text: clip(c.thinking, 600) };
    if (c.type === 'tool_use') return toolEvent(c.id, c.name, c.input || {});
    return null;
  }).filter(Boolean);
  if (e.type === 'user') return content.filter((c) => c.type === 'tool_result').map((c) => {
    const text = Array.isArray(c.content) ? c.content.map((x) => x.text || '').join('\n') : String(c.content || '');
    return { id: `tool:${c.tool_use_id}`, done: true, exitCode: c.is_error ? 1 : 0, output: clip(text.trim().split('\n').slice(-4).join('\n'), 400) };
  });
  return null;
}
function recordEvent(task, raw) {
  let last = null;
  for (const ev of [].concat(normalizeEvent(raw) || [])) {
    if (!ev) continue;
    if (!Array.isArray(task.events)) task.events = [];
    ev.at = Date.now() - Number(task.createdAt || Date.now());
    if (ev.id) {
      const i = task.events.findIndex((x) => x.id === ev.id);
      if (i >= 0) { task.events[i] = { ...task.events[i], ...ev, kind: task.events[i].kind, n: task.events[i].n }; last = task.events[i]; continue; }
    }
    if (!ev.kind || task.events.length >= MAX_EVENTS) continue; // a result for a step we never saw
    last = { n: task.events.length + 1, ...ev };
    task.events.push(last);
  }
  return last;
}
function recordOutput(task) {
  if (!Array.isArray(task.events)) task.events = [];
  if (task.events.some((x) => x.kind === 'output')) return;
  task.events.push({ n: task.events.length + 1, kind: 'output', at: Date.now() - Number(task.createdAt || Date.now()) });
}

// ---------- 2. after-task hook ----------
function hookInput(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const s = JSON.stringify(value);
  return s.length <= 4096 ? JSON.parse(s) : null;
}
async function runAfterTask({ agentDir, host, task, outputDir, outputPath, status }) {
  if (!host?.afterTask || !outputDir) return null;
  const r = await runScript({
    packageRoot: agentDir, scriptPath: path.join(agentDir, host.afterTask.path), chatDir: outputDir, timeoutMs: host.afterTask.timeoutMs,
    input: { event: 'after-task', task: { id: task.id, status, mode: task.mode, createdAt: task.createdAt, provider: task.providerName || null }, input: task.hookInput || null, outputDir, outputPath }
  });
  return r.ok ? r.data : { ok: false, error: r.error };
}

// ---------- 4. named scripts ----------
async function runNamedScript({ agentDir, host, id, outputDir, outputPath, input }) {
  const s = host?.scripts?.[id];
  if (!s) return { status: 404, body: { error: 'This agent has no script with that name.' } };
  const r = await runScript({ packageRoot: agentDir, scriptPath: path.join(agentDir, s.path), chatDir: outputDir, timeoutMs: s.timeoutMs,
    input: { event: 'script', script: id, input: hookInput(input) || {}, outputDir, outputPath } });
  return r.ok ? { status: 200, body: r.data } : { status: 422, body: { ok: false, error: r.error } };
}

// ---------- 3. sandboxed view ----------
// The page becomes an opaque origin (cannot read the host page or call the host API) and has no network.
const VIEW_CSP = "sandbox allow-scripts allow-pointer-lock; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'";
function sendView(res, file) {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': fs.statSync(file).size, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': VIEW_CSP });
  fs.createReadStream(file).pipe(res);
}

// ---------- 6. chat files: uploads and chat delete ----------
// Each upload is saved in <chat folder>/uploads/<name>, and uploads/uploads.json records what the user said it is for
// ({name, file, kind, bytes, purpose, note, at}). The AI helper works in the chat folder, so it reads uploads/ directly.
// PDFs also get uploads/<name>.txt with their text when it can be read (simple PDFs only; the helper may read the PDF itself).
const zlib = require('zlib');
const UPLOAD_MAX = 20 * 1024 * 1024;
const UPLOAD_KINDS = { png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', gif: 'image', pdf: 'pdf', txt: 'text', md: 'text', csv: 'sheet', json: 'text',
  docx: 'document', xlsx: 'sheet', pptx: 'slides', mp3: 'audio', wav: 'audio', ogg: 'audio', m4a: 'audio', webm: 'audio', html: 'code', htm: 'code', js: 'code', css: 'code', php: 'code', zip: 'archive' };
const uploadKind = (name) => UPLOAD_KINDS[path.extname(String(name)).slice(1).toLowerCase()] || null;
function uploadsOf(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, 'uploads', 'uploads.json'), 'utf8')).filter((u) => u && fs.existsSync(path.join(dir, 'uploads', u.name))); } catch { return []; }
}
function writeUploads(dir, list) { fs.writeFileSync(path.join(dir, 'uploads', 'uploads.json'), `${JSON.stringify(list, null, 2)}\n`); }
function safeUploadName(dir, name) {
  const ext = path.extname(String(name)).toLowerCase();
  const stem = path.basename(String(name), path.extname(String(name))).normalize('NFKD').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'file';
  let n = `${stem}${ext}`; let i = 2;
  while (fs.existsSync(path.join(dir, 'uploads', n))) n = `${stem}-${i++}${ext}`;
  return n;
}
function saveUpload(dir, { name, base64, purpose, note } = {}) {
  const kind = uploadKind(name);
  if (!kind) return { status: 415, body: { ok: false, error: 'I can’t use that kind of file yet.' } };
  const bytes = Buffer.from(String(base64 || ''), 'base64');
  if (!bytes.length) return { status: 400, body: { ok: false, error: 'The file was empty.' } };
  if (bytes.length > UPLOAD_MAX) return { status: 413, body: { ok: false, error: 'That file is bigger than 20 MB.' } };
  const why = clip(purpose, 120);
  if (!why) return { status: 400, body: { ok: false, error: 'Tell me what this file is for.' } };
  fs.mkdirSync(path.join(dir, 'uploads'), { recursive: true });
  const file = safeUploadName(dir, name);
  fs.writeFileSync(path.join(dir, 'uploads', file), bytes);
  const entry = { name: file, original: clip(path.basename(String(name)), 120), file: `uploads/${file}`, kind, bytes: bytes.length, purpose: why, note: clip(note, 600), at: Date.now() };
  if (kind === 'pdf') {
    const text = pdfText(bytes);
    if (text) { fs.writeFileSync(path.join(dir, 'uploads', `${file}.txt`), text); entry.text = `uploads/${file}.txt`; }
  }
  writeUploads(dir, [...uploadsOf(dir), entry]);
  return { status: 200, body: { ok: true, file: entry } };
}
function removeUpload(dir, name) {
  const list = uploadsOf(dir); const hit = list.find((u) => u.name === String(name || ''));
  if (!hit) return { status: 404, body: { ok: false, error: 'No such file in this chat.' } };
  const bin = path.join(dir, '.deleted'); fs.mkdirSync(bin, { recursive: true });
  for (const f of [hit.name, `${hit.name}.txt`]) { const p = path.join(dir, 'uploads', f); if (fs.existsSync(p)) fs.renameSync(p, path.join(bin, `${Date.now()}-${f}`)); }
  writeUploads(dir, list.filter((u) => u !== hit));
  return { status: 200, body: { ok: true } };
}
// Deleting a chat moves its whole folder to outputs/<agent>/.deleted/<folder>-<time> (hidden from the agent and its lists).
function deleteChatFolder(dir) {
  if (!fs.existsSync(dir)) return { status: 200, body: { ok: true, moved: false } };
  const bin = path.join(path.dirname(dir), '.deleted'); fs.mkdirSync(bin, { recursive: true });
  fs.renameSync(dir, path.join(bin, `${path.basename(dir)}-${Date.now()}`));
  return { status: 200, body: { ok: true, moved: true } };
}
// Best-effort PDF text: inflate content streams and read the strings shown by Tj/TJ. Returns '' when the text is unreadable.
function pdfText(buf) {
  try {
    const src = buf.toString('latin1'); const parts = [];
    const re = /<<([\s\S]{0,600}?)>>\s*stream\r?\n/g; let m;
    while ((m = re.exec(src)) && parts.join('').length < 200000) {
      const start = m.index + m[0].length; const end = src.indexOf('endstream', start); if (end < 0) break;
      let data = buf.subarray(start, end);
      if (/FlateDecode/.test(m[1])) { try { data = zlib.inflateSync(data); } catch { try { data = zlib.inflateSync(data.subarray(0, data.length - 2)); } catch { continue; } } } else if (/Filter/.test(m[1])) continue;
      const c = data.toString('latin1'); if (!/(Tj|TJ)/.test(c)) continue;
      const lines = [];
      const op = /\[((?:\\.|[^\]])*)\]\s*TJ|\(((?:\\.|[^)\\])*)\)\s*(?:Tj|'|")|(T\*|Td|TD|ET)/g; let t;
      const unesc = (x) => x.replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (_, e) => ({ n: '\n', r: '', t: ' ', b: '', f: '', '(': '(', ')': ')', '\\': '\\' }[e] ?? String.fromCharCode(parseInt(e, 8))));
      let line = '';
      while ((t = op.exec(c))) {
        if (t[3]) { if (line.trim()) lines.push(line.trim()); line = ''; continue; }
        if (t[2] !== undefined) line += unesc(t[2]);
        else for (const s of t[1].matchAll(/\(((?:\\.|[^)\\])*)\)|(-?\d+\.?\d*)/g)) { if (s[1] !== undefined) line += unesc(s[1]); else if (Number(s[2]) < -200) line += ' '; }
      }
      if (line.trim()) lines.push(line.trim());
      parts.push(lines.join('\n'));
    }
    const text = parts.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    const letters = (text.match(/[A-Za-z]/g) || []).length;
    return text.length >= 20 && letters / text.length > 0.5 ? text.slice(0, 200000) : '';
  } catch { return ''; }
}

// ---------- 5. AI helper commands ----------
// The host picks the helper (its default first, then its fallback order); this gives the command line for a contract
// task, so every helper can work in the chat folder ("run") or only answer ("ask"), and streams live steps when it can.
// Shared by RuXt and RuXt Host Lite, so an agent behaves the same with any helper on either host.
function helperCommand(id, { mode = 'run', cwd, prompt, model = '', web = false } = {}) {
  const run = mode !== 'ask';
  const webTools = web ? ['WebSearch', 'WebFetch'] : [];
  const m = model && model !== 'auto' ? String(model) : '';
  const key = String(id || '').toLowerCase();
  if (key === 'codex') return { args: [...(web ? ['--search'] : []), 'exec', '--json', '--ephemeral', '--skip-git-repo-check', '--sandbox', run ? 'workspace-write' : 'read-only', ...(m ? ['-m', m] : []), '-C', cwd, '-'], stdin: prompt, format: 'codex' };
  if (key === 'claude') return { args: ['-p', '--output-format', 'stream-json', '--verbose', ...(m ? ['--model', m] : []), ...(run ? ['--permission-mode', 'acceptEdits', '--allowedTools', 'Bash', 'Write', 'Edit', 'Read', 'Glob', 'Grep', 'TodoWrite', ...webTools] : web ? ['--tools', webTools.join(','), '--allowedTools', ...webTools] : ['--tools', ''])], stdin: prompt, format: 'stream' };
  if (key === 'cursor' || key === 'cursor-agent') return { args: ['-p', '--output-format', 'stream-json', '--trust', ...(run ? ['--force'] : ['--mode', 'ask']), '--workspace', cwd, ...(m ? ['--model', m] : []), prompt], stdin: '', format: 'stream' };
  if (key === 'gemini') return { args: ['--output-format', 'json', ...(run ? ['--yolo'] : []), ...(m ? ['-m', m] : []), '-p', prompt], stdin: '', format: 'json' };
  // Antigravity CLI: one prompt with -p, a JSON envelope back. Without --dangerously-skip-permissions it refuses actions that need approval.
  if (key === 'antigravity') return { args: ['-p', prompt, '--output-format', 'json', ...(run ? ['--dangerously-skip-permissions'] : []), ...(m ? ['--model', m] : [])], stdin: '', format: 'json' };
  return null; // the host's own command for other helpers
}
// ---------- 7. web lookup ----------
// Which helpers can search the web when a task asks for it (ChatGPT --search, Claude WebSearch/WebFetch, Gemini's own search).
const WEB_HELPERS = new Set(['codex', 'claude', 'gemini']);
const webCapable = (id) => WEB_HELPERS.has(String(id || '').toLowerCase());
// The user's per-agent switch, kept by the host in one small JSON file (default on for agents that ask for it).
function readWebSettings(file) { try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); return j && typeof j === 'object' ? j : {}; } catch (_) { return {}; } }
function webLookupState(agentDir, file, slug) {
  const asked = Boolean(readHost(agentDir)?.webLookup);
  const off = readWebSettings(file)[slug]?.webLookup === false;
  return { asked, enabled: asked && !off, helpers: [...WEB_HELPERS] };
}
function setWebLookup(file, slug, enabled) {
  const all = readWebSettings(file); all[slug] = { ...(all[slug] || {}), webLookup: Boolean(enabled), changedAt: new Date().toISOString() };
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, `${JSON.stringify(all, null, 2)}\n`);
}
// Why a task may not search the web, or '' when it may.
function webLookupRefusal(state, helperId, helperName) {
  if (!state.asked) return 'This agent did not ask for web lookup.';
  if (!state.enabled) return 'Web lookup is switched off for this agent.';
  if (!webCapable(helperId)) return `${helperName || 'This AI'} can’t look things up on the web. Choose ChatGPT, Claude or Google Gemini.`;
  return '';
}
// The final answer and usage from a helper's full output.
function helperAnswer(format, output) {
  const text = String(output || '').trim();
  const lines = text.split('\n').map((l) => { try { return JSON.parse(l); } catch (_) { return null; } }).filter(Boolean);
  if (format === 'codex') {
    const msg = [...lines].reverse().find((e) => e.type === 'item.completed' && e.item?.type === 'agent_message');
    const done = [...lines].reverse().find((e) => e.type === 'turn.completed');
    const err = [...lines].reverse().find((e) => e.type === 'turn.failed' || e.type === 'error');
    const u = done?.usage;
    return { text: msg?.item?.text || '', usage: u ? { input: Number(u.input_tokens || 0), output: Number(u.output_tokens || 0) } : null, error: err ? String(err.message || err.error?.message || 'The AI reported an error.') : '' };
  }
  let j = format === 'stream' ? [...lines].reverse().find((e) => e.type === 'result') : null;
  if (!j && format === 'json') { try { j = JSON.parse(text); } catch (_) { j = [...lines].reverse()[0] || null; } }
  if (!j) {
    const said = lines.filter((e) => e.type === 'assistant').flatMap((e) => (e.message?.content || []).filter((c) => c.type === 'text').map((c) => c.text)).pop();
    return { text: said || (lines.length ? '' : text), usage: null, error: '' };
  }
  const u = j.usage || {};
  const input = Number(u.input_tokens || 0) + Number(u.cache_read_input_tokens || 0) + Number(u.cache_creation_input_tokens || 0);
  let answer = String(j.result ?? j.response ?? j.text ?? '');
  // Some helpers (Cursor) put every message of the run in "result": keep only the last one, the reply to the user.
  const last = String(lines.filter((e) => e.type === 'assistant').flatMap((e) => (e.message?.content || []).filter((c) => c.type === 'text').map((c) => c.text)).pop() || '').trim();
  if (last && answer.trim().length > last.length && answer.trim().endsWith(last)) answer = last;
  // Antigravity reports failure as status ERROR / CANCELED / INTERRUPTED / INVALID with an "error" field.
  const failed = j.is_error || /^(ERROR|CANCELED|CANCELLED|INTERRUPTED|INVALID)$/i.test(String(j.status || ''));
  const errorText = typeof j.error === 'object' && j.error ? String(j.error.message || JSON.stringify(j.error)) : String(j.error || '');
  return { text: failed ? '' : answer, usage: input || u.output_tokens ? { input, output: Number(u.output_tokens || 0) } : null, error: failed ? (errorText || answer || `The AI reported ${String(j.status || 'an error').toLowerCase()}.`) : '' };
}
// A helper started from inside another AI session must not inherit that session.
function helperEnv(env = process.env) {
  const out = { ...env };
  for (const k of Object.keys(out)) if (/^(CLAUDECODE|CLAUDE_CODE_|CLAUDE_AGENT_|CLAUDE_PID|CLAUDE_EFFORT|CLAUDE_PREVIEW_)/.test(k) || k === 'ANTHROPIC_BASE_URL') delete out[k];
  return out;
}

module.exports = { CONTRACT, webCapable, webLookupState, setWebLookup, webLookupRefusal, readHost, normalizeEvent, recordEvent, recordOutput, hookInput, runAfterTask, runNamedScript, sendView, VIEW_CSP, helperCommand, helperAnswer, helperEnv, uploadsOf, saveUpload, removeUpload, deleteChatFolder, pdfText, UPLOAD_MAX };
