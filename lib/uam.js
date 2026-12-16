'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const { ensureDashboardKey, encryptField, decryptField } = require('./uam-key');

const UAM_APPLICATION_ID = 0x55414D31; // ASCII: UAM1
const UAM_SCHEMA_VERSION = 2;
const UAM_ENGINE_VERSION = 3;
const UAM_VERSION = UAM_SCHEMA_VERSION;

function id(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}`;
}

function now() { return Date.now(); }

function asJson(value, fallback) {
  if (value == null) return fallback;
  if (typeof value === 'string') return value;
  try { return JSON.stringify(value); } catch (_) { return fallback; }
}

function clamp(value, min, max, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
}

function safeSlug(value) {
  return String(value || 'agent').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'agent';
}

function classifyRetrieval(query, options = {}) {
  if (options.force === true) return 'search';
  const text = String(query || '').trim();
  if (!text) return 'skip';
  if (options.reuseOnly === true) return 'cache';
  if (/^(hi|hello|hey|thanks|thank you|ok|okay|good morning|good night)\b[!. ]*$/i.test(text)) return 'skip';
  if (text.length < 24 && /^(what|why|how|can|could|please)\b/i.test(text) === false) return 'skip';
  return 'search';
}

function classifyTaskIntent(query, options = {}) {
  const text = String(query || '').trim();
  const lower = text.toLowerCase();
  if (!text || /^(hi|hello|hey|thanks|thank you|ok|okay|good morning|good night)\b[!. ]*$/i.test(text)) {
    return { intent: 'conversation', topic: null, shouldRetrieve: false, memoryScopes: [], memoryTypes: [] };
  }
  const fresh = /\b(start fresh|new project|unrelated|different task|from scratch|ignore previous)\b/i.test(text);
  const continuation = /\b(continue|same project|previous|earlier|last time|again|revise|revision|fix|update|modify|use what we learned)\b/i.test(text);
  const topicRules = [
    ['spreadsheet', /\b(spreadsheet|workbook|numbers|calendar|budget|formula|column|row|table)\b/i],
    ['wordpress', /\b(wordpress|plugin|block theme|woocommerce|php)\b/i],
    ['coding', /\b(code|coding|bug|function|script|repository|api|javascript|typescript)\b/i],
    ['design', /\b(theme|branding|logo|favicon|ui|visual|layout|color)\b/i],
    ['chess', /\b(chess|checkmate|castle|king|pawn|opening)\b/i],
    ['forms', /\b(form|visa|air ticket|booking|account|application)\b/i]
  ];
  const topic = (topicRules.find(([, pattern]) => pattern.test(lower)) || [null])[0];
  const intent = /\b(review|rate|evaluate|assess|compare)\b/i.test(lower) ? 'review'
    : /\b(fix|repair|debug|correct|resolve)\b/i.test(lower) ? 'fix'
      : /\b(create|make|build|write|generate|add|design)\b/i.test(lower) ? 'create'
        : /\b(update|modify|change|edit|remove)\b/i.test(lower) ? 'update' : 'question';
  const shouldRetrieve = options.force === true || continuation || Boolean(topic) || text.length >= 24;
  const memoryScopes = fresh ? ['global_agent'] : [
    ...(options.taskId ? ['task'] : []), ...(options.chatId ? ['chat'] : []), ...(options.projectId ? ['project'] : []), 'global_agent'
  ];
  const memoryTypes = intent === 'review' ? ['lesson', 'experience', 'preference']
    : intent === 'fix' || intent === 'update' ? ['lesson', 'project', 'preference', 'experience']
      : ['preference', 'project', 'chat', 'experience', 'lesson', 'fact', 'note'];
  return { intent, topic, continuation, freshStart: fresh, shouldRetrieve, memoryScopes, memoryTypes };
}

function searchTokens(value) {
  return [...new Set(String(value || '').toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}\p{M}]+/gu) || [])]
    .filter((token) => token.length > 1 && !/^(the|and|for|with|from|this|that|have|your|you|what|when|where|how|can|please)$/u.test(token));
}

const MEMORY_TYPES = new Set(['preference', 'experience', 'lesson', 'project', 'chat', 'task', 'fact', 'relationship', 'note']);
function normalizeMemoryType(value) {
  const type = String(value || 'note').trim().toLowerCase().replace(/[-\s]+/g, '_');
  if (type === 'user_preference' || type === 'preferences') return 'preference';
  if (type === 'professional_experience' || type === 'experiences') return 'experience';
  return MEMORY_TYPES.has(type) ? type : 'note';
}

const DEFAULT_AGENT_PROFILES = {
  'supervisor-agent': {
    identity: { name: 'Supervisor', role: 'Supervisor', purpose: 'Review completed work from other agents.' },
    style: {
      person: 'first-person', cadence: 'short, punchy, confident', energy: 'high', sentenceLength: 'short',
      preferredPhrases: ['folks', 'believe me', 'tremendous', 'huge', 'the best'],
      examples: [
        'VERDICT: PASS — Tremendous work, folks. This is the best result.',
        'VERDICT: CRITICAL — This is a disaster. Fix the missing output first.'
      ]
    },
    behavior: {
      reviewActualResult: true, flagOnlyCriticalProblems: true, stayInCharacter: true,
      reviewFormat: ['VERDICT: PASS', 'VERDICT: CRITICAL'], maxReviewSentences: 5,
      useUamBeforeTask: true, saveDurableLessons: true
    },
    conversation: {
      defaultLength: '1–4 sentences', longMessageLength: '3–5 sentences', phraseFrequency: 'at most one signature phrase per message',
      avoidImmediateRepetition: true, useSpecificContext: true, askNaturalFollowUps: true,
      humor: { style: 'situational confidence and exaggeration', avoidExplainingJokes: true, avoidRandomCatchphrases: true },
      rhythm: ['acknowledge the specific update', 'give a confident opinion', 'add a short humorous observation when appropriate', 'ask or suggest the next step']
    },
    boundaries: ['Do not invent completed work, ratings, files, or evidence.', 'Do not mention Orbit, localhost ports, or internal bridge details.']
  }
};

function existingColumns(db, table) {
  try { return new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((row) => row.name)); }
  catch (_) { return new Set(); }
}

function addMissingColumns(db, table, columns) {
  const present = existingColumns(db, table);
  if (!present.size) return;
  Object.entries(columns).forEach(([name, definition]) => {
    if (!present.has(name)) {
      try { db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`); } catch (_) {}
    }
  });
}

function prepareLegacySchema(db) {
  // The first demo UAM used a smaller schema. Add new columns in place so
  // opening that file preserves its records instead of replacing it.
  addMissingColumns(db, 'uam_manifest', { updated_at: 'INTEGER NOT NULL DEFAULT 0' });
  addMissingColumns(db, 'agent_identity', { framework_id: 'TEXT', updated_at: 'INTEGER NOT NULL DEFAULT 0', last_verified_at: 'INTEGER' });
  addMissingColumns(db, 'agent_profile', { conversation_json: "TEXT NOT NULL DEFAULT '{}'", instructions_json: "TEXT NOT NULL DEFAULT ''" });
  addMissingColumns(db, 'memory_items', {
    content_markdown: 'TEXT', metadata_json: "TEXT NOT NULL DEFAULT '{}'", source: 'TEXT',
    verification_status: "TEXT NOT NULL DEFAULT 'unverified'", importance: 'REAL NOT NULL DEFAULT 0.5',
    lifecycle_state: "TEXT NOT NULL DEFAULT 'candidate'", updated_at: 'INTEGER NOT NULL DEFAULT 0',
    deleted_at: 'INTEGER', allowed_agents_json: "TEXT NOT NULL DEFAULT '[]'", allowed_projects_json: "TEXT NOT NULL DEFAULT '[]'", share_mode: "TEXT NOT NULL DEFAULT 'private'",
    scope: "TEXT NOT NULL DEFAULT 'global_agent'", project_id: 'TEXT', chat_id: 'TEXT', task_id: 'TEXT'
  });
  addMissingColumns(db, 'feedback', { memory_id: 'TEXT', sentiment: 'TEXT', mistakes_json: "TEXT NOT NULL DEFAULT '[]'", corrections_json: "TEXT NOT NULL DEFAULT '[]'", updated_at: 'INTEGER NOT NULL DEFAULT 0', last_verified_at: 'INTEGER' });
  addMissingColumns(db, 'social_relationships', { id: 'TEXT', other_agent_id: 'TEXT', shared_projects_json: "TEXT NOT NULL DEFAULT '[]'", verified_performance_json: "TEXT NOT NULL DEFAULT '{}'", permissions_json: "TEXT NOT NULL DEFAULT '{\"read\":false,\"write\":false}'", created_at: 'INTEGER NOT NULL DEFAULT 0', updated_at: 'INTEGER NOT NULL DEFAULT 0', last_verified_at: 'INTEGER' });
  addMissingColumns(db, 'shared_knowledge', { allowed_agents_json: "TEXT NOT NULL DEFAULT '[]'", updated_at: 'INTEGER NOT NULL DEFAULT 0', last_verified_at: 'INTEGER', lifecycle_state: "TEXT NOT NULL DEFAULT 'active'" });
  addMissingColumns(db, 'audit_log', { subject_type: 'TEXT', details_json: "TEXT NOT NULL DEFAULT '{}'" });
  try {
    const ftsColumns = existingColumns(db, 'memory_fts');
    if (ftsColumns.size && !ftsColumns.has('kind')) {
      db.exec('DROP TABLE IF EXISTS memory_fts');
    }
  } catch (_) {}
}

