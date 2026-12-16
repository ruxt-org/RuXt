// RuXt v2 agent shell. Everything comes from workflow.rwxb (via /api/v2/agent/<slug>/workflow):
// skills board, tiles, input forms, flows. Buttons and typed requests use the same skill path.
(async () => {
  const $ = (s) => document.querySelector(s);
  const h = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const size = (b) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
  const toast = (t) => { const n = $('#toast'); n.textContent = t; n.classList.add('on'); clearTimeout(n._t); n._t = setTimeout(() => n.classList.remove('on'), 2600); };

  const manifest = await (await fetch('../manifest.json', { cache: 'no-store' })).json();
  const slug = manifest.slug;
  const API = `/api/v2/agent/${encodeURIComponent(slug)}`;
  const api = async (p, opts = {}) => {
    const r = await fetch(API + p, { cache: 'no-store', headers: opts.body ? { 'Content-Type': 'application/json' } : {}, ...opts, body: opts.body ? JSON.stringify(opts.body) : undefined });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(data.error || data.reason || `${r.status}`);
    return data;
  };
  const W = await api('/workflow');
  const SK = new Map(W.skills.map((s) => [s.id, s]));
  const FLOWS = new Map(W.flows.map((f) => [f.id, f]));
  $('#agentName').textContent = manifest.agent?.name || manifest.name || slug;
  $('#agentRole').textContent = manifest.agent?.role || manifest.role || '';
  $('#mark').textContent = (manifest.agent?.name || slug).trim()[0].toUpperCase();
  document.title = `${$('#agentName').textContent} · RuXt`;

  let chats = [], chat = null, open = null; // open = { skillId, values, files:[], error }
  const pending = []; // files attached in the composer before a skill is picked

  const stageOf = (c) => (c?.flowId ? FLOWS.get(c.flowId)?.stages.find((s) => s.id === c.stageId) : null);
  const allowedHere = (c) => { const st = stageOf(c); return st?.skills?.length ? new Set(st.skills) : null; };

  async function refresh(keepId) {
    chats = (await api('/chats')).chats;
    const id = keepId || chat?.id;
    chat = chats.find((c) => c.id === id) || null;
    drawChats(); drawChat();
  }
  async function newChat(opts = {}, keepOpen = false) {
    const c = await api('/chats', { method: 'POST', body: opts });
    if (!keepOpen) open = null;
    await refresh(c.id); return c;
  }

  // ---------- My chats (linked chats sit under their parent) ----------
  function drawChats() {
    const nav = $('#chatList'); nav.replaceChildren();
    const roots = chats.filter((c) => !c.parentChatId || !chats.some((p) => p.id === c.parentChatId));
    const add = (c, linked) => {
      const st = stageOf(c);
      const b = h('button', `entry${linked ? ' linked' : ''}`, `${esc(c.title)}<small>${st ? `${esc(FLOWS.get(c.flowId).label)} · ${esc(st.label)}` : `${c.results.length} result${c.results.length === 1 ? '' : 's'}`}</small>`);
      b.setAttribute('aria-current', String(chat?.id === c.id));
      b.onclick = () => { chat = c; open = null; drawChats(); drawChat(); };
      nav.append(b);
      chats.filter((x) => x.parentChatId === c.id).forEach((x) => add(x, true));
    };
    roots.forEach((c) => add(c, false));
    if (!chats.length) nav.append(h('div', 'note', 'No chats yet.'));
  }

  // ---------- Chat ----------
  function drawChat() {
    const box = $('#history'); box.replaceChildren();
    $('#title').textContent = chat ? chat.title : 'New chat';
    const st = stageOf(chat);
    $('#stage').textContent = st ? `${FLOWS.get(chat.flowId).label} · ${st.label}` : '';
    const say = (html) => { const m = h('div', 'msg'); m.append(h('div', 'who', esc($('#agentName').textContent)), h('div', '', html)); box.append(m); return m; };
    if (!chat || (!chat.results.length && !open)) say(esc(W.ui.greeting || 'Pick a skill on the right, or tell me what you need.'));
    if (chat?.carried) say(`I brought over ${chat.carried.files.length} file(s)${chat.carried.summary ? ' and a summary' : ''} from the earlier chat.`);
    for (const r of chat?.results || []) {
      if (r.request) box.append(h('div', 'msg user', esc(r.request)));
      say('').append(resultCard(r));
    }
    if (open) say('').append(toolCard());
    box.scrollTop = box.scrollHeight;
    drawStatus();
  }

  function resultCard(r) {
    const s = SK.get(r.skill) || { label: r.skillLabel, icon: '✦' };
    const c = h('div', 'card');
    if (r.status === 'working') { c.append(h('div', 'card-b', `<div class="working"><i class="dot"></i> Working on ${esc(s.label)}…</div>`)); return c; }
    const ok = r.status === 'done';
    const b = h('div', 'card-b');
    b.append(h('div', 'res-top', `<span class="okc${ok ? '' : ' bad'}">${ok ? '✓' : '!'}</span><div><b>${esc(s.label)} ${ok ? 'is done' : 'didn’t work'}</b><br><small>${esc(r.summary || r.error || '')}</small></div>`));
    if (r.check) b.append(h('div', `check${ok ? '' : ' bad'}`, `${ok ? '✓' : '✗'} ${esc(r.check)}`));
    if (r.files?.length) {
      const row = h('div', '');
      r.files.forEach((fid) => { const f = chat.files.find((x) => x.id === fid); if (f) row.append(Object.assign(h('a', 'dl', `⬇ ${esc(f.name)} <small>${size(f.size)}</small>`), { href: `${API}/chats/${chat.id}/files/${fid}`, download: f.name })); });
      b.append(row);
    }
    c.append(b);
    const isLast = chat.results[chat.results.length - 1]?.id === r.id;
    if (ok && isLast) {
      const f = h('div', 'card-f');
      const allowed = allowedHere(chat);
      (r.next || []).filter((id) => !allowed || allowed.has(id)).forEach((id) => { const n = SK.get(id); const bt = h('button', 'chip', `${n.icon || '✦'} ${esc(n.label)}`); bt.onclick = () => pick(n, { files: r.files }); f.append(bt); });
      const st = stageOf(chat), flow = chat.flowId && FLOWS.get(chat.flowId);
      if (st) {
        const i = flow.stages.findIndex((x) => x.id === st.id), nextStage = flow.stages[i + 1];
        if (st.gate && !chat.approvals[st.id]) { const ap = h('button', 'chip go', '✓ Approve this stage'); ap.onclick = async () => { try { await api(`/chats/${chat.id}/approve`, { method: 'POST', body: { stageId: st.id } }); await refresh(); toast('Approved'); } catch (e) { toast(e.message); } }; f.append(ap); }
        else if (nextStage) { const go = h('button', 'chip go', `${esc(nextStage.label)} →`); go.onclick = async () => { try { await newChat({ title: `${chat.title.replace(/ · .*$/, '')} · ${nextStage.label}`, flowId: flow.id, stageId: nextStage.id, fromChat: chat.id }); } catch (e) { toast(e.message); } }; f.append(go); }
      }
      if (f.children.length) c.append(f);
    }
    return c;
  }

  // ---------- Tool card: the form is generated from the skill's inputs ----------
  function toolCard() {
    const s = SK.get(open.skillId);
    const c = h('div', 'card');
    c.append(h('div', 'card-h', `<span class="ic">${s.icon || '✦'}</span><div><b>${esc(s.label)}</b><small>${esc(s.description)}</small></div>`));
    const b = h('div', 'card-b');
    for (const f of s.inputs) b.append(field(f));
    c.append(b);
    const foot = h('div', 'card-f');
    const run = h('button', 'run', `${s.icon || '✦'} ${esc(s.label)}`);
    run.onclick = () => runOpen();
    foot.append(run);
    if (open.error) foot.append(h('span', 'err', esc(open.error)));
    foot.append(h('span', 'note', s.runner === 'script' ? 'Runs on this computer, no AI needed.' : 'Uses the AI helper selected in RuXt.'));
    c.append(foot);
    return c;
  }
  function field(f) {
    const w = h('div', 'field'); w.append(h('label', '', esc(f.label || f.id)));
    const v = open.values;
    if (f.type === 'files') {
      const list = h('div', 'filepick');
      const files = (chat?.files || []).filter((x) => !f.accept?.length || f.accept.includes(('.' + x.name.split('.').pop()).toLowerCase()));
      const chosen = v[f.id] || (v[f.id] = []);
      files.forEach((x) => {
        const i = chosen.indexOf(x.id);
        const row = h('button', `fp${i >= 0 ? ' on' : ''}`, `<span class="n">${i >= 0 ? i + 1 : ''}</span>${esc(x.name)}<small>${size(x.size)}${x.source === 'result' ? ' · result' : x.source === 'carried' ? ' · carried' : ''}</small>`);
        row.onclick = () => { const k = chosen.indexOf(x.id); if (k >= 0) chosen.splice(k, 1); else { if (f.max === 1) chosen.length = 0; chosen.push(x.id); } drawChat(); };
        list.append(row);
      });
      const add = h('button', 'chip', `＋ Add ${f.accept?.join(' / ') || 'files'}`); add.onclick = () => pickFiles(f.accept, (ids) => { chosen.push(...ids); drawChat(); });
      list.append(add);
      if (f.min) list.append(h('span', 'note', `Pick ${f.min}${f.max ? (f.max === f.min ? '' : `–${f.max}`) : '+'}, in order.`));
      w.append(list); return w;
    }
    if (['choice', 'position'].includes(f.type)) {
      const opts = f.type === 'position' ? ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'] : f.options;
      const seg = h('div', 'seg'); if (v[f.id] == null && f.default != null) v[f.id] = f.default;
      opts.forEach((o) => { const bt = h('button', '', esc(o)); bt.setAttribute('aria-pressed', String(v[f.id] === o)); bt.onclick = () => { v[f.id] = o; drawChat(); }; seg.append(bt); });
      w.append(seg); return w;
    }
    if (f.type === 'multi') {
      const seg = h('div', 'seg'); const arr = v[f.id] || (v[f.id] = [...(f.default || [])]);
      f.options.forEach((o) => { const bt = h('button', '', esc(o)); bt.setAttribute('aria-pressed', String(arr.includes(o))); bt.onclick = () => { const k = arr.indexOf(o); k >= 0 ? arr.splice(k, 1) : arr.push(o); drawChat(); }; seg.append(bt); });
      w.append(seg); return w;
    }
    if (f.type === 'toggle') { const i = h('input'); i.type = 'checkbox'; i.checked = v[f.id] ?? !!f.default; i.onchange = () => { v[f.id] = i.checked; }; v[f.id] = i.checked; w.append(i); return w; }
    const i = h(f.type === 'textarea' ? 'textarea' : 'input');
    if (f.type !== 'textarea') i.type = f.type === 'number' ? 'number' : f.type === 'color' ? 'color' : 'text';
    if (f.placeholder) i.placeholder = f.placeholder;
    i.value = v[f.id] ?? f.default ?? '';
    if (f.type === 'number') { if (f.min != null) i.min = f.min; if (f.max != null) i.max = f.max; }
    i.oninput = () => { v[f.id] = f.type === 'number' ? Number(i.value) : i.value; };
    if (i.value !== '') v[f.id] = f.type === 'number' ? Number(i.value) : i.value;
    w.append(i); return w;
  }

  async function ensureChat(title) { if (!chat) await newChat({ title }, true); return chat; }
  function pick(s, pre = {}) {
    closeBoard();
    const allowed = allowedHere(chat);
    if (allowed && !allowed.has(s.id)) { toast(`${s.label} isn’t part of this stage`); return; }
    open = { skillId: s.id, values: {}, error: '' };
    const fileInput = s.inputs.find((f) => f.type === 'files');
    const preset = [...(pre.files || []), ...pending.splice(0)];
    if (fileInput && preset.length) open.values[fileInput.id] = preset.slice(0, fileInput.max || preset.length);
    Object.assign(open.values, pre.values || {});
    drawAttach();
    ensureChat(s.label).then(() => drawChat());
  }
  async function runOpen(request) {
    const s = SK.get(open.skillId);
    try {
      const out = await api('/run', { method: 'POST', body: { chatId: chat.id, skillId: s.id, inputs: open.values, request: request || '' } });
      open = null; await refresh();
      if (out.result?.status === 'working') poll();
      return true;
    } catch (e) { open.error = e.message; drawChat(); return false; }
  }
  let pollTimer = null;
  function poll() { clearTimeout(pollTimer); pollTimer = setTimeout(async () => { await refresh(); if (chat?.results.some((r) => r.status === 'working')) poll(); }, 1500); }

  function pickFiles(accept, done) {
    const inp = $('#fileIn'); inp.accept = (accept || []).join(','); inp.value = '';
    inp.onchange = async () => {
      await ensureChat('New chat');
      const ids = [];
      for (const f of inp.files) {
        const b64 = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.readAsDataURL(f); });
        try { ids.push((await api(`/chats/${chat.id}/files`, { method: 'POST', body: { name: f.name, base64: b64 } })).file.id); } catch (e) { toast(e.message); }
      }
      await refresh(); done(ids);
    };
    inp.click();
  }

  // ---------- Typing: route to the same skill as the buttons ----------
  async function send() {
    const text = $('#msg').value.trim(); if (!text) return;
    $('#msg').value = '';
    const r = await api('/route', { method: 'POST', body: { text, chatId: chat?.id } });
    if (!r.skillId) {
      const m = h('div', 'msg'); m.append(h('div', 'who', esc($('#agentName').textContent)), h('div', '', esc(r.reply)));
      $('#history').append(h('div', 'msg user', esc(text)), m); return;
    }
    const s = SK.get(r.skillId);
    const last = [...(chat?.results || [])].reverse().find((x) => x.status === 'done');
    pick(s, { files: last?.files || [], values: r.values });
    await ensureChat(s.label);
    if (!(await runOpen(text))) toast(`I picked ${s.label}. Fill in what’s missing, then run it.`);
  }
  $('#send').onclick = send; $('#msg').addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
  $('#clip').onclick = () => pickFiles([], (ids) => { pending.push(...ids); drawAttach(); });
  function drawAttach() { const a = $('#attach'); a.replaceChildren(...pending.map((id) => h('span', 'chip', esc(chat?.files.find((f) => f.id === id)?.name || 'file')))); }

  // ---------- What can I do: tiles, search, board ----------
  const featured = (W.ui.featured.length ? W.ui.featured : W.skills.map((s) => s.id)).slice(0, 12).map((id) => SK.get(id));
  $('#count').textContent = `${W.skills.length} skills`;
  $('#seeAll').textContent = `✨ See all ${W.skills.length} skills →`;
  $('#tiles').replaceChildren(...featured.map((s) => { const b = h('button', 'tile', `${s.icon || '✦'}<span class="tip">${esc(s.label)}</span>`); b.setAttribute('aria-label', s.label); b.onclick = () => pick(s); return b; }));
  const match = (s, q) => !q || `${s.label} ${s.description} ${s.keywords.join(' ')}`.toLowerCase().includes(q);
  $('#q').oninput = (e) => {
    const q = e.target.value.trim().toLowerCase(), d = $('#drop'); if (!q) { d.hidden = true; return; }
    const hits = W.skills.filter((s) => match(s, q)).slice(0, 5);
    d.replaceChildren(...(hits.length ? hits.map((s) => { const b = h('button', '', `${s.icon || '✦'} ${esc(s.label)}`); b.onclick = () => { d.hidden = true; e.target.value = ''; pick(s); }; return b; }) : [h('div', 'note', 'No skill found — just tell me in the chat.')]));
    d.hidden = false;
  };
  let group = 'all';
  function drawBoard() {
    const q = $('#boardQ').value.trim().toLowerCase(), body = $('#boardBody'); body.replaceChildren();
    $('#chips').replaceChildren(...[{ id: 'all', label: 'All' }, ...W.groups].map((g) => { const b = h('button', 'chip', esc(g.label)); b.setAttribute('aria-pressed', String(group === g.id)); b.onclick = () => { group = g.id; drawBoard(); }; return b; }));
    let n = 0;
    for (const g of W.groups) {
      if (group !== 'all' && group !== g.id) continue;
      const items = g.skills.map((id) => SK.get(id)).filter((s) => match(s, q)); if (!items.length) continue; n += items.length;
      const grid = h('div', 'cards');
      items.forEach((s) => { const b = h('button', 'scard', `<span class="ic">${s.icon || '✦'}</span><b>${esc(s.label)}</b><small>${esc(s.description)}</small><span class="tag">${s.runner === 'script' ? 'No AI needed' : 'AI helper'}</span>`); b.onclick = () => pick(s); grid.append(b); });
      body.append(h('h3', 'gtitle', esc(g.label)), grid);
    }
    if (W.flows.length && group === 'all' && !q) {
      const grid = h('div', 'cards');
      W.flows.forEach((f) => { const b = h('button', 'scard', `<span class="ic">🧭</span><b>${esc(f.label)}</b><small>${f.stages.map((s) => esc(s.label)).join(' → ')}</small><span class="tag">${f.stages.length} stages</span>`); b.onclick = async () => { closeBoard(); await newChat({ title: `${f.label} · ${f.stages[0].label}`, flowId: f.id }); }; grid.append(b); });
      body.append(h('h3', 'gtitle', 'Guided flows'), grid);
    }
    $('#boardCount').textContent = `${n} of ${W.skills.length}`;
  }
  const openBoard = () => { $('#boardQ').value = ''; group = 'all'; drawBoard(); $('#board').classList.add('open'); $('#scrim').classList.add('open'); };
  const closeBoard = () => { $('#board').classList.remove('open'); $('#scrim').classList.remove('open'); };
  document.querySelectorAll('[data-open]').forEach((b) => (b.onclick = openBoard));
  $('#closeBoard').onclick = closeBoard; $('#scrim').onclick = closeBoard; $('#boardQ').oninput = drawBoard;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeBoard(); });
  $('#newChat').onclick = () => newChat({ title: 'New chat' });

  // ---------- Memory + status ----------
  async function drawMemory() {
    const box = $('#memList'); box.replaceChildren();
    const { memories } = await api('/memory').catch(() => ({ memories: [] }));
    if (!memories.length) box.append(h('div', 'note', 'Nothing yet. I only keep preferences you confirm.'));
    memories.slice(0, 6).forEach((m) => { const row = h('div', 'mem', `<span>${esc(m.content)} <em>${esc(m.state)}</em></span>`); const del = h('button', '', '✕'); del.title = 'Forget this'; del.onclick = async () => { await api(`/memory/${m.id}`, { method: 'DELETE' }); drawMemory(); }; row.append(del); box.append(row); });
  }
  function drawStatus() {
    const w = chat?.results.find((r) => r.status === 'working');
    $('#status').innerHTML = w ? `<b>● Working</b> · ${esc(SK.get(w.skill)?.label || '')}` : chat?.results.length ? `<b>✓ Ready</b> · ${chat.results.length} result(s) in this chat` : '<b>Waiting for you</b> · pick a skill';
  }

  await refresh();
  drawMemory();
})().catch((e) => { document.body.insertAdjacentHTML('afterbegin', `<p style="padding:20px;color:#c2410c">This agent could not start: ${String(e.message).replace(/</g, '&lt;')}</p>`); console.error(e); });
