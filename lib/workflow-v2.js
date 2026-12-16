'use strict';
// RuXt workflow bundle v2 — structure only. Prompts live in plain-text files (prompts/…).
// v1 bundles keep loading through lib/agent-workflows.js unchanged.
const fs = require('fs');
const path = require('path');

const FORMAT = 'ruxt-workflow-bundle/v2';
const ID = /^[a-z][a-z0-9_-]{0,79}$/;
const LIMITS = { skills: 200, perGroup: 30, groups: 30, flows: 20, stages: 10, inputs: 20, promptChars: 20000 };
const INPUT_TYPES = ['text', 'textarea', 'secret', 'files', 'choice', 'multi', 'number', 'toggle', 'pages', 'color', 'position'];
const RUNNERS = ['ai', 'script', 'ai+script'];
const CHAT_MODES = ['same', 'new', 'new-linked'];
const VERIFY = ['response', 'file', 'script'];
const POSITIONS = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'];

const isV2 = (spec) => spec && spec.format === FORMAT;
const fail = (where, msg) => { throw Error(`${where}: ${msg}`); };

function inside(root, rel, dir) {
  if (typeof rel !== 'string' || !rel.trim() || path.isAbsolute(rel)) throw Error(`Path must be package-relative: ${rel}`);
  const norm = rel.replace(/\\/g, '/');
  if (norm.split('/').includes('..')) throw Error(`Path escapes the package: ${rel}`);
  if (dir && !norm.startsWith(`${dir}/`)) throw Error(`Path must be inside ${dir}/: ${rel}`);
  const full = path.resolve(root, norm);
  if (!fs.existsSync(full)) throw Error(`Missing file: ${norm}`);
  const real = fs.realpathSync(full);
  if (!real.startsWith(fs.realpathSync(root) + path.sep)) throw Error(`Path escapes the package: ${rel}`);
  return real;
}
const readText = (root, rel, dir) => fs.readFileSync(inside(root, rel, dir), 'utf8');

function checkInput(where, f) {
  if (!f || !ID.test(f.id || '')) fail(where, 'input needs a lowercase id');
  if (!INPUT_TYPES.includes(f.type)) fail(where, `unknown input type "${f.type}" (use ${INPUT_TYPES.join(', ')})`);
  if (['choice', 'multi'].includes(f.type) && (!Array.isArray(f.options) || !f.options.length)) fail(where, `${f.id} needs options`);
  if (f.type === 'files') {
    if (f.min != null && !(Number.isInteger(f.min) && f.min >= 0)) fail(where, `${f.id}.min must be a whole number`);
    if (f.max != null && !(Number.isInteger(f.max) && f.max >= (f.min || 0))) fail(where, `${f.id}.max must be ≥ min`);
  }
  if (f.type === 'secret' && !/^[A-Z][A-Z0-9_]{0,79}$/.test(f.env || '')) fail(where, `${f.id} needs an env name`);
}

