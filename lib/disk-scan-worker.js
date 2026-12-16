'use strict';
// Scans a whole disk in its own process, so RuXt keeps answering and the scan can be cancelled.
// Usage: node lib/disk-scan-worker.js --root C:\ --output <file>   (messages go to the parent process)

const fs = require('fs');
const path = require('path');

let cancelled = false;
process.on('message', message => {
  if (message?.type === 'cancel') cancelled = true;
});

const outputIndex = process.argv.indexOf('--output');
const outputPath = outputIndex >= 0 ? String(process.argv[outputIndex + 1] || '') : '';
const rootIndex = process.argv.indexOf('--root');
const scanRoot = rootIndex >= 0 && process.argv[rootIndex + 1] ? path.resolve(process.argv[rootIndex + 1]) : path.parse(process.cwd()).root;
const send = message => new Promise(resolve => {
  if (!process.connected) return resolve();
  try { process.send(message, () => resolve()); } catch (_) { resolve(); }
});
const pause = () => new Promise(resolve => setImmediate(resolve));
const extension = name => {
  const match = String(name || '').toLowerCase().match(/\.([a-z0-9]{1,8})$/);
  return match ? match[1].toUpperCase() : 'FILE';
};
const cancelIfRequested = () => {
  if (cancelled) {
    const error = new Error('Scan cancelled by user.');
    error.code = 'CANCELLED';
    throw error;
  }
};

function addTopFile(topFiles, file) {
  if (topFiles.length < 80) {
    topFiles.push(file);
    return;
  }
  let smallestIndex = 0;
  for (let index = 1; index < topFiles.length; index += 1) {
    if (topFiles[index].size < topFiles[smallestIndex].size) smallestIndex = index;
  }
  if (file.size > topFiles[smallestIndex].size) topFiles[smallestIndex] = file;
}

function addFileToHierarchy(root, nodes, file) {
  const add = (node, type) => {
    node.bytes += file.size;
    node.fileCount += 1;
    node.types[type] = (node.types[type] || 0) + file.size;
  };
  add(root, file.type);
  const parts = file.relativePath.split('/').filter(Boolean).slice(0, -1);
  let current = root;
  let relativePath = '';
  for (const part of parts) {
    relativePath = relativePath ? `${relativePath}/${part}` : part;
    let child = nodes.get(relativePath);
    if (!child) {
      child = { name: part, relativePath, bytes: 0, fileCount: 0, children: [], types: {} };
      nodes.set(relativePath, child);
      current.children.push(child);
    }
    add(child, file.type);
    current = child;
  }
}

