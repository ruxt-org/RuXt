'use strict';
// Minimal ZIP reader/writer on Node's built-in zlib, so RuXt needs no `zip`/`unzip` programs.
// Works the same on macOS, Linux and Windows. Supports stored (0) and deflated (8) entries,
// which covers .ruxt packages and update archives. ZIP64 and encrypted archives are refused.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function fail(message) { const error = new Error(message); error.code = 'RUXT_ZIP'; return error; }

// Entry names always use "/" inside a zip; some Windows tools write "\" instead.
function cleanName(raw) { return String(raw || '').replace(/\\/g, '/'); }
function isUnsafeName(name) {
  const clean = cleanName(name);
  return !clean || clean.startsWith('/') || /^[a-zA-Z]:/.test(clean) || clean.split('/').includes('..') || clean.includes('\0');
}

function listZip(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) throw fail('The file is not a valid zip archive.');
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 22 - 65535); i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw fail('The file is not a valid zip archive.');
  const count = buffer.readUInt16LE(eocd + 10);
  const cdOffset = buffer.readUInt32LE(eocd + 16);
  if (count === 0xffff || cdOffset === 0xffffffff) throw fail('This archive uses ZIP64, which RuXt does not support.');
  const entries = [];
  let p = cdOffset;
  for (let i = 0; i < count; i += 1) {
    if (p + 46 > buffer.length || buffer.readUInt32LE(p) !== 0x02014b50) throw fail('The zip archive is damaged.');
    const flags = buffer.readUInt16LE(p + 8);
    const method = buffer.readUInt16LE(p + 10);
    const crc = buffer.readUInt32LE(p + 16);
    const compressedSize = buffer.readUInt32LE(p + 20);
    const size = buffer.readUInt32LE(p + 24);
    const nameLength = buffer.readUInt16LE(p + 28);
    const extraLength = buffer.readUInt16LE(p + 30);
    const commentLength = buffer.readUInt16LE(p + 32);
    const externalAttributes = buffer.readUInt32LE(p + 38);
    const localOffset = buffer.readUInt32LE(p + 42);
    const name = cleanName(buffer.toString('utf8', p + 46, p + 46 + nameLength));
    if (compressedSize === 0xffffffff || size === 0xffffffff || localOffset === 0xffffffff) throw fail('This archive uses ZIP64, which RuXt does not support.');
    const unixMode = (externalAttributes >>> 16) & 0o170000;
    entries.push({ name, flags, method, crc, compressedSize, size, localOffset, isDirectory: name.endsWith('/'), isSymlink: unixMode === 0o120000, mode: (externalAttributes >>> 16) & 0o777 });
    p += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

function readEntry(buffer, entry, maxBytes = Infinity) {
  if (entry.flags & 0x1) throw fail(`"${entry.name}" is encrypted; RuXt cannot open password-protected archives.`);
  const at = entry.localOffset;
  if (at + 30 > buffer.length || buffer.readUInt32LE(at) !== 0x04034b50) throw fail('The zip archive is damaged.');
  const start = at + 30 + buffer.readUInt16LE(at + 26) + buffer.readUInt16LE(at + 28);
  const raw = buffer.subarray(start, start + entry.compressedSize);
  if (raw.length !== entry.compressedSize) throw fail('The zip archive is truncated.');
  if (entry.size > maxBytes) throw fail('The archive is larger than allowed.');
  let data;
  if (entry.method === 0) data = Buffer.from(raw);
  else if (entry.method === 8) {
    try { data = zlib.inflateRawSync(raw, { maxOutputLength: Math.max(1, entry.size) }); }
    catch (_) { throw fail(`"${entry.name}" could not be decompressed.`); }
  } else throw fail(`"${entry.name}" uses an unsupported compression method (${entry.method}).`);
  if (data.length !== entry.size || crc32(data) !== entry.crc) throw fail(`"${entry.name}" is damaged (checksum mismatch).`);
  return data;
}

// Extracts every entry under destDir. Refuses unsafe paths, links, and archives over the limits.
// keepExecutable: keep the "may be started" mark of scripts. Only for RuXt's own checked updates, never for agent packages.
function extractZip(buffer, destDir, { maxFiles = 10000, maxBytes = 200 * 1024 * 1024, keepExecutable = false } = {}) {
  const entries = listZip(buffer);
  if (!entries.length) throw fail('The package is empty.');
  if (entries.length > maxFiles) throw fail('The archive contains too many files.');
  const root = path.resolve(destDir);
  let total = 0;
  for (const entry of entries) {
    if (isUnsafeName(entry.name)) throw fail('The archive contains unsafe file paths.');
    if (entry.isSymlink) throw fail(`The archive contains a symbolic link (${entry.name}).`);
    total += entry.size;
    if (total > maxBytes) throw fail('The archive is larger than allowed.');
  }
  fs.mkdirSync(root, { recursive: true });
  for (const entry of entries) {
    const target = path.resolve(root, ...entry.name.split('/').filter(Boolean));
    if (target !== root && !target.startsWith(root + path.sep)) throw fail('The archive contains unsafe file paths.');
    if (entry.isDirectory) { fs.mkdirSync(target, { recursive: true }); continue; }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, readEntry(buffer, entry, maxBytes));
    if (keepExecutable && process.platform !== 'win32' && entry.mode & 0o100) fs.chmodSync(target, 0o755);
  }
  return entries.map((entry) => entry.name);
}

function dosDateTime(date) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const year = Math.max(1980, d.getFullYear());
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  };
}

// Zips a folder. With rootName, entries are stored as "rootName/..." (like `zip -r out.zip rootName`).
function zipDirectory(srcDir, rootName = '') {
  const files = [];
  const walk = (dir, rel) => {
    fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).forEach((entry) => {
      const full = path.join(dir, entry.name);
      const name = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) { files.push({ name: `${name}/`, full, dir: true }); walk(full, name); }
      else if (entry.isFile()) files.push({ name, full, dir: false });
    });
  };
  const prefix = cleanName(rootName).replace(/^\/+|\/+$/g, '');
  if (prefix) files.push({ name: `${prefix}/`, full: srcDir, dir: true });
  walk(srcDir, prefix);
  const locals = []; const centrals = []; let offset = 0;
  for (const file of files) {
    const data = file.dir ? Buffer.alloc(0) : fs.readFileSync(file.full);
    const deflated = file.dir ? data : zlib.deflateRawSync(data, { level: 9 });
    const useDeflate = !file.dir && deflated.length < data.length;
    const body = useDeflate ? deflated : data;
    const crc = file.dir ? 0 : crc32(data);
    const nameBytes = Buffer.from(file.name, 'utf8');
    const { time, date } = dosDateTime(fs.statSync(file.full).mtime);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(useDeflate ? 8 : 0, 8); local.writeUInt16LE(time, 10); local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26); local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE((3 << 8) | 20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8); central.writeUInt16LE(useDeflate ? 8 : 0, 10); central.writeUInt16LE(time, 12); central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(body.length, 20); central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(file.dir ? (((0o40755 << 16) | 0x10) >>> 0) : ((0o100644 << 16) >>> 0), 38);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, body);
    centrals.push(central, nameBytes);
    offset += local.length + nameBytes.length + body.length;
  }
  if (files.length >= 0xffff || offset >= 0xffffffff) throw fail('The folder is too large to zip.');
  const centralBuffer = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuffer.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuffer, end]);
}

module.exports = { listZip, extractZip, zipDirectory, isUnsafeName, crc32 };
