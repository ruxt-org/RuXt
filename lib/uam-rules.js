'use strict';
// Enforces a v2 agent's memory rules (workflow.rwxb → memory) before anything reaches its .uam file.
// Blocked saves are written to the UAM audit log as memory_rejected and never stored.

const BUILTIN_EXCLUDE = {
  credentials: /\b(password|passcode|api[_ -]?key|secret|token|bearer)\b|sk-[a-z0-9]{16,}/i,
  fileContents: null, // checked by length/shape below
  personalIds: /\b\d{3}-\d{2}-\d{4}\b|\b(?:\d[ -]?){13,19}\b/,
  emails: /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i
};
const MAX_MEMORY_CHARS = 400;

function check(rules, item) {
  const content = String(item.content || '').trim();
  const type = String(item.memoryType || item.type || 'note');
  if (!content) return { ok: false, reason: 'empty' };
  if (!rules.types.includes(type)) return { ok: false, reason: `type "${type}" is not allowed for this agent` };
  const tags = Array.isArray(item.tags) ? item.tags : [];
  for (const ex of rules.exclude) {
    if (tags.includes(ex)) return { ok: false, reason: `"${ex}" is never saved` };
    if (ex === 'fileContents' && (content.length > MAX_MEMORY_CHARS || /%PDF-|<html|^\s*[{[]/i.test(content))) return { ok: false, reason: 'looks like file contents' };
    const re = BUILTIN_EXCLUDE[ex];
    if (re && re.test(content)) return { ok: false, reason: `looks like ${ex}` };
  }
  if (content.length > MAX_MEMORY_CHARS) return { ok: false, reason: `longer than ${MAX_MEMORY_CHARS} characters` };
  if (rules.tags.length && tags.some((t) => !rules.tags.includes(t))) return { ok: false, reason: 'unknown tag' };
  return { ok: true };
}

// Save through the rules. New memories always start as candidates.
function save(uamManager, agent, rules, item) {
  const verdict = check(rules, item);
  return uamManager.withAgent(agent, (store) => {
    if (!verdict.ok) {
      store.audit('memory_rejected', 'memory', null, { reason: verdict.reason, type: item.memoryType || item.type || null });
      return { ok: false, reason: verdict.reason };
    }
    const tags = Array.isArray(item.tags) ? item.tags : [];
    const saved = store.addMemory({ memoryType: item.memoryType || item.type, content: String(item.content).trim(), metadata: { tags, skill: item.skill || null },
      sourceType: item.sourceType || 'agent', sourceId: item.sourceId || null, lifecycleState: 'candidate', confidence: item.confidence ?? 0.6, importance: item.importance ?? 0.5 });
    return { ok: true, memory: { id: saved.id, type: saved.memory_type, content: saved.content, state: saved.lifecycle_state, tags } };
  });
}

// Retrieval for one skill: only memories whose tags match the skill's memory.load list (if set).
function forSkill(uamManager, agent, rules, skill, query, projectId) {
  const load = skill.memory?.load || [];
  if (skill.memory?.load && !load.length) return [];
  const rows = uamManager.withAgent(agent, (store) => store.search(query || skill.label, { limit: 20, projectId }), { invalidate: false });
  return rows.filter((r) => {
    if (!rules.types.includes(r.memory_type)) return false;
    if (!load.length) return true;
    let tags = []; try { tags = JSON.parse(r.metadata_json || '{}').tags || []; } catch (_) {}
    return tags.some((t) => load.includes(t));
  }).slice(0, rules.maxItems).map((r) => ({ id: r.id, type: r.memory_type, content: r.content }));
}

function list(uamManager, agent) {
  return uamManager.withAgent(agent, (store) => store.db.prepare("SELECT id FROM memory_items WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 100").all()
    .map((r) => store.getMemory(r.id)).filter(Boolean).map((m) => { let tags = []; try { tags = JSON.parse(m.metadata_json || '{}').tags || []; } catch (_) {} return { id: m.id, type: m.memory_type, content: m.content, state: m.lifecycle_state, tags }; }), { invalidate: false });
}

module.exports = { check, save, forSkill, list };
