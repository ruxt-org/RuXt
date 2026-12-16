'use strict';
// API keys for AI services. On macOS they live in the login Keychain (service "RuXt AI · <id>"),
// never in RuXt's database or settings. On Windows they go to data/secrets.json encrypted with Windows'
// per-user protection (DPAPI), so only this Windows account can read them. Elsewhere data/secrets.json, readable only by this user.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

// Windows DPAPI through PowerShell. The key goes in and out through stdin/stdout, never on a command line.
const DPAPI = (mode) => `Add-Type -AssemblyName System.Security; $in = [Console]::In.ReadToEnd().Trim(); ` + (mode === 'protect'
  ? `[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($in), $null, 'CurrentUser'))`
  : `[Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($in), $null, 'CurrentUser'))`);
function dpapi(mode, input) {
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', DPAPI(mode)], { input, encoding: 'utf8', timeout: 8000, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }).trim();
}

function createSecrets({ dataDir }) {
  const mac = process.platform === 'darwin';
  const win = process.platform === 'win32';
  let winEncrypt = win;
  const file = path.join(dataDir, 'secrets.json');
  const cache = new Map(); // id -> key or '' (known missing)
  const service = (id) => `RuXt AI · ${id}`;
  const ACCOUNT = 'ruxt';

  function readFile() { try { return JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (_) { return {}; } }
  function writeFile(all) { fs.writeFileSync(file, JSON.stringify(all, null, 2), { mode: 0o600 }); try { fs.chmodSync(file, 0o600); } catch (_) {} }

  function get(id) {
    if (cache.has(id)) return cache.get(id) || '';
    let key = '';
    if (mac) {
      try { key = execFileSync('security', ['find-generic-password', '-a', ACCOUNT, '-s', service(id), '-w'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 4000 }).trim(); } catch (_) { key = ''; }
    } else {
      const stored = String(readFile()[id] || '');
      if (stored.startsWith('dpapi:')) { try { key = dpapi('unprotect', stored.slice(6)); } catch (_) { key = ''; } }
      else key = stored;
    }
    cache.set(id, key);
    return key;
  }

  function set(id, key) {
    const value = String(key || '').trim();
    if (!value) throw new Error('Paste an API key first.');
    if (value.length > 400 || /\s/.test(value)) throw new Error('That doesn’t look like an API key.');
    if (mac) execFileSync('security', ['add-generic-password', '-U', '-a', ACCOUNT, '-s', service(id), '-l', service(id), '-w', value], { stdio: 'ignore', timeout: 6000 });
    else {
      let stored = value;
      // If PowerShell is unavailable, fall back to the user-only file rather than losing the key.
      if (winEncrypt) { try { stored = `dpapi:${dpapi('protect', value)}`; } catch (_) { winEncrypt = false; } }
      const all = readFile(); all[id] = stored; writeFile(all);
    }
    cache.set(id, value);
  }

  function remove(id) {
    if (mac) { try { execFileSync('security', ['delete-generic-password', '-a', ACCOUNT, '-s', service(id)], { stdio: 'ignore', timeout: 4000 }); } catch (_) {} }
    else { const all = readFile(); delete all[id]; writeFile(all); }
    cache.set(id, '');
  }

  const has = (id) => Boolean(get(id));
  // Shown in the panel instead of the key.
  const hint = (id) => { const key = get(id); return key ? `••••${key.slice(-4)}` : ''; };
  return { get, set, remove, has, hint, get where() { return mac ? 'macOS Keychain' : win && winEncrypt ? 'data/secrets.json (encrypted for this Windows user)' : 'data/secrets.json'; } };
}

module.exports = { createSecrets };
