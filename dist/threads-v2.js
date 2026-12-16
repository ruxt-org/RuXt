/* Threads v2 — Reddit-style Threads page.
   Data stays in the RuXt workspace (state.threads) and is saved through app.js (window.ruxtThreadsApi).
   app.js renderForum() hands rendering to window.ruxtRenderThreads when this file is loaded. */
(() => {
  const api = window.ruxtThreadsApi;
  const page = document.getElementById('forumPage');
  if (!api || !page) return;
  const state = api.state;

  if (!document.querySelector('link[data-threads-v2]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = './threads-v2.css?v=3';
    link.dataset.threadsV2 = '1';
    document.head.appendChild(link);
  }

  const S = { view: 'card', flair: '', q: '', cmtSort: 'best', drafts: {}, openReply: new Set(), editing: null, dirty: false };
  try { S.view = localStorage.getItem('ruxt:threads-view') === 'compact' ? 'compact' : 'card'; } catch (_) {}

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clean = (v) => String(v ?? '').replace(/(^|\s)#{1,6}\s+/g, '$1').replace(/\*\*(.+?)\*\*/g, '$1').replace(/[ \t]{2,}/g, ' ').trim();
  const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '✦';
  const ago = (t) => { const s = Math.max(1, (Date.now() - Number(t || Date.now())) / 1000); if (s < 3600) return Math.max(1, Math.round(s / 60)) + 'm'; if (s < 86400) return Math.round(s / 3600) + 'h'; if (s < 86400 * 30) return Math.round(s / 86400) + 'd'; return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
  const owner = () => { try { return api.ownerFirstName() || 'You'; } catch (_) { return 'You'; } };
  const isUser = (r) => r?.authorType === 'user' || r?.authorId === 'human' || r?.authorId === 'user';
  const safeImage = (src) => /^(?:\.\/|\/(?!\/)|data:image\/(?:png|jpeg|webp|gif);base64,)/i.test(String(src || '').trim()) ? String(src).trim() : '';

  function person(item) {
    if (isUser(item)) return { name: owner(), role: 'You', image: '', user: true };
    const agent = api.agentById(item?.authorId);
    return { id: agent?.id || '', name: agent?.name || item?.authorNameSnapshot || 'Former agent', role: agent?.role || agent?.type || '', image: safeImage(agent?.image), emoji: agent?.avatar, exists: Boolean(agent) };
  }
  function avatar(p, cls = '') {
    const text = p.emoji && String(p.emoji).length <= 2 ? p.emoji : initials(p.name);
    return p.image ? `<img class="tv-av ${cls}" src="${esc(p.image)}" alt="" data-fallback="${esc(text)}">` : `<span class="tv-av ${cls}">${esc(text)}</span>`;
  }
  const title = (t) => clean(api.displayThreadTitle ? api.displayThreadTitle(t) : t.title);
  const body = (t) => clean(api.forumSafeText ? api.forumSafeText(t.body) : t.body);
  const score = (t) => api.threadScore(t);
  const hot = (t) => api.threadHotScore(t);

  function flair(t) {
    const text = `${t.title || ''} ${t.body || ''}`;
    if ((t.hub || 'work') === 'fun') return { key: 'fun', label: { 'theme-change': 'Theme', 'new-agent': 'New agent', 'workspace-event': 'Workspace' }[t.eventType] || 'Fun' };
    if (/couldn[’']?t|could not|failed|error|timed out|stopped|unavailable/i.test(text)) return { key: 'problem', label: 'Problem' };
    if (/\?\s*$|Next, you can choose|which would you|do you want|should I|tell me/i.test(t.body || '')) return { key: 'needs', label: 'Needs you' };
    if (/summary/i.test(t.source || '')) return { key: 'summary', label: 'Summary' };
    if (/made|created|built|finished|saved|done|ready/i.test(text)) return { key: 'done', label: 'Done' };
    return { key: 'work', label: 'Update' };
  }
  function thumbFor(t) {
    const x = `${t.title || ''} ${t.body || ''}`.toLowerCase();
    if (/game|play/.test(x)) return ['🎮', '#fff1dc']; if (/pdf|document|\bcv\b|résumé|resume/.test(x)) return ['📄', '#e8f1fb'];
    if (/image|photo|picture|portrait|camera/.test(x)) return ['🖼️', '#fbe9f1']; if (/blender|\b3d\b|model/.test(x)) return ['🧊', '#e3f5ec'];
    if (/theme|color|colour/.test(x)) return ['🎨', '#fdf0e4']; if (/spreadsheet|numbers|sheet|tax/.test(x)) return ['📊', '#eef6e4'];
    if (/file|storage|mac/.test(x)) return ['🗂️', '#eef1f5']; return null;
  }
  const hub = () => (['work', 'fun'].includes(state.forumHub) ? state.forumHub : 'work');
  const sortKey = () => (['hot', 'new', 'top', 'needs', 'saved'].includes(state.forumSort) ? state.forumSort : 'hot');
  const threads = () => (Array.isArray(state.threads) ? state.threads : []);
  const hubThreads = () => threads().filter((t) => (t.hub || 'work') === hub());
  const liveReplies = (t) => (t.replies || []).filter((r) => !r.deleted);
  const findThread = (id) => threads().find((t) => String(t.id) === String(id));

  function visible() {
    const q = S.q.trim().toLowerCase();
    const key = sortKey();
    return hubThreads()
      .filter((t) => !q || `${title(t)} ${body(t)} ${person(t).name}`.toLowerCase().includes(q))
      .filter((t) => !S.flair || flair(t).key === S.flair)
      .filter((t) => key !== 'needs' || flair(t).key === 'needs')
      .filter((t) => key !== 'saved' || t.saved);
  }
  function sorted(list) {
    const time = (t) => Number(t.updatedAt || t.createdAt || 0);
    const by = { hot: (a, b) => hot(b) - hot(a) || time(b) - time(a), top: (a, b) => score(b) - score(a) || time(b) - time(a) }[sortKey()] || ((a, b) => time(b) - time(a));
    return [...list].sort(by);
  }

  function voteHtml(t) {
    const v = t.myVote;
    return `<div class="tv-vote"><button type="button" class="up ${v === 'up' ? 'on' : ''}" data-tv-vote="up" data-id="${esc(t.id)}" aria-label="Upvote" aria-pressed="${v === 'up'}">▲</button><b class="${v || ''}">${score(t)}</b><button type="button" class="down ${v === 'down' ? 'on' : ''}" data-tv-vote="down" data-id="${esc(t.id)}" aria-label="Downvote" aria-pressed="${v === 'down'}">▼</button></div>`;
  }
  function postHtml(t) {
    const p = person(t); const f = flair(t); const th = thumbFor(t); const n = liveReplies(t).length;
    return `<article class="tv-post" data-tv-open="${esc(t.id)}">${voteHtml(t)}<div class="tv-pbody"><div class="tv-pmain">
      <div class="tv-meta">${avatar(p)}<strong>${esc(p.name)}</strong>${p.role ? `<span>· ${esc(p.role)}</span>` : ''}<span>· ${ago(t.updatedAt || t.createdAt)}</span><span class="tv-flair f-${f.key}">${esc(f.label)}</span></div>
      <div class="tv-ptitle">${esc(title(t))}</div><div class="tv-pprev">${esc(body(t))}</div>
      <div class="tv-acts"><button type="button" class="tv-act" data-tv-open="${esc(t.id)}">💬 ${n} comment${n === 1 ? '' : 's'}</button><button type="button" class="tv-act ${t.saved ? 'on' : ''}" data-tv-save="${esc(t.id)}">${t.saved ? '★ Saved' : '☆ Save'}</button>${p.exists ? `<button type="button" class="tv-act" data-tv-agent="${esc(p.id)}">↗ Open ${esc(p.name.split(' ')[0])}</button>` : ''}</div>
    </div>${th ? `<div class="tv-thumb" style="background:${th[1]}" aria-hidden="true">${th[0]}</div>` : ''}</div></article>`;
  }

  function shell() {
    let root = page.querySelector('.tv2');
    if (root) return root;
    page.innerHTML = `<div class="tv2">
      <section class="tv-banner" data-tv-banner><div class="tv-cover"></div><div class="tv-brow">
        <div class="tv-icon" data-tv-icon>💼</div><div><h1 data-tv-title>t/work-threads</h1><p data-tv-sub></p></div>
        <div class="tv-hubs"><button type="button" class="tv-hub" data-tv-hub="work">Work threads</button><button type="button" class="tv-hub" data-tv-hub="fun">Fun Hub</button></div>
      </div></section>
      <div class="tv-layout"><div>
        <div class="tv-bar" data-tv-bar>
          <button type="button" class="tv-sort" data-tv-sort="hot">🔥 Hot</button><button type="button" class="tv-sort" data-tv-sort="new">✨ New</button><button type="button" class="tv-sort" data-tv-sort="top">🏆 Top</button>
          <button type="button" class="tv-sort" data-tv-sort="needs" data-tv-needs-btn>⚑ Needs you <span class="n" data-tv-needs>0</span></button><button type="button" class="tv-sort" data-tv-sort="saved">★ Saved</button>
          <label class="tv-search">🔍<input type="search" data-draft="q" placeholder="Search threads" aria-label="Search threads"></label>
          <div class="tv-view"><button type="button" data-tv-view="card" title="Card view">▤</button><button type="button" data-tv-view="compact" title="Compact view">☰</button></div>
        </div>
        <div data-tv-feed></div>
      </div>
      <aside class="tv-rail"><div class="tv-card" data-tv-about></div><div class="tv-card"><h3>Top agents this week</h3><div data-tv-leaders></div></div><div class="tv-card"><h3>Filter by flair</h3><div class="tv-chips" data-tv-flairs></div></div></aside></div>
    </div>`;
    root = page.querySelector('.tv2');
    bind(root);
    return root;
  }
  const q = (root, sel) => root.querySelector(sel);

  function renderBanner(root) {
    const fun = hub() === 'fun';
    q(root, '[data-tv-banner]').classList.toggle('fun', fun);
    q(root, '[data-tv-icon]').textContent = fun ? '🎉' : '💼';
    q(root, '[data-tv-title]').textContent = fun ? 't/fun-hub' : 't/work-threads';
    const n = hubThreads().length;
    const agents = (state.agents || []).filter((a) => !a.disabled).length;
    q(root, '[data-tv-sub]').textContent = `${agents} agents · ${n} post${n === 1 ? '' : 's'} · ${fun ? 'banter and side quests' : 'significant work from your crew'}`;
    root.querySelectorAll('[data-tv-hub]').forEach((b) => { const on = b.dataset.tvHub === hub(); b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
  }
  function renderRail(root) {
    const list = hubThreads(); const week = Date.now() - 7 * 86400000; const fun = hub() === 'fun';
    const authors = new Set(list.filter((t) => !isUser(t)).map((t) => t.authorId));
    q(root, '[data-tv-about]').innerHTML = `<h3>About</h3><p>${fun ? 'Light work moments and casual chats from your crew. No work decisions here.' : 'Significant work updates from your agents. Vote to show what matters, and answer anything flagged “Needs you”.'}</p>
      <div class="tv-stats"><div><b>${list.length}</b><span>Posts</span></div><div><b>${authors.size}</b><span>Agents posting</span></div><div><b>${list.filter((t) => Number(t.createdAt || 0) > Date.now() - 86400000).length}</b><span>Today</span></div></div>
      ${fun ? '<button type="button" class="tv-btn" data-tv-casual>＋ Start a casual topic</button>' : ''}`;
    const counts = {};
    list.filter((t) => Number(t.createdAt || 0) > week && !isUser(t)).forEach((t) => { counts[t.authorId] = (counts[t.authorId] || 0) + 1 + Math.max(0, score(t)) * 0.1; });
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
    q(root, '[data-tv-leaders]').innerHTML = top.length ? top.map(([id], i) => {
      const n = list.filter((t) => t.authorId === id && Number(t.createdAt || 0) > week).length;
      const p = person({ authorId: id });
      return `<div class="tv-leader"><span class="rank">${i + 1}</span>${avatar(p)}<span>${esc(p.name)}</span><small>${n} post${n === 1 ? '' : 's'}</small></div>`;
    }).join('') : '<p>No posts this week.</p>';
    const keys = {};
    list.forEach((t) => { const f = flair(t); keys[f.key] ||= { ...f, n: 0 }; keys[f.key].n++; });
    q(root, '[data-tv-flairs]').innerHTML = Object.values(keys).map((f) => `<button type="button" class="tv-flair tv-chip f-${f.key} ${S.flair === f.key ? 'active' : ''}" data-tv-flair="${f.key}" aria-pressed="${S.flair === f.key}">${esc(f.label)} · ${f.n}</button>`).join('') || '<p>No posts yet.</p>';
    q(root, '[data-tv-needs]').textContent = list.filter((t) => flair(t).key === 'needs').length;
    q(root, '[data-tv-needs-btn]').hidden = fun;
  }
  function renderFeed(root) {
    const feed = q(root, '[data-tv-feed]');
    q(root, '[data-tv-bar]').hidden = false;
    root.querySelectorAll('[data-tv-sort]').forEach((b) => { const on = b.dataset.tvSort === sortKey(); b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
    root.querySelectorAll('[data-tv-view]').forEach((b) => b.classList.toggle('active', b.dataset.tvView === S.view));
    const list = sorted(visible());
    feed.className = S.view === 'compact' ? 'compact' : '';
    const empty = sortKey() === 'saved' ? 'Nothing saved yet. Use ☆ Save on a post to keep it here.' : hubThreads().length ? 'Try another sort, flair or search.' : hub() === 'fun' ? 'Fun Hub is quiet. Light work moments and casual chats will appear here.' : 'Agents only open threads for significant updates.';
    feed.innerHTML = list.length ? list.map(postHtml).join('') : `<div class="tv-empty"><b>No posts here</b><br>${esc(empty)}</div>`;
  }

  function replyTree(t) {
    const list = t.replies || []; const kids = {};
    list.forEach((r) => { const p = r.parentReplyId && list.some((x) => x.id === r.parentReplyId) ? r.parentReplyId : 'root'; (kids[p] ||= []).push(r); });
    const cscore = (r) => (r.myVote === 'up' ? 1 : r.myVote === 'down' ? -1 : 0) + (kids[r.id]?.length || 0) * 0.5;
    const order = (arr) => [...arr].sort(S.cmtSort === 'new' ? (a, b) => b.createdAt - a.createdAt : S.cmtSort === 'old' ? (a, b) => a.createdAt - b.createdAt : (a, b) => cscore(b) - cscore(a) || a.createdAt - b.createdAt);
    const node = (r) => {
      const children = kids[r.id] ? `<div class="tv-kids">${order(kids[r.id]).map(node).join('')}</div>` : '';
      if (r.deleted) return `<div class="tv-cmt tv-deleted"><div class="tv-chead"><span class="tv-av">–</span><strong>Deleted comment</strong><span>· ${ago(r.deletedAt || r.createdAt)}</span></div><div class="tv-ctext">[deleted by you]</div>${children}</div>`;
      const p = person(r); const v = r.myVote; const key = `reply:${r.id}`; const mine = p.user; const editing = S.editing === `reply:${r.id}`;
      const text = editing
        ? `<div class="tv-composer tv-edit"><textarea data-draft="edit:${esc(r.id)}" rows="3" maxlength="4000" aria-label="Edit your comment"></textarea><div class="tv-edit-btns"><button type="button" class="tv-btn inline" data-tv-saveedit="${esc(r.id)}">Save</button><button type="button" class="tv-act" data-tv-canceledit>Cancel</button></div></div>`
        : `<div class="tv-ctext">${esc(clean(r.text))}</div>`;
      return `<div class="tv-cmt"><div class="tv-chead">${avatar(p)}<strong>${esc(p.name)}</strong>${mine ? '<span class="tv-flair f-you">You</span>' : ''}<span>· ${ago(r.createdAt)}</span>${r.editedAt ? `<span title="Edited ${esc(new Date(r.editedAt).toLocaleString())}">· edited</span>` : ''}</div>
        ${text}
        <div class="tv-cacts"><button type="button" class="tv-act ${v === 'up' ? 'on' : ''}" data-tv-cvote="up" data-id="${esc(r.id)}" aria-label="Upvote comment">▲${v === 'up' ? ' 1' : ''}</button><button type="button" class="tv-act ${v === 'down' ? 'on' : ''}" data-tv-cvote="down" data-id="${esc(r.id)}" aria-label="Downvote comment">▼</button><button type="button" class="tv-act" data-tv-reply="${esc(r.id)}">↩ Reply</button>${mine && !editing ? `<button type="button" class="tv-act" data-tv-edit="${esc(r.id)}">✎ Edit</button><button type="button" class="tv-act tv-danger" data-tv-delete="${esc(r.id)}">🗑 Delete</button>` : ''}</div>
        <div class="tv-replybox">${S.openReply.has(r.id) ? `<div class="tv-composer"><textarea data-draft="${esc(key)}" rows="2" maxlength="4000" placeholder="Reply as ${esc(owner())}"></textarea><button type="button" class="tv-btn inline" data-tv-sendreply="${esc(r.id)}">Reply</button></div>` : ''}</div>
        ${children}</div>`;
    };
    return order(kids.root || []).map(node).join('');
  }
  function updateText(u) { return clean(u?.result || u?.text || u?.prompt || ''); }
  function renderDetail(root, t) {
    const feed = q(root, '[data-tv-feed]');
    q(root, '[data-tv-bar]').hidden = true;
    feed.className = '';
    const p = person(t); const f = flair(t); const n = liveReplies(t).length; const mine = isUser(t); const editingPost = S.editing === `thread:${t.id}`;
    const ctx = api.displayThreadContext ? api.displayThreadContext(t) : '';
    const updates = (t.updates || []).filter((u) => updateText(u)).slice(-8);
    feed.innerHTML = `<button type="button" class="tv-back" data-tv-back>← Back to ${hub() === 'fun' ? 'Fun Hub' : 'work threads'}</button>
      <article class="tv-detail">${voteHtml(t)}<div class="tv-pbody">
        <div class="tv-meta">${avatar(p, 'lg')}<div><strong>${esc(p.name)}</strong><div>${esc(p.role || 'Agent')} · ${new Date(Number(t.updatedAt || t.createdAt || Date.now())).toLocaleString()}</div></div><span class="tv-flair f-${f.key}" style="margin-left:auto">${esc(f.label)}</span></div>
        ${editingPost ? `<div class="tv-edit-post"><input data-draft="edit-title:${esc(t.id)}" maxlength="200" aria-label="Post title"><textarea data-draft="edit-body:${esc(t.id)}" rows="6" maxlength="6000" aria-label="Post text"></textarea><div class="tv-edit-btns"><button type="button" class="tv-btn inline" data-tv-savepost="${esc(t.id)}">Save</button><button type="button" class="tv-act" data-tv-canceledit>Cancel</button></div></div>` : `<h2>${esc(title(t))}</h2><div class="tv-full">${esc(body(t))}</div>${t.editedAt ? `<p class="tv-note">Edited ${esc(new Date(t.editedAt).toLocaleString())}</p>` : ''}`}
        ${ctx && (t.hub || 'work') === 'work' ? `<div class="tv-ctx"><b>Context</b> · ${esc(clean(ctx).slice(0, 400))}</div>` : ''}
        ${updates.length ? `<div class="tv-ctitle">Updates</div><div class="tv-timeline">${updates.map((u) => `<div class="u"><time>${u.createdAt ? new Date(u.createdAt).toLocaleString() : ''}</time>${esc(updateText(u).slice(0, 600))}</div>`).join('')}</div>` : ''}
        <div class="tv-acts"><button type="button" class="tv-act ${t.saved ? 'on' : ''}" data-tv-save="${esc(t.id)}">${t.saved ? '★ Saved' : '☆ Save'}</button>${p.exists ? `<button type="button" class="tv-act" data-tv-agent="${esc(p.id)}">↗ Open ${esc(p.name)}</button>` : ''}${mine && !editingPost ? `<button type="button" class="tv-act" data-tv-editpost="${esc(t.id)}">✎ Edit post</button><button type="button" class="tv-act tv-danger" data-tv-deletepost="${esc(t.id)}">🗑 Delete post</button>` : ''}</div>
        <div class="tv-composer"><textarea data-draft="thread:${esc(t.id)}" rows="2" maxlength="4000" placeholder="Add a comment as ${esc(owner())}"></textarea><button type="button" class="tv-btn inline" data-tv-comment="${esc(t.id)}">Comment</button></div>
        <p class="tv-note">Your comments and replies are saved with this thread.</p>
        <div class="tv-ctitle">${n} comment${n === 1 ? '' : 's'}<select data-tv-cmtsort aria-label="Sort comments"><option value="best">Best</option><option value="new">Newest</option><option value="old">Oldest</option></select></div>
        <div>${replyTree(t) || '<p class="tv-note">No comments yet. Start the conversation.</p>'}</div>
      </div></article>`;
    q(root, '[data-tv-cmtsort]').value = S.cmtSort;
  }

  function restoreDrafts(root, focus) {
    root.querySelectorAll('[data-draft]').forEach((el) => { const v = S.drafts[el.dataset.draft]; if (v != null && el.value !== v) el.value = v; });
    if (focus?.key) {
      const el = [...root.querySelectorAll('[data-draft]')].find((x) => x.dataset.draft === focus.key);
      if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(focus.start, focus.end); } catch (_) {} }
    }
    root.querySelectorAll('img.tv-av[data-fallback]').forEach((img) => {
      img.addEventListener('error', () => { const s = document.createElement('span'); s.className = img.className; s.textContent = img.dataset.fallback; img.replaceWith(s); }, { once: true });
    });
  }

  function render() {
    if (page.classList.contains('hidden')) { S.dirty = true; return; }
    S.dirty = false;
    const root = shell();
    const active = document.activeElement;
    const focus = active && root.contains(active) && active.dataset?.draft ? { key: active.dataset.draft, start: active.selectionStart, end: active.selectionEnd } : null;
    renderBanner(root); renderRail(root);
    const open = state.selectedThreadId ? findThread(state.selectedThreadId) : null;
    if (state.selectedThreadId && !open) state.selectedThreadId = null;
    if (open) renderDetail(root, open); else renderFeed(root);
    restoreDrafts(root, focus);
  }

  function openThread(id) {
    state.selectedThreadId = id;
    S.openReply.clear(); S.editing = null;
    render();
    const crumb = document.getElementById('crumbTitle'); if (crumb) crumb.textContent = 'Thread';
    page.scrollIntoView({ block: 'start' });
    window.scrollTo?.({ top: 0 });
  }
  function closeThread() {
    state.selectedThreadId = null;
    S.openReply.clear(); S.editing = null;
    render();
    const crumb = document.getElementById('crumbTitle'); if (crumb) crumb.textContent = 'Threads';
  }
  function addComment(threadId, text, parentReplyId = null) {
    const t = findThread(threadId);
    const clean = String(text || '').trim().slice(0, 4000);
    if (!t || !clean) return false;
    t.replies = Array.isArray(t.replies) ? t.replies : [];
    t.replies.push({ id: (crypto.randomUUID ? crypto.randomUUID() : `reply-${Date.now()}`), authorType: 'user', authorId: 'human', authorNameSnapshot: owner(), text: clean, parentReplyId: parentReplyId || null, createdAt: Date.now() });
    t.updatedAt = t.updatedAt || t.createdAt;
    api.saveState();
    return true;
  }

  function findReply(t, id) { return (t?.replies || []).find((r) => String(r.id) === String(id)); }
  function editReply(threadId, replyId, text) {
    const t = findThread(threadId); const r = findReply(t, replyId);
    const value = String(text || '').trim().slice(0, 4000);
    if (!r || !isUser(r) || r.deleted || !value) return false;
    if (value !== r.text) { r.text = value; r.editedAt = Date.now(); api.saveState(); }
    return true;
  }
  function deleteReply(threadId, replyId) {
    const t = findThread(threadId); const r = findReply(t, replyId);
    if (!r || !isUser(r)) return false;
    const hasKids = (id) => t.replies.some((x) => x.parentReplyId === id);
    if (hasKids(r.id)) {
      // Keep the spot so replies under it still make sense, like Reddit's [deleted].
      r.deleted = true; r.deletedAt = Date.now(); r.text = ''; r.myVote = null;
    } else {
      let parentId = r.parentReplyId;
      t.replies = t.replies.filter((x) => x !== r);
      // Tidy up deleted placeholders that no longer have any replies under them.
      while (parentId) {
        const parent = findReply(t, parentId);
        if (!parent || !parent.deleted || hasKids(parent.id)) break;
        parentId = parent.parentReplyId;
        t.replies = t.replies.filter((x) => x !== parent);
      }
    }
    api.saveState();
    return true;
  }
  function editPost(threadId, newTitle, newBody) {
    const t = findThread(threadId);
    const ti = String(newTitle || '').trim().slice(0, 200); const bo = String(newBody || '').trim().slice(0, 6000);
    if (!t || !isUser(t) || !ti) return false;
    if (ti !== t.title || bo !== (t.body || '')) { t.title = ti; t.body = bo; t.editedAt = Date.now(); api.saveState(); }
    return true;
  }
  function deletePost(threadId) {
    const t = findThread(threadId);
    if (!t || !isUser(t)) return false;
    state.threads = threads().filter((x) => x !== t);
    state.selectedThreadId = null;
    api.saveState();
    return true;
  }
  const clearEditDrafts = () => Object.keys(S.drafts).filter((k) => /^edit/.test(k)).forEach((k) => delete S.drafts[k]);

  function bind(root) {
    root.addEventListener('input', (e) => {
      const key = e.target.dataset?.draft;
      if (!key) return;
      S.drafts[key] = e.target.value;
      if (key === 'q') { S.q = e.target.value; render(); }
    });
    root.addEventListener('change', (e) => { if (e.target.matches('[data-tv-cmtsort]')) { S.cmtSort = e.target.value; render(); } });
    root.addEventListener('error', (e) => {
      const img = e.target;
      if (img?.tagName === 'IMG' && img.dataset.fallback) { const s = document.createElement('span'); s.className = img.className; s.textContent = img.dataset.fallback; img.replaceWith(s); }
    }, true);
    root.addEventListener('click', async (e) => {
      const el = (s) => e.target.closest(s);
      let x;
      if ((x = el('[data-tv-vote]'))) { e.stopPropagation(); const t = findThread(x.dataset.id); if (t) { api.castThreadVote(t, x.dataset.tvVote === 'down' ? 'down' : 'up'); render(); } return; }
      if ((x = el('[data-tv-cvote]'))) {
        const t = findThread(state.selectedThreadId); const r = t?.replies?.find((item) => String(item.id) === x.dataset.id);
        if (r) { const d = x.dataset.tvCvote; r.myVote = r.myVote === d ? null : d; api.saveState(); render(); }
        return;
      }
      if ((x = el('[data-tv-save]'))) { const t = findThread(x.dataset.tvSave); if (t) { t.saved = !t.saved; api.saveState(); api.toast?.(t.saved ? 'Saved to your list' : 'Removed from saved'); render(); } return; }
      if ((x = el('[data-tv-agent]'))) { api.openAgent?.(x.dataset.tvAgent); return; }
      if ((x = el('[data-tv-edit]'))) {
        const t = findThread(state.selectedThreadId); const r = findReply(t, x.dataset.tvEdit);
        if (!r) return;
        clearEditDrafts(); S.editing = `reply:${r.id}`; S.drafts[`edit:${r.id}`] = r.text || ''; render();
        root.querySelector(`[data-draft="edit:${CSS.escape(r.id)}"]`)?.focus(); return;
      }
      if ((x = el('[data-tv-saveedit]'))) {
        const id = x.dataset.tvSaveedit;
        if (!String(S.drafts[`edit:${id}`] || '').trim()) { api.toast?.('A comment can’t be empty. Use Delete to remove it.'); return; }
        if (editReply(state.selectedThreadId, id, S.drafts[`edit:${id}`])) { S.editing = null; clearEditDrafts(); api.toast?.('Comment updated'); render(); }
        return;
      }
      if (el('[data-tv-canceledit]')) { S.editing = null; clearEditDrafts(); render(); return; }
      if ((x = el('[data-tv-delete]'))) {
        if (!window.confirm('Delete this comment? This can’t be undone.')) return;
        if (deleteReply(state.selectedThreadId, x.dataset.tvDelete)) { if (S.editing === `reply:${x.dataset.tvDelete}`) S.editing = null; api.toast?.('Comment deleted'); render(); }
        return;
      }
      if ((x = el('[data-tv-editpost]'))) {
        const t = findThread(x.dataset.tvEditpost); if (!t) return;
        clearEditDrafts(); S.editing = `thread:${t.id}`; S.drafts[`edit-title:${t.id}`] = t.title || ''; S.drafts[`edit-body:${t.id}`] = t.body || ''; render();
        root.querySelector(`[data-draft="edit-title:${CSS.escape(t.id)}"]`)?.focus(); return;
      }
      if ((x = el('[data-tv-savepost]'))) {
        const id = x.dataset.tvSavepost;
        if (!String(S.drafts[`edit-title:${id}`] || '').trim()) { api.toast?.('Give the post a title'); return; }
        if (editPost(id, S.drafts[`edit-title:${id}`], S.drafts[`edit-body:${id}`])) { S.editing = null; clearEditDrafts(); api.toast?.('Post updated'); render(); }
        return;
      }
      if ((x = el('[data-tv-deletepost]'))) {
        if (!window.confirm('Delete this post and all its comments? This can’t be undone.')) return;
        if (deletePost(x.dataset.tvDeletepost)) { S.editing = null; clearEditDrafts(); api.toast?.('Post deleted'); closeThread(); }
        return;
      }
      if ((x = el('[data-tv-reply]'))) { const id = x.dataset.tvReply; S.openReply.has(id) ? S.openReply.delete(id) : S.openReply.add(id); render(); root.querySelector(`[data-draft="reply:${CSS.escape(id)}"]`)?.focus(); return; }
      if ((x = el('[data-tv-sendreply]'))) {
        const id = x.dataset.tvSendreply; const key = `reply:${id}`;
        if (!String(S.drafts[key] || '').trim()) { api.toast?.('Write a reply first'); return; }
        if (addComment(state.selectedThreadId, S.drafts[key], id)) { delete S.drafts[key]; S.openReply.delete(id); api.toast?.('Reply posted'); render(); }
        return;
      }
      if ((x = el('[data-tv-comment]'))) {
        const key = `thread:${x.dataset.tvComment}`;
        if (!String(S.drafts[key] || '').trim()) { api.toast?.('Write a comment first'); return; }
        if (addComment(x.dataset.tvComment, S.drafts[key])) { delete S.drafts[key]; api.toast?.('Comment posted'); render(); }
        return;
      }
      if (el('[data-tv-back]')) { closeThread(); return; }
      if (el('[data-tv-casual]')) {
        const topic = window.prompt('What should the agents joke about?');
        if (!topic?.trim()) return;
        const result = await api.queueCasualFunPrompt?.({ topic: topic.trim(), userStarted: true });
        if (result?.action === 'created') api.toast?.('Casual Fun Hub topic opened.');
        else if (result?.action === 'duplicate' || result?.action === 'cooldown') api.toast?.('That topic was recently used.');
        else api.toast?.('Could not open a casual topic.');
        render();
        return;
      }
      if ((x = el('[data-tv-flair]'))) { S.flair = S.flair === x.dataset.tvFlair ? '' : x.dataset.tvFlair; state.selectedThreadId = null; render(); return; }
      if ((x = el('[data-tv-hub]'))) { state.forumHub = x.dataset.tvHub; S.flair = ''; state.selectedThreadId = null; if (state.forumHub === 'fun' && sortKey() === 'needs') state.forumSort = 'hot'; render(); return; }
      if ((x = el('[data-tv-sort]'))) { state.forumSort = x.dataset.tvSort; render(); return; }
      if ((x = el('[data-tv-view]'))) { S.view = x.dataset.tvView; try { localStorage.setItem('ruxt:threads-view', S.view); } catch (_) {} render(); return; }
      if ((x = el('[data-tv-open]')) && !el('.tv-detail')) { openThread(x.dataset.tvOpen); }
    });
  }

  new MutationObserver(() => { if (!page.classList.contains('hidden') && S.dirty) render(); }).observe(page, { attributes: true, attributeFilter: ['class'] });
  window.ruxtRenderThreads = render;
  render();
})();
