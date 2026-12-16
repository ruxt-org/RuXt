'use strict';
// HTTP routes for v2 agents: /api/v2/agent/<slug>/…  (generic — no agent-specific code here).
const fs = require('fs');
const path = require('path');
const wf = require('../workflow-v2');
const { assemble } = require('../prompt-assembly');
const { runScript } = require('../script-runner');
const { ProjectChats } = require('../project-chats');
const rules = require('../uam-rules');

const send = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
const words = (s) => String(s || '').toLowerCase().match(/[a-z0-9]+/g) || [];
const STOP = new Set(['the', 'a', 'an', 'it', 'this', 'that', 'and', 'or', 'to', 'of', 'in', 'on', 'for', 'my', 'me', 'please', 'can', 'you', 'i', 'with', 'into', 'now', 'then', 'is', 'be', 'make', 'do']);

function publicChat(c) {
  return { id: c.id, title: c.title, createdAt: c.createdAt, flowId: c.flowId, stageId: c.stageId, parentChatId: c.parentChatId, linkedChats: c.linkedChats || [],
    carried: c.carried, approvals: c.approvals, summary: c.summary,
    files: c.files.map(({ stored, ...f }) => f), results: c.results };
}

// Tier 1 routing: score the text against each skill's label, keywords and examples.
function routeText(bundle, text, allowed) {
  const t = words(text).filter((w) => !STOP.has(w));
  if (!t.length) return null;
  let best = null;
  for (const s of bundle.skills.values()) {
    if (allowed && !allowed.has(s.id)) continue;
    const label = words(s.label), keys = s.keywords.flatMap(words), ex = s.examples.flatMap(words);
    let score = 0;
    for (const w of t) {
      const stem = w.slice(0, Math.max(4, w.length - 2));
      const hit = (arr) => arr.some((x) => x === w || x.startsWith(stem) || w.startsWith(x.slice(0, Math.max(4, x.length - 2))));
      if (hit(label)) score += 3; else if (hit(keys)) score += 2; else if (hit(ex)) score += 1;
    }
    if (score > (best?.score || 0)) best = { skill: s, score };
  }
  return best && best.score >= 2 ? best : null;
}

// Pull simple option values out of typed text, using the skill's own input definitions.
function valuesFromText(skill, text) {
  const v = {}; const low = text.toLowerCase();
  for (const f of skill.inputs) {
    if (f.type === 'pages') {
      const m = low.match(/pages?\s+([\d\s,\-and]+)/);
      if (m) { const p = m[1].replace(/\band\b/g, ',').replace(/\s+/g, '').replace(/,+/g, ',').replace(/^,|,$/g, ''); if (/^\d+(-\d+)?(,\d+(-\d+)?)*$/.test(p)) v[f.id] = p; }
    } else if (f.type === 'choice') {
      const hit = f.options.find((o) => low.includes(String(o).toLowerCase()));
      if (hit) v[f.id] = hit;
    } else if (f.type === 'position') {
      const vert = /\btop\b/.test(low) ? 'top' : /\bbottom\b/.test(low) ? 'bottom' : null;
      const hor = /\bleft\b/.test(low) ? 'left' : /\bright\b/.test(low) ? 'right' : /\b(center|centre|middle)\b/.test(low) ? 'center' : null;
      if (vert || hor) v[f.id] = `${vert || 'bottom'}-${hor || 'center'}`;
    } else if (f.type === 'number' && f.textHint) {
      const m = low.match(new RegExp(`${f.textHint}\\D{0,12}(\\d+)`));
      if (m) v[f.id] = Number(m[1]);
    }
  }
  return v;
}