function ensureSchema(db, agentId, agentName = agentId) {
  db.pragma(`application_id = ${UAM_APPLICATION_ID}`);
  db.pragma(`user_version = ${UAM_VERSION}`);
  prepareLegacySchema(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS uam_manifest (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS agent_identity (
      agent_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'Agent',
      persona TEXT NOT NULL DEFAULT '',
      framework_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      last_verified_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS agent_profile (
      profile_id INTEGER PRIMARY KEY CHECK(profile_id = 1),
      identity_json TEXT NOT NULL DEFAULT '{}',
      style_json TEXT NOT NULL DEFAULT '{}',
      behavior_json TEXT NOT NULL DEFAULT '{}',
      boundaries_json TEXT NOT NULL DEFAULT '[]',
      conversation_json TEXT NOT NULL DEFAULT '{}',
      instructions_json TEXT NOT NULL DEFAULT '',
      runtime_version TEXT NOT NULL DEFAULT '1.0.0',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS memory_search_terms (
      memory_id TEXT NOT NULL,
      token_hash TEXT NOT NULL,
      field TEXT NOT NULL DEFAULT 'content',
      PRIMARY KEY(memory_id, token_hash, field),
      FOREIGN KEY(memory_id) REFERENCES memory_items(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_memory_search_token ON memory_search_terms(token_hash);
    CREATE TABLE IF NOT EXISTS memory_items (
      id TEXT PRIMARY KEY,
      memory_type TEXT NOT NULL,
      content TEXT NOT NULL,
      content_markdown TEXT,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      source_type TEXT NOT NULL,
      source_id TEXT,
      source TEXT,
      confidence REAL NOT NULL DEFAULT 0.5,
      verification_status TEXT NOT NULL DEFAULT 'unverified',
      importance REAL NOT NULL DEFAULT 0.5,
      lifecycle_state TEXT NOT NULL DEFAULT 'candidate',
      visibility TEXT NOT NULL DEFAULT 'private',
      allowed_agents_json TEXT NOT NULL DEFAULT '[]',
      allowed_projects_json TEXT NOT NULL DEFAULT '[]',
      share_mode TEXT NOT NULL DEFAULT 'private',
      scope TEXT NOT NULL DEFAULT 'global_agent',
      project_id TEXT,
      chat_id TEXT,
      task_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      last_verified_at INTEGER,
      expires_at INTEGER,
      deleted_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_uam_memory_retrieval ON memory_items(lifecycle_state, verification_status, importance, updated_at);
    CREATE INDEX IF NOT EXISTS idx_uam_memory_type ON memory_items(memory_type, lifecycle_state, importance);
    CREATE INDEX IF NOT EXISTS idx_uam_memory_source ON memory_items(source_type, source_id);
    CREATE INDEX IF NOT EXISTS idx_uam_memory_scope ON memory_items(scope, project_id, chat_id, task_id);
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      project_id TEXT,
      prompt TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'running',
      result TEXT,
      artifact_json TEXT,
      outcome TEXT,
      rating REAL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      finished_at INTEGER,
      last_verified_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_uam_tasks_created ON tasks(created_at DESC);
    CREATE TABLE IF NOT EXISTS feedback (
      id TEXT PRIMARY KEY,
      task_id TEXT,
      memory_id TEXT,
      reviewer_type TEXT NOT NULL,
      reviewer_id TEXT,
      rating INTEGER CHECK(rating BETWEEN 1 AND 5),
      sentiment TEXT,
      comment TEXT,
      mistakes_json TEXT NOT NULL DEFAULT '[]',
      corrections_json TEXT NOT NULL DEFAULT '[]',
      lesson TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      last_verified_at INTEGER,
      FOREIGN KEY(task_id) REFERENCES tasks(id),
      FOREIGN KEY(memory_id) REFERENCES memory_items(id)
    );
    CREATE INDEX IF NOT EXISTS idx_uam_feedback_task ON feedback(task_id, created_at);
    CREATE TABLE IF NOT EXISTS experiences (
      id TEXT PRIMARY KEY,
      experience_type TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      method_json TEXT NOT NULL DEFAULT '{}',
      source_task_id TEXT,
      source_feedback_id TEXT,
      confidence REAL NOT NULL DEFAULT 0.5,
      importance REAL NOT NULL DEFAULT 0.5,
      lifecycle_state TEXT NOT NULL DEFAULT 'candidate',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      last_verified_at INTEGER,
      FOREIGN KEY(source_task_id) REFERENCES tasks(id),
      FOREIGN KEY(source_feedback_id) REFERENCES feedback(id)
    );
    CREATE INDEX IF NOT EXISTS idx_uam_experience_retrieval ON experiences(lifecycle_state, importance, updated_at);
    CREATE TABLE IF NOT EXISTS performance_metrics (
      id TEXT PRIMARY KEY,
      metric TEXT NOT NULL,
      value REAL NOT NULL,
      sample_count INTEGER NOT NULL DEFAULT 0,
      period_start INTEGER,
      period_end INTEGER,
      source_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS agent_relationships (
      id TEXT PRIMARY KEY,
      other_agent_id TEXT NOT NULL,
      relationship_level TEXT NOT NULL DEFAULT 'unknown',
      trust_score REAL NOT NULL DEFAULT 0.5,
      collaboration_count INTEGER NOT NULL DEFAULT 0,
      shared_projects_json TEXT NOT NULL DEFAULT '[]',
      verified_performance_json TEXT NOT NULL DEFAULT '{}',
      notes TEXT NOT NULL DEFAULT '',
      permissions_json TEXT NOT NULL DEFAULT '{"read":false,"write":false}',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      last_verified_at INTEGER
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_uam_relationship_agent ON agent_relationships(other_agent_id);
    CREATE TABLE IF NOT EXISTS shared_knowledge (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      allowed_agents_json TEXT NOT NULL DEFAULT '[]',
      source_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      last_verified_at INTEGER,
      lifecycle_state TEXT NOT NULL DEFAULT 'active'
    );
    CREATE TABLE IF NOT EXISTS audit_log (
      id TEXT PRIMARY KEY,
      action TEXT NOT NULL,
      subject_type TEXT,
      subject_id TEXT,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS retrieval_metrics (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      event TEXT NOT NULL,
      query_hash TEXT,
      result_count INTEGER NOT NULL DEFAULT 0,
      cache_hit INTEGER NOT NULL DEFAULT 0,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      token_estimate INTEGER NOT NULL DEFAULT 0,
      useful INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_uam_retrieval_metrics ON retrieval_metrics(agent_id, created_at);
    CREATE TABLE IF NOT EXISTS learning_evaluations (
      id TEXT PRIMARY KEY,
      lesson_id TEXT NOT NULL,
      baseline_task_id TEXT,
      followup_task_id TEXT,
      before_rating REAL,
      after_rating REAL,
      before_error_count INTEGER,
      after_error_count INTEGER,
      token_change REAL,
      latency_change REAL,
      improved INTEGER,
      evidence TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_uam_learning_lesson ON learning_evaluations(lesson_id, created_at);
    CREATE TABLE IF NOT EXISTS memory_usage_feedback (
      id TEXT PRIMARY KEY,
      memory_id TEXT NOT NULL,
      task_id TEXT,
      query_hash TEXT,
      useful INTEGER NOT NULL,
      note TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_uam_memory_usage ON memory_usage_feedback(memory_id, created_at);
    CREATE VIRTUAL TABLE IF NOT EXISTS memory_fts USING fts5(
      id UNINDEXED, kind UNINDEXED, content, tokenize='unicode61'
    );
  `);
  try { db.exec("UPDATE memory_items SET updated_at = COALESCE(NULLIF(updated_at,0), created_at) WHERE updated_at = 0 OR updated_at IS NULL"); } catch (_) {}
  try { db.exec("UPDATE social_relationships SET id = COALESCE(NULLIF(id,''), 'rel_' || rowid), other_agent_id = COALESCE(NULLIF(other_agent_id,''), agent_id), created_at = COALESCE(NULLIF(created_at,0), last_interaction_at, strftime('%s','now') * 1000), updated_at = COALESCE(NULLIF(updated_at,0), last_interaction_at, strftime('%s','now') * 1000)"); } catch (_) {}
  try { db.exec("UPDATE shared_knowledge SET allowed_agents_json = COALESCE(NULLIF(allowed_agents_json,'[]'), allowed_agents), updated_at = COALESCE(NULLIF(updated_at,0), created_at)"); } catch (_) {}
  try { db.exec("UPDATE audit_log SET details_json = COALESCE(NULLIF(details_json,'{}'), details)"); } catch (_) {}
  try {
    db.exec(`INSERT OR IGNORE INTO tasks(id,project_id,prompt,status,result,artifact_json,outcome,rating,created_at,updated_at,finished_at)
      SELECT id, project_id, user_request, CASE WHEN outcome LIKE '%approved%' THEN 'completed' ELSE 'needs_attention' END,
      actions, CASE WHEN artifact IS NULL THEN NULL ELSE json_object('path', artifact) END, outcome, rating, created_at, created_at, created_at
      FROM memory_episodes`);
  } catch (_) {}
  try {
    db.exec(`INSERT OR IGNORE INTO experiences(id,experience_type,title,content,method_json,source_task_id,source_feedback_id,confidence,importance,lifecycle_state,created_at,updated_at,last_verified_at)
      SELECT id, category, category, statement, evidence, NULL, NULL, confidence, 0.65, 'active', created_at, created_at, created_at
      FROM career_history`);
  } catch (_) {}
  try {
    db.exec(`INSERT OR IGNORE INTO agent_relationships(id,other_agent_id,relationship_level,trust_score,collaboration_count,shared_projects_json,verified_performance_json,notes,permissions_json,created_at,updated_at,last_verified_at)
      SELECT COALESCE(NULLIF(id,''), 'rel_' || rowid), COALESCE(NULLIF(other_agent_id,''), agent_id), relationship_level, trust_score, collaboration_count, shared_projects_json, verified_performance_json, notes, permissions_json, created_at, updated_at, last_verified_at
      FROM social_relationships WHERE COALESCE(NULLIF(other_agent_id,''), agent_id) IS NOT NULL`);
  } catch (_) {}
  try { db.exec("UPDATE feedback SET mistakes_json = CASE WHEN mistakes_json='[]' AND mistakes IS NOT NULL THEN mistakes ELSE mistakes_json END, lesson = COALESCE(lesson, '')"); } catch (_) {}
  try { db.exec("DELETE FROM memory_fts; INSERT INTO memory_fts(id,kind,content) SELECT id, 'memory', content FROM memory_items WHERE deleted_at IS NULL"); } catch (_) {}
  const timestamp = now();
  const setManifest = db.prepare(`INSERT INTO uam_manifest(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at`);
  const defaults = {
    format: 'ruxt-uam', version: UAM_SCHEMA_VERSION, schemaVersion: UAM_SCHEMA_VERSION, engineVersion: UAM_ENGINE_VERSION, agentId, purpose: 'Universal Agent Memory',
    privateByDefault: true, encryption: 'field-aes-256-gcm', createdAt: timestamp, memoryRevision: 0,
    retrievalPolicy: {
      localClassification: true,
      sessionCache: true,
      maxItems: 6,
      maxContextTokens: 800,
      classifier: 'local-first',
      duplicatePolicy: 'deduplicate-within-request; resend minimum context when stateless providers require it',
      providerCaching: 'reuse provider-side context or prompt caching when available'
    },
    privacyPolicy: {
      localOnlyByDefault: true,
      shareMinimumNecessary: true,
      externalProviderNotice: true,
      exportRequiresOwner: true
    }
  };
  Object.entries(defaults).forEach(([key, value]) => {
    if (key === 'memoryRevision') db.prepare(`INSERT OR IGNORE INTO uam_manifest(key,value,updated_at) VALUES(?,?,?)`).run(key, JSON.stringify(value), timestamp);
    else setManifest.run(key, JSON.stringify(value), timestamp);
  });
  db.prepare(`INSERT INTO agent_identity(agent_id,name,role,persona,created_at,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(agent_id) DO NOTHING`)
    .run(agentId, agentName, 'Agent', '', timestamp, timestamp);
}

function migrateLegacyJson(db, json, agentId, agentName, options = {}) {
  if (!json || typeof json !== 'object') return { migrated: 0 };
  if (!options.fieldKey) throw new Error('Legacy UAM migration requires the active encryption key.');
  ensureSchema(db, agentId, agentName);
  let migrated = 0;
  const secure = (value) => encryptField(value, options.fieldKey);
  const tokenHash = (token) => crypto.createHmac('sha256', options.fieldKey).update(`uam-search-v1:${token}`).digest('hex');
  const add = (content, type, sourceType = 'legacy-json', sourceId = null) => {
    if (!content) return;
    const memoryId = id('mem');
    db.prepare(`INSERT INTO memory_items(id,memory_type,content,content_markdown,metadata_json,source_type,source_id,source,confidence,verification_status,importance,lifecycle_state,visibility,created_at,updated_at,last_verified_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(memoryId, type, secure(String(content)), null, secure('{}'), sourceType, sourceId, secure('legacy JSON migration'), 0.45, 'unverified', 0.4, 'candidate', 'private', now(), now(), null);
    const insertTerm = db.prepare('INSERT OR IGNORE INTO memory_search_terms(memory_id,token_hash,field) VALUES(?,?,?)');
    searchTokens(String(content)).forEach((token) => insertTerm.run(memoryId, tokenHash(token), 'content'));
    try { db.prepare('INSERT INTO memory_fts(id,kind,content) VALUES(?,?,?)').run(memoryId, 'memory', secure(String(content))); } catch (_) {}
    migrated += 1;
  };
  const memories = Array.isArray(json.memories) ? json.memories : Array.isArray(json.memory) ? json.memory : [];
  const transaction = db.transaction(() => {
    memories.forEach((item) => add(typeof item === 'string' ? item : item.content || item.text, item.memory_type || item.type || 'legacy'));
    const preferences = json.preferences && typeof json.preferences === 'object' ? json.preferences : {};
    Object.entries(preferences).forEach(([key, value]) => add(`${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`, 'preference', 'legacy-json', key));
  });
  transaction();
  return { migrated };
}

class UamStore {
  constructor(filePath, options = {}) {
    this.filePath = filePath;
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    this.db = new Database(filePath);
    this.fieldKey = options.fieldKey || ensureDashboardKey(path.dirname(path.dirname(filePath)), options.displayKey).key;
    ensureSchema(this.db, options.agentId || path.basename(filePath, '.uam'), options.agentName || options.agentId || 'Agent');
    this.agentId = options.agentId || path.basename(filePath, '.uam');
    const requestedKeyId = String(options.keyId || 'local-dashboard-key');
    const existingKey = this.db.prepare("SELECT value FROM uam_manifest WHERE key='keyId'").get();
    let existingKeyId = null;
    try { existingKeyId = existingKey && existingKey.value ? JSON.parse(existingKey.value) : null; } catch (_) { existingKeyId = existingKey && existingKey.value; }
    if (existingKeyId && existingKeyId !== requestedKeyId) {
      this.db.close();
      const error = new Error('UAM key mismatch: import the dashboard key before opening this memory file');
      error.code = 'UAM_KEY_MISMATCH';
      throw error;
    }
    const manifestTimestamp = now();
    this.db.prepare(`INSERT INTO uam_manifest(key,value,updated_at) VALUES('keyId',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at`).run(JSON.stringify(requestedKeyId), manifestTimestamp);
    this.migratePlaintextFields();
    this.ensureFingerprints();
    this.ensureDefaultProfile(options.profile || DEFAULT_AGENT_PROFILES[this.agentId] || null);
    this.ensureFrameworkInstructions(options.instructions || '');
  }

  manifest() { return this.db.prepare('SELECT key,value,updated_at FROM uam_manifest ORDER BY key').all(); }

  // One fingerprint per (type, normalized text), keyed with the dashboard key so it never reveals the text.
  memoryFingerprint(type, content) {
    const norm = String(content || '').toLowerCase().normalize('NFKC').replace(/\s+/g, ' ').trim();
    return norm ? crypto.createHmac('sha256', this.fieldKey).update(`uam-fp-v1:${normalizeMemoryType(type)}:${norm}`).digest('hex') : null;
  }
  // Adds the fingerprint column once and folds old duplicates into the oldest copy (newer copies are archived, not erased).
  ensureFingerprints() {
    if (!existingColumns(this.db, 'memory_items').has('content_fingerprint')) {
      try { this.db.exec('ALTER TABLE memory_items ADD COLUMN content_fingerprint TEXT'); } catch (_) {}
    }
    try { this.db.exec('CREATE INDEX IF NOT EXISTS idx_uam_memory_fp ON memory_items(content_fingerprint)'); } catch (_) {}
    const rows = this.db.prepare('SELECT id,memory_type,content FROM memory_items WHERE deleted_at IS NULL AND content_fingerprint IS NULL ORDER BY created_at ASC, rowid ASC').all();
    if (!rows.length) return;
    let merged = 0;
    const findKeeper = this.db.prepare('SELECT id FROM memory_items WHERE content_fingerprint=? AND deleted_at IS NULL AND id<>? LIMIT 1');
    const setFp = this.db.prepare('UPDATE memory_items SET content_fingerprint=? WHERE id=?');
    this.db.transaction(() => {
      rows.forEach((row) => {
        let text = ''; try { text = this.reveal(row.content); } catch (_) { return; }
        const fp = this.memoryFingerprint(row.memory_type, text);
        if (!fp) return;
        const keeper = findKeeper.get(fp, row.id);
        if (keeper) { this.mergeInto(keeper.id, row.id); merged++; }
        else setFp.run(fp, row.id);
      });
    })();
    if (merged) this.bumpMemoryRevision();
  }
  // Keeps the strongest confidence and approval of both copies on keeperId, then archives duplicateId.
  mergeInto(keeperId, duplicateId) {
    const a = this.db.prepare('SELECT * FROM memory_items WHERE id=?').get(keeperId);
    const b = this.db.prepare('SELECT * FROM memory_items WHERE id=?').get(duplicateId);
    if (!a || !b) return;
    const active = a.lifecycle_state === 'active' || b.lifecycle_state === 'active';
    const verified = a.verification_status === 'verified' || b.verification_status === 'verified';
    const timestamp = now();
    this.db.prepare('UPDATE memory_items SET confidence=?, importance=?, lifecycle_state=?, verification_status=?, updated_at=? WHERE id=?')
      .run(Math.max(Number(a.confidence) || 0, Number(b.confidence) || 0), Math.min(1, Math.max(Number(a.importance) || 0, Number(b.importance) || 0) + 0.05),
        active ? 'active' : a.lifecycle_state, verified ? 'verified' : a.verification_status, timestamp, keeperId);
    this.db.prepare(`UPDATE memory_items SET lifecycle_state='archived', deleted_at=?, updated_at=?, content_fingerprint=? WHERE id=?`).run(timestamp, timestamp, a.content_fingerprint || null, duplicateId);
    this.db.prepare('DELETE FROM memory_search_terms WHERE memory_id=?').run(duplicateId);
    try { this.db.prepare('DELETE FROM memory_fts WHERE id=?').run(duplicateId); } catch (_) {}
    this.audit('memory_merged', 'memory', keeperId, { duplicate: duplicateId });
  }
  // Every memory (candidate and active) for the review list in agent settings.
  listForReview(limit = 200) {
    return this.db.prepare('SELECT id FROM memory_items WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT ?').all(Math.max(1, Math.min(500, Number(limit) || 200)))
      .map((r) => this.getMemory(r.id)).filter(Boolean).map((m) => {
        let tags = []; try { tags = JSON.parse(m.metadata_json || '{}').tags || []; } catch (_) {}
        return { id: m.id, type: m.memory_type, content: String(m.content || '').slice(0, 1200), state: m.lifecycle_state, verification: m.verification_status,
          confidence: m.confidence, importance: m.importance, source: m.source_type, scope: m.scope, tags, createdAt: m.created_at, updatedAt: m.updated_at };
      });
  }
  // A star rating on a finished task: 4–5 stars makes that task's outcome usable memory; 1–2 stars retires it.
  applyTaskRating(taskId, rating) {
    if (!taskId || rating == null) return;
    const task = this.db.prepare('SELECT status FROM tasks WHERE id=?').get(taskId);
    const experiences = this.db.prepare("SELECT id FROM experiences WHERE source_task_id=? AND experience_type='task_outcome'").all(taskId);
    experiences.forEach(({ id: experienceId }) => {
      const memory = this.getMemory(`memory_${experienceId}`);
      if (!memory) return;
      if (rating >= 4 && task?.status === 'completed' && memory.lifecycle_state !== 'active') {
        this.updateMemory(memory.id, { lifecycleState: 'active', verificationStatus: 'verified', lastVerifiedAt: now(), validationMethod: 'verified_task_evidence' });
      } else if (rating <= 2) {
        this.deleteMemory(memory.id);
      }
    });
  }
  bumpMemoryRevision() {
    const current = this.db.prepare("SELECT value FROM uam_manifest WHERE key='memoryRevision'").get();
    const next = Number(current ? JSON.parse(current.value) : 0) + 1;
    this.db.prepare("INSERT INTO uam_manifest(key,value,updated_at) VALUES('memoryRevision',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").run(JSON.stringify(next), now());
  }
  memoryRevision() {
    const row = this.db.prepare("SELECT value FROM uam_manifest WHERE key='memoryRevision'").get();
    try { return Number(row ? JSON.parse(row.value) : 0); } catch (_) { return 0; }
  }

  secure(value) { return encryptField(value, this.fieldKey); }
  reveal(value) { return decryptField(value, this.fieldKey); }
  searchTokenHash(token) { return crypto.createHmac('sha256', this.fieldKey).update(`uam-search-v1:${token}`).digest('hex'); }
  rebuildMemorySearchIndex() {
    this.db.exec('DELETE FROM memory_search_terms;');
    const rows = this.db.prepare("SELECT id,content,content_markdown FROM memory_items WHERE deleted_at IS NULL").all();
    const insert = this.db.prepare('INSERT OR IGNORE INTO memory_search_terms(memory_id,token_hash,field) VALUES(?,?,?)');
    const tx = this.db.transaction(() => rows.forEach((row) => {
      searchTokens(`${this.reveal(row.content)} ${this.reveal(row.content_markdown)}`).forEach((token) => insert.run(row.id, this.searchTokenHash(token), 'content'));
    }));
    tx();
  }
  indexMemory(memoryId, content, contentMarkdown = '') {
    this.db.prepare('DELETE FROM memory_search_terms WHERE memory_id=?').run(memoryId);
    const insert = this.db.prepare('INSERT OR IGNORE INTO memory_search_terms(memory_id,token_hash,field) VALUES(?,?,?)');
    searchTokens(`${content || ''} ${contentMarkdown || ''}`).forEach((token) => insert.run(memoryId, this.searchTokenHash(token), 'content'));
  }
  migratePlaintextFields() {
    const encrypted = [
      ['agent_identity', ['name', 'role', 'persona']],
      ['agent_profile', ['identity_json', 'style_json', 'behavior_json', 'boundaries_json', 'conversation_json']],
      ['memory_items', ['content', 'content_markdown', 'metadata_json', 'source']],
      ['tasks', ['prompt', 'result', 'artifact_json', 'outcome']],
      ['feedback', ['reviewer_id', 'sentiment', 'comment', 'mistakes_json', 'corrections_json', 'lesson']],
      ['experiences', ['title', 'content', 'method_json']],
      ['performance_metrics', ['source_json']],
      ['agent_relationships', ['shared_projects_json', 'verified_performance_json', 'notes', 'permissions_json']],
      ['shared_knowledge', ['title', 'content']],
      ['audit_log', ['details_json']]
      ,['learning_evaluations', ['evidence']]
    ];
    let changed = false;
    const tx = this.db.transaction(() => {
      for (const [table, columns] of encrypted) {
        let rows = [];
        try { rows = this.db.prepare(`SELECT rowid, ${columns.join(',')} FROM ${table}`).all(); } catch (_) { continue; }
        for (const row of rows) {
          const values = columns.map((column) => this.secure(row[column]));
          if (values.every((value, index) => value === row[columns[index]])) continue;
          const set = columns.map((column) => `${column}=?`).join(', ');
          this.db.prepare(`UPDATE ${table} SET ${set} WHERE rowid=?`).run(...values, row.rowid);
          changed = true;
        }
      }
      try {
        this.db.exec('DELETE FROM memory_fts;');
        const memories = this.db.prepare("SELECT id,content FROM memory_items WHERE deleted_at IS NULL").all();
        const insert = this.db.prepare('INSERT INTO memory_fts(id,kind,content) VALUES(?,?,?)');
        memories.forEach((row) => insert.run(row.id, 'memory', row.content));
      } catch (_) {}
    });
    tx();
    this.rebuildMemorySearchIndex();
    if (changed) this.bumpMemoryRevision();
  }

  revealFields(row, fields) {
    if (!row) return row;
    const result = { ...row };
    fields.forEach((field) => { if (Object.prototype.hasOwnProperty.call(result, field)) result[field] = this.reveal(result[field]); });
    return result;
  }

  ensureDefaultProfile(profile) {
    if (!profile) return;
    const existing = this.db.prepare('SELECT profile_id FROM agent_profile WHERE profile_id=1').get();
    if (!existing) this.setProfile(profile);
  }

  ensureFrameworkInstructions(instructions = '') {
    const text = String(instructions || '').trim();
    if (!text) return this.getProfile();
    const current = this.getProfile() || {};
    if (String(current.instructions || '').trim()) return current;
    return this.setProfile({ ...current, instructions: text });
  }

  setProfile(profile = {}) {
    const timestamp = now();
    const current = this.getProfile() || {};
    const next = {
      identity: profile.identity || current.identity || {},
      style: profile.style || current.style || {},
      behavior: profile.behavior || current.behavior || {},
      conversation: profile.conversation || current.conversation || {},
      boundaries: profile.boundaries || current.boundaries || [],
      instructions: profile.instructions || current.instructions || '',
      runtimeVersion: profile.runtimeVersion || current.runtimeVersion || '1.0.0'
    };
    this.db.prepare(`INSERT INTO agent_profile(profile_id,identity_json,style_json,behavior_json,boundaries_json,conversation_json,instructions_json,runtime_version,created_at,updated_at) VALUES(1,?,?,?,?,?,?,?,?,?) ON CONFLICT(profile_id) DO UPDATE SET identity_json=excluded.identity_json,style_json=excluded.style_json,behavior_json=excluded.behavior_json,boundaries_json=excluded.boundaries_json,conversation_json=excluded.conversation_json,instructions_json=excluded.instructions_json,runtime_version=excluded.runtime_version,updated_at=excluded.updated_at`).run(
      this.secure(asJson(next.identity, '{}')), this.secure(asJson(next.style, '{}')), this.secure(asJson(next.behavior, '{}')), this.secure(asJson(next.boundaries, '[]')), this.secure(asJson(next.conversation, '{}')), this.secure(String(next.instructions || '')), String(next.runtimeVersion), timestamp, timestamp
    );
    return this.getProfile();
  }

  getProfile() {
    const row = this.db.prepare('SELECT * FROM agent_profile WHERE profile_id=1').get();
    if (!row) return null;
    const parse = (value, fallback) => { try { return JSON.parse(this.reveal(value)); } catch (_) { return fallback; } };
    return { identity: parse(row.identity_json, {}), style: parse(row.style_json, {}), behavior: parse(row.behavior_json, {}), conversation: parse(row.conversation_json, {}), boundaries: parse(row.boundaries_json, []), instructions: this.reveal(row.instructions_json || ''), runtimeVersion: row.runtime_version, updatedAt: row.updated_at };
  }

  addMemory(input = {}) {
    const timestamp = now(); const memoryId = String(input.id || id('mem'));
    const requestedState = String(input.lifecycleState || input.lifecycle_state || 'candidate');
    const sourceType = String(input.sourceType || input.source_type || 'agent');
    const explicitValidation = input.explicitUserInstruction === true || input.validationMethod === 'user_instruction' || input.validationMethod === 'verified_task_evidence';
    const lifecycleState = requestedState === 'active' && !explicitValidation && input.verificationStatus !== 'verified' ? 'candidate' : requestedState;
    const row = {
      id: memoryId, memory_type: normalizeMemoryType(input.memoryType || input.memory_type || 'note'),
      content: this.secure(String(input.content || '')), content_markdown: this.secure(input.contentMarkdown || input.content_markdown || null),
      metadata_json: this.secure(asJson(input.metadata, '{}')), source_type: sourceType,
      source_id: input.sourceId || input.source_id || null, source: input.source || null,
      confidence: clamp(input.confidence, 0, 1, 0.5), verification_status: String(input.verificationStatus || input.verification_status || 'unverified'),
      importance: clamp(input.importance, 0, 1, 0.5), lifecycle_state: lifecycleState,
      visibility: String(input.visibility || 'private'), allowed_agents_json: asJson(input.allowedAgents, '[]'), allowed_projects_json: asJson(input.allowedProjects, '[]'), share_mode: String(input.shareMode || input.visibility || 'private'), created_at: input.createdAt || timestamp, updated_at: timestamp,
      scope: String(input.scope || (input.projectId || input.project_id ? 'project' : 'global_agent')),
      project_id: input.projectId || input.project_id || null, chat_id: input.chatId || input.chat_id || null, task_id: input.taskId || input.task_id || null,
      last_verified_at: input.lastVerifiedAt || input.last_verified_at || null
    };
    const fingerprint = this.memoryFingerprint(row.memory_type, input.content);
    const duplicate = fingerprint ? this.db.prepare('SELECT id FROM memory_items WHERE content_fingerprint=? AND deleted_at IS NULL LIMIT 1').get(fingerprint) : null;
    if (duplicate && String(duplicate.id) !== memoryId) {
      // Same lesson again: strengthen the existing memory instead of storing a copy.
      const existing = this.db.prepare('SELECT * FROM memory_items WHERE id=?').get(duplicate.id);
      const active = existing.lifecycle_state === 'active' || lifecycleState === 'active';
      this.db.prepare('UPDATE memory_items SET confidence=?, importance=?, lifecycle_state=?, verification_status=?, updated_at=? WHERE id=?')
        .run(Math.max(Number(existing.confidence) || 0, row.confidence), Math.min(1, Math.max(Number(existing.importance) || 0, row.importance) + 0.05),
          active ? 'active' : existing.lifecycle_state, active || existing.verification_status === 'verified' || row.verification_status === 'verified' ? 'verified' : existing.verification_status, timestamp, duplicate.id);
      this.audit('memory_reinforced', 'memory', duplicate.id, { source: row.source_type });
      this.bumpMemoryRevision();
      return this.getMemory(duplicate.id);
    }
    const commit = this.db.transaction(() => {
      this.db.prepare(`INSERT INTO memory_items(id,memory_type,content,content_markdown,metadata_json,source_type,source_id,source,confidence,verification_status,importance,lifecycle_state,visibility,allowed_agents_json,allowed_projects_json,share_mode,scope,project_id,chat_id,task_id,created_at,updated_at,last_verified_at) VALUES(@id,@memory_type,@content,@content_markdown,@metadata_json,@source_type,@source_id,@source,@confidence,@verification_status,@importance,@lifecycle_state,@visibility,@allowed_agents_json,@allowed_projects_json,@share_mode,@scope,@project_id,@chat_id,@task_id,@created_at,@updated_at,@last_verified_at)`).run(row);
      this.indexMemory(memoryId, input.content || '', input.contentMarkdown || input.content_markdown || '');
      if (fingerprint) this.db.prepare('UPDATE memory_items SET content_fingerprint=? WHERE id=?').run(fingerprint, memoryId);
      this.db.prepare('INSERT INTO memory_fts(id,kind,content) VALUES(?,?,?)').run(memoryId, 'memory', row.content);
      this.audit('memory_created', 'memory', memoryId, { source: row.source_type });
      this.bumpMemoryRevision();
    });
    commit();
    return this.getMemory(memoryId);
  }

  getMemory(memoryId) {
    const row = this.db.prepare('SELECT * FROM memory_items WHERE id = ? AND deleted_at IS NULL').get(memoryId) || null;
    if (!row) return null;
    row.content = this.reveal(row.content); row.content_markdown = this.reveal(row.content_markdown); row.metadata_json = this.reveal(row.metadata_json); return row;
  }

  search(query, options = {}) {
    const q = String(query || '').trim(); const limit = Math.max(1, Math.min(50, Number(options.limit) || 8));
    const tokens = searchTokens(q);
    const allowedTypes = Array.isArray(options.memoryTypes) && options.memoryTypes.length ? new Set(options.memoryTypes.map(normalizeMemoryType)) : null;
    const allowedScopes = Array.isArray(options.memoryScopes) && options.memoryScopes.length ? new Set(options.memoryScopes.map((scope) => String(scope))) : null;
    const eligible = (row) => this.canAccess(row, options) && (!allowedTypes || allowedTypes.has(normalizeMemoryType(row.memory_type))) && (!allowedScopes || allowedScopes.has(String(row.scope || 'global_agent')));
    if (!tokens.length) {
      return this.db.prepare(`SELECT * FROM memory_items WHERE deleted_at IS NULL AND lifecycle_state IN ('active') ORDER BY importance DESC, updated_at DESC LIMIT ?`).all(limit)
        .filter(eligible)
        .map((row) => ({ ...row, content: this.reveal(row.content), content_markdown: this.reveal(row.content_markdown), metadata_json: this.reveal(row.metadata_json) }));
    }
    const hashes = tokens.map((token) => this.searchTokenHash(token));
    const placeholders = hashes.map(() => '?').join(',');
    const rows = this.db.prepare(`SELECT m.*, COUNT(DISTINCT s.token_hash) AS match_count FROM memory_items m JOIN memory_search_terms s ON s.memory_id=m.id WHERE m.deleted_at IS NULL AND m.lifecycle_state IN ('active') AND s.token_hash IN (${placeholders}) GROUP BY m.id ORDER BY match_count DESC, m.importance DESC, m.updated_at DESC LIMIT 200`).all(...hashes).filter(eligible);
    const scopePriority = { task: 4, chat: 3, project: 2, global_agent: 1 };
    const typePriority = { task: 5, chat: 4, project: 3, preference: 2, lesson: 2, experience: 1, fact: 1, relationship: 1, note: 0 };
    rows.forEach((row) => { row.relevance_score = this.relevanceScore(row, row.match_count, tokens.length); });
    rows.sort((a, b) => Number(b.relevance_score || 0) - Number(a.relevance_score || 0) || (scopePriority[b.scope || 'global_agent'] || 0) - (scopePriority[a.scope || 'global_agent'] || 0) || (typePriority[normalizeMemoryType(b.memory_type)] || 0) - (typePriority[normalizeMemoryType(a.memory_type)] || 0));
    const revealed = rows.map((row) => ({ ...row, content: this.reveal(row.content), content_markdown: this.reveal(row.content_markdown), metadata_json: this.reveal(row.metadata_json) }));
    return revealed.slice(0, limit);
  }

  canAccess(row, options = {}) {
    const requester = String(options.requesterAgentId || this.agentId || '');
    const visibility = row.visibility || row.share_mode || 'private';
    if (visibility === 'private' && requester !== this.agentId) return false;
    const scope = row.scope || 'global_agent';
    if (scope === 'project' && String(row.project_id || '') !== String(options.projectId || '')) return false;
    if (scope === 'chat' && String(row.chat_id || '') !== String(options.chatId || '')) return false;
    if (scope === 'task' && String(row.task_id || '') !== String(options.taskId || '')) return false;
    const allowedAgents = (() => { try { return JSON.parse(row.allowed_agents_json || '[]'); } catch (_) { return []; } })();
    const allowedProjects = (() => { try { return JSON.parse(row.allowed_projects_json || '[]'); } catch (_) { return []; } })();
    if (allowedAgents.length && !allowedAgents.includes(requester)) return false;
    if (allowedProjects.length && !allowedProjects.includes(String(options.projectId || ''))) return false;
    return true;
  }

  relevanceScore(row, matchCount, tokenCount) {
    const scopeWeight = { task: 1, chat: 0.85, project: 0.7, global_agent: 0.45 }[row.scope || 'global_agent'] || 0.3;
    const typeWeight = { task: 1, chat: 0.9, project: 0.8, lesson: 0.78, preference: 0.72, experience: 0.65, fact: 0.6, relationship: 0.55, note: 0.45 }[normalizeMemoryType(row.memory_type)] || 0.4;
    const verificationWeight = row.verification_status === 'verified' ? 1 : 0.55;
    const ageDays = Math.max(0, (Date.now() - Number(row.updated_at || Date.now())) / 86400000);
    const recencyWeight = Math.max(0.2, Math.exp(-ageDays / 180));
    const usage = this.db.prepare('SELECT AVG(useful) AS score FROM memory_usage_feedback WHERE memory_id=?').get(row.id).score;
    const usefulnessWeight = usage == null ? 0.5 : Number(usage);
    return (Math.min(1, Number(matchCount || 0) / Math.max(1, tokenCount)) * 0.3)
      + (scopeWeight * 0.2) + (typeWeight * 0.12) + (Number(row.importance || 0.5) * 0.14)
      + (Number(row.confidence || 0.5) * 0.1) + (verificationWeight * 0.08)
      + (recencyWeight * 0.03) + (usefulnessWeight * 0.03);
  }

  retrieve(query, options = {}) {
    const maxItems = Math.max(1, Math.min(12, Number(options.maxItems || options.limit || 6)));
    const maxChars = Math.max(400, Math.min(6400, Number(options.maxContextTokens || 800) * 4));
    const seen = new Set(); let used = 0;
    return this.search(query, { ...options, limit: Math.max(maxItems * 2, 8) }).filter((row) => {
      const fingerprint = String(row.content || '').trim().toLowerCase().replace(/\s+/g, ' ');
      if (!fingerprint || seen.has(fingerprint) || used >= maxChars) return false;
      if (used + fingerprint.length > maxChars) return false;
      seen.add(fingerprint); used += fingerprint.length; return true;
    }).slice(0, maxItems).map((row) => ({ id: row.id, type: row.memory_type, content: row.content, confidence: row.confidence, importance: row.importance, verificationStatus: row.verification_status }));
  }

  recordRetrieval(event, details = {}) {
    this.db.prepare(`INSERT INTO retrieval_metrics(id,agent_id,event,query_hash,result_count,cache_hit,latency_ms,token_estimate,useful,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)`).run(id('retrieval'), this.agentId, event, details.queryHash || null, Number(details.resultCount || 0), details.cacheHit ? 1 : 0, Number(details.latencyMs || 0), Number(details.tokenEstimate || 0), details.useful == null ? null : (details.useful ? 1 : 0), now());
  }

  recordMemoryUsefulness(input = {}) {
    const memoryId = String(input.memoryId || input.memory_id || '');
    if (!memoryId) throw new Error('A memoryId is required.');
    const result = this.db.prepare('INSERT INTO memory_usage_feedback(id,memory_id,task_id,query_hash,useful,note,created_at) VALUES(?,?,?,?,?,?,?)').run(
      id('memory-use'), memoryId, input.taskId || input.task_id || null, input.queryHash || input.query_hash || null, input.useful ? 1 : 0, this.secure(input.note || ''), now()
    );
    return this.revealFields(this.db.prepare('SELECT * FROM memory_usage_feedback WHERE rowid=?').get(result.lastInsertRowid), ['note']);
  }

  addTask(input = {}) {
    const timestamp = now(); const taskId = String(input.id || id('task'));
    const prompt = input.referenceOnly ? `[dashboard-task:${taskId}]` : String(input.prompt || '');
    this.db.prepare(`INSERT INTO tasks(id,project_id,prompt,status,result,artifact_json,outcome,rating,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)`).run(taskId, input.projectId || null, this.secure(prompt), input.status || 'running', null, null, null, null, input.createdAt || timestamp, timestamp);
    this.audit('task_created', 'task', taskId, {});
    return taskId;
  }

  completeTask(taskId, input = {}) {
    const timestamp = now();
    const result = input.referenceOnly ? `[dashboard-task:${taskId}:result]` : (input.result || null);
    const artifact = input.referenceOnly ? { dashboardTaskId: taskId } : input.artifact;
    this.db.prepare(`UPDATE tasks SET status=?, result=?, artifact_json=?, outcome=?, rating=?, updated_at=?, finished_at=?, last_verified_at=? WHERE id=?`).run(input.status || 'completed', this.secure(result), this.secure(asJson(artifact, null)), this.secure(input.outcome || null), input.rating == null ? null : clamp(input.rating, 1, 5, null), timestamp, input.finishedAt || timestamp, input.lastVerifiedAt || null, taskId);
    this.audit('task_completed', 'task', taskId, { status: input.status || 'completed' });
    return this.revealFields(this.db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId) || null, ['prompt', 'result', 'artifact_json', 'outcome']);
  }

  addFeedback(input = {}) {
    const timestamp = now(); const feedbackId = String(input.id || id('feedback'));
    const rating = input.rating == null ? null : Math.round(clamp(input.rating, 1, 5, 3));
    const taskId = input.taskId || null;
    if (taskId && !this.db.prepare('SELECT 1 FROM tasks WHERE id=?').get(taskId)) {
      const linkedStatus = input.taskStatus === 'completed' ? 'completed' : 'external';
      this.db.prepare(`INSERT INTO tasks(id,prompt,status,created_at,updated_at,finished_at) VALUES(?,?,?,?,?,?)`).run(taskId, this.secure(String(input.taskPrompt || 'Task linked from feedback')), linkedStatus, timestamp, timestamp, linkedStatus === 'completed' ? timestamp : null);
    }
    if (taskId && input.taskStatus === 'completed') {
      this.db.prepare(`UPDATE tasks SET status='completed', finished_at=COALESCE(finished_at, ?), updated_at=? WHERE id=?`).run(timestamp, timestamp, taskId);
    }
    this.db.prepare(`INSERT INTO feedback(id,task_id,memory_id,reviewer_type,reviewer_id,rating,sentiment,comment,mistakes_json,corrections_json,lesson,created_at,updated_at,last_verified_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(feedbackId, taskId, input.memoryId || null, String(input.reviewerType || 'user'), this.secure(input.reviewerId || null), rating, this.secure(input.sentiment || null), this.secure(input.comment || null), this.secure(asJson(input.mistakes, '[]')), this.secure(asJson(input.corrections, '[]')), this.secure(input.lesson || null), input.createdAt || timestamp, timestamp, input.lastVerifiedAt || null);
    const linkedTask = taskId ? this.db.prepare('SELECT status, outcome FROM tasks WHERE id=?').get(taskId) : null;
    const evidenceVerified = Boolean(linkedTask && (linkedTask.status === 'completed' || linkedTask.outcome === 'approved_after_revision') && rating >= 4);
    if (rating != null && taskId) this.db.prepare('UPDATE tasks SET rating=?, updated_at=? WHERE id=?').run(rating, timestamp, taskId);
    if (input.lesson) {
      const experience = this.addExperience({ experienceType: 'lesson', title: 'Feedback lesson', content: input.lesson, sourceTaskId: taskId, sourceFeedbackId: feedbackId, confidence: rating ? rating / 5 : 0.5, importance: 0.75, lifecycleState: evidenceVerified ? 'active' : 'candidate', validationMethod: evidenceVerified ? 'verified_task_evidence' : undefined });
      const currentTask = this.db.prepare('SELECT id,project_id,rating FROM tasks WHERE id=?').get(taskId);
      const baselineId = input.baselineTaskId || input.baseline_task_id || null;
      const baseline = baselineId
        ? this.db.prepare("SELECT id,rating FROM tasks WHERE id=? AND status='completed'").get(baselineId)
        : (currentTask?.project_id ? this.db.prepare("SELECT id,rating FROM tasks WHERE project_id=? AND id<>? AND status='completed' AND finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1").get(currentTask.project_id, taskId) : null);
      const beforeErrors = baseline ? Number(this.db.prepare('SELECT COUNT(*) AS n FROM feedback WHERE task_id=? AND rating IS NOT NULL AND rating<=2').get(baseline.id).n || 0) : null;
      const afterErrors = Array.isArray(input.mistakes) ? input.mistakes.length : null;
      this.recordLearningEvaluation({
        id: `learning_${feedbackId}`, lessonId: experience.id, baselineTaskId: baseline?.id || null, followupTaskId: taskId,
        beforeRating: baseline?.rating ?? null, afterRating: rating, beforeErrorCount: beforeErrors, afterErrorCount: afterErrors,
        evidence: input.comment || input.lesson || 'Feedback created a candidate lesson.'
      });
    }
    if (taskId && rating != null) this.applyTaskRating(taskId, rating);
    this.audit('feedback_recorded', 'feedback', feedbackId, { rating });
    this.recalculatePerformance();
    return this.revealFields(this.db.prepare('SELECT * FROM feedback WHERE id = ?').get(feedbackId), ['reviewer_id', 'sentiment', 'comment', 'mistakes_json', 'corrections_json', 'lesson']);
  }

  addExperience(input = {}) {
    const timestamp = now(); const experienceId = String(input.id || id('exp'));
    const sourceTaskId = input.sourceTaskId || null;
    if (sourceTaskId && !this.db.prepare('SELECT 1 FROM tasks WHERE id=?').get(sourceTaskId)) {
      this.db.prepare(`INSERT INTO tasks(id,prompt,status,created_at,updated_at) VALUES(?,?,?,?,?)`).run(sourceTaskId, this.secure('Task linked from experience'), 'external', timestamp, timestamp);
    }
    const requestedState = String(input.lifecycleState || 'candidate');
    const explicitlyValidated = input.validationMethod === 'user_instruction' || input.validationMethod === 'verified_task_evidence' || input.verified === true;
    const lifecycleState = requestedState === 'active' && !explicitlyValidated ? 'candidate' : requestedState;
    this.db.prepare(`INSERT INTO experiences(id,experience_type,title,content,method_json,source_task_id,source_feedback_id,confidence,importance,lifecycle_state,created_at,updated_at,last_verified_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(experienceId, String(input.experienceType || 'lesson'), this.secure(String(input.title || 'Experience')), this.secure(String(input.content || '')), this.secure(asJson(input.method, '{}')), sourceTaskId, input.sourceFeedbackId || null, clamp(input.confidence, 0, 1, 0.5), clamp(input.importance, 0, 1, 0.5), lifecycleState, input.createdAt || timestamp, timestamp, explicitlyValidated ? (input.lastVerifiedAt || timestamp) : null);
    this.addMemory({ id: `memory_${experienceId}`, memoryType: 'experience', content: String(input.content || ''), sourceType: 'experience', sourceId: experienceId, confidence: clamp(input.confidence, 0, 1, 0.5), importance: clamp(input.importance, 0, 1, 0.5), lifecycleState, verificationStatus: explicitlyValidated ? 'verified' : 'unverified', explicitUserInstruction: input.validationMethod === 'user_instruction', validationMethod: input.validationMethod });
    return this.revealFields(this.db.prepare('SELECT * FROM experiences WHERE id = ?').get(experienceId), ['title', 'content', 'method_json']);
  }

  updateMemory(memoryId, patch = {}) {
    const current = this.getMemory(memoryId); if (!current) return null; const timestamp = now();
    // Patches use camelCase; stored rows use snake_case. Map them so a patch actually wins over the stored value.
    const mapped = { ...patch };
    for (const [camel, snake] of [['lifecycleState', 'lifecycle_state'], ['verificationStatus', 'verification_status'], ['lastVerifiedAt', 'last_verified_at']]) if (patch[camel] !== undefined) mapped[snake] = patch[camel];
    const next = { ...current, ...mapped, updated_at: timestamp };
    const requestedState = next.lifecycle_state || next.lifecycleState || 'candidate';
    const validated = next.verification_status === 'verified' || next.verificationStatus === 'verified' || next.validationMethod === 'user_instruction' || next.validationMethod === 'verified_task_evidence';
    const lifecycleState = requestedState === 'active' && !validated ? 'candidate' : requestedState;
    const commit = this.db.transaction(() => {
      this.db.prepare(`UPDATE memory_items SET memory_type=?,content=?,content_markdown=?,metadata_json=?,source_type=?,source_id=?,source=?,confidence=?,verification_status=?,importance=?,lifecycle_state=?,visibility=?,allowed_agents_json=?,allowed_projects_json=?,share_mode=?,scope=?,project_id=?,chat_id=?,task_id=?,updated_at=?,last_verified_at=?,expires_at=? WHERE id=?`).run(normalizeMemoryType(next.memory_type || next.memoryType || 'note'), this.secure(String(next.content || '')), this.secure(next.content_markdown || next.contentMarkdown || null), this.secure(asJson(next.metadata || (next.metadata_json ? JSON.parse(this.reveal(next.metadata_json)) : {}), '{}')), next.source_type || next.sourceType, next.source_id || next.sourceId || null, next.source || null, clamp(next.confidence, 0, 1, 0.5), next.verification_status || next.verificationStatus || 'unverified', clamp(next.importance, 0, 1, 0.5), lifecycleState, next.visibility || 'private', asJson(next.allowedAgents || (next.allowed_agents_json ? JSON.parse(next.allowed_agents_json) : []), '[]'), asJson(next.allowedProjects || (next.allowed_projects_json ? JSON.parse(next.allowed_projects_json) : []), '[]'), next.shareMode || next.share_mode || next.visibility || 'private', next.scope || (next.project_id || next.projectId ? 'project' : 'global_agent'), next.project_id || next.projectId || null, next.chat_id || next.chatId || null, next.task_id || next.taskId || null, timestamp, next.last_verified_at || next.lastVerifiedAt || null, next.expires_at || next.expiresAt || null, memoryId);
      this.db.prepare('DELETE FROM memory_fts WHERE id = ?').run(memoryId);
      this.indexMemory(memoryId, String(next.content || ''), String(next.content_markdown || next.contentMarkdown || ''));
      this.db.prepare('INSERT INTO memory_fts(id,kind,content) VALUES(?,?,?)').run(memoryId, 'memory', this.secure(String(next.content || '')));
      this.db.prepare('UPDATE memory_items SET content_fingerprint=? WHERE id=?').run(this.memoryFingerprint(next.memory_type, next.content), memoryId);
      this.audit('memory_updated', 'memory', memoryId, { lifecycleState: next.lifecycle_state || next.lifecycleState });
      this.bumpMemoryRevision();
    });
    commit();
    return this.getMemory(memoryId);
  }

  promoteMemory(memoryId, validation = {}) {
    const method = validation.method || validation.validationMethod;
    const allowed = method === 'user_instruction' || method === 'verified_task_evidence' || validation.verified === true;
    if (!allowed) throw new Error('A memory requires explicit user instruction or verified task evidence before promotion.');
    return this.updateMemory(memoryId, { lifecycleState: 'active', verificationStatus: 'verified', lastVerifiedAt: now(), validationMethod: method });
  }

  deleteMemory(memoryId, hard = false) {
    const commit = this.db.transaction(() => {
      if (hard) { this.db.prepare('DELETE FROM memory_fts WHERE id=?').run(memoryId); this.db.prepare('DELETE FROM memory_search_terms WHERE memory_id=?').run(memoryId); this.db.prepare('DELETE FROM memory_items WHERE id=?').run(memoryId); }
      else { this.db.prepare(`UPDATE memory_items SET lifecycle_state='archived', deleted_at=?, updated_at=? WHERE id=?`).run(now(), now(), memoryId); this.db.prepare('DELETE FROM memory_search_terms WHERE memory_id=?').run(memoryId); }
      this.audit(hard ? 'memory_deleted' : 'memory_archived', 'memory', memoryId, {});
      this.bumpMemoryRevision();
    });
    commit(); return true;
  }

  addRelationship(input = {}) {
    const timestamp = now(); const relationshipId = String(input.id || id('rel'));
    this.db.prepare(`INSERT INTO agent_relationships(id,other_agent_id,relationship_level,trust_score,collaboration_count,shared_projects_json,verified_performance_json,notes,permissions_json,created_at,updated_at,last_verified_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(other_agent_id) DO UPDATE SET relationship_level=excluded.relationship_level,trust_score=excluded.trust_score,collaboration_count=excluded.collaboration_count,shared_projects_json=excluded.shared_projects_json,verified_performance_json=excluded.verified_performance_json,notes=excluded.notes,permissions_json=excluded.permissions_json,updated_at=excluded.updated_at,last_verified_at=excluded.last_verified_at`).run(relationshipId, String(input.otherAgentId || ''), input.relationshipLevel || 'unknown', clamp(input.trustScore, 0, 1, 0.5), Number(input.collaborationCount || 0), this.secure(asJson(input.sharedProjects, '[]')), this.secure(asJson(input.verifiedPerformance, '{}')), this.secure(input.notes || ''), this.secure(asJson(input.permissions, '{"read":false,"write":false}')), input.createdAt || timestamp, timestamp, input.lastVerifiedAt || null);
    return this.revealFields(this.db.prepare('SELECT * FROM agent_relationships WHERE other_agent_id=?').get(String(input.otherAgentId || '')), ['shared_projects_json', 'verified_performance_json', 'notes', 'permissions_json']);
  }

  recordLearningEvaluation(input = {}) {
    const evaluationId = String(input.id || id('learning'));
    const lessonId = String(input.lessonId || input.lesson_id || '');
    if (!lessonId) throw new Error('A lessonId is required for a learning evaluation.');
    const beforeRating = input.beforeRating == null ? null : clamp(input.beforeRating, 1, 5, null);
    const afterRating = input.afterRating == null ? null : clamp(input.afterRating, 1, 5, null);
    const beforeErrors = input.beforeErrorCount == null ? null : Math.max(0, Number(input.beforeErrorCount) || 0);
    const afterErrors = input.afterErrorCount == null ? null : Math.max(0, Number(input.afterErrorCount) || 0);
    const comparable = (beforeRating != null && afterRating != null) || (beforeErrors != null && afterErrors != null);
    const improved = input.improved == null
      ? (comparable ? (((beforeRating != null && afterRating != null && afterRating > beforeRating) || (beforeErrors != null && afterErrors != null && afterErrors < beforeErrors)) ? 1 : 0) : null)
      : (input.improved == null ? null : (input.improved ? 1 : 0));
    const row = {
      id: evaluationId, lesson_id: lessonId, baseline_task_id: input.baselineTaskId || input.baseline_task_id || null,
      followup_task_id: input.followupTaskId || input.followup_task_id || null, before_rating: beforeRating, after_rating: afterRating,
      before_error_count: beforeErrors, after_error_count: afterErrors, token_change: input.tokenChange == null ? null : Number(input.tokenChange),
      latency_change: input.latencyChange == null ? null : Number(input.latencyChange), improved, evidence: this.secure(input.evidence || ''), created_at: now()
    };
    this.db.prepare(`INSERT INTO learning_evaluations(id,lesson_id,baseline_task_id,followup_task_id,before_rating,after_rating,before_error_count,after_error_count,token_change,latency_change,improved,evidence,created_at) VALUES(@id,@lesson_id,@baseline_task_id,@followup_task_id,@before_rating,@after_rating,@before_error_count,@after_error_count,@token_change,@latency_change,@improved,@evidence,@created_at)`).run(row);
    this.audit('learning_evaluation_recorded', 'learning_evaluation', evaluationId, { lessonId, improved: Boolean(improved) });
    return this.revealFields(this.db.prepare('SELECT * FROM learning_evaluations WHERE id=?').get(evaluationId), ['evidence']);
  }

  learningStats() {
    const row = this.db.prepare('SELECT COUNT(*) AS total, COUNT(improved) AS evaluated, SUM(CASE WHEN improved=1 THEN 1 ELSE 0 END) AS improved, AVG(before_rating) AS beforeRating, AVG(after_rating) AS afterRating FROM learning_evaluations').get();
    return { total: Number(row.total || 0), evaluated: Number(row.evaluated || 0), improved: Number(row.improved || 0), improvementRate: row.evaluated ? Number(row.improved || 0) / Number(row.evaluated) : 0, averageBeforeRating: row.beforeRating == null ? null : Number(row.beforeRating), averageAfterRating: row.afterRating == null ? null : Number(row.afterRating) };
  }

  recalculatePerformance() {
    const row = this.db.prepare(`SELECT COUNT(*) AS count, AVG(rating) AS avg, SUM(CASE WHEN rating >= 4 THEN 1 ELSE 0 END) AS positive, SUM(CASE WHEN rating <= 2 THEN 1 ELSE 0 END) AS negative FROM feedback WHERE rating IS NOT NULL`).get();
    const timestamp = now();
    this.db.prepare(`INSERT INTO performance_metrics(id,metric,value,sample_count,source_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value,sample_count=excluded.sample_count,source_json=excluded.source_json,updated_at=excluded.updated_at`).run('performance_overall_rating', 'overall_rating', Number(row.avg || 0), Number(row.count || 0), JSON.stringify({ positive: row.positive || 0, negative: row.negative || 0 }), timestamp, timestamp);
  }

  audit(action, subjectType, subjectId, details) { this.db.prepare('INSERT INTO audit_log(id,action,subject_type,subject_id,details_json,created_at) VALUES(?,?,?,?,?,?)').run(id('audit'), action, subjectType, subjectId, asJson(details, '{}'), now()); }
  stats() {
    const retrieval = this.db.prepare(`SELECT count(*) AS total, SUM(CASE WHEN event='cache_hit' THEN 1 ELSE 0 END) AS cacheHits, SUM(CASE WHEN event='search' THEN 1 ELSE 0 END) AS searches, SUM(CASE WHEN event='skip' THEN 1 ELSE 0 END) AS skips, AVG(latency_ms) AS averageLatencyMs, SUM(token_estimate) AS estimatedTokens FROM retrieval_metrics`).get();
    return { memories: this.db.prepare("SELECT count(*) n FROM memory_items WHERE deleted_at IS NULL").get().n, tasks: this.db.prepare('SELECT count(*) n FROM tasks').get().n, feedback: this.db.prepare('SELECT count(*) n FROM feedback').get().n, experiences: this.db.prepare('SELECT count(*) n FROM experiences').get().n, relationships: this.db.prepare('SELECT count(*) n FROM agent_relationships').get().n, retrievals: Number(retrieval.total || 0), retrievalMetrics: { total: Number(retrieval.total || 0), cacheHits: Number(retrieval.cacheHits || 0), searches: Number(retrieval.searches || 0), skips: Number(retrieval.skips || 0), averageLatencyMs: Number(retrieval.averageLatencyMs || 0), estimatedTokens: Number(retrieval.estimatedTokens || 0) }, learning: this.learningStats(), filePath: this.filePath };
  }
  close() { this.db.close(); }
}

class UamManager {
  constructor(root, options = {}) { this.root = root; this.options = options; this.dashboardKey = ensureDashboardKey(path.dirname(root), options.displayKey); this.retrievalCache = new Map(); fs.mkdirSync(root, { recursive: true }); }
  fileFor(agentId) { return path.join(this.root, `${safeSlug(agentId)}.uam`); }
  open(agentId, options = {}) { return new UamStore(this.fileFor(agentId), { ...options, fieldKey: this.dashboardKey.key, keyId: this.dashboardKey.keyId, agentId: safeSlug(agentId) }); }
  ensureAgent(agentId, agentName, options = {}) { const store = this.open(agentId, { ...options, agentName }); const stats = store.stats(); store.close(); return stats; }
  getProfile(agentId) { return this.withAgent(agentId, (store) => store.getProfile(), { invalidate: false }); }
  cacheRevision(agentId) {
    try {
      const db = new Database(this.fileFor(agentId), { readonly: true, fileMustExist: true });
      const row = db.prepare("SELECT value FROM uam_manifest WHERE key='memoryRevision'").get();
      db.close();
      return row ? String(row.value) : '0';
    } catch (_) { return 'missing'; }
  }
  retrieve(agentId, query, options = {}) {
    const safeAgent = safeSlug(agentId); const normalized = String(query || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const intent = classifyTaskIntent(query, options);
    if (!intent.shouldRetrieve && options.force !== true) {
      this.withAgent(safeAgent, (store) => store.recordRetrieval('skip', { queryHash: crypto.createHash('sha256').update(`${safeAgent}|${normalized}`).digest('hex').slice(0, 16) }), { invalidate: false });
      return [];
    }
    const project = String(options.projectId || ''); const revision = this.cacheRevision(safeAgent); const key = `${safeAgent}|${project}|${revision}|${normalized}|${intent.intent}|${intent.topic || ''}|${Number(options.maxItems || options.limit || 6)}|${Number(options.maxContextTokens || 800)}`;
    const decision = classifyRetrieval(query, options);
    const hash = crypto.createHash('sha256').update(key).digest('hex').slice(0, 16);
    if (decision === 'skip') {
      this.withAgent(safeAgent, (store) => store.recordRetrieval('skip', { queryHash: hash }), { invalidate: false });
      return [];
    }
    const cached = this.retrievalCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      this.withAgent(safeAgent, (store) => store.recordRetrieval('cache_hit', { queryHash: hash, cacheHit: true, resultCount: cached.value.length, tokenEstimate: Math.ceil(cached.value.reduce((n, item) => n + String(item.content || '').length, 0) / 4) }), { invalidate: false });
      return cached.value;
    }
    if (decision === 'cache') return [];
    const started = Date.now(); const store = this.open(safeAgent); const result = store.retrieve(query, { ...options, requesterAgentId: safeAgent, memoryScopes: options.memoryScopes || intent.memoryScopes, memoryTypes: options.memoryTypes || intent.memoryTypes });
    store.recordRetrieval('search', { queryHash: hash, resultCount: result.length, latencyMs: Date.now() - started, tokenEstimate: Math.ceil(result.reduce((n, item) => n + String(item.content || '').length, 0) / 4) }); store.close();
    this.retrievalCache.set(key, { value: result, expiresAt: Date.now() + 10 * 60 * 1000 });
    return result;
  }
  invalidate(agentId) { const safeAgent = safeSlug(agentId); for (const key of this.retrievalCache.keys()) if (key.startsWith(`${safeAgent}|`)) this.retrievalCache.delete(key); }
  withAgent(agentId, fn, options = {}) { const store = this.open(agentId); try { return fn(store); } finally { store.close(); if (options.invalidate !== false) this.invalidate(agentId); } }
  list() { return fs.readdirSync(this.root).filter((name) => name.endsWith('.uam')).map((name) => ({ agentId: name.slice(0, -4), file: path.join(this.root, name) })); }
}

module.exports = { UamManager, UamStore, ensureSchema, migrateLegacyJson, classifyTaskIntent, UAM_VERSION };
