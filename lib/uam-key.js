'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function ensureDashboardKey(dataDir, suppliedKey = null) {
  const keyPath = path.join(dataDir, 'ruxt-uam.key');
  const configured = String(suppliedKey || process.env.RUXT_UAM_KEY || '').trim();
  if (configured.length >= 32) {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(keyPath, `${configured}\n`, { mode: 0o600 });
    try { fs.chmodSync(keyPath, 0o600); } catch (_) {}
    return { key: crypto.createHash('sha256').update(configured).digest(), displayKey: configured, keyId: crypto.createHash('sha256').update(configured).digest('hex').slice(0, 16), keyPath, created: true };
  }
  try {
    const existing = fs.readFileSync(keyPath, 'utf8').trim();
    if (existing.length >= 32) return { key: crypto.createHash('sha256').update(existing).digest(), displayKey: existing, keyId: crypto.createHash('sha256').update(existing).digest('hex').slice(0, 16), keyPath, created: false };
  } catch (_) {}
  const displayKey = `ruxt-${crypto.randomBytes(32).toString('base64url')}`;
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(keyPath, `${displayKey}\n`, { mode: 0o600 });
  try { fs.chmodSync(keyPath, 0o600); } catch (_) {}
  return { key: crypto.createHash('sha256').update(displayKey).digest(), displayKey, keyId: crypto.createHash('sha256').update(displayKey).digest('hex').slice(0, 16), keyPath, created: true };
}

function encryptField(value, key) {
  if (value == null || value === '') return value;
  if (String(value).startsWith('uam1:')) return value;
  const iv = crypto.randomBytes(12); const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  return `uam1:${iv.toString('base64url')}:${cipher.getAuthTag().toString('base64url')}:${encrypted.toString('base64url')}`;
}

function decryptField(value, key) {
  if (typeof value !== 'string' || !value.startsWith('uam1:')) return value;
  const [, iv, tag, payload] = value.split(':'); const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url')); decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(payload, 'base64url')), decipher.final()]).toString('utf8');
}

module.exports = { ensureDashboardKey, encryptField, decryptField };
