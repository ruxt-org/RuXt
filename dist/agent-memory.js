/* Agent settings → Memory.
   An agent's memories live in its private, encrypted UAM file (data/uam). RuXt picks the
   relevant ones when a task needs them; the user doesn't see or review them here.
   The user can still teach the agent something: a memory typed here is an explicit
   instruction, so it is used from the next task. Saved right away (no "Save changes"). */
(() => {
  const panel = document.getElementById('agentSettingsPanel');
  const danger = document.getElementById('asDanger');
  if (!panel || !danger || document.getElementById('asMemory')) return;

  const EXAMPLES = {
    preference: ['Write dates like 11 Dec 2026.', 'Keep answers short: a few bullet points, no long intro.', 'Use British spelling.'],
    lesson: ['Ask me before deleting or overwriting any file.', 'Check the totals twice before sending a spreadsheet back.', 'When a request is unclear, ask one question first.'],
    fact: ['Our team works 9 am – 5 pm, Monday to Friday.', 'Invoices are due 30 days after the invoice date.', 'Our brand colours are dark green and cream.'],
    note: ['Project reports go in the folder called Reports.', 'The weekly summary is needed every Friday afternoon.', 'Prefer free tools over paid ones.']
  };
  const TYPE_HELP = {
    preference: 'How you like things done.',
    lesson: 'A rule it should always follow.',
    fact: 'Something true about you or your work.',
    note: 'Anything else worth keeping in mind.'
  };

  const style = document.createElement('style');
  style.textContent = `
  .asm-ico{background:#f1ecff!important;color:#6b4fd8!important}
  .asm-add{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px;align-items:start}
  .asm-add select,.asm-add textarea{border:1px solid var(--line,#e4e7ec);border-radius:10px;padding:8px 10px;font:inherit;font-size:13px;background:var(--surface,#fff);color:var(--ink,#17191d);min-width:0}
  .asm-add textarea{resize:vertical;min-height:40px;line-height:1.45}
  .asm-examples{border:1px dashed var(--line,#e4e7ec);border-radius:12px;padding:10px 12px;display:grid;gap:8px}
  .asm-examples strong{font-size:12.5px}
  .asm-examples small{color:var(--muted,#68707c);font-size:12px}
  .asm-example-list{display:flex;gap:6px;flex-wrap:wrap}
  .asm-example{border:1px solid var(--line,#e4e7ec);background:var(--surface,#fff);color:var(--ink,#17191d);border-radius:999px;padding:5px 11px;font:inherit;font-size:12px;cursor:pointer;text-align:left}
  .asm-example:hover{border-color:#6b4fd8;color:#6b4fd8}
  .asm-tips{margin:0;padding-left:18px;color:var(--muted,#68707c);font-size:12px;line-height:1.55}
  .asm-status{min-height:16px}
  @media(max-width:600px){.asm-add{grid-template-columns:1fr}}`;
  document.head.appendChild(style);

  const section = document.createElement('section');
  section.className = 'as-card as-section';
  section.id = 'asMemory';
  section.innerHTML = `
    <header><span class="as-ico asm-ico">🧠</span><div><h3>Memory</h3><p>This agent keeps what it learns in its own private memory file and uses the right memories when a task needs them. You don't need to review them.</p></div></header>
    <div>
      <strong style="font-size:13.5px">Teach it something</strong>
      <p class="as-field-hint" style="margin:2px 0 8px">Optional. Write one short thing it should always remember. It is used from the next task.</p>
      <div class="asm-add">
        <select data-asm-type aria-label="Memory type"><option value="preference">Preference</option><option value="lesson">Lesson</option><option value="fact">Fact</option><option value="note">Note</option></select>
        <textarea data-asm-input rows="1" maxlength="400" aria-label="New memory"></textarea>
        <button type="button" class="outline" data-asm-add>Remember</button>
      </div>
    </div>
    <p class="as-field-hint asm-status" data-asm-status role="status" aria-live="polite"></p>
    <div class="asm-examples">
      <div><strong>Examples</strong> <small data-asm-type-help></small></div>
      <div class="asm-example-list" data-asm-examples></div>
      <ul class="asm-tips">
        <li>One idea per memory, in a plain sentence, under 400 characters.</li>
        <li>Say it as a rule or fact: “Always…”, “Never…”, “Our…”.</li>
        <li>Never add passwords, keys or card numbers. RuXt refuses them.</li>
      </ul>
    </div>`;
  danger.parentNode.insertBefore(section, danger);
  const nav = panel.querySelector('.as-nav a[href="#asDanger"]');
  if (nav && !panel.querySelector('.as-nav a[href="#asMemory"]')) {
    const link = document.createElement('a'); link.href = '#asMemory'; link.textContent = 'Memory';
    nav.parentNode.insertBefore(link, nav);
  }

  const S = { agentId: null, busy: false };
  const $ = (sel) => section.querySelector(sel);
  const status = (text) => { $('[data-asm-status]').textContent = text || ''; };
  async function api(path, options) {
    const response = await fetch(`/api/agents/${encodeURIComponent(S.agentId)}/memory${path}`, { cache: 'no-store', ...options, headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Memory is unavailable right now.');
    return data;
  }

  function showExamples() {
    const type = $('[data-asm-type]').value;
    const list = EXAMPLES[type] || EXAMPLES.preference;
    $('[data-asm-type-help]').textContent = `· ${TYPE_HELP[type] || ''} Click one to use it.`;
    $('[data-asm-input]').placeholder = `e.g. “${list[0]}”`;
    $('[data-asm-examples]').innerHTML = '';
    list.forEach((text) => {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'asm-example'; button.dataset.asmExample = text; button.textContent = text;
      $('[data-asm-examples]').appendChild(button);
    });
  }

  // Nothing about stored memories is shown; only the add box.
  function load() {
    const agent = window.ruxtWorkspaceState?.selected;
    if (!agent?.id || S.agentId === agent.id) return;
    S.agentId = agent.id; $('[data-asm-input]').value = ''; status('');
  }

  function addMemory() {
    const input = $('[data-asm-input]');
    const content = input.value.trim();
    if (!content) { status('Write what the agent should remember, or click an example.'); input.focus(); return; }
    if (S.busy) return;
    S.busy = true; status('');
    api('', { method: 'POST', body: JSON.stringify({ fromUser: true, content, memoryType: $('[data-asm-type]').value }) })
      .then(() => { input.value = ''; status('Remembered. The agent will use this from its next task.'); })
      .catch((error) => status(error.message))
      .finally(() => { S.busy = false; });
  }

  section.addEventListener('click', (event) => {
    const example = event.target.closest('[data-asm-example]');
    if (example) { const input = $('[data-asm-input]'); input.value = example.dataset.asmExample; input.focus(); status('Edit it if you like, then press Remember.'); return; }
    if (event.target.closest('[data-asm-add]')) addMemory();
  });
  $('[data-asm-type]').addEventListener('change', showExamples);
  // The panel is a form: Enter here adds the memory instead of saving the whole form (Shift+Enter for a new line).
  $('[data-asm-input]').addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); addMemory(); } });
  showExamples();

  new MutationObserver(() => { if (!panel.hidden) load(); }).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
  const title = document.getElementById('agentSettingsTitle');
  if (title) new MutationObserver(() => { if (!panel.hidden) load(); }).observe(title, { childList: true, characterData: true, subtree: true });
  if (!panel.hidden) load();
})();
