#!/usr/bin/env node
// Package one approved installed agent without runtime state or private data.
// Usage: node scripts/package-ruxt-agent.mjs --agent image-fit [--out outputs/packages] [--source <agent folder>]
// Writes the release ZIP plus the installable runtime package as <slug>-<version>.🔰 and .ruxt.
// workflow v2 bundles are fully validated (skills, inputs, scripts, prompt files, flows) before packaging.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const { zipDirectory } = createRequire(import.meta.url)('../lib/zip.js'); // works on every computer, no zip program needed

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const value = (name, fallback = '') => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? String(args[i + 1] || fallback) : fallback;
};
const slug = value('agent').toLowerCase();
if (!/^[a-z][a-z0-9-]{2,31}$/.test(slug)) throw new Error('Use --agent <slug>, for example --agent image-fit.');
const source = path.resolve(value('source', path.join(root, 'agents', slug)));
const manifestPath = path.join(source, 'manifest.json');
const listingPath = path.join(source, 'listing.json');
if (!fs.existsSync(source) || !fs.existsSync(manifestPath)) throw new Error(`Installed agent not found or missing manifest: ${slug}`);
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
if (manifest.slug !== slug) throw new Error(`manifest.slug must be ${slug}.`);
if (!/^\d+\.\d+\.\d+$/.test(String(manifest.version || ''))) throw new Error('manifest.version must be semantic versioning.');
if (!fs.existsSync(listingPath)) throw new Error(`Missing public listing.json for ${slug}.`);
const listing = JSON.parse(fs.readFileSync(listingPath, 'utf8'));
if (listing.slug !== slug || listing.version !== manifest.version) throw new Error('listing.json slug/version must match manifest.json.');
const workflowPath = path.join(source, 'workflow.rwxb');
let workflowFormat = null;
if (fs.existsSync(workflowPath)) {
  const spec = JSON.parse(fs.readFileSync(workflowPath, 'utf8'));
  workflowFormat = spec.format || null;
  const wfv2 = createRequire(import.meta.url)('../lib/workflow-v2.js');
  if (wfv2.isV2(spec)) wfv2.loadBundle(source, spec, slug); // throws with a readable reason
}

const outputDir = path.resolve(value('out', path.join(root, 'outputs', 'packages')));
fs.mkdirSync(outputDir, { recursive: true });
const staging = fs.mkdtempSync(path.join(os.tmpdir(), `ruxt-${slug}-`));
const packageRoot = path.join(staging, 'agent');
const excluded = new Set(['.DS_Store', 'node_modules', '.git', 'outputs', 'settings.json', 'ruxt-local-session.token']);
const excludedSuffixes = ['.uam', '.sqlite', '.sqlite3', '.db'];
function shouldSkip(name) {
  return excluded.has(name) || excludedSuffixes.some((suffix) => name.endsWith(suffix)) || name === '.env' || name.startsWith('.env.');
}
function copyTree(from, to, depth = 0) {
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (shouldSkip(entry.name)) continue;
    if (depth === 0 && entry.name === 'handoff') continue;
    const sourcePath = path.join(from, entry.name);
    const destPath = path.join(to, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Symbolic links are not allowed: ${path.relative(source, sourcePath)}`);
    if (entry.isDirectory()) { fs.mkdirSync(destPath, { recursive: true }); copyTree(sourcePath, destPath, depth + 1); }
    else if (entry.isFile()) { fs.mkdirSync(path.dirname(destPath), { recursive: true }); fs.copyFileSync(sourcePath, destPath); }
  }
}
fs.mkdirSync(packageRoot, { recursive: true });
copyTree(source, packageRoot);
fs.writeFileSync(path.join(packageRoot, 'ruxt-package.json'), `${JSON.stringify({
  format: 'ruxt-agent-package/v1', slug, version: manifest.version, preferredExtension: '.🔰', fallbackExtension: '.ruxt',
  name: manifest.name || manifest.agent?.name, role: manifest.role || manifest.agent?.role,
  packageCreatedAt: new Date().toISOString(), excludes: [...excludedSuffixes, '.env', '.uam', 'node_modules']
}, null, 2)}\n`);
if (fs.existsSync(path.join(source, 'handoff'))) copyTree(path.join(source, 'handoff'), path.join(staging, 'handoff'));
const definitionPack = path.join(root, 'agent-developer', 'exports', slug);
if (fs.existsSync(definitionPack)) copyTree(definitionPack, path.join(staging, 'definition-pack'));
fs.writeFileSync(path.join(staging, 'RELEASE-NOTES.md'), `# ${manifest.name || slug} ${manifest.version}\n\nPackaged from the approved RuXt agent package on ${new Date().toISOString().slice(0, 10)}.\n\nReview the included Definition Pack and handoff documents before portal publication.\n`);

const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full); else if (entry.isFile()) files.push(full);
  }
}
walk(packageRoot);
const checksums = files.sort().map((file) => `${crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')}  ${path.relative(staging, file).replace(/\\/g, '/')}`).join('\n') + '\n';
fs.writeFileSync(path.join(staging, 'CHECKSUMS.txt'), checksums);
const zipBase = `${slug}-${manifest.version}`;
const zipPath = path.join(outputDir, `${zipBase}.zip`);
fs.rmSync(zipPath, { force: true });
fs.writeFileSync(zipPath, zipDirectory(staging));
// Installable runtime package: only the files needed to run the agent.
const emojiPath = path.join(outputDir, `${zipBase}.🔰`);
const ruxtPath = path.join(outputDir, `${zipBase}.ruxt`);
fs.rmSync(ruxtPath, { force: true });
fs.writeFileSync(ruxtPath, zipDirectory(packageRoot));
const bytes = fs.statSync(ruxtPath).size;
if (bytes > 25 * 1024 * 1024) { fs.rmSync(ruxtPath, { force: true }); throw new Error(`The runtime package is ${(bytes / 1e6).toFixed(1)} MB; RuXt packages must be 25 MB or smaller.`); }
fs.copyFileSync(ruxtPath, emojiPath);
fs.rmSync(staging, { recursive: true, force: true });
console.log(JSON.stringify({ ok: true, slug, version: manifest.version, name: manifest.name || manifest.agent?.name, workflowFormat, archive: zipPath, package: emojiPath, fallbackPackage: ruxtPath, packageBytes: bytes }, null, 2));
