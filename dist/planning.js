(() => {
  const page = document.getElementById('dualPage');
  if (!page) return;

  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const rich = value => esc(value).replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  const agents = () => (window.ruxtWorkspaceState?.agents || []).filter(agent => !agent.disabled && !['suspended', 'disabled', 'removed'].includes(agent.colleagueStatus));
  const imageSource = value => {
    const source = String(value || '').trim();
    return /^(?:\.\/|\/(?!\/)|data:image\/(?:png|jpeg|webp);base64,)/i.test(source) ? source : '';
  };
  const portrait = (agent, className = '') => {
    const name = String(agent?.name || 'Agent');
    const initial = String(agent?.avatar || name[0] || '✦').slice(0, 2);
    const image = imageSource(agent?.image) || imageSource(agent?.avatar);
    return `<span class="planning-avatar ${className}"><span>${esc(initial)}</span>${image ? `<img src="${esc(image)}" alt="${esc(name)} portrait" loading="lazy">` : ''}</span>`;
  };
  const when = value => value ? new Date(value).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  const statusLabel = value => ({ discussing: 'In discussion', ready: 'Ready for conclusion', complete: 'Concluded' }[value] || 'Saved');
  const DEPTH = { quick: { rounds: 1, label: 'Quick', hint: 'One round of opinions. Fastest.' }, standard: { rounds: 3, label: 'Standard', hint: 'Three rounds: ideas, debate, final positions.' }, deep: { rounds: 5, label: 'Deep', hint: 'Five rounds, adds combining ideas and a stress test.' } };
  const VERDICT = { go: { label: 'Go', cls: 'go', icon: '✓' }, go_with_conditions: { label: 'Go, with conditions', cls: 'cond', icon: '◐' }, rethink: { label: 'Rethink', cls: 'stop', icon: '↺' } };
  const PHASES = [['now', 'Now', 'This week'], ['next', 'Next', 'The following weeks'], ['gate', 'Before you commit', 'Must be true first']];
  const STARTERS = [
    ['🚀', 'Launch something', 'I want to launch '],
    ['⚖️', 'Choose between options', 'I’m deciding between '],
    ['🛠', 'Fix a problem', 'Something isn’t working: '],
    ['📅', 'Plan an event', 'I’m planning '],
    ['📈', 'Grow what I have', 'I want to grow ']
  ];
  const leanLabel = lean => lean === null || lean === undefined ? '' : lean >= 1.5 ? 'Go now' : lean >= 0.5 ? 'Leaning go' : lean > -0.5 ? 'With conditions' : lean > -1.5 ? 'Leaning hold' : 'Rethink';
  const firstName = name => String(name || '').split(/\s+/)[0] || 'Agent';

  page.innerHTML = `<section class="planning-shell pb">
    <div class="pb-hero"><div><p class="eyebrow">PLANNING ROOM</p><h1>Think it through with your crew</h1><p>Share an idea. Your agents debate it, then you get a verdict, a roadmap with owners, and the risks to watch.</p></div><div class="pb-hero-art" aria-hidden="true"><i></i><i></i><i></i></div></div>
    <nav class="planning-tabs" aria-label="Planning views"><div class="planning-tab-buttons"><button type="button" data-planning-tab="new" class="active">New idea</button><button type="button" data-planning-tab="history">Your ideas <b id="planningHistoryCount"></b></button></div></nav>
    <section id="planningNewPanel" class="planning-panel"><form id="planningStart" class="planning-composer pb-composer">
      <label class="pb-label" for="planningTopic">What are you thinking about?</label>
      <textarea id="planningTopic" rows="4" maxlength="6000" placeholder="I want to launch a WordPress flower shop for same-day local delivery" required></textarea>
      <div class="pb-starters" aria-label="Idea starters">${STARTERS.map(([icon, label, text]) => `<button type="button" class="pb-starter" data-starter="${esc(text)}"><span aria-hidden="true">${icon}</span>${esc(label)}</button>`).join('')}</div>
      <div class="pb-grid2">
        <div class="pb-field"><span class="pb-field-label">Who joins</span><div class="planning-mode-buttons pb-seg"><button type="button" class="planning-mode active" data-mode="relevant">Best fit</button><button type="button" class="planning-mode" data-mode="choose">Choose</button><button type="button" class="planning-mode" data-mode="all">Everyone</button></div><small id="planningInviteHint">RuXt picks up to 4 specialists for your idea.</small></div>
        <div class="pb-field"><span class="pb-field-label">Depth</span><div class="pb-seg" id="planningDepth">${Object.entries(DEPTH).map(([key, value]) => `<button type="button" class="planning-mode${key === 'standard' ? ' active' : ''}" data-depth="${key}">${value.label} <small>${value.rounds} ${value.rounds === 1 ? 'round' : 'rounds'}</small></button>`).join('')}</div><small id="planningDepthHint">${DEPTH.standard.hint}</small></div>
      </div>
      <div id="planningPreview" class="pb-preview" aria-live="polite"></div>
      <div id="planningAgentPicker" class="planning-agent-picker pb-picker" hidden></div>
      <div class="planning-composer-foot"><span>Agents share opinions one at a time. You can add comments while they talk.</span><button class="planning-primary" type="submit">Start planning <span aria-hidden="true">→</span></button></div>
    </form></section>
    <section id="planningRoomPanel" class="planning-panel" hidden><div class="planning-room-toolbar"><button id="planningRoomBack" class="outline" type="button">← Your ideas</button></div><div id="planningDiscussion"></div><div class="planning-room-actions"><button id="planningConclude" class="planning-conclude" type="button" hidden>Get the verdict <span aria-hidden="true">✦</span></button></div><form id="planningReply" class="planning-reply" hidden><textarea id="planningComment" rows="2" maxlength="4000" placeholder="Add a constraint, a question, or a new angle…" required></textarea><button class="outline" type="submit">Add comment</button></form></section>
    <section id="planningHistoryPanel" class="planning-panel" hidden><div class="planning-history-head"><div><p class="eyebrow">YOUR IDEAS</p><h2>Your ideas</h2><p>Every discussion, verdict, and roadmap you’ve planned.</p></div><button type="button" class="planning-primary" data-new-idea>New idea <span aria-hidden="true">＋</span></button></div><div id="planningHistory" class="planning-history pb-history"></div></section>
    <p id="planningStatus" class="planning-status" role="status" aria-live="polite"></p>
  </section>`;

  const start = document.getElementById('planningStart');
  const topicInput = document.getElementById('planningTopic');
  const picker = document.getElementById('planningAgentPicker');
  const preview = document.getElementById('planningPreview');
  const status = document.getElementById('planningStatus');
  const reply = document.getElementById('planningReply');
  const conclusionButton = document.getElementById('planningConclude');
  let room = null;
  let history = [];
  let mode = 'relevant';
  let depth = 'standard';
  let view = 'new';
  let busy = false;
  let checking = false;

  async function api(body, id) {
    const url = id ? `/api/planning?id=${encodeURIComponent(id)}` : '/api/planning';
    const response = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'Planning is unavailable right now.');
    return data;
  }
  function attachPortraitFallbacks() {
    page.querySelectorAll('.planning-avatar img').forEach(img => img.addEventListener('error', () => img.remove(), { once: true }));
  }
  function setView(next) {
    if (next === 'room' && !room) next = 'new';
    view = next;
    document.querySelectorAll('[data-planning-tab]').forEach(button => {
      const selected = button.dataset.planningTab === (view === 'room' ? 'history' : view);
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    document.getElementById('planningNewPanel').hidden = view !== 'new';
    document.getElementById('planningRoomPanel').hidden = view !== 'room';
    document.getElementById('planningHistoryPanel').hidden = view !== 'history';
    page.querySelector('.pb-hero').hidden = view === 'room';
    if (view === 'history') loadHistory();
    if (view !== 'room') status.textContent = '';
    if (view === 'new') renderPreview();
  }

  // ---- Start page -------------------------------------------------------
  const STOP = new Set('the and for with that this from have want will your about into what when then them they going launch make plan need help some more than just like also very shop'.split(' '));
  const words = text => String(text || '').toLowerCase().match(/[a-z][a-z0-9]{3,}/g) || [];
  function likelyAgents(topic) {
    const asked = new Set(words(topic).filter(word => !STOP.has(word)));
    if (!asked.size) return [];
    return agents().map(agent => {
      const hay = words([agent.name, agent.role, agent.type, agent.desc, Array.isArray(agent.caps) ? agent.caps.join(' ') : agent.caps].join(' '));
      let score = 0;
      hay.forEach(word => { if ([...asked].some(ask => word.startsWith(ask.slice(0, 5)) || ask.startsWith(word.slice(0, 5)))) score += 1; });
      return { agent, score };
    }).filter(item => item.score > 0).sort((a, b) => b.score - a.score).slice(0, 4).map(item => item.agent);
  }
  function renderPreview() {
    if (mode === 'choose') { preview.innerHTML = ''; return; }
    const list = mode === 'all' ? agents().slice(0, 12) : likelyAgents(topicInput.value);
    if (!list.length) {
      preview.innerHTML = `<div class="pb-preview-empty"><span class="pb-stack">${agents().slice(0, 5).map(agent => portrait(agent)).join('')}</span><span>${agents().length} agents ready. RuXt picks the best fit when you start.</span></div>`;
    } else {
      preview.innerHTML = `<span class="pb-preview-label">${mode === 'all' ? 'Joining' : 'Likely to join'}</span><div class="pb-preview-row">${list.map(agent => `<span class="pb-preview-agent">${portrait(agent)}<b>${esc(firstName(agent.name))}</b><small>${esc(agent.role || agent.type || 'Agent')}</small></span>`).join('')}</div>`;
    }
    attachPortraitFallbacks();
  }
  function renderPicker() {
    const active = agents();
    picker.innerHTML = active.length ? active.map(agent => `<label class="planning-agent-option pb-pick"><input type="checkbox" value="${esc(agent.id)}">${portrait(agent)}<span><strong>${esc(agent.name)}</strong><small>${esc(agent.role || agent.type || 'Agent')}</small></span></label>`).join('') : '<p class="planning-empty">Add an active agent to invite them here.</p>';
    attachPortraitFallbacks();
  }

  // ---- History ----------------------------------------------------------
  function renderHistory() {
    const container = document.getElementById('planningHistory');
    const count = document.getElementById('planningHistoryCount');
    if (count) count.textContent = history.length ? String(history.length) : '';
    container.innerHTML = history.length ? history.map(item => {
      const verdict = VERDICT[item.verdict];
      const stamp = verdict ? `<span class="pb-stamp pb-${verdict.cls}">${verdict.icon} ${esc(verdict.label)}</span>` : `<span class="pb-stamp pb-muted">${esc(statusLabel(item.status))}</span>`;
      const score = item.readiness !== null && item.readiness !== undefined ? `<span class="pb-mini-ring" style="--p:${Number(item.readiness) / 5 * 360}deg"><b>${Number(item.readiness).toFixed(1)}</b></span>` : '';
      const people = (item.participants || []).map(person => portrait(person)).join('');
      return `<button type="button" class="planning-history-item pb-idea" data-room="${esc(item.id)}"><span class="planning-history-top">${stamp}<time>${esc(when(item.createdAt))}</time></span><span class="pb-idea-main">${score}<span><strong>${esc(item.topic)}</strong>${item.headline ? `<em>${esc(item.headline)}</em>` : ''}</span></span><span class="pb-idea-foot"><span class="pb-stack">${people}</span><small>${Number(item.participantCount || 0)} agents · ${Number(item.replyCount || 0)} opinions · ${esc(DEPTH[item.depth]?.label || 'Standard')}</small><span class="planning-history-open">Open →</span></span></button>`;
    }).join('') : '<div class="planning-history-empty"><span>✦</span><h3>Your first idea starts here</h3><p>Post an idea to hear from your agents and get a plan.</p><button type="button" class="planning-primary" data-new-idea>New idea</button></div>';
    attachPortraitFallbacks();
  }
  async function loadHistory() {
    try { history = await api(); renderHistory(); }
    catch (error) { status.textContent = error.message; }
  }

  // ---- Result board -----------------------------------------------------
  function renderPlanningReport(text) {
    const lines = String(text || '').replace(/\r/g, '').split('\n').map(line => line.trim());
    const blocks = [];
    const clean = value => rich(value).replace(/\*\*/g, '').replace(/`([^`]+)`/g, '$1');
    const cells = line => line.replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
    for (let i = 0; i < lines.length;) {
      const line = lines[i++];
      if (!line || /^-{3,}$/.test(line)) continue;
      if (line.startsWith('|')) {
        const headers = cells(line);
        const rows = [];
        while (i < lines.length && lines[i].startsWith('|')) {
          const values = cells(lines[i++]);
          if (!values.every(v => /^:?-+:?$/.test(v))) rows.push(values);
        }
        const ratingColumn = headers.findIndex(h => /rating|score/i.test(h));
        const body = rows.map(row => '<tr>' + row.map((value, col) => {
          const score = Number(value.replace(/\*/g, '').replace(/\s*\/\s*5$/, ''));
          if (col === ratingColumn && score >= 1 && score <= 5) {
            return '<td><span class="plan-scale"><meter min="0" max="5" value="' + score + '"></meter><b>' + score + '/5</b></span></td>';
          }
          return col === 0 ? '<th scope="row">' + clean(value) + '</th>' : '<td>' + clean(value) + '</td>';
        }).join('') + '</tr>').join('');
        blocks.push('<div class="plan-table-wrap"><table><caption>' + (ratingColumn >= 0 ? 'Scenario ratings and trade-offs' : 'Points of disagreement') + '</caption><thead><tr>' + headers.map(h => '<th scope="col">' + clean(h) + '</th>').join('') + '</tr></thead><tbody>' + body + '</tbody></table></div>');
      } else if (/^\d+[.)]\s/.test(line)) {
        const actions = [line];
        while (/^\d+[.)]\s/.test(lines[i] || '')) actions.push(lines[i++]);
        blocks.push('<ol class="plan-actions">' + actions.map(action => {
          const value = action.replace(/^\d+[.)]\s*/, '');
          const label = value.match(/^\*\*(.*?)\*\*\s*:?\s*(.*)$/);
          return '<li><div>' + (label ? '<strong>' + clean(label[1].replace(/:$/, '')) + '</strong><span>' + clean(label[2]) + '</span>' : clean(value)) + '</div></li>';
        }).join('') + '</ol>');
      } else if (/^[-*] /.test(line)) {
        const bullets = [line];
        while (/^[-*] /.test(lines[i] || '')) bullets.push(lines[i++]);
        blocks.push('<ul>' + bullets.map(b => '<li>' + clean(b.slice(2)) + '</li>').join('') + '</ul>');
      } else if (/^#{1,6} |^\*\*Scenario\b|^\*\*[^*]+\*\*:?$/.test(line)) {
        const heading = line.replace(/^#{1,6}\s*/, '').replace(/^Planning summary\s*:\s*/i, '');
        if (heading) blocks.push('<h3>' + clean(heading) + '</h3>');
      } else {
        blocks.push('<p>' + clean(line) + '</p>');
      }
    }
    return '<div class="plan-document">' + blocks.join('') + '</div>';
  }


  function memberOf(id) {
    if (id === 'you') return { id: 'you', name: 'You', avatar: '✦' };
    const saved = (room?.participants || []).find(person => String(person.id) === String(id)) || {};
    const current = agents().find(person => String(person.id) === String(id)) || {};
    return { ...current, ...saved, role: saved.role || current.role || current.type || '', image: imageSource(saved.image) || imageSource(current.image) };
  }
  function opinionTakeaway(message) {
    if (message.takeaway) return message.takeaway;
    const text = String(message.text || '').replace(/^(?:hi[,!.]?\s*)?(?:i[’']m|i am)\s+[^.!?\n]{2,90}[.!?]\s*/i, '').replace(/^round \d+\.\s*/i, '').trim();
    const first = (text.split(/(?<=[.!?])\s+/)[0] || '').replace(/\*\*/g, '');
    return first.length > 150 ? first.slice(0, 147).trimEnd() + '…' : first;
  }
  function stanceMap() {
    const perAgent = new Map();
    (room.messages || []).forEach(message => {
      if (!message.agentId || typeof message.lean !== 'number') return;
      const entry = perAgent.get(message.agentId) || { first: message.lean, last: message.lean };
      entry.last = message.lean;
      perAgent.set(message.agentId, entry);
    });
    if (!perAgent.size) return '';
    const x = lean => 6 + (lean + 2) / 4 * 88;
    const rows = [...perAgent.entries()].map(([id, entry]) => {
      const person = memberOf(id);
      const moved = Math.abs(entry.last - entry.first) >= 0.5;
      const from = x(entry.first), to = x(entry.last);
      return `<div class="pb-stance-row"><span class="pb-stance-name">${esc(firstName(person.name))}</span><div class="pb-stance-track">${moved ? `<i class="pb-stance-trail" style="left:${Math.min(from, to)}%;width:${Math.abs(to - from)}%"></i><span class="pb-stance-ghost" style="left:${from}%">${portrait(person)}</span>` : ''}<span class="pb-stance-dot" style="left:${to}%" title="${esc(person.name)}: ${esc(leanLabel(entry.last))}">${portrait(person)}</span></div></div>`;
    }).join('');
    return `<section class="pb-card pb-stance"><div class="pb-card-head"><h3>Where everyone landed</h3><span>Faded = first opinion · solid = final</span></div><div class="pb-stance-axis"><span>Rethink</span><span>With conditions</span><span>Go now</span></div>${rows}${room.decision?.stanceSummary ? `<p class="pb-note">${esc(room.decision.stanceSummary)}</p>` : ''}</section>`;
  }
  function verdictCard(decision) {
    const verdict = VERDICT[decision.verdict] || VERDICT.go_with_conditions;
    const opinions = (room.messages || []).filter(message => message.agentId).length;
    const rounds = DEPTH[room.depth]?.rounds || 3;
    return `<section class="pb-card pb-verdict pb-v-${verdict.cls}"><div class="pb-ring" style="--p:${decision.readiness / 5 * 360}deg" role="img" aria-label="Readiness ${decision.readiness} out of 5"><div><b>${decision.readiness.toFixed(1)}</b><small>of 5 ready</small></div></div><div class="pb-verdict-body"><span class="pb-stamp pb-${verdict.cls}">${verdict.icon} ${esc(verdict.label)}</span><p class="pb-headline">${esc(decision.headline)}</p><p class="pb-meta">${room.participants.length} agents · ${rounds} ${rounds === 1 ? 'round' : 'rounds'} · ${opinions} opinions${decision.agreements.length ? ` · agreed on ${decision.agreements.length}` : ''}${decision.openObjections.length ? ` · ${decision.openObjections.length} still open` : ''}</p>${decision.readinessWhy ? `<p class="pb-why">Readiness is an AI estimate: ${esc(decision.readinessWhy)}</p>` : ''}</div></section>`;
  }
  function agreementsCard(decision) {
    if (!decision.agreements.length) return '';
    return `<section class="pb-card"><div class="pb-card-head"><h3>What the team agreed</h3></div><ul class="pb-agree">${decision.agreements.map(item => `<li><span aria-hidden="true">✓</span>${esc(item)}</li>`).join('')}</ul></section>`;
  }
  function roadmapCard(decision) {
    const activeIds = new Set(agents().map(agent => String(agent.id)));
    const column = ([key, label, hint]) => {
      const steps = decision.roadmap.filter(step => step.phase === key);
      return `<div class="pb-col pb-col-${key}"><div class="pb-col-head"><b>${esc(label)}</b><small>${esc(hint)}</small></div>${steps.length ? steps.map((step, index) => {
        const owner = step.ownerId ? memberOf(step.ownerId) : null;
        const canAsk = owner && owner.id !== 'you' && activeIds.has(String(owner.id));
        return `<article class="pb-step">${owner ? `<div class="pb-step-owner">${portrait(owner, owner.id === 'you' ? 'planning-you' : '')}<span>${esc(owner.id === 'you' ? 'You' : firstName(owner.name))}</span></div>` : ''}<strong>${esc(step.title)}</strong>${step.detail ? `<p>${esc(step.detail)}</p>` : ''}${canAsk ? `<button type="button" class="pb-ask" data-ask="${esc(owner.id)}" data-step="${decision.roadmap.indexOf(step)}">Ask ${esc(firstName(owner.name))} to start →</button>` : ''}</article>`;
      }).join('') : '<p class="pb-col-empty">Nothing here yet.</p>'}</div>`;
    };
    return `<section class="pb-card pb-roadmap"><div class="pb-card-head"><h3>Roadmap</h3><span>${decision.roadmap.length} steps</span></div><div class="pb-cols">${PHASES.map(column).join('')}</div></section>`;
  }
  function scenariosCard(decision) {
    if (!decision.scenarios.length) return '';
    const bar = (label, value) => `<div class="pb-bar"><span>${label}</span><i><b style="width:${value * 20}%"></b></i><em>${value}/5</em></div>`;
    return `<section class="pb-scenarios-wrap"><div class="pb-card-head pb-head-out"><h3>Ways to do it</h3><span>Higher is better · AI estimates</span></div><div class="pb-scenarios">${decision.scenarios.map(item => `<article class="pb-card pb-scenario${item.recommended ? ' pb-recommended' : ''}">${item.recommended ? '<span class="pb-badge">Recommended</span>' : ''}<strong>${esc(item.name)}</strong>${item.summary ? `<p>${esc(item.summary)}</p>` : ''}${bar('Doable', item.feasibility)}${bar('Affordable', item.cost)}${bar('Safe', item.safety)}</article>`).join('')}</div></section>`;
  }
  function risksCard(decision) {
    if (!decision.risks.length && !decision.openObjections.length) return '';
    const risks = decision.risks.map(item => {
      const by = item.raisedBy ? memberOf(item.raisedBy) : null;
      return `<li class="pb-risk pb-sev-${item.severity}"><span class="pb-sev">${esc(item.severity)}</span><span>${esc(item.text)}</span>${by && by.id !== 'you' ? portrait(by) : ''}</li>`;
    }).join('');
    const quotes = decision.openObjections.map(item => {
      const person = memberOf(item.agentId);
      return `<figure class="pb-quote">${portrait(person)}<blockquote>“${esc(item.quote)}”<figcaption>${esc(person.name)}</figcaption></blockquote></figure>`;
    }).join('');
    return `<section class="pb-card"><div class="pb-card-head"><h3>Watch out for</h3></div>${risks ? `<ul class="pb-risks">${risks}</ul>` : ''}${quotes ? `<p class="pb-sub">Still open</p><div class="pb-quotes">${quotes}</div>` : ''}</section>`;
  }
  function boardActions() {
    return `<div class="pb-actions"><button type="button" class="outline" data-board="copy">Copy as checklist</button><button type="button" class="outline" data-board="print">Save as PDF</button><button type="button" class="outline" data-board="follow">Ask a follow-up</button></div>`;
  }
  function legacyConclusion() {
    return `<section class="planning-conclusion pb-legacy" id="planningReport"><div class="planning-conclusion-head"><div><p class="eyebrow">DECISION SUMMARY</p><h2>Conclusion</h2><p class="pb-note">Saved before the new planning board, so it’s shown as written.</p></div></div>${renderPlanningReport(room.report)}${boardActions()}</section>`;
  }

  // ---- Discussion -------------------------------------------------------
  function discussion() {
    const perRound = Math.max(1, room.participants.length);
    let agentIndex = 0;
    let currentRound = 1;
    const groups = new Map();
    (room.messages || []).forEach(message => {
      if (message.agentId) { currentRound = message.round || Math.floor(agentIndex / perRound) + 1; agentIndex += 1; }
      if (!groups.has(currentRound)) groups.set(currentRound, []);
      groups.get(currentRound).push(message);
    });
    const roundName = number => {
      const rounds = DEPTH[room.depth]?.rounds || 3;
      const names = { 1: ['Opinions'], 3: ['First ideas', 'Debate', 'Final positions'], 5: ['First ideas', 'Debate', 'Combining ideas', 'Stress test', 'Final positions'] }[rounds] || [];
      return names[number - 1] || `Round ${number}`;
    };
    const card = message => {
      if (!message.agentId) return `<article class="pb-op pb-op-you">${portrait({ name: 'You', avatar: '✦' }, 'planning-you')}<div><div class="pb-op-meta"><b>You</b><span>${esc(when(message.at))}</span></div><p>${rich(message.text)}</p></div></article>`;
      const person = memberOf(message.agentId);
      const lean = leanLabel(message.lean);
      const memory = message.memoryStatus === 'used' ? '<span class="planning-memory-used" title="Relevant local agent memory informed this opinion; private memory content stays hidden.">Memory informed</span>' : '';
      return `<article class="pb-op">${portrait(person)}<div><div class="pb-op-meta"><b>${esc(message.author)}</b><span>${esc(person.role || 'Agent')} · AI generated · ${esc(when(message.at))}</span>${lean ? `<span class="pb-lean">${esc(lean)}</span>` : ''}${memory}</div><p class="pb-op-take">${rich(opinionTakeaway(message))}</p><details><summary>Read full opinion</summary><p>${rich(message.text)}</p></details></div></article>`;
    };
    const blocks = [...groups.entries()].map(([number, list]) => `<div class="pb-round"><div class="pb-round-head"><span>${number}</span><b>${esc(roundName(number))}</b></div>${list.map(card).join('')}</div>`).join('');
    let thinking = '';
    if (room.status === 'discussing' && room.participants[room.turn]) {
      const next = memberOf(room.participants[room.turn].id);
      thinking = `<article class="pb-op pb-thinking">${portrait(next)}<div><div class="pb-op-meta"><b>${esc(next.name)}</b><span>${room.lastError ? 'Reply delayed. RuXt will retry shortly.' : 'is thinking'}</span></div>${room.lastError ? '' : '<span class="pb-dots" aria-hidden="true"><i></i><i></i><i></i></span>'}</div></article>`;
    }
    const count = (room.messages || []).filter(message => message.agentId).length;
    const body = `${blocks}${thinking}` || '<p class="planning-empty">Agents are getting ready…</p>';
    if (room.status === 'complete') return `<details class="pb-debate"><summary><b>The discussion</b><span>${count} opinions · ${groups.size} ${groups.size === 1 ? 'round' : 'rounds'}</span></summary><div class="pb-debate-body">${body}</div></details>`;
    return `<section class="pb-debate pb-debate-live"><div class="pb-card-head"><h3>The discussion</h3><span>${count} opinions so far</span></div><div class="pb-debate-body">${body}</div></section>`;
  }
  function progress() {
    const rounds = DEPTH[room.depth]?.rounds || 3;
    const total = rounds * Math.max(1, room.participants.length);
    const done = Math.min(total, (room.messages || []).filter(message => message.agentId).length);
    const pct = room.status === 'discussing' ? Math.round(done / total * 100) : 100;
    const label = room.status === 'complete' ? 'Verdict ready' : room.status === 'ready' ? 'Discussion done. Get the verdict when you’re ready.' : `Round ${Math.min((room.round || 0) + 1, rounds)} of ${rounds}`;
    return `<div class="pb-progress"><div><i style="width:${pct}%"></i></div><span>${esc(label)}</span></div>`;
  }

  function renderRoom() {
    if (!room) return;
    const chips = (room.participants || []).map(person => `<span class="planning-chip">${portrait(memberOf(person.id))}<span>${esc(person.name)}</span></span>`).join('');
    const head = `<article class="planning-thread pb-topic"><div class="planning-thread-head">${portrait({ name: 'You', avatar: '✦' }, 'planning-you')}<div><strong>You</strong><span>${esc(when(room.createdAt))} · ${esc(statusLabel(room.status))} · ${esc(DEPTH[room.depth]?.label || 'Standard')}</span></div></div><h2>${esc(room.topic)}</h2><div class="planning-chips">${chips}</div>${progress()}</article>`;
    let board = '';
    if (room.decision) board = `<div class="pb-board" id="planningReport">${verdictCard(room.decision)}${stanceMap()}${agreementsCard(room.decision)}${roadmapCard(room.decision)}${scenariosCard(room.decision)}${risksCard(room.decision)}${boardActions()}</div>`;
    else if (room.report) board = legacyConclusion();
    else if (room.status !== 'discussing') board = stanceMap();
    document.getElementById('planningDiscussion').innerHTML = `${head}${board}${discussion()}`;
    const hasAgentOpinion = (room.messages || []).some(message => message.agentId);
    conclusionButton.hidden = room.status === 'complete' || !hasAgentOpinion;
    conclusionButton.classList.toggle('pb-pulse', room.status === 'ready');
    reply.hidden = false;
    document.getElementById('planningComment').placeholder = room.status === 'complete' ? 'Ask a follow-up. Agents will discuss it and you can get a new verdict.' : 'Add a constraint, a question, or a new angle…';
    status.textContent = room.status === 'complete' ? '' : room.lastError ? 'An agent reply is delayed. RuXt will retry shortly.' : '';
    attachPortraitFallbacks();
  }

  function setBusy(value) {
    busy = value;
    page.setAttribute('aria-busy', String(value));
    start.querySelector('button[type="submit"]').disabled = value;
    reply.querySelector('button[type="submit"]').disabled = value;
    conclusionButton.disabled = value;
  }
  async function send(body) {
    if (busy) return false;
    setBusy(true);
    status.textContent = body.action === 'conclude' ? 'Writing the verdict and roadmap…' : body.topic ? 'Finding the right agents for your idea…' : 'Sending…';
    try {
      room = await api(body);
      renderRoom();
      setView('room');
      if (body.topic) { start.reset(); renderPreview(); }
      if (body.action === 'conclude') document.getElementById('planningReport')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      loadHistory();
      return true;
    } catch (error) {
      status.textContent = error.message;
      return false;
    } finally { setBusy(false); }
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch (_) {
      const area = document.createElement('textarea'); area.value = text; document.body.appendChild(area); area.select();
      const ok = document.execCommand('copy'); area.remove(); return ok;
    }
  }

  // ---- Events -----------------------------------------------------------
  page.querySelectorAll('[data-planning-tab]').forEach(button => button.addEventListener('click', () => setView(button.dataset.planningTab)));
  page.addEventListener('click', async event => {
    if (event.target.closest('[data-new-idea]')) { setView('new'); topicInput.focus(); return; }
    const starter = event.target.closest('[data-starter]');
    if (starter) { topicInput.value = starter.dataset.starter; topicInput.focus(); topicInput.setSelectionRange(topicInput.value.length, topicInput.value.length); renderPreview(); return; }
    const depthButton = event.target.closest('[data-depth]');
    if (depthButton) {
      depth = depthButton.dataset.depth;
      page.querySelectorAll('[data-depth]').forEach(item => item.classList.toggle('active', item === depthButton));
      document.getElementById('planningDepthHint').textContent = DEPTH[depth].hint;
      return;
    }
    const ask = event.target.closest('[data-ask]');
    if (ask && room?.decision) {
      const step = room.decision.roadmap[Number(ask.dataset.step)];
      if (!step) return;
      const prompt = `From our planning on "${room.topic}": ${step.title}.${step.detail ? ' ' + step.detail : ''} Please start on this and tell me what you need from me.`;
      if (typeof window.ruxtHandOff === 'function') window.ruxtHandOff(ask.dataset.ask, prompt);
      else if (await copyText(prompt)) status.textContent = 'Step copied. Paste it into the agent’s chat.';
      return;
    }
    const action = event.target.closest('[data-board]');
    if (action && room) {
      if (action.dataset.board === 'copy') { status.textContent = (await copyText(room.report || '')) ? 'Checklist copied.' : 'Couldn’t copy. Select the text and copy it instead.'; }
      if (action.dataset.board === 'print') {
        document.documentElement.classList.add('planning-printing');
        page.querySelectorAll('.pb-debate').forEach(node => node.setAttribute('data-print-hidden', ''));
        setTimeout(() => { window.print(); document.documentElement.classList.remove('planning-printing'); }, 50);
      }
      if (action.dataset.board === 'follow') { const box = document.getElementById('planningComment'); box.scrollIntoView({ behavior: 'smooth', block: 'center' }); box.focus(); }
    }
  });
  document.getElementById('planningRoomBack').addEventListener('click', () => setView('history'));
  document.getElementById('planningHistory').addEventListener('click', async event => {
    const button = event.target.closest('[data-room]');
    if (!button) return;
    status.textContent = 'Opening…';
    try { room = await api(null, button.dataset.room); renderRoom(); setView('room'); scrollTo({ top: 0 }); }
    catch (error) { status.textContent = error.message; }
  });
  page.querySelectorAll('.planning-mode[data-mode]').forEach(button => button.addEventListener('click', () => {
    mode = button.dataset.mode;
    page.querySelectorAll('.planning-mode[data-mode]').forEach(item => item.classList.toggle('active', item === button));
    picker.hidden = mode !== 'choose';
    document.getElementById('planningInviteHint').textContent = mode === 'choose' ? 'Pick up to 12 agents.' : mode === 'all' ? 'The first 12 active agents join.' : 'RuXt picks up to 4 specialists for your idea.';
    if (mode === 'choose') renderPicker();
    renderPreview();
  }));
  let previewTimer = null;
  topicInput.addEventListener('input', () => { clearTimeout(previewTimer); previewTimer = setTimeout(renderPreview, 250); });
  picker.addEventListener('change', event => {
    if (event.target.type !== 'checkbox') return;
    if (picker.querySelectorAll('input:checked').length > 12) { event.target.checked = false; status.textContent = 'Choose up to 12 agents per idea.'; }
  });
  start.addEventListener('submit', event => {
    event.preventDefault();
    const agentIds = [...picker.querySelectorAll('input:checked')].map(input => input.value);
    if (!topicInput.value.trim()) { status.textContent = 'Enter your idea to continue.'; return; }
    if (mode === 'choose' && !agentIds.length) { status.textContent = 'Choose at least one agent.'; return; }
    send({ topic: topicInput.value.trim(), agentIds: mode === 'choose' ? agentIds : [], inviteAll: mode === 'all', depth });
  });
  reply.addEventListener('submit', async event => {
    event.preventDefault();
    const input = document.getElementById('planningComment');
    const comment = input.value.trim();
    if (room && comment && await send({ id: room.id, comment })) input.value = '';
  });
  conclusionButton.addEventListener('click', () => { if (room) send({ id: room.id, action: 'conclude' }); });
  window.addEventListener('afterprint', () => document.documentElement.classList.remove('planning-printing'));
  setInterval(async () => {
    if (checking || busy || !room || page.classList.contains('hidden') || room.status === 'complete') return;
    checking = true;
    try {
      history = await api();
      if (view === 'history') renderHistory();
      const latest = history.find(item => item.id === room.id);
      const count = (room.messages || []).filter(message => message.agentId).length;
      if (latest && (latest.replyCount !== count || latest.status !== room.status || latest.hasDelay !== Boolean(room.lastError))) {
        room = await api(null, room.id);
        if (view === 'room') renderRoom();
      }
    } catch (error) { status.textContent = error.message; }
    finally { checking = false; }
  }, 5000);
  // The workspace loads after this script runs; redraw agent previews once it has.
  let knownAgents = -1;
  const refreshAgents = () => {
    const count = agents().length;
    if (count === knownAgents) return;
    knownAgents = count;
    if (view === "new") { renderPreview(); if (mode === "choose") renderPicker(); }
  };
  document.addEventListener("click", event => { if (event.target.closest("[data-page=\"dual\"]")) setTimeout(refreshAgents, 50); });
  setInterval(refreshAgents, 2000);
  refreshAgents();
  loadHistory();
})();
