'use strict';
// RuXt Diagnostics: local log files under data/logs/, one per day (ruxt-YYYY-MM-DD.log, JSON lines).
// Settings → Diagnostics: "Detailed local logs" adds debug lines (every request, task steps);
// "Keep logs for N days" deletes older files at startup and every six hours.
// Nothing here leaves the computer. Prompts and results are never written, only their size.
const fs = require('fs');
const path = require('path');

const LEVELS = ['debug', 'info', 'warn', 'error'];
const SECRET = /\b(sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{20,}|xox[abpr]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g;
const FILE = /^ruxt-(\d{4})-(\d{2})-(\d{2})\.log$/;

function createDiagnosticsLog({ dir, getSettings }) {
  fs.mkdirSync(dir, { recursive: true });
  let cached = { at: 0, verbose: false, days: 7 };
  const settings = () => {
    if (Date.now() - cached.at < 10000) return cached;
    cached.at = Date.now(); // set first: a console line written while reading settings must not loop back here
    let d = {};
    try { d = getSettings()?.diagnostics || {}; } catch (_) {}
    cached = { at: Date.now(), verbose: d.verboseLogs === true, days: Math.max(1, Math.min(90, Number(d.retainLogsDays) || 7)) };
    return cached;
  };

  const dayName = (time = new Date()) => {
    const pad = (n) => String(n).padStart(2, '0');
    return `ruxt-${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())}.log`;
  };
  const clean = (value, max = 600) => String(value == null ? '' : value).replace(SECRET, '[hidden]').replace(/\s+/g, ' ').trim().slice(0, max);

  // Writes are buffered and flushed together so logging never slows a request.
  let buffer = [];
  let flushTimer = null;
  function flush() {
    flushTimer = null;
    if (!buffer.length) return;
    const byFile = new Map();
    for (const entry of buffer) {
      const file = path.join(dir, dayName(new Date(entry.t)));
      byFile.set(file, (byFile.get(file) || '') + JSON.stringify(entry) + '\n');
    }
    buffer = [];
    for (const [file, text] of byFile) fs.appendFile(file, text, { mode: 0o600 }, () => {});
  }
  function flushNow() {
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = null;
    const pending = buffer; buffer = [];
    for (const entry of pending) {
      try { fs.appendFileSync(path.join(dir, dayName(new Date(entry.t))), JSON.stringify(entry) + '\n', { mode: 0o600 }); } catch (_) {}
    }
  }

  function write(level, area, message, detail) {
    if (!LEVELS.includes(level)) level = 'info';
    if (level === 'debug' && !settings().verbose) return;
    const entry = { t: Date.now(), level, area: clean(area, 40) || 'ruxt', msg: clean(message) };
    if (detail && typeof detail === 'object') {
      const safe = {};
      for (const [key, value] of Object.entries(detail).slice(0, 12)) {
        if (value == null) continue;
        safe[key] = typeof value === 'number' || typeof value === 'boolean' ? value : clean(value, 300);
      }
      if (Object.keys(safe).length) entry.detail = safe;
    }
    buffer.push(entry);
    if (level === 'error') flushNow();
    else if (!flushTimer) flushTimer = setTimeout(flush, 800);
  }

  function prune() {
    const keepDays = settings().days;
    const cutoff = new Date(); cutoff.setHours(0, 0, 0, 0); cutoff.setDate(cutoff.getDate() - (keepDays - 1));
    let removed = 0;
    try {
      for (const name of fs.readdirSync(dir)) {
        const m = FILE.exec(name);
        if (!m) continue;
        if (new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() < cutoff.getTime()) {
          try { fs.unlinkSync(path.join(dir, name)); removed += 1; } catch (_) {}
        }
      }
    } catch (_) {}
    if (removed) write('info', 'diagnostics', `Removed ${removed} log file${removed > 1 ? 's' : ''} older than ${keepDays} days.`);
    return removed;
  }

  function files() {
    try {
      return fs.readdirSync(dir).filter((name) => FILE.test(name)).sort().reverse()
        .map((name) => { const stat = fs.statSync(path.join(dir, name)); return { name, size: stat.size, modifiedAt: stat.mtimeMs }; });
    } catch (_) { return []; }
  }

  // Newest first, across files, until `limit` entries match.
  function recent({ limit = 200, level = '', area = '', search = '' } = {}) {
    flush();
    const min = LEVELS.indexOf(level);
    const needle = String(search || '').toLowerCase();
    const out = [];
    for (const file of files()) {
      let lines = [];
      try { lines = fs.readFileSync(path.join(dir, file.name), 'utf8').split('\n'); } catch (_) { continue; }
      for (let i = lines.length - 1; i >= 0 && out.length < limit; i -= 1) {
        if (!lines[i]) continue;
        let entry; try { entry = JSON.parse(lines[i]); } catch (_) { continue; }
        if (!entry || !entry.level) continue;
        if (min > 0 && LEVELS.indexOf(entry.level) < min) continue;
        if (area && entry.area !== area) continue;
        if (needle && !JSON.stringify(entry).toLowerCase().includes(needle)) continue;
        out.push(entry);
      }
      if (out.length >= limit) break;
    }
    return out;
  }

  function summary() {
    const list = files();
    const today = recent({ limit: 5000 }).filter((entry) => entry.t >= new Date().setHours(0, 0, 0, 0));
    return {
      verbose: settings().verbose,
      retainDays: settings().days,
      files: list.length,
      bytes: list.reduce((sum, file) => sum + file.size, 0),
      oldest: list.length ? list[list.length - 1].name.slice(5, 15) : null,
      today: {
        total: today.length,
        errors: today.filter((entry) => entry.level === 'error').length,
        warnings: today.filter((entry) => entry.level === 'warn').length
      }
    };
  }

  // A plain-text bundle of every kept file, for sharing with whoever is helping fix a problem.
  function exportText() {
    flush();
    const lines = [`RuXt diagnostics log export — ${new Date().toString()}`, `Files: ${files().map((file) => file.name).join(', ') || 'none'}`, ''];
    for (const file of files().reverse()) {
      let text = '';
      try { text = fs.readFileSync(path.join(dir, file.name), 'utf8'); } catch (_) { continue; }
      for (const raw of text.split('\n')) {
        if (!raw) continue;
        try {
          const e = JSON.parse(raw);
          const detail = e.detail ? ' ' + Object.entries(e.detail).map(([k, v]) => `${k}=${v}`).join(' ') : '';
          lines.push(`${new Date(e.t).toISOString()} ${e.level.toUpperCase().padEnd(5)} [${e.area}] ${e.msg}${detail}`);
        } catch (_) {}
      }
    }
    return lines.join('\n') + '\n';
  }

  // Mirror console warnings/errors (and, when verbose, plain console lines) into the log.
  function captureConsole() {
    const original = { log: console.log, warn: console.warn, error: console.error };
    const text = (args) => args.map((a) => (a instanceof Error ? `${a.message}` : typeof a === 'string' ? a : (() => { try { return JSON.stringify(a); } catch (_) { return String(a); } })())).join(' ');
    console.warn = (...args) => { original.warn(...args); write('warn', 'console', text(args)); };
    console.error = (...args) => { original.error(...args); write('error', 'console', text(args)); };
    console.log = (...args) => { original.log(...args); write('debug', 'console', text(args)); };
  }

  prune();
  const timer = setInterval(prune, 6 * 60 * 60 * 1000);
  timer.unref?.();
  process.on('exit', flushNow);

  return {
    debug: (area, msg, detail) => write('debug', area, msg, detail),
    info: (area, msg, detail) => write('info', area, msg, detail),
    warn: (area, msg, detail) => write('warn', area, msg, detail),
    error: (area, msg, detail) => write('error', area, msg, detail),
    isVerbose: () => settings().verbose,
    refreshSettings: () => { cached.at = 0; prune(); },
    recent, summary, exportText, prune, files, captureConsole, flushNow
  };
}

module.exports = { createDiagnosticsLog };