// Validate a v2 bundle and load its prompt files. Throws with a readable reason.
function loadBundle(root, spec, expectedSlug) {
  if (!isV2(spec)) throw Error('Not a v2 workflow bundle.');
  if (spec.version !== 2) fail('workflow', 'version must be 2');
  if (expectedSlug && spec.agent !== expectedSlug) fail('workflow', `agent must be "${expectedSlug}"`);
  const out = { ...spec };
  out.commonPrompt = spec.commonPromptFile ? readText(root, spec.commonPromptFile, 'prompts') : String(spec.commonPrompt || '');

  const scripts = new Map();
  for (const s of spec.resources?.scripts || []) {
    if (!ID.test(s?.id || '') || scripts.has(s.id)) fail('resources.scripts', `bad or duplicate id ${s?.id}`);
    inside(root, s.path, 'scripts');
    const t = Number(s.timeoutMs || 30000);
    if (!(t >= 1000 && t <= 300000)) fail(`script ${s.id}`, 'timeoutMs must be 1000–300000');
    scripts.set(s.id, { ...s, timeoutMs: t });
  }
  out.scripts = scripts;

  // Skills: inline array and/or one JSON file per skill in skillsDirectory.
  let list = Array.isArray(spec.skills) ? [...spec.skills] : [];
  if (spec.skillsDirectory) {
    const dir = inside(root, spec.skillsDirectory);
    for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort()) list.push(JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')));
  }
  if (!list.length) fail('workflow', 'needs at least one skill');
  if (list.length > LIMITS.skills) fail('workflow', `at most ${LIMITS.skills} skills`);
  const skills = new Map();
  for (const raw of list) {
    const where = `skill ${raw?.id || '?'}`;
    if (!ID.test(raw?.id || '') || skills.has(raw.id)) fail(where, 'bad or duplicate id');
    if (typeof raw.label !== 'string' || !raw.label.trim()) fail(where, 'needs a label');
    const runner = raw.runner || 'ai';
    if (!RUNNERS.includes(runner)) fail(where, `runner must be ${RUNNERS.join(' | ')}`);
    if (runner !== 'ai' && !scripts.has(raw.script)) fail(where, `runner ${runner} needs a declared script (got "${raw.script}")`);
    let prompt = '';
    if (raw.promptFile) prompt = readText(root, raw.promptFile, 'prompts');
    else if (typeof raw.prompt === 'string') prompt = raw.prompt;
    if (runner !== 'script' && !prompt.trim()) fail(where, 'AI skills need promptFile');
    if (prompt.length > LIMITS.promptChars) fail(where, 'prompt is too long');
    const inputs = raw.inputs || [];
    if (!Array.isArray(inputs) || inputs.length > LIMITS.inputs) fail(where, 'inputs must be a list (max 20)');
    const ids = new Set();
    inputs.forEach((f) => { checkInput(where, f); if (ids.has(f.id)) fail(where, `duplicate input ${f.id}`); ids.add(f.id); });
    const v = raw.verification || { type: 'response' };
    if (!VERIFY.includes(v.type)) fail(where, `verification must be ${VERIFY.join(' | ')}`);
    if (v.type === 'script' && !scripts.has(v.script)) fail(where, `verification script "${v.script}" is not declared`);
    if (!['nothing', 'result'].includes(raw.requires || 'nothing')) fail(where, 'requires must be nothing | result');
    skills.set(raw.id, { ...raw, runner, prompt, inputs, verification: v, requires: raw.requires || 'nothing', next: raw.next || [], keywords: raw.keywords || [], examples: raw.examples || [], memory: raw.memory || {} });
  }
  for (const s of skills.values()) for (const n of s.next) if (!skills.has(n)) fail(`skill ${s.id}`, `next points to unknown skill ${n}`);
  out.skills = skills;

  const groups = spec.groups || [{ id: 'all', label: 'All skills', skills: [...skills.keys()].slice(0, LIMITS.perGroup) }];
  if (groups.length > LIMITS.groups) fail('groups', `at most ${LIMITS.groups}`);
  for (const g of groups) {
    if (!ID.test(g?.id || '') || !Array.isArray(g.skills)) fail('groups', `bad group ${g?.id}`);
    if (g.skills.length > LIMITS.perGroup) fail(`group ${g.id}`, `at most ${LIMITS.perGroup} skills per group`);
    for (const id of g.skills) if (!skills.has(id)) fail(`group ${g.id}`, `unknown skill ${id}`);
  }
  out.groups = groups;
  for (const id of spec.ui?.featured || []) if (!skills.has(id)) fail('ui.featured', `unknown skill ${id}`);

  const flows = new Map();
  for (const f of spec.flows || []) {
    if (!ID.test(f?.id || '') || flows.has(f.id)) fail('flows', `bad or duplicate flow ${f?.id}`);
    if (!Array.isArray(f.stages) || !f.stages.length || f.stages.length > LIMITS.stages) fail(`flow ${f.id}`, `needs 1–${LIMITS.stages} stages`);
    const st = new Set();
    f.stages.forEach((s, i) => {
      const where = `flow ${f.id} stage ${s?.id}`;
      if (!ID.test(s?.id || '') || st.has(s.id)) fail(where, 'bad or duplicate id');
      st.add(s.id);
      if (!CHAT_MODES.includes(s.chat || 'same')) fail(where, `chat must be ${CHAT_MODES.join(' | ')}`);
      if (i === 0 && s.chat === 'new-linked') fail(where, 'the first stage cannot be new-linked');
      for (const id of s.skills || []) if (!skills.has(id)) fail(where, `unknown skill ${id}`);
      for (const c of s.carry || []) if (!['files', 'summary'].includes(c)) fail(where, 'carry may hold files and summary');
      if (s.gate && s.gate !== 'user-approves') fail(where, 'gate must be user-approves');
    });
    flows.set(f.id, f);
  }
  out.flows = flows;

  const m = spec.memory || {};
  out.memory = { types: m.types || ['preference', 'lesson', 'experience'], exclude: m.exclude || [], tags: m.tags || [], maxItems: Math.min(8, m.maxItems || 4) };
  return out;
}