async function scanDisk() {
  const folder = scanRoot;
  const queue = [{ dir: folder, depth: 0 }];
  let queueIndex = 0;
  const topFiles = [];
  const categories = {};
  const hierarchy = { name: folder, relativePath: '', bytes: 0, fileCount: 0, children: [], types: {} };
  const hierarchyNodes = new Map([['', hierarchy]]);
  let fileCount = 0;
  let directoryCount = 0;
  let entriesVisited = 0;
  let totalBytes = 0;
  let skippedSymlinks = 0;
  let unreadableEntries = 0;
  const permissionIssues = [];
  const maxDepth = 64;
  const noteIssue = (candidate, error) => {
    unreadableEntries += 1;
    if (permissionIssues.length >= 80) return;
    permissionIssues.push({
      relativePath: path.relative(folder, candidate).replace(/\\/g, '/') || '.',
      reason: error?.code === 'EACCES' || error?.code === 'EPERM' ? 'Permission denied' : 'Could not read this item',
      code: String(error?.code || 'UNREADABLE')
    });
  };
  while (queueIndex < queue.length) {
    cancelIfRequested();
    const current = queue[queueIndex++];
    if (current.depth > maxDepth) {
      noteIssue(current.dir, { code: 'MAX_DEPTH' });
      continue;
    }
    let entries;
    try { entries = fs.readdirSync(current.dir, { withFileTypes: true }); }
    catch (error) { noteIssue(current.dir, error); continue; }
    directoryCount += 1;
    for (const entry of entries) {
      cancelIfRequested();
      entriesVisited += 1;
      if (entry.isSymbolicLink()) { skippedSymlinks += 1; continue; }
      const candidate = path.join(current.dir, entry.name);
      let stat;
      try { stat = fs.statSync(candidate); }
      catch (error) { noteIssue(candidate, error); continue; }
      if (entry.isDirectory()) {
        queue.push({ dir: candidate, depth: current.depth + 1 });
      } else if (entry.isFile()) {
        const file = {
          name: entry.name,
          path: candidate,
          relativePath: path.relative(folder, candidate).replace(/\\/g, '/'),
          type: extension(entry.name),
          size: stat.size,
          modifiedAt: stat.mtime.toISOString()
        };
        fileCount += 1;
        totalBytes += file.size;
        categories[file.type] = (categories[file.type] || 0) + file.size;
        addFileToHierarchy(hierarchy, hierarchyNodes, file);
        addTopFile(topFiles, file);
      }
      if (entriesVisited % 500 === 0) {
        await send({ type: 'progress', filesFound: fileCount, directoriesVisited: directoryCount, entriesVisited, currentPath: candidate });
        await pause();
      }
    }
    if (directoryCount % 40 === 0) {
      await send({ type: 'progress', filesFound: fileCount, directoriesVisited: directoryCount, entriesVisited, currentPath: current.dir });
      await pause();
    }
  }
  cancelIfRequested();
  topFiles.sort((a, b) => b.size - a.size);
  const sortHierarchy = node => {
    node.children.sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name));
    node.children.forEach(sortHierarchy);
    return node;
  };
  sortHierarchy(hierarchy);
  let capacity = null;
  try {
    const disk = fs.statfsSync(folder);
    capacity = { diskTotalBytes: disk.blocks * disk.bsize, diskFreeBytes: disk.bavail * disk.bsize, diskUsedBytes: (disk.blocks - disk.bfree) * disk.bsize };
  } catch (_) {}
  const partial = permissionIssues.length > 0 || unreadableEntries > permissionIssues.length;
  const warnings = [];
  if (permissionIssues.length) warnings.push('Some folders or files could not be read.');
  if (unreadableEntries > permissionIssues.length) warnings.push(`${unreadableEntries - permissionIssues.length} additional unreadable items were summarized.`);
  if (skippedSymlinks) warnings.push(`${skippedSymlinks} symbolic link${skippedSymlinks === 1 ? '' : 's'} were skipped for safety.`);
  return {
    folder,
    scope: 'mac', // File Steward's page uses this word for "the whole disk"
    scannedAt: new Date().toISOString(),
    fileCount,
    directoryCount,
    ...capacity,
    totalBytes,
    truncated: false,
    partial,
    warnings,
    diagnostics: { partial, truncated: false, skippedHidden: 0, skippedSymlinks, unreadableEntries, permissionIssues, maxFiles: null, maxDepth, entriesVisited },
    hierarchy,
    categories: Object.entries(categories).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([type, bytes]) => ({ type, bytes })),
    topFiles
  };
}

async function finish(message, code = 0) {
  await send(message);
  if (process.connected) process.disconnect();
  process.exitCode = code;
}

(async () => {
  try {
    const scan = await scanDisk();
    if (outputPath) {
      const temporary = `${outputPath}.${process.pid}.tmp`;
      fs.writeFileSync(temporary, JSON.stringify(scan));
      fs.renameSync(temporary, outputPath);
      await finish({ type: 'result-file', path: outputPath });
    } else {
      await finish({ type: 'result', scan });
    }
  } catch (error) {
    await finish({ type: error.code === 'CANCELLED' ? 'cancelled' : 'error', error: error.message || 'The disk scan failed.' }, error.code === 'CANCELLED' ? 0 : 1);
  }
})();
