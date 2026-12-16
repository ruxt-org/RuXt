/* "Create a birthday card", "Create an invitation" and "Create a website": the user writes one text, their own AI
   writes every word, and RuXt puts the words into a ready-made template.
   Opens any time from Home. Right after setup it is the final check (opts.check): one finished task proves that RuXt
   and the chosen AI work, and only then does the dashboard open.
   The menu always comes first, the finished result fills the screen, and closing it asks before going to the dashboard.
   The final check is only there to prove that the AI works: no preview beside it, no editing, just a button that opens the result. */
(function () {
  const KINDS = {
    birthday: {
      link: "Create a birthday card", thing: "card", ask: "Whose birthday is it?", hint: "Tell me a little about them, in your own words.",
      example: "My grandma Rose. She loves gardening and tea, and she always beats me at cards.", empty: "Write whose birthday it is and a little about them.",
      title: (card) => `A card for ${card.to}`, file: (card) => `Birthday card for ${card.to}`,
      lookName: "Cake", looks: [["strawberry", "Strawberry", "#c5283d"], ["blueberry", "Blueberry", "#34459f"], ["pistachio", "Pistachio", "#8dbb78"]],
      lines: { message: 4, notes: 6 }, notesName: "Wishes, one per candle"
    },
    invitation: {
      link: "Create an invitation", thing: "invitation", ask: "What are you inviting people to?", hint: "Say what it is, when and where. Add anything guests should know.",
      example: "Supper in our garden for the neighbours, Saturday at 6:30 pm, 14 Alder Lane. Bring a chair. Replies to maya@example.com", empty: "Write what it is, and when and where.",
      title: (card) => card.title, file: (card) => `Invitation - ${card.title}`,
      lookName: "Evening", looks: [["garden", "Garden", "#4f7d55"], ["sunset", "Sunset", "#d4624f"], ["moonlight", "Moonlight", "#4a5eb0"]],
      lines: { message: 4, notes: 3 }, notesName: "Details in the lanterns"
    },
    website: {
      link: "Create a website", thing: "website", ask: "What is your website about?", hint: "A few words are enough. Your AI writes every page.",
      example: "Write any subject, even one word", empty: "Write what the website is about.",
      title: (site) => site.name, file: (site) => `${site.name} website`, long: 1000,
      lookName: "Style", looks: [["modern", "Modern"], ["bold", "Bold"], ["evening", "Dark"]]
    }
  };
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const CHECK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
  const TASKS = [["birthday", "Create a birthday card", "A 3D card with your own wishes"], ["website", "Create a website", "Complete website with single prompt"], ["invitation", "Create an invitation card", "An envelope that opens"]];  // the final check, in this order
  const KEPT = "ruxt-final-check";  // the words of an unfinished check, kept while an AI server is set up
  const TASK_ICON = Object.fromEntries(Object.entries({
    birthday: '<path d="M4 21h16M5 21v-7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7M5 16.5c1.6 1.3 3 1.3 4.6 0s3-1.3 4.7 0 3.1 1.3 4.7 0M12 12V8M12 5.5V5"/>',
    website: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
    invitation: '<path d="M3 9.5 12 4l9 5.5V19a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1ZM3 10l9 5.5L21 10"/>'
  }).map(([id, path]) => [id, `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`]));
  let opts = {};
  let passed = false;      // final check: one task is finished
  let dialog = null;
  let kind = "birthday";
  const templates = {};
  let writer = null;      // { ready, name, error }
  let about = "";          // what the user wrote
  let result = null;      // { card, name, ms, fallbackFrom }
  let look = "";
  let editing = false;     // website: texts are changed right on the page
  let frameReady = false;
  let request = null;
  let clock = 0;

  const $ = (selector) => dialog?.querySelector(selector);
  const K = () => KINDS[kind];
  const site = () => kind === "website";
  const complete = (card, id = kind) => (id === "website" ? Boolean(card?.name && Array.isArray(card.posts) && Array.isArray(card.highlights) && Array.isArray(card.choose) && card.table && card.words && card.facts) : Boolean(card?.title && card.words && Array.isArray(card.message) && Array.isArray(card.notes)));
  const keep = () => `ruxt-starter-${kind}`;

  async function call(method, body) {
    const send = () => fetch("/api/starters/card", { method, cache: "no-store", signal: request?.signal, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
    let response = await send();
    if (response.status === 403) { await fetch("/", { cache: "no-store" }); response = await send(); }  // new local session after a restart
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(payload.error || "RuXt did not answer."), { code: payload.code || "" });
    return payload;
  }

  // ---------- the card itself ----------
  function cardFile(texts, preview) {
    const json = JSON.stringify({ ...texts, look: look || K().looks[0][0], preview }, null, 2).replace(/</g, "\\u003c");
    return templates[kind].replace(/(id="card-data">)[\s\S]*?(<\/script>)/, (_, open, close) => `${open}\n${json}\n${close}`);
  }
  // Until the AI has written the card there are no words to show, only an unwritten envelope.
  const shown = () => (result ? result.card : { blank: true });
  function play(open = false) {
    const frame = $("iframe");
    if (!frame || !templates[kind] || (opts.check && !dialog.classList.contains("full"))) return;  // the check loads it only when it is opened
    if (frameReady) frame.contentWindow.postMessage({ ruxtCard: { texts: shown(), look: look || K().looks[0][0], open } }, "*");
    else frame.srcdoc = cardFile(shown(), false);
  }
  async function useKind(next) {  // each kind has its own template, so the preview starts over
    if (next !== kind || !$("iframe").srcdoc) { kind = next; frameReady = false; $("iframe").removeAttribute("srcdoc"); }
    fitFrame();
    templates[kind] = templates[kind] || await fetch(`/api/starters/template?kind=${kind}`, { cache: "no-store" }).then((r) => (r.ok ? r.text() : "")).catch(() => "");
    if (dialog && kind === next) play();
  }
  addEventListener("message", (event) => {
    if (!dialog || event.source !== $("iframe").contentWindow) return;
    if (event.data?.ruxtCard === "picture" && String(event.data.url).startsWith("data:image/png;base64,")) { download(event.data.url, "png"); return; }
    if (event.data?.ruxtCard === "edit" && result && editing) { change(String(event.data.path), String(event.data.value).slice(0, 1200)); return; }
    if (event.data?.ruxtCard === "photo" && result && editing) { photo(String(event.data.slot), String(event.data.data || "")); return; }
    if (event.data?.ruxtCard === "badphoto") { opts.toast?.("That file could not be read as a picture. Try a JPG or PNG."); return; }
    if (event.data?.ruxtCard === "files" && event.data.id === saving) { finishSave(event.data); return; }
    if (event.data?.ruxtCard !== "ready") return;
    frameReady = true;
    play(Boolean(result && result.fresh));
    if (editing) tell({ edit: true });
  });

  const tell = (message) => $("iframe")?.contentWindow?.postMessage({ ruxtCard: message }, "*");
  // A text or picture changed on the page itself: "posts.2.title" names its place in the site.
  function change(path, value) {
    const keys = path.split("."), last = keys.pop(), holder = keys.reduce((o, key) => (o && Object.hasOwn(o, key) ? o[key] : null), result.card);
    if (!holder || typeof holder !== "object" || !Object.hasOwn(holder, last) || typeof holder[last] !== "string") return;
    holder[last] = value;
    remember();
    if (last === "name" && !keys.length) $("#starter-title").textContent = value;
  }

  // The user's own photo in one of the website's picture places; empty takes it away.
  function photo(slot, data) {
    if (!/^(hero|about|contact|(offer|post)-\d)$/.test(slot) || (data && !/^data:image\/jpeg;base64,[\w+/=]+$/.test(data))) return;
    const photos = { ...result.card.photos };
    if (data) photos[slot] = data; else delete photos[slot];
    result.card.photos = photos;
    if (!remember()) opts.toast?.("The photo is in your website, but there is no room to keep it for next time. Save the website now.");
  }

  // ---------- left side ----------
  const choices = (name, list, value) => `<div class="starter-options">${list.map(([id, label, color]) => `<label><input type="radio" name="${name}" value="${id}"${id === value ? " checked" : ""}>${color ? `<i style="background:${color}"></i>` : ""}${label}</label>`).join("")}</div>`;
  const looks = () => `<fieldset><legend>${K().lookName}</legend>${choices("look", K().looks, look)}</fieldset>`;
  const leave = () => (opts.check ? `<button type="button" class="starter-link" data-do="tasks">Back to the menu</button>`
    : `<button type="button" class="starter-link" data-do="tasks">Back to the menu</button><button type="button" class="starter-link" data-do="leave">Close</button>`);

  // What was made last time, one per kind, kept in this browser.
  function lastMade(id) {
    try { const last = JSON.parse(localStorage.getItem(`ruxt-starter-${id}`) || "null"); return complete(last?.card, id) ? last : null; } catch (_) { return null; }
  }

  // The menu comes before anything is made. After setup it is the final check: small tasks, like the ones agents will do later.
  function drawTasks() {
    const made = opts.check ? [] : TASKS.map(([id]) => [id, lastMade(id)]).filter(([, last]) => last);
    $(".starter-side").innerHTML = `
      <h2 id="starter-title" tabindex="-1">${opts.check ? "RuXt is set up. One final check" : "What would you like to create?"}</h2>
      <p class="starter-lead">${opts.check ? "Choose one simple task to make sure everything works. This is how your future agents will work for you." : "Choose one. You write a few words and your AI makes the rest."}</p>
      <div class="starter-tasks">${TASKS.map(([id, name, note]) => `<button type="button" data-do="start" data-kind="${id}">${TASK_ICON[id]}<span><b>${name}</b><small>${note}</small></span></button>`).join("")}</div>
      ${made.length ? `<div class="starter-made"><h3>Made earlier</h3>${made.map(([id, last]) => `<button type="button" data-do="last" data-kind="${id}">${esc(KINDS[id].title(last.card))}<small>Open</small></button>`).join("")}</div>` : ""}
      <div class="starter-foot">${opts.check ? `<p class="starter-tip">Finish one task and RuXt opens.</p>` : `<div class="starter-links"><button type="button" class="starter-link" data-do="close">Close</button></div>`}</div>`;
    ($(`[data-do=start][data-kind="${kind}"]`) || $("[data-do=start]")).focus();
  }

  // The final check did not finish: an AI server has to be set up first, or the AI only needs another try.
  function drawTrouble(code, message) {
    const connect = !["format", "timeout", "offline"].includes(code);
    const credit = code === "credit";
    const servers = (main) => `<button type="button" class="${main ? "starter-go" : "starter-plain"}" data-do="servers">Open AI Servers</button>`;
    const again = (main) => `<button type="button" class="${main ? "starter-go" : "starter-plain"}" data-do="again">Try again</button>`;
    $(".starter-side").innerHTML = `
      <h2 id="starter-title" tabindex="-1">${credit ? "Your AI has no credit left" : connect ? "Set up your AI server first" : "That didn’t work yet"}</h2>
      <div class="starter-note" role="alert"><b>${code === "offline" ? "RuXt stopped answering" : credit ? "Your AI refused the task" : connect ? "Your AI did not answer" : `The ${K().thing} wasn’t made`}</b><span>${esc(message)}</span></div>
      <p class="starter-lead">${credit ? "RuXt is installed and your AI is signed in. Add credit in your AI account and try again, or set up another AI server. Your words are kept." : connect ? "RuXt is installed, but it needs a working AI server. Set one up in Settings, then run the check again. Your words are kept." : code === "offline" ? "Your words are kept." : "Try once more, or choose another AI server in Settings. Your words are kept."}</p>
      <div class="starter-foot">${connect ? servers(true) + again() : again(true) + (code === "offline" ? "" : servers())}<div class="starter-links">${leave()}</div></div>`;
    $("#starter-title").focus({ preventScroll: true });
  }

  function drawForm(problem = null) {
    $(".starter-side").innerHTML = `
      <form novalidate>
        <h2 id="starter-title"><label for="starter-about">${K().ask}</label></h2>
        <p class="starter-lead" id="starter-hint">${K().hint}</p>
        <textarea id="starter-about" name="about" rows="6" maxlength="${K().long || 600}" aria-describedby="starter-hint" placeholder="${esc(K().example)}">${esc(about)}</textarea>
        <div class="starter-foot"></div>
      </form>`;
    drawFoot(problem);
    $("[name=about]").focus();
  }

  function drawFoot(problem = null) {
    const foot = $("form:not([data-result]) .starter-foot");
    if (!foot) return;
    const blocked = writer && !writer.ready;
    const trouble = problem || (blocked ? { code: "unavailable", message: writer.error } : null);
    const ask = trouble?.code === "input";
    const fixable = trouble && !["input", "format", "timeout"].includes(trouble.code);
    foot.innerHTML = `
      ${trouble ? `<div class="starter-note${ask ? " ask" : ""}" role="alert">${ask ? "" : `<b>${trouble.code === "credit" ? "Your AI has no credit left" : blocked && !problem ? "No AI is ready yet" : `The ${K().thing} wasn’t made`}</b>`}<span>${esc(trouble.message)}</span></div>` : ""}
      ${fixable ? `<button type="button" class="${opts.check ? "starter-go" : "starter-plain"}" data-do="servers">Open AI Servers</button>` : ""}
      <button type="submit" class="${opts.check && blocked ? "starter-plain" : "starter-go"}"${!writer || blocked ? " disabled" : ""}>${problem && !ask ? "Try again" : `Create the ${K().thing}`}</button>
      <div class="starter-links">${leave()}</div>`;
  }

  function drawWriting() {
    const started = Date.now();
    const box = $("[name=about]");
    if (box) box.readOnly = true;
    $(".starter-foot").innerHTML = `<div class="starter-writing" role="status"><span class="starter-spin" aria-hidden="true"></span><span><b>Your AI is making your ${K().thing}…</b><small aria-hidden="true"></small></span><button type="button" class="starter-plain" data-do="cancel">Cancel</button></div>`;
    $("[data-do=cancel]").focus();
    const tick = () => {
      const seconds = Math.round((Date.now() - started) / 1000);
      const small = $(".starter-writing small");
      if (small) small.textContent = seconds < 25 ? `${seconds} s` : `${seconds} s. Some AIs need a minute or two.`;
    };
    tick();
    clearInterval(clock);
    clock = setInterval(tick, 1000);
  }

  // The day and place matter most in an invitation, so they are shown to check, not hidden with the other words.
  const facts = () => {
    const { start, place, contact } = result.card;
    return `<fieldset class="starter-facts"><legend>Check this before you send it</legend>
      <div class="starter-two"><label><span>Day</span><input type="date" name="day" required value="${esc(start.slice(0, 10))}"></label><label><span>Time</span><input type="time" name="time" value="${esc(start.slice(11, 16))}"></label></div>
      <label><span>Place</span><input type="text" name="place" maxlength="70" value="${esc(place)}"></label>
      <label><span>Replies go to <small>(email or phone, optional)</small></span><input type="text" name="contact" maxlength="80" value="${esc(contact)}"></label></fieldset>`;
  };

  // Everything a website needs checked or chosen; its words are changed on the page.
  const siteControls = () => `
    <div class="starter-style">${looks()}<label class="starter-color"><span>Color</span><input type="color" name="color" value="${esc(result.card.color)}"></label></div>
    <button type="button" class="starter-plain" data-do="edit" aria-pressed="${editing}">${editing ? "Done editing" : "Edit texts and photos"}</button>
    <p class="starter-tip"${editing ? "" : " hidden"}>Click a text to change it. Every picture can become your own photo.</p>
    <details class="starter-more"><summary>Add contact details</summary><div>
      ${[["place", "Address or town"], ["hours", "Opening hours"], ["email", "Email"], ["phone", "Phone"]].map(([key, name]) => `<label><span>${name}</span><input type="text" name="facts.${key}" maxlength="120" value="${esc(result.card.facts[key])}" placeholder="Not shown"></label>`).join("")}</div></details>`;

  function drawResult() {
    const seconds = Math.max(1, Math.round((result.ms || 0) / 1000));
    const wrote = `Your AI made this ${K().thing} in ${seconds} second${seconds === 1 ? "" : "s"}.`;
    $(".starter-side").innerHTML = `
      <h2 id="starter-title" tabindex="-1">${esc(K().title(result.card))}</h2>
      <div class="starter-works" role="status">${CHECK}<span><b>RuXt is working</b>${wrote}${result.fallbackFrom ? " Your main AI server wasn’t ready, so the next one was used." : ""}</span></div>
      <form novalidate data-result>
        ${site() ? siteControls() : `${kind === "invitation" ? facts() : ""}
        ${looks()}
        <details><summary>Change the words</summary><div>
          <label><span>Front</span><input type="text" name="title" maxlength="48" value="${esc(result.card.title)}"></label>
          <label><span>Envelope</span><input type="text" name="words.envelope" maxlength="40" value="${esc(result.card.words.envelope)}"></label>
          <label><span>Greeting</span><input type="text" name="words.greeting" maxlength="44" value="${esc(result.card.words.greeting)}"></label>
          <label><span>Message</span><textarea name="message" rows="5" maxlength="363">${esc(result.card.message.join("\n"))}</textarea></label>
          <label><span>Signature</span><input type="text" name="words.signature" maxlength="44" value="${esc(result.card.words.signature)}"></label>
          <label><span>${K().notesName}</span><textarea name="notes" rows="${K().lines.notes}" maxlength="212">${esc(result.card.notes.join("\n"))}</textarea></label>
          ${kind === "birthday" ? `<label><span>Hidden in the cake</span><input type="text" name="secret" maxlength="90" value="${esc(result.card.secret)}"></label>` : ""}
        </div></details>`}
      </form>
      <div class="starter-foot">
        <button type="button" class="starter-go" data-do="save">Save ${K().thing}</button>
        <div class="starter-two">
          <button type="button" class="starter-plain" data-do="full">Full screen</button>
          ${site() ? "" : `<button type="button" class="starter-plain" data-do="picture">Save picture</button>`}
          <button type="button" class="starter-plain" data-do="rewrite">Rewrite</button>
        </div>
        <div class="starter-links">${leave()}</div>
      </div>`;
  }

  // The final check is done: nothing but a button that opens what was made.
  function drawDone() {
    $(".starter-side").innerHTML = `<button type="button" class="starter-open" data-do="open">${TASK_ICON[kind]}<span id="starter-title">Open my ${{ birthday: "birthday card", website: "website", invitation: "invitation card" }[kind]}</span></button>`;
    $("[data-do=open]").focus();
  }

  // ---------- actions ----------
  function keepWords(on) {
    try { if (on) sessionStorage.setItem(KEPT, JSON.stringify({ kind, about })); else sessionStorage.removeItem(KEPT); } catch (_) {}
  }
  function remember() {
    try { localStorage.setItem(keep(), JSON.stringify({ card: result.card, name: result.name, ms: result.ms, fallbackFrom: result.fallbackFrom, look, about })); return true; } catch (_) { return false; }
  }

  async function write() {
    if (request) return;
    if (!about) { drawFoot({ code: "input", message: K().empty }); $("[name=about]").focus(); return; }
    const mine = request = new AbortController();
    drawWriting();
    try {
      const payload = await call("POST", { kind, about, from: opts.ownerName || "" });
      if (request !== mine) return;
      const old = site() && result?.card?.photos;  // written again: the same photos, where they still fit
      if (old) payload.card.photos = Object.fromEntries(Object.entries(old).filter(([slot]) => /^[a-z]+$/.test(slot)));
      result = { card: payload.card, name: payload.name, ms: payload.ms, fallbackFrom: payload.fallbackFrom, fresh: true };
      look = payload.card.look;
      remember();
      if (opts.check) { if (!passed) { passed = true; keepWords(false); opts.onPassed?.(); } drawDone(); return; }
      drawResult();
      setScreen("wide");
      fullSize(true);
      play(true);
    } catch (error) {
      if (request !== mine) return;
      if (result) { drawResult(); if (!mine.signal.aborted) $(".starter-foot").insertAdjacentHTML("afterbegin", `<div class="starter-note" role="alert"><b>The ${K().thing} wasn’t changed</b><span>${esc(error.message)}</span></div>`); }
      else {
        const offline = !error.code && /fetch|network|load failed/i.test(error.message);
        const message = offline ? "RuXt stopped answering. Check that it is still running, then try again." : error.message;
        if (opts.check && !mine.signal.aborted && error.code !== "input") { keepWords(true); drawTrouble(offline ? "offline" : error.code, message); return; }
        if (!$("form")) drawForm();
        if (mine.signal.aborted) drawFoot(); else drawFoot({ code: error.code, message });
      }
      const box = $("[name=about]");
      if (box) box.readOnly = false;
      (error.code === "input" ? box : $(".starter-go"))?.focus();
    } finally {
      clearInterval(clock);
      if (request === mine) request = null;
    }
  }

  function download(url, type) {
    const name = K().file(result.card).replace(/[\\/:*?"<>|.…]+/g, " ").trim();
    Object.assign(document.createElement("a"), { href: url, download: `${name}.${type}` }).click();
    if (type === "png") opts.toast?.("Picture saved to your Downloads folder.");
  }
  // A website is saved as a ZIP with one HTML file per page, its style and its pictures.
  let saving = "";
  function saveSite() {
    if (saving) return;
    saving = `${Date.now()}`;
    const button = $("[data-do=save]");
    button.disabled = true; button.textContent = "Saving…";
    tell({ files: saving });
    const mine = saving;
    setTimeout(() => { if (saving === mine) finishSave({ error: "the pages were not ready in time" }); }, 60000);
  }
  function finishSave({ files, error }) {
    saving = "";
    const button = $("[data-do=save]");
    if (button) { button.disabled = false; button.textContent = `Save ${K().thing}`; }
    if (error || !files) { opts.toast?.(`The website could not be saved: ${error || "no pages came back"}.`); return; }
    const folder = K().file(result.card).replace(/[\\/:*?"<>|.…]+/g, " ").trim() || "Website";
    const url = URL.createObjectURL(zip(Object.entries(files).map(([name, data]) => [`${folder}/${name}`, typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data)])));
    download(url, "zip");
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    opts.toast?.("Saved to your Downloads folder. Open the ZIP, then index.html.");
  }
  function zip(files) {  // plain storage: the pictures are compressed already
    const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
    const now = new Date(), time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), day = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const parts = [], index = [];
    let at = 0;
    const record = (sizes, values) => { const view = new DataView(new ArrayBuffer(sizes.reduce((a, b) => a + b, 0))); let o = 0; sizes.forEach((size, k) => { if (size === 2) view.setUint16(o, values[k], true); else view.setUint32(o, values[k], true); o += size; }); return new Uint8Array(view.buffer); };
    for (const [name, data] of files) {
      const path = new TextEncoder().encode(name);
      let crc = 0xFFFFFFFF;
      for (const byte of data) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
      crc = (crc ^ 0xFFFFFFFF) >>> 0;
      const same = [20, 0x0800, 0, time, day, crc, data.length, data.length, path.length, 0];
      parts.push(record([4, 2, 2, 2, 2, 2, 4, 4, 4, 2, 2], [0x04034b50, ...same]), path, data);
      index.push(record([4, 2, 2, 2, 2, 2, 2, 4, 4, 4, 2, 2, 2, 2, 2, 4, 4], [0x02014b50, 20, ...same, 0, 0, 0, 0, at]), path);
      at += 30 + path.length + data.length;
    }
    const size = index.reduce((sum, part) => sum + part.length, 0);
    return new Blob([...parts, ...index, record([4, 2, 2, 2, 2, 4, 4, 2], [0x06054b50, 0, 0, files.length, files.length, size, at, 0])], { type: "application/zip" });
  }

  function save() {
    if (site()) { saveSite(); return; }
    const url = URL.createObjectURL(new Blob([cardFile(result.card, false)], { type: "text/html" }));
    download(url, "html");
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    opts.toast?.(`Saved to your Downloads folder. ${kind === "invitation" ? "Send that file to your guests." : "Open the file to play the card."}`);
  }

  let away = false;  // left to set up an AI server
  function close() {
    request?.abort();
    request = null;
    saving = "";
    clearInterval(clock);
    dialog?.close();
  }

  let tint = 0;
  function setEditing(on) {
    if (!site()) return;
    editing = on;
    tell({ edit: on });
    const button = $("[data-do=edit]");
    if (button) { button.textContent = on ? "Done editing" : "Edit texts and photos"; button.setAttribute("aria-pressed", String(on)); $(".starter-tip").hidden = !on; }
  }
  // A website is shown at the size of a real screen and scaled to fit; a phone keeps its own size.
  let screen = "wide";
  function fitFrame() {
    const frame = $("iframe"), stage = $(".starter-stage");
    if (!frame) return;
    stage.classList.toggle("site", site());
    stage.classList.toggle("phone", site() && screen === "phone");
    const { clientWidth: w, clientHeight: h } = $(".starter-view");
    const scale = site() && screen === "wide" && w < 1180 && w > 480 ? w / 1180 : 1;
    Object.assign(frame.style, scale < 1 ? { width: "1180px", height: `${h / scale}px`, transform: `scale(${scale})` } : { width: "", height: "", transform: "" });
  }
  function setScreen(next) {
    screen = next;
    for (const button of dialog.querySelectorAll(".starter-bar [aria-pressed]")) button.setAttribute("aria-pressed", String(button.dataset.do === next));
    fitFrame();
  }
  function fullSize(on) {
    dialog.classList.toggle("full", on);
    $(".starter-name").textContent = on && !opts.check ? K().title(result.card) : "";
    $("[data-do=side]").hidden = !on || Boolean(opts.check);
    $(".starter-shut").hidden = !on;
    fitFrame();
    (on ? $(".starter-shut") : $("[data-do=full]"))?.focus({ preventScroll: true });
  }

  // Closing a finished piece of work: it shows that RuXt works, so the next stop is the dashboard.
  function askLeave() {
    if (!result) { close(); return; }
    if ($(".starter-ask")) return;
    const back = document.activeElement;
    const ask = document.createElement("div");
    ask.className = "starter-ask";
    ask.innerHTML = `<div role="alertdialog" aria-modal="true" aria-labelledby="starter-ask-title" aria-describedby="starter-ask-text">
      <span class="starter-ask-mark">${CHECK}</span>
      <h2 id="starter-ask-title">It seems everything works fine</h2>
      <p id="starter-ask-text"${opts.check ? " hidden" : ""}>Your ${K().thing} is ready. You can make more any time from Home.</p>
      <button type="button" class="starter-go" data-do="close">Take me to my RuXt dashboard</button>
      <button type="button" class="starter-plain" data-do="stay">Keep looking at my ${K().thing}</button></div>`;
    ask.back = back;
    $(".starter-body").inert = true;
    dialog.append(ask);
    ask.querySelector("[data-do=close]").focus();
  }
  function stay() {
    const ask = $(".starter-ask");
    if (!ask) return;
    $(".starter-body").inert = false;
    ask.remove();
    (ask.back?.isConnected ? ask.back : $(".starter-shut"))?.focus?.({ preventScroll: true });
  }

  function wire() {
    new ResizeObserver(fitFrame).observe($(".starter-view"));
    // Esc does the same as Close. Browsers close a dialog on a second Esc whatever "cancel" says, so the key is taken first.
    const escape = (event) => {
      event.preventDefault();
      if ($(".starter-ask")) stay(); else if (result && !request) askLeave(); else if (!opts.check) close();
    };
    dialog.addEventListener("keydown", (event) => { if (event.key === "Escape" && !event.isComposing) escape(event); });
    dialog.addEventListener("cancel", escape);
    dialog.addEventListener("click", (event) => {
      const action = event.target.closest("[data-do]")?.dataset.do;
      if (action === "close") close();
      if (action === "leave") askLeave();
      if (action === "stay") stay();
      if (action === "open") { setScreen("wide"); fullSize(true); play(true); }
      if (action === "cancel") request?.abort();
      if (action === "save") save();
      if (action === "picture") $("iframe").contentWindow.postMessage({ ruxtCard: { picture: true } }, "*");
      if (action === "rewrite") { setEditing(false); write(); }
      if (action === "edit") setEditing(!editing);
      if (action === "full") fullSize(true);
      if (action === "side") fullSize(false);
      if (action === "wide" || action === "phone") setScreen(action);
      if (action === "start") { const next = event.target.closest("[data-do]").dataset.kind; if (next !== kind) about = ""; useKind(next); drawForm(); }
      if (action === "last") {
        const next = event.target.closest("[data-do]").dataset.kind, last = lastMade(next);
        if (!last) return;
        result = { ...last, fresh: false }; look = last.look || last.card.look || ""; about = String(last.about || "");
        useKind(next); drawResult(); setScreen("wide"); fullSize(true);
      }
      if (action === "again") write();
      if (action === "tasks") { setEditing(false); result = null; about = ""; look = ""; keepWords(false); drawTasks(); play(); }
      if (action === "servers") { if (opts.check) keepWords(true); away = true; close(); opts.openServers?.(); }
    });
    dialog.addEventListener("submit", (event) => { event.preventDefault(); if (!result && writer?.ready) write(); });
    dialog.addEventListener("input", (event) => {
      const { name, value } = event.target;
      if (name === "look") { look = value; if (result) remember(); if (site() && result) result.card.look = look; tell({ look }); return; }
      if (name === "color" && result) { result.card.color = value; clearTimeout(tint); tint = setTimeout(() => { remember(); tell({ color: value }); }, 120); return; }
      if (name === "about") about = value.trim();
    });
    dialog.addEventListener("change", (event) => {  // edited words: play the card again with them
      const { name, value } = event.target;
      if (!result) return;
      if (name.startsWith("facts.")) { result.card.facts[name.slice(6)] = value.trim(); remember(); play(); return; }
      if (name.startsWith("words.")) { result.card.words[name.slice(6)] = value.trim(); remember(); play(); return; }
      if (["day", "time", "place", "contact"].includes(name)) {
        const card = result.card, day = $("[name=day]").value || card.start.slice(0, 10), time = $("[name=time]").value;
        $("[name=day]").value = day;
        if (name === "day" || name === "time") {  // the end moves along, so the event stays as long as it was
          const next = time ? `${day}T${time}` : day, two = (n) => String(n).padStart(2, "0");
          if (card.end.length > 10 && card.start.length > 10 && time) {
            const end = new Date(new Date(next).getTime() + (new Date(card.end) - new Date(card.start)));
            card.end = `${end.getFullYear()}-${two(end.getMonth() + 1)}-${two(end.getDate())}T${two(end.getHours())}:${two(end.getMinutes())}`;
          } else card.end = "";
          card.start = next;
        }
        if (name === "place") { const old = card.place; card.place = value.trim() || old; event.target.value = card.place; if (card.place !== old && card.map) card.map = card.place; }
        if (name === "contact") card.contact = value.trim();
        remember(); play(); return;
      }
      if (!["title", "message", "notes", "secret"].includes(name)) return;
      // A text left empty, or a wish left out, keeps what the AI wrote: the card needs all of them.
      const lines = value.split("\n").map((item) => item.trim()).filter(Boolean), old = result.card[name];
      result.card[name] = name === "message" ? (lines.length ? lines.slice(0, K().lines.message) : old) : name === "notes" ? [...lines, ...old.slice(lines.length)].slice(0, K().lines.notes) : value.trim() || old;
      event.target.value = [].concat(result.card[name]).join("\n");
      remember();
      play();
    });
    dialog.addEventListener("close", () => { request?.abort(); request = null; clearInterval(clock); dialog.remove(); dialog = null; frameReady = false; opts.onClose?.({ passed, away }); });
  }

  async function open(options = {}) {
    if (dialog) return;
    opts = options;
    writer = null;
    result = null;
    passed = false;
    away = false;
    about = "";
    look = "";
    frameReady = false;
    editing = false;
    screen = "wide";
    kind = KINDS[options.kind] ? options.kind : "birthday";
    if (options.check) try {
      const kept = JSON.parse(sessionStorage.getItem(KEPT) || "null");
      if (KINDS[kept?.kind]) { kind = kept.kind; about = String(kept.about || ""); }
    } catch (_) {}
    dialog = document.createElement("dialog");
    dialog.className = options.check ? "starter check" : "starter";
    dialog.setAttribute("aria-labelledby", "starter-title");
    // The card runs sandboxed: its scripts can't reach RuXt, whatever words it is given.
    dialog.innerHTML = `<div class="starter-body"><div class="starter-side"></div><div class="starter-stage"><div class="starter-bar"><div role="group" aria-label="Screen size"><button type="button" data-do="wide" aria-pressed="true">Computer</button><button type="button" data-do="phone" aria-pressed="false">Phone</button></div><strong class="starter-name"></strong><button type="button" data-do="side" hidden>Edit or save</button><button type="button" class="starter-shut" data-do="leave" hidden><span aria-hidden="true">✕</span> Close</button></div><div class="starter-view"><iframe title="Preview" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads" allow="autoplay *; clipboard-write *; web-share *"></iframe></div></div></div>`;
    document.body.append(dialog);
    wire();
    dialog.showModal();
    drawTasks();
    const mine = dialog;
    useKind(kind);
    writer = await call("GET").catch((error) => ({ ready: false, name: "", error: error.message }));
    if (dialog !== mine) return;
    if (!result && !request) drawFoot();
  }

  window.RuxtStarters = { open };
})();
