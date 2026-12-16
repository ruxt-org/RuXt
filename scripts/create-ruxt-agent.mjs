#!/usr/bin/env node
// Create a named RuXt agent starter from the reusable template.
// Usage: node scripts/create-ruxt-agent.mjs --slug handwriting-font --concept "Create fonts from handwriting" [--name Avery Lin] [--role "Handwriting font designer"]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const value = (name, fallback = '') => { const i = args.indexOf(`--${name}`); return i >= 0 ? String(args[i + 1] || fallback) : fallback; };
const slug = value('slug').toLowerCase();
const concept = value('concept');
if (!/^[a-z][a-z0-9-]{2,31}$/.test(slug)) throw new Error('Use a lowercase --slug with 3–32 characters.');
if (concept.length < 12) throw new Error('Provide a meaningful --concept.');
const firstNames = ['Maya', 'Avery', 'Lina', 'Iris', 'Nora', 'Rhea', 'Theo', 'Milo'];
const lastNames = ['Vale', 'Lin', 'Park', 'Lane', 'Brooks', 'North', 'Reed', 'Hart'];
const hash = [...slug].reduce((sum, char) => sum + char.charCodeAt(0), 0);
const name = value('name') || `${firstNames[hash % firstNames.length]} ${lastNames[Math.floor(hash / firstNames.length) % lastNames.length]}`;
const role = value('role') || `${name.split(' ')[0]}'s ${slug.split('-').map((part) => part[0].toUpperCase() + part.slice(1)).join(' ')} specialist`;
const destination = path.join(root, 'agents', slug);
if (fs.existsSync(destination)) throw new Error(`Agent already exists: ${destination}`);
fs.cpSync(path.join(root, 'templates', 'ruxt-agent'), destination, { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(destination, 'manifest.json'), 'utf8'));
Object.assign(manifest, { slug, name, role, description: concept, version: '0.1.0', status: 'discovery' });
manifest.agent = { ...(manifest.agent || {}), name, role, persona: 'agent.md' };
fs.writeFileSync(path.join(destination, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
fs.writeFileSync(path.join(destination, 'agent.md'), `# ${name}\n\nYou are ${name}, ${role}.\n\n## Approved concept\n\n${concept}\n\nFollow the approved workflow and never claim an output until it is verified.\n`);
const listing = {
  format: 'ruxt-agent-listing/v1', slug, name, role, version: '0.1.0', status: 'draft',
  tagline: concept.slice(0, 80), summary: concept.slice(0, 300), category: 'Draft',
  tags: ['draft'], audience: ['RuXt users'], features: [{ title: 'Approved concept', text: concept.slice(0, 200) }],
  howItWorks: ['Complete discovery and approval before implementation.'], inputs: ['User request'], outputs: ['Approved agent result'],
  permissions: [{ what: 'Only the files listed in the approved specification', why: 'To perform the requested work', asksFirst: true }],
  requirements: { ruxt: 'RuXt Dashboard', platforms: ['macOS'] }, limitations: ['Draft package; do not publish before review.'], images: {}
};
fs.writeFileSync(path.join(destination, 'listing.json'), `${JSON.stringify(listing, null, 2)}\n`);
console.log(JSON.stringify({ ok: true, slug, name, role, path: destination, next: ['Complete discovery.md and approved-spec.md', 'Replace the starter workflow with approved steps', 'Run npm run validate-agent-template and package only after approval'] }, null, 2));
