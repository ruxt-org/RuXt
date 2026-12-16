'use strict';
// Shared chat projects for every v2 agent: one folder per chat with its files, results,
// flow position (flow, stage, parent chat), carried items and stage approvals.
// data/projects/<agent>/<chatId>/{chat.json, files/}
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SLUG = /^[a-z][a-z0-9_-]{0,79}$/;
const CHAT = /^c_[a-z0-9]{6,40}$/;
const FILE = /^f_[a-z0-9]{6,40}$/;
const MAX_FILE = 25 * 1024 * 1024;
const rid = (p) => `${p}_${crypto.randomBytes(8).toString('hex')}`;
const now = () => new Date().toISOString();
const safeName = (n) => String(n || 'file').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').slice(0, 120) || 'file';

class ProjectChats {
  constructor(dataDir) { this.root = path.join(dataDir, 'projects'); }
  dir(agent, chatId) {
    if (!SLUG.test(agent || '') || !CHAT.test(chatId || '')) throw Error('Unknown chat.');
    return path.join(this.root, agent, chatId);
  }
  read(agent, chatId) {
    const file = path.join(this.dir(agent, chatId), 'chat.json');
    if (!fs.existsSync(file)) throw Error('Chat not found.');
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  write(chat) {
    const d = this.dir(chat.agent, chat.id);
    fs.mkdirSync(path.join(d, 'files'), { recursive: true });
    const tmp = path.join(d, `chat.json.${process.pid}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(chat, null, 2));
    fs.renameSync(tmp, path.join(d, 'chat.json'));
    return chat;
  }
  list(agent) {
    const d = path.join(this.root, agent);
    if (!SLUG.test(agent || '') || !fs.existsSync(d)) return [];
    return fs.readdirSync(d).filter((n) => CHAT.test(n)).map((id) => { try { return this.read(agent, id); } catch (_) { return null; } })
      .filter(Boolean).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  // Start a chat. With a flow, follow its stage rules: first stage → new chat;
  // later stage → only after the earlier stage's gate is approved; new-linked carries declared items.
  create(agent, { title, flow, stageId, fromChat } = {}) {
    const chat = { id: rid('c'), agent, title: String(title || 'New chat').slice(0, 120), createdAt: now(), files: [], results: [], summary: '', approvals: {}, flowId: null, stageId: null, parentChatId: null, carried: null };
    if (flow) {
      const index = flow.stages.findIndex((s) => s.id === stageId);
      if (index < 0) throw Error(`Unknown stage ${stageId} in flow ${flow.id}.`);
      const stage = flow.stages[index];
      chat.flowId = flow.id; chat.stageId = stage.id;
      if (index > 0) {
        const prevStage = flow.stages[index - 1];
        if (!fromChat) throw Error(`Stage "${stage.label || stage.id}" starts from the "${prevStage.label || prevStage.id}" chat.`);
        const parent = this.read(agent, fromChat);
        if (parent.flowId !== flow.id || parent.stageId !== prevStage.id) throw Error('That chat is not the previous stage of this flow.');
        if (prevStage.gate === 'user-approves' && !parent.approvals[prevStage.id]) throw Error(`Approve "${prevStage.label || prevStage.id}" first.`);
        if (!parent.results.some((r) => r.status === 'done')) throw Error('The previous stage has no checked result yet.');
        if (stage.chat === 'same') return parent; // continue in the same chat
        chat.parentChatId = parent.id;
        if (stage.chat === 'new-linked') {
          const carry = new Set(stage.carry || []);
          chat.carried = { fromChat: parent.id, summary: carry.has('summary') ? (parent.summary || '') : '', files: [] };
          this.write(chat);
          if (carry.has('files')) {
            const last = [...parent.results].reverse().find((r) => r.status === 'done');
            for (const fid of last?.files || []) {
              const meta = parent.files.find((f) => f.id === fid);
              if (!meta) continue;
              const copied = this.addFileFromPath(chat, path.join(this.dir(agent, parent.id), 'files', meta.stored), meta.name, 'carried');
              chat.carried.files.push(copied.id);
            }
          }
          parent.linkedChats = [...(parent.linkedChats || []), chat.id];
          this.write(parent);
        }
      }
    }
    return this.write(chat);
  }

  approve(agent, chatId, stageId) {
    const chat = this.read(agent, chatId);
    if (chat.stageId !== stageId) throw Error('This chat is not at that stage.');
    if (!chat.results.some((r) => r.status === 'done')) throw Error('Nothing checked to approve yet.');
    chat.approvals[stageId] = now();
    return this.write(chat);
  }

  addFile(chat, name, buffer, source = 'upload') {
    if (!Buffer.isBuffer(buffer) || !buffer.length) throw Error('The file is empty.');
    if (buffer.length > MAX_FILE) throw Error('Files must be 25 MB or smaller.');
    const id = rid('f'); const clean = safeName(name); const stored = `${id}${path.extname(clean).toLowerCase()}`;
    fs.mkdirSync(path.join(this.dir(chat.agent, chat.id), 'files'), { recursive: true });
    fs.writeFileSync(path.join(this.dir(chat.agent, chat.id), 'files', stored), buffer, { flag: 'wx' });
    const meta = { id, name: clean, stored, size: buffer.length, source, addedAt: now() };
    chat.files.push(meta);
    this.write(chat);
    return meta;
  }
  addFileFromPath(chat, file, name, source) { return this.addFile(chat, name || path.basename(file), fs.readFileSync(file), source); }
  filePath(agent, chatId, fileId) {
    if (!FILE.test(fileId || '')) throw Error('Unknown file.');
    const chat = this.read(agent, chatId);
    const meta = chat.files.find((f) => f.id === fileId);
    if (!meta) throw Error('File not found in this chat.');
    return { meta, full: path.join(this.dir(agent, chatId), 'files', meta.stored) };
  }
  // Files a script or AI wrote into the chat's work folder get registered as chat files.
  adoptOutputs(chat, workDir, names) {
    const out = [];
    for (const n of names || []) {
      const full = path.resolve(workDir, n);
      if (!full.startsWith(path.resolve(workDir) + path.sep) || !fs.existsSync(full) || !fs.statSync(full).isFile()) continue;
      out.push(this.addFileFromPath(chat, full, path.basename(n), 'result'));
      fs.rmSync(full, { force: true });
    }
    return out;
  }
  workDir(agent, chatId) { const d = path.join(this.dir(agent, chatId), 'work'); fs.mkdirSync(d, { recursive: true }); return d; }
  addResult(chat, result) {
    const r = { id: rid('r'), at: now(), ...result };
    chat.results.push(r);
    if (r.status === 'done' && r.summary) chat.summary = `${chat.summary ? `${chat.summary}\n` : ''}${r.skillLabel}: ${r.summary}`.slice(-3000);
    this.write(chat);
    return r;
  }
}

module.exports = { ProjectChats };