function createV2Routes(ctx) {
  const chats = new ProjectChats(ctx.dataDir);
  const load = (slug) => { const a = wf.loadAgent(ctx.agentsRoot, slug); if (!a) throw Object.assign(Error('This agent does not use workflow v2.'), { code: 404 }); return a; };
  const agentMd = (root) => { const f = path.join(root, 'agent.md'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; };
  const stageSkills = (bundle, chat) => {
    if (!chat.flowId) return null;
    const st = bundle.flows.get(chat.flowId)?.stages.find((s) => s.id === chat.stageId);
    return st?.skills?.length ? new Set(st.skills) : null;
  };

  async function verify(agentRoot, bundle, skill, chat, workDir, produced) {
    const v = skill.verification;
    if (v.type === 'response') return { ok: true, report: 'Response checked by the AI helper.' };
    if (v.type === 'file') {
      const ok = produced.length > 0 && produced.every((f) => !v.extensions?.length || v.extensions.includes(path.extname(f.name).toLowerCase()));
      return { ok, report: ok ? `${produced.length} file(s) saved` : 'No file with the required type was saved.' };
    }
    const script = bundle.scripts.get(v.script);
    const files = produced.map((f) => ({ id: f.id, name: f.name, path: chats.filePath(chat.agent, chat.id, f.id).full }));
    const r = await runScript({ packageRoot: agentRoot, scriptPath: path.join(agentRoot, script.path), chatDir: chats.dir(chat.agent, chat.id), input: { check: skill.id, files, expect: v.expect || {} }, timeoutMs: script.timeoutMs });
    if (!r.ok) return { ok: false, report: r.error };
    return { ok: r.data.pass === true, report: r.data.report || (r.data.pass ? 'Check passed.' : 'Check failed.') };
  }

  async function runSkill({ slug, body }) {
    const { root, spec: bundle } = load(slug);
    const chat = chats.read(slug, body.chatId);
    const skill = bundle.skills.get(body.skillId);
    if (!skill) throw Error('Unknown skill.');
    const allowed = stageSkills(bundle, chat);
    if (allowed && !allowed.has(skill.id)) throw Error(`"${skill.label}" is not part of this stage. Open the next stage to use it.`);
    if (skill.requires === 'result' && !chat.results.some((r) => r.status === 'done')) throw Error(`"${skill.label}" needs a finished result in this chat first.`);
    if (chat.results.some((r) => r.status === 'working')) throw Error('This chat is already working on something.');
    const { values, fileIds } = wf.checkValues(skill, body.inputs || {}, chat.files);
    const files = Object.fromEntries(Object.entries(fileIds).map(([k, ids]) => [k, ids.map((id) => chat.files.find((f) => f.id === id))]));
    const workDir = chats.workDir(slug, chat.id);
    const request = String(body.request || '').slice(0, 8000);

    if (skill.runner === 'script') {
      const script = bundle.scripts.get(skill.script);
      const input = { skill: skill.id, values, request, workDir, files: Object.fromEntries(Object.entries(fileIds).map(([k, ids]) => [k, ids.map((id) => { const p = chats.filePath(slug, chat.id, id); return { id, name: p.meta.name, path: p.full }; })])) };
      const r = await runScript({ packageRoot: root, scriptPath: path.join(root, script.path), chatDir: chats.dir(slug, chat.id), input, timeoutMs: script.timeoutMs });
      if (!r.ok) return { result: chats.addResult(chat, { skill: skill.id, skillLabel: skill.label, runner: 'script', status: 'failed', error: r.error, ms: r.ms, files: [] }) };
      const fresh = chats.read(slug, chat.id);
      const produced = chats.adoptOutputs(fresh, workDir, r.data.files || []);
      const check = await verify(root, bundle, skill, fresh, workDir, produced);
      const result = chats.addResult(chats.read(slug, chat.id), { skill: skill.id, skillLabel: skill.label, runner: 'script', status: check.ok ? 'done' : 'failed', summary: r.data.summary || '', check: check.report, files: produced.map((f) => f.id), next: check.ok ? skill.next : [], ms: r.ms, request: request || null });
      return { result };
    }

    // AI runner (or AI that may call the package script): one assembled prompt, then RuXt's normal task runner.
    const memories = rules.forSkill(ctx.uamManager, slug, bundle.memory, skill, request || skill.label, chat.id);
    let prompt = assemble({ agentMd: agentMd(root), commonPrompt: bundle.commonPrompt, skill, memories, request, values, files,
      outputDir: workDir, project: { summary: chat.summary, carried: chat.carried, files: chat.files, lastResult: [...chat.results].reverse().find((r) => r.status === 'done')?.summary } });
    if (skill.runner === 'ai+script') {
      const s = bundle.scripts.get(skill.script);
      prompt += `\n\n(Tool you may use: run \`node "${path.join(root, s.path)}"\` with JSON on stdin; it prints one JSON result.)`;
    }
    if (body.dryRun) return { dryRun: true, prompt, memories: memories.length };
    if (typeof ctx.startTask !== 'function') throw Error('No AI runner is available.');
    const pending = chats.addResult(chat, { skill: skill.id, skillLabel: skill.label, runner: skill.runner, status: 'working', files: [], request: request || null });
    const task = ctx.startTask(prompt, slug, {
      projectId: chat.id, cwd: workDir, mode: 'run', uniformHelper: true, memoryContext: [], provider: body.provider || null, model: body.model || null, workflowActionId: `v2:${skill.id}`,
      onFinish: async ({ status, text: raw }) => {
        const text = String(raw || '').replace(/:[a-z-]+-file-citation\{[^}]*\}/g, 'your file').replace(/\n{3,}/g, '\n\n').trim();
        const c = chats.read(slug, chat.id);
        const r = c.results.find((x) => x.id === pending.id);
        if (!r) return;
        if (['cancelled', 'failed', 'interrupted'].includes(status)) { Object.assign(r, { status: 'failed', error: String(text || 'The AI helper did not finish.').slice(0, 600) }); chats.write(c); return; }
        const names = fs.existsSync(workDir) ? fs.readdirSync(workDir).filter((n) => !n.startsWith('.')) : [];
        const produced = chats.adoptOutputs(c, workDir, names);
        const check = await verify(root, bundle, skill, chats.read(slug, chat.id), workDir, produced);
        const c2 = chats.read(slug, chat.id);
        const r2 = c2.results.find((x) => x.id === pending.id);
        Object.assign(r2, { status: check.ok ? 'done' : 'failed', summary: String(text || '').slice(0, 1200), check: check.report, files: produced.map((f) => f.id), next: check.ok ? skill.next : [] });
        if (check.ok) c2.summary = `${c2.summary ? `${c2.summary}\n` : ''}${skill.label}: ${String(text || '').slice(0, 300)}`.slice(-3000);
        chats.write(c2);
      }
    });
    return { result: pending, taskId: task?.id || null };
  }

  return async function handle(req, res, url) {
    const m = url.pathname.match(/^\/api\/v2\/agent\/([a-z][a-z0-9_-]*)(\/.*)?$/);
    if (!m) return false;
    const slug = m[1]; const rest = m[2] || '/';
    try {
      const body = ['POST', 'PUT'].includes(req.method) ? await ctx.readJson(req, 40 * 1024 * 1024) : {};
      let r;
      if (rest === '/workflow' && req.method === 'GET') r = wf.publicView(load(slug).spec);
      else if (rest === '/chats' && req.method === 'GET') { load(slug); r = { chats: chats.list(slug).map(publicChat) }; }
      else if (rest === '/chats' && req.method === 'POST') {
        const { spec } = load(slug);
        const flow = body.flowId ? spec.flows.get(body.flowId) : null;
        if (body.flowId && !flow) throw Error('Unknown flow.');
        r = publicChat(chats.create(slug, { title: body.title, flow, stageId: body.stageId || flow?.stages[0].id, fromChat: body.fromChat }));
      }
      else if ((r = rest.match(/^\/chats\/(c_[a-z0-9]+)$/)) && req.method === 'GET') r = publicChat(chats.read(slug, r[1]));
      else if ((r = rest.match(/^\/chats\/(c_[a-z0-9]+)\/approve$/)) && req.method === 'POST') { load(slug); r = publicChat(chats.approve(slug, r[1], String(body.stageId || ''))); }
      else if ((r = rest.match(/^\/chats\/(c_[a-z0-9]+)\/files$/)) && req.method === 'POST') {
        load(slug);
        const chat = chats.read(slug, r[1]);
        const buf = Buffer.from(String(body.base64 || ''), 'base64');
        r = { file: (({ stored, ...f }) => f)(chats.addFile(chat, body.name, buf)) };
      }
      else if ((r = rest.match(/^\/chats\/(c_[a-z0-9]+)\/files\/(f_[a-z0-9]+)$/)) && req.method === 'GET') {
        const { meta, full } = chats.filePath(slug, r[1], r[2]);
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': fs.statSync(full).size, 'Content-Disposition': `attachment; filename="${encodeURIComponent(meta.name)}"` });
        fs.createReadStream(full).pipe(res); return true;
      }
      else if (rest === '/route' && req.method === 'POST') {
        const { spec } = load(slug);
        const chat = body.chatId ? chats.read(slug, body.chatId) : null;
        const allowed = chat ? stageSkills(spec, chat) : null;
        const text = String(body.text || '').slice(0, 4000);
        const hit = routeText(spec, text, allowed);
        r = hit ? { tier: 'keywords', skillId: hit.skill.id, label: hit.skill.label, score: hit.score, values: valuesFromText(hit.skill, text) }
                : { tier: 'none', skillId: null, reply: spec.ui?.offTopic || 'That isn’t something I can do. Pick one of my skills, or tell me about a task I can help with.' };
      }
      else if (rest === '/run' && req.method === 'POST') r = await runSkill({ slug, body });
      else if (rest === '/memory' && req.method === 'GET') { load(slug); r = { memories: rules.list(ctx.uamManager, slug) }; }
      else if (rest === '/memory' && req.method === 'POST') {
        const { spec } = load(slug);
        r = rules.save(ctx.uamManager, slug, spec.memory, { content: body.content, memoryType: body.type, tags: body.tags, skill: body.skill, sourceType: body.source || 'user' });
        if (!r.ok) return send(res, 422, r), true;
      }
      else if ((r = rest.match(/^\/memory\/(mem_[A-Za-z0-9_-]+)\/promote$/)) && req.method === 'POST') {
        load(slug); const id = r[1];
        r = ctx.uamManager.withAgent(slug, (s) => { const m2 = s.promoteMemory(id, { method: body.method }); return { ok: true, id: m2.id, state: m2.lifecycle_state }; });
      }
      else if ((r = rest.match(/^\/memory\/(mem_[A-Za-z0-9_-]+)$/)) && req.method === 'DELETE') { load(slug); const id = r[1]; ctx.uamManager.withAgent(slug, (s) => s.deleteMemory(id)); r = { ok: true }; }
      else return send(res, 404, { error: 'Unknown v2 route.' }), true;
      send(res, 200, r);
    } catch (e) {
      send(res, e.code === 404 ? 404 : 400, { error: e.message });
    }
    return true;
  };
}

module.exports = { createV2Routes, routeText, valuesFromText };
