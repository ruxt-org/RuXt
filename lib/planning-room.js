const { randomUUID } = require('crypto');

// Planning room: invited agents discuss an idea over a few rounds, then RuXt
// asks for a structured decision (verdict, roadmap, scenarios, risks) that the
// Planning page lays out as a board. Older rooms keep their text report.

const DEPTHS = { quick: 1, standard: 3, deep: 5 };
const ROUND_BRIEFS = {
  1: ['give your one best concrete approach, the capability you bring, and the single biggest caution'],
  3: [
    'offer one concrete independent approach and name a useful capability you can provide',
    'respond to a specific peer idea; challenge assumptions only with reasons and propose an alternative',
    'state what you accept, one realistic mistake that could happen later and how to catch it'
  ],
  5: [
    'offer one concrete independent approach and name a useful capability you can provide',
    'respond to a specific peer idea; challenge assumptions only with reasons and propose an alternative',
    'combine the strongest ideas so far into one better approach, and say what you would drop',
    'stress-test that approach: the most likely way it fails, and an early warning sign to watch',
    'state what you accept, what you still object to, and the first step you would take this week'
  ]
};

const clampText = (value, max) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
};
const clampNumber = (value, min, max, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
};

// Agents start every opinion with "TAKEAWAY:" and end it with "LEAN:"; split
// those out so the page can show a one-line summary and a stance map.
function parseOpinion(raw) {
  let text = String(raw || '').replace(/\r/g, '').trim();
  let takeaway = '';
  let lean = null;
  const takeawayMatch = text.match(/^\s*\**takeaway\**\s*[:\-–]\s*(.+)$/im);
  if (takeawayMatch) { takeaway = takeawayMatch[1].replace(/\*+/g, '').trim(); text = text.replace(takeawayMatch[0], '').trim(); }
  const leanMatch = text.match(/^\s*\**lean\**\s*[:\-–]\s*\**\s*([+-]?\d(?:\.\d)?).*$/im);
  if (leanMatch) { lean = clampNumber(leanMatch[1], -2, 2, null); text = text.replace(leanMatch[0], '').trim(); }
  // Drop a self-introduction such as "I'm Maya Brooks, senior WordPress developer."
  text = text.replace(/^(?:hi[,!.]?\s*)?(?:i[’']m|i am)\s+[^.!?\n]{2,90}[.!?]\s*/i, '').trim();
  if (!takeaway) takeaway = (text.split(/(?<=[.!?])\s+/)[0] || '').trim();
  return { text, takeaway: clampText(takeaway, 140), lean };
}

function firstJsonObject(text) {
  const source = String(text || '');
  const start = source.indexOf('{');
  const end = source.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(source.slice(start, end + 1)); } catch (_) { return null; }
}

// Validate everything the model returns before it reaches the page.
function cleanDecision(raw, participants) {
  if (!raw || typeof raw !== 'object') return null;
  const ids = new Set(participants.map(p => String(p.id)));
  const owner = value => (ids.has(String(value)) ? String(value) : (String(value).toLowerCase() === 'you' ? 'you' : ''));
  const phases = new Set(['now', 'next', 'gate']);
  const verdicts = new Set(['go', 'go_with_conditions', 'rethink']);
  const list = (value, max) => (Array.isArray(value) ? value.slice(0, max) : []);
  const decision = {
    verdict: verdicts.has(raw.verdict) ? raw.verdict : 'go_with_conditions',
    headline: clampText(raw.headline, 220),
    readiness: Math.round(clampNumber(raw.readiness, 1, 5, 3) * 10) / 10,
    readinessWhy: clampText(raw.readinessWhy, 160),
    agreements: list(raw.agreements, 6).map(item => clampText(item, 180)).filter(Boolean),
    roadmap: list(raw.roadmap, 12).map(step => ({
      phase: phases.has(step?.phase) ? step.phase : 'next',
      title: clampText(step?.title, 90),
      detail: clampText(step?.detail, 220),
      ownerId: owner(step?.ownerId)
    })).filter(step => step.title),
    scenarios: list(raw.scenarios, 4).map(item => ({
      name: clampText(item?.name, 70),
      summary: clampText(item?.summary, 180),
      feasibility: Math.round(clampNumber(item?.feasibility, 1, 5, 3)),
      cost: Math.round(clampNumber(item?.cost, 1, 5, 3)),
      safety: Math.round(clampNumber(item?.safety, 1, 5, 3)),
      recommended: Boolean(item?.recommended)
    })).filter(item => item.name),
    risks: list(raw.risks, 6).map(item => ({
      text: clampText(item?.text, 180),
      severity: ['high', 'medium', 'low'].includes(item?.severity) ? item.severity : 'medium',
      raisedBy: owner(item?.raisedBy)
    })).filter(item => item.text),
    openObjections: list(raw.openObjections, 6).map(item => ({
      agentId: owner(item?.agentId),
      quote: clampText(String(item?.quote || '').replace(/^["“]|["”]$/g, ''), 180)
    })).filter(item => item.quote && item.agentId && item.agentId !== 'you'),
    stanceSummary: clampText(raw.stanceSummary, 240)
  };
  if (!decision.headline || !decision.roadmap.length) return null;
  if (decision.scenarios.length && !decision.scenarios.some(item => item.recommended)) decision.scenarios[0].recommended = true;
  let seen = false;
  decision.scenarios.forEach(item => { if (item.recommended) { item.recommended = !seen; seen = true; } });
  return decision;
}

// A readable copy of the decision, used for "Copy as checklist" and as the
// stored report so older tools that read room.report still work.
function decisionMarkdown(room, decision) {
  const name = id => (id === 'you' ? 'You' : (room.participants.find(p => String(p.id) === String(id))?.name || 'Team'));
  const verdict = { go: 'Go', go_with_conditions: 'Go, with conditions', rethink: 'Rethink' }[decision.verdict];
  const phaseLabel = { now: 'Now', next: 'Next', gate: 'Before you commit' };
  const lines = [`# ${room.topic}`, '', `**${verdict}** — ${decision.headline}`, '', `Readiness: ${decision.readiness} / 5 (AI estimate). ${decision.readinessWhy}`.trim(), ''];
  if (decision.agreements.length) lines.push('## Agreed', ...decision.agreements.map(item => `- ${item}`), '');
  lines.push('## Roadmap');
  for (const phase of ['now', 'next', 'gate']) {
    const steps = decision.roadmap.filter(step => step.phase === phase);
    if (!steps.length) continue;
    lines.push(`### ${phaseLabel[phase]}`, ...steps.map(step => `- [ ] **${step.title}** (${name(step.ownerId)})${step.detail ? ' — ' + step.detail : ''}`));
  }
  lines.push('');
  if (decision.scenarios.length) {
    lines.push('## Scenarios', ...decision.scenarios.map(item => `- ${item.recommended ? '**Recommended:** ' : ''}${item.name} — feasibility ${item.feasibility}/5, cost ${item.cost}/5, safety ${item.safety}/5. ${item.summary}`), '');
  }
  if (decision.risks.length) lines.push('## Risks', ...decision.risks.map(item => `- (${item.severity}) ${item.text}`), '');
  if (decision.openObjections.length) lines.push('## Still open', ...decision.openObjections.map(item => `- ${name(item.agentId)}: "${item.quote}"`), '');
  return lines.join('\n').trim();
}

// plan: the server's safe AI call (Emergency stop and Local-only are checked there). refusal: why no AI call may be made now, or ''.
function createPlanningRoom({ db, workspace, tools, uam, plan, refusal = () => '' }) {
  db.exec('CREATE TABLE IF NOT EXISTS planning_rooms (id TEXT PRIMARY KEY, payload TEXT NOT NULL)');
  const busy = new Set();
  const save = room => db.prepare('INSERT OR REPLACE INTO planning_rooms VALUES (?,?)').run(room.id, JSON.stringify(room));
  const get = id => { const row = db.prepare('SELECT payload FROM planning_rooms WHERE id=?').get(id); if (!row) throw Error('Planning discussion not found'); return JSON.parse(row.payload); };
  const roundsOf = room => DEPTHS[room.depth] || 3;
  const summary = room => ({
    id: room.id, topic: room.topic, status: room.status, createdAt: room.createdAt, concludedAt: room.concludedAt || null,
    participantCount: room.participants?.length || 0,
    replyCount: room.messages?.filter(message => message.agentId).length || 0,
    hasDelay: Boolean(room.lastError),
    depth: room.depth || 'standard',
    participants: (room.participants || []).slice(0, 5).map(p => ({ id: p.id, name: p.name, image: p.image || '', avatar: p.avatar || '' })),
    verdict: room.decision?.verdict || null,
    readiness: room.decision?.readiness ?? null,
    headline: room.decision?.headline || ''
  });
  const concise = (value, maxChars) => {
    const text = String(value || '').trim();
    if (text.length <= maxChars) return text;
    const prefix = text.slice(0, maxChars);
    const lastSentence = Math.max(prefix.lastIndexOf('. '), prefix.lastIndexOf('! '), prefix.lastIndexOf('? '));
    return (lastSentence > maxChars * 0.55 ? prefix.slice(0, lastSentence + 1) : prefix.trimEnd()) + '…';
  };
  async function generate(prompt) {
    const response = await plan({ settings: workspace().settings?.tools || {}, tools: tools().tools || [], prompt: 'Discussion only. Do not execute commands, change files or operate apps.\n' + prompt, allowCodex: true, signal: AbortSignal.timeout(95000) });
    return response.plan;
  }
  const active = () => workspace().agents.filter(a => !a.disabled && !['suspended', 'disabled', 'removed'].includes(a.colleagueStatus));
  const MAX_PARTICIPANTS = 12;
  const api = {
    list: () => db.prepare('SELECT payload FROM planning_rooms ORDER BY rowid DESC LIMIT 50').all().map(r => summary(JSON.parse(r.payload))),
    get,
    async create(topic, options = {}) {
      if (!topic || topic.length > 6000) throw Error('Enter an idea of up to 6,000 characters');
      const depth = DEPTHS[options.depth] ? options.depth : 'standard';
      const candidates = active().map(a => ({ id: a.id, name: a.name, role: a.role || a.type, skills: a.caps, image: a.image || '', avatar: a.avatar || '' }));
      let participants;
      if (Array.isArray(options.agentIds) && options.agentIds.length) {
        const ids = new Set(options.agentIds.map(String));
        participants = candidates.filter(a => ids.has(String(a.id))).slice(0, MAX_PARTICIPANTS).map(a => ({ ...a, angle: 'Bring your specialist perspective, one useful opportunity, and one practical caution when relevant.' }));
      } else if (options.inviteAll) {
        participants = candidates.slice(0, MAX_PARTICIPANTS).map(a => ({ ...a, angle: 'Bring your specialist perspective, one useful opportunity, and one practical caution when relevant.' }));
      } else {
        const selected = await generate('Select at most four genuinely relevant agents for this idea. Specialists first; exclude unrelated roles. Return ONLY a JSON array of {"id":"exact ID","angle":"distinct relevant perspective","reason":"why relevant"}. Return [] if none qualify. Idea: ' + topic + '\nAgents: ' + JSON.stringify(candidates.map(({ image, avatar, ...rest }) => rest)));
        const match = selected.match(/\[[\s\S]*\]/); if (!match) throw Error('Could not select relevant participants. Please retry.');
        const seen = new Set();
        participants = JSON.parse(match[0]).filter(p => candidates.some(a => a.id === p.id) && !seen.has(p.id) && seen.add(p.id)).slice(0, 4).map(p => ({ ...candidates.find(a => a.id === p.id), angle: p.angle, reason: p.reason }));
      }
      if (!participants.length) throw Error('No relevant active agents are available for this topic.');
      const room = { id: randomUUID(), topic, depth, participants, messages: [], round: 0, turn: 0, status: 'discussing', nextAt: Date.now() + 5000, createdAt: Date.now(), memoryNotes: [], autoContinue: true }; save(room); return room;
    },
    async step(id, comment) {
      if (busy.has(id)) return get(id);
      busy.add(id);
      try {
        const room = get(id);
        const rounds = roundsOf(room);
        if (comment) {
          if (comment.length > 4000) throw Error('Comment too long');
          room.messages.push({ author: 'You', text: comment, at: Date.now() });
          room.status = 'discussing'; room.report = null; room.decision = null; room.concludedAt = null;
          room.round = Math.max(0, Math.min(room.round, rounds - 2)); room.turn = 0;
          room.nextAt = Date.now() + 5000; save(room); return room;
        }
        if (room.status === 'complete' || room.status === 'ready' || Date.now() < room.nextAt) return room;
        const p = room.participants[room.turn];
        const agent = active().find(a => a.id === p.id);
        if (!agent) throw Error('A participant is no longer active. Start a new discussion.');
        const context = room.messages.slice(-8).map(m => m.author + ': ' + String(m.text || '').slice(0, 850)).join('\n');
        if (room.round >= rounds) {
          room.status = 'ready';
        } else {
          let memories = []; let profile = {}; let memoryStatus = 'skipped';
          try {
            profile = uam.getProfile(p.id) || {};
            if (room.round === 0) {
              memories = uam.retrieve(p.id, room.topic, { projectId: room.id, maxItems: 4, maxContextTokens: 500 });
              memoryStatus = memories.length ? 'used' : 'none_relevant';
            }
          } catch (error) { memoryStatus = 'unavailable'; room.memoryNotes.push(agent.name + ': memory retrieval unavailable — ' + error.message); }
          const brief = (ROUND_BRIEFS[rounds] || ROUND_BRIEFS[3])[room.round];
          const raw = await generate('Speak in first person as ' + agent.name + '. Role/personality: ' + JSON.stringify({ role: agent.role, messaging: agent.messaging, personality: agent.personality, profile }).slice(0, 3500)
            + '\nYour perspective: ' + p.angle + '. Round ' + (room.round + 1) + '/' + rounds + ': ' + brief + '.'
            + '\nFormat exactly:\nTAKEAWAY: <your point in at most 14 words>\n<60–120 words, result-first and conversational>\nLEAN: <a number from -2 to 2: -2 = rethink or stop, 0 = go only with conditions, 2 = go ahead now>'
            + '\nDo not introduce yourself or state your name or role. Do not paste the task prompt, repeat peers, add generic praise, or force a question. You may agree, disagree, abstain, or say your role is not relevant.'
            + '\nIdea: ' + room.topic + '\nRelevant private memories (use only relevant non-sensitive insights): ' + JSON.stringify(memories).slice(0, 2500) + '\nDiscussion: ' + context);
          const opinion = parseOpinion(raw);
          const text = concise(opinion.text, 1100);
          room.messages.push({ author: agent.name, agentId: p.id, text, takeaway: opinion.takeaway, lean: opinion.lean, round: room.round + 1, angle: p.angle, at: Date.now(), memoryStatus, memoryCount: memories.length });
          room.lastError = null;
          try { uam.withAgent(p.id, store => store.addMemory({ id: 'planning_' + room.id + '_' + room.round + '_' + p.id, content: 'Planning idea: ' + room.topic + '\nMy contribution: ' + text, projectId: room.id, memoryType: 'experience', sourceType: 'planning_discussion', sourceId: room.id, lifecycleState: 'candidate', verificationStatus: 'unverified', importance: 0.8, confidence: 0.5 })); room.memoryNotes.push(agent.name + ': contribution saved as an unverified candidate in individual UAM'); } catch (e) { room.memoryNotes.push(agent.name + ': memory save failed — ' + e.message); }
          room.turn++; if (room.turn >= room.participants.length) { room.turn = 0; room.round++; }
          if (room.round >= rounds) room.status = 'ready';
        }
        room.nextAt = Date.now() + 8000 + Math.floor(Math.random() * 7000); save(room); return room;
      } finally { busy.delete(id); }
    },
    async conclude(id) {
      if (busy.has(id)) throw Error('An agent is finishing a reply. Try the conclusion again in a moment.');
      busy.add(id);
      try {
        const room = get(id);
        if (room.status === 'complete') return room;
        if (!room.messages.some(message => message.agentId)) throw Error('Let at least one agent share an opinion before requesting a conclusion.');
        const context = room.messages.slice(-20).map(m => (m.agentId ? `${m.author} [id=${m.agentId}]` : m.author) + ': ' + String(m.text || '').slice(0, 850)).join('\n');
        const people = room.participants.map(p => ({ id: p.id, name: p.name, role: p.role }));
        const prompt = 'Turn this planning discussion into a decision. Return ONLY one JSON object, no prose, matching:\n'
          + '{"verdict":"go|go_with_conditions|rethink","headline":"one-sentence recommendation, max 30 words, plain language","readiness":"1-5, one decimal: how ready the idea is to act on","readinessWhy":"max 20 words",'
          + '"agreements":["3-5 points most agents accepted, max 20 words each"],'
          + '"roadmap":[{"phase":"now|next|gate","title":"max 10 words, starts with a verb","detail":"max 25 words","ownerId":"exact participant id, or you"}],'
          + '"scenarios":[{"name":"short name","summary":"max 18 words","feasibility":1,"cost":1,"safety":1,"recommended":false}],'
          + '"risks":[{"text":"max 18 words","severity":"high|medium|low","raisedBy":"participant id"}],'
          + '"openObjections":[{"agentId":"participant id","quote":"what they still reject, in their voice, max 18 words"}],'
          + '"stanceSummary":"max 30 words on how positions moved during the discussion"}\n'
          + 'Rules: roadmap has 4-8 steps; "now" = this week, "next" = the following weeks, "gate" = what must be true before committing money or launching. Scenarios: 2-4 that were actually discussed, ratings 1-5 where higher is better (cost: 5 = cheapest), exactly one recommended. Only include objections someone still held at the end. Keep disagreements honest; do not invent agreement or completed work.\n'
          + 'Participants: ' + JSON.stringify(people) + '\nIdea: ' + room.topic + '\nDiscussion:\n' + context;
        let decision = cleanDecision(firstJsonObject(await generate(prompt)), room.participants);
        if (!decision) decision = cleanDecision(firstJsonObject(await generate(prompt + '\nYour previous answer was not valid JSON. Return only the JSON object.')), room.participants);
        if (decision) {
          room.decision = decision;
          room.report = decisionMarkdown(room, decision);
        } else {
          room.decision = null;
          room.report = concise(await generate('Write a decision report in under 350 words. Start with a recommendation grounded in the discussion. Use short section headings, numbered action items with timing or owner in bold, and bullets for unresolved challenges. Compare only scenarios discussed, at most three. Under each scenario include a three-column pipe table with Dimension, Rating, and Reason. Rate feasibility, affordability and safety from 1 to 5 where higher is better. Label ratings as estimates.\nIdea: ' + room.topic + '\nDiscussion:\n' + context), 8000);
        }
        room.status = 'complete'; room.concludedAt = Date.now(); save(room); return room;
      } finally { busy.delete(id); }
    }
  };
  // Keep new discussions moving when the user visits another page. The scheduler
  // advances one agent at a time and respects the persisted pause between replies.
  let schedulerBusy = false;
  const scheduler = setInterval(async () => {
    if (schedulerBusy || refusal()) return; // paused while Emergency stop is on; carries on by itself afterwards
    const pending = db.prepare('SELECT payload FROM planning_rooms ORDER BY rowid DESC LIMIT 100').all()
      .map(row => JSON.parse(row.payload))
      .find(room => room.autoContinue === true && room.status === 'discussing' && Date.now() >= room.nextAt && !busy.has(room.id));
    if (!pending) return;
    schedulerBusy = true;
    try { await api.step(pending.id); }
    catch (error) {
      console.error('[planning] background reply failed:', error.message);
      const current = get(pending.id);
      if (current.status === 'discussing') { current.lastError = String(error.message || error); current.nextAt = Date.now() + 60_000; save(current); }
    }
    finally { schedulerBusy = false; }
  }, 3000);
  scheduler.unref?.();
  return api;
}

module.exports = createPlanningRoom;
module.exports.parseOpinion = parseOpinion;
module.exports.cleanDecision = cleanDecision;
module.exports.decisionMarkdown = decisionMarkdown;
module.exports.firstJsonObject = firstJsonObject;