function loadAgent(agentsRoot, slug) {
  if (!ID.test(slug || '')) throw Error('Invalid agent id.');
  const root = path.join(agentsRoot, slug);
  const file = path.join(root, 'workflow.rwxb');
  if (!fs.existsSync(file)) throw Error('This agent has no workflow.rwxb.');
  const spec = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!isV2(spec)) return null;
  return { root, spec: loadBundle(root, spec, slug) };
}

// What the UI may see: no prompts, no script paths.
function publicView(b) {
  const skill = (s) => ({ id: s.id, label: s.label, icon: s.icon || null, description: s.description || '', badges: s.badges || [], runner: s.runner,
    inputs: s.inputs.map(({ env, ...f }) => f), requires: s.requires, next: s.next, keywords: s.keywords, examples: s.examples, verification: { type: s.verification.type } });
  return {
    format: FORMAT, version: 2, agent: b.agent, name: b.name || '', description: b.description || '',
    ui: { featured: b.ui?.featured || [], theme: b.ui?.theme || null, greeting: b.ui?.greeting || '' },
    groups: b.groups, skills: [...b.skills.values()].map(skill),
    flows: [...b.flows.values()].map((f) => ({ id: f.id, label: f.label || f.id, stages: f.stages.map((s) => ({ id: s.id, label: s.label || s.id, chat: s.chat || 'same', skills: s.skills || [], gate: s.gate || null, carry: s.carry || [] })) })),
    memory: { types: b.memory.types }
  };
}

// Check user values against the skill's inputs. Files are referenced by id from the chat file area.
function checkValues(skill, inputs = {}, chatFiles = []) {
  const values = {}, fileIds = {}, secrets = {};
  const known = new Map(chatFiles.map((f) => [f.id, f]));
  for (const f of skill.inputs) {
    let v = inputs[f.id];
    const label = f.label || f.id;
    const empty = v == null || v === '' || (Array.isArray(v) && !v.length);
    if (empty) {
      if (f.default != null && f.type !== 'files') { values[f.id] = f.default; continue; }
      if (f.required || (f.type === 'files' && (f.min || 0) > 0)) throw Error(`Needed: ${label}`);
      continue;
    }
    switch (f.type) {
      case 'text': case 'textarea': case 'pages':
        if (typeof v !== 'string' || v.length > 12000) throw Error(`${label} must be text`);
        if (f.type === 'pages' && !/^\s*\d+(\s*-\s*\d+)?(\s*,\s*\d+(\s*-\s*\d+)?)*\s*$/.test(v)) throw Error(`${label}: use pages like 1-3, 5`);
        values[f.id] = v; break;
      case 'secret':
        if (typeof v !== 'string') throw Error(`${label} must be text`);
        secrets[f.env] = v; break;
      case 'number': {
        const n = Number(v);
        if (!Number.isFinite(n) || (f.min != null && n < f.min) || (f.max != null && n > f.max)) throw Error(`${label} must be a number${f.min != null ? ` from ${f.min}` : ''}${f.max != null ? ` to ${f.max}` : ''}`);
        values[f.id] = n; break;
      }
      case 'toggle': values[f.id] = v === true || v === 'true'; break;
      case 'choice':
        if (!f.options.includes(v)) throw Error(`${label}: choose one of ${f.options.join(', ')}`);
        values[f.id] = v; break;
      case 'multi':
        if (!Array.isArray(v) || v.some((x) => !f.options.includes(x))) throw Error(`${label}: choose from ${f.options.join(', ')}`);
        values[f.id] = v; break;
      case 'color':
        if (!/^#[0-9a-f]{6}$/i.test(v)) throw Error(`${label} must be a colour like #e5463a`);
        values[f.id] = v; break;
      case 'position':
        if (!POSITIONS.includes(v)) throw Error(`${label}: choose one of ${POSITIONS.join(', ')}`);
        values[f.id] = v; break;
      case 'files': {
        const ids = Array.isArray(v) ? v : [v];
        if (ids.length < (f.min || 0) || (f.max && ids.length > f.max)) throw Error(`${label}: add ${f.min || 0}${f.max ? `–${f.max}` : '+'} files`);
        const accept = (f.accept || []).map((a) => a.toLowerCase());
        for (const id of ids) {
          const file = known.get(id);
          if (!file) throw Error(`${label}: file ${id} is not in this chat`);
          if (accept.length && !accept.includes(path.extname(file.name).toLowerCase())) throw Error(`${label}: ${file.name} is not ${accept.join(' / ')}`);
        }
        fileIds[f.id] = ids; break;
      }
    }
  }
  return { values, fileIds, secrets };
}

module.exports = { FORMAT, INPUT_TYPES, isV2, loadBundle, loadAgent, publicView, checkValues, POSITIONS };
