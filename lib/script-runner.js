'use strict';
// Runs a package script directly (no AI). Input: JSON on stdin. Output: one JSON object on stdout.
// Limits: own Node process, chat folder as cwd, time limit, output size limit, a minimal environment
// (no user secrets, no RuXt tokens). On Node 20+ the permission model also limits file access to the
// package (read) and the chat folder (read/write) and blocks child processes.
const { spawn } = require('child_process');
const path = require('path');

const MAX_OUT = 2 * 1024 * 1024;
const major = Number(process.versions.node.split('.')[0]);

function permissionFlags(packageRoot, chatDir) {
  if (major >= 22) return ['--permission', `--allow-fs-read=${packageRoot}`, `--allow-fs-read=${chatDir}`, `--allow-fs-write=${chatDir}`];
  if (major >= 20) return ['--experimental-permission', `--allow-fs-read=${packageRoot}`, `--allow-fs-read=${chatDir}`, `--allow-fs-write=${chatDir}`];
  return [];
}

function runScript({ packageRoot, scriptPath, chatDir, input, timeoutMs = 30000 }) {
  // The permission model needs real paths (e.g. macOS /var → /private/var).
  const fs = require('fs');
  try { packageRoot = fs.realpathSync(packageRoot); chatDir = fs.realpathSync(chatDir); scriptPath = fs.realpathSync(scriptPath); } catch (e) { return Promise.resolve({ ok: false, error: `Script or folder not found: ${e.message}`, ms: 0 }); }
  return new Promise((resolve) => {
    const started = Date.now();
    const flags = [...permissionFlags(packageRoot, chatDir), '--no-warnings', scriptPath];
    let child;
    try {
      child = spawn(process.execPath, flags, { cwd: chatDir, env: { PATH: process.env.PATH || '', RUXT_CHAT_DIR: chatDir, NODE_OPTIONS: '' }, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) { return resolve({ ok: false, error: `Could not start the script: ${e.message}`, ms: 0 }); }
    let out = '', err = '', killed = false;
    const timer = setTimeout(() => { killed = true; child.kill('SIGKILL'); }, timeoutMs);
    child.stdout.on('data', (d) => { out += d; if (out.length > MAX_OUT) { killed = true; child.kill('SIGKILL'); } });
    child.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
    child.on('close', (code) => {
      clearTimeout(timer);
      const ms = Date.now() - started;
      if (killed) return resolve({ ok: false, error: out.length > MAX_OUT ? 'The script printed too much output.' : `The script took longer than ${Math.round(timeoutMs / 1000)} s and was stopped.`, ms });
      const last = out.trim().split('\n').filter(Boolean).pop() || '';
      let data = null;
      try { data = JSON.parse(last); } catch (_) {}
      if (code !== 0 || !data) return resolve({ ok: false, error: (data && data.error) || clean(err) || `The script ended with code ${code} and no result.`, ms });
      if (data.ok === false) return resolve({ ok: false, error: data.error || 'The script reported a failure.', ms, data });
      resolve({ ok: true, data, ms });
    });
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(input));
  });
}

const clean = (s) => String(s || '').split('\n').filter((l) => l.trim() && !/^\s+at /.test(l)).slice(-3).join(' ').slice(0, 400);

module.exports = { runScript, permissionFlags };
