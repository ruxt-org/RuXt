/* RuXt Games — redesigned hub, setup drawer and arena for all six games.
   Game rules and the chess engine come from app.js via window.RuxtGamesBridge;
   this file owns the interface, match flow, commentary and local stats. */
(() => {
  "use strict";
  const STORE_KEY = "ruxt.games.v1";
  const FILES = "abcdefgh";
  const GLYPH = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
  const PIECE_NAME = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };
  const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const START_COUNT = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  const DIFFICULTY = { relaxed: { label: "Relaxed", random: 0.45, help: "plays casually and sometimes misses tactics. Good for learning." }, balanced: { label: "Balanced", random: 0.12, help: "plays solid moves and occasionally takes a risk." }, sharp: { label: "Sharp", random: 0, help: "always plays its strongest move. Expect a real fight." } };
  const SPEEDS = [0.5, 1, 2, 4];
  const CLOCK_MS = 10 * 60 * 1000;

  const B = () => window.RuxtGamesBridge;
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const $ = (selector, root = document) => root.querySelector(selector);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const sqName = (index) => FILES[index % 8] + (8 - Math.floor(index / 8));
  const sideOf = (piece) => (!piece ? null : piece === piece.toUpperCase() ? 0 : 1);
  /* Custom drawn chess pieces (viewBox 0 0 100 100). Each entry is SVG markup drawn
     with currentColor-free fills so both colours share one shape. */
  const PIECE_SVG = {
    p: '<path class="f" d="M50 18a12 12 0 0 1 7.6 21.3C63 42.4 66 47 66 52H34c0-5 3-9.6 8.4-12.7A12 12 0 0 1 50 18z"/><path class="f" d="M38 52h24c0 8 3 15 8 21H30c5-6 8-13 8-21z"/><path class="f" d="M24 74h52a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4H24a4 4 0 0 1-4-4v-6a4 4 0 0 1 4-4z"/>',
    r: '<path class="f" d="M27 16h9v7h7v-7h14v7h7v-7h9v19l-7 5H34l-7-5z"/><path class="f" d="M35 40h30l3 32H32z"/><path class="f" d="M27 72h46l3 5H24z"/><path class="f" d="M22 77h56a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H22a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3z"/><path class="l" d="M35 40h30M33 60h34"/>',
    n: '<path class="f" d="M30 74c1-14 7-22 17-28-6 1-11 4-16 9l-5-4c-4-3-4-8-1-12l14-17 1-9 8 6c16 1 28 13 30 30 2 10 0 18-3 25z"/><path class="f" d="M24 74h54a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H24a3 3 0 0 1-3-3v-8a3 3 0 0 1 3-3z"/><circle class="e" cx="45" cy="31" r="3"/><path class="l" d="M60 26c8 6 12 16 11 28M28 46l5-3"/>',
    b: '<circle class="f" cx="50" cy="13" r="5"/><path class="f" d="M50 18c11 8 17 18 17 28 0 8-6 13-17 13S33 54 33 46c0-10 6-20 17-28z"/><path class="l" d="M55 30l-9 11"/><path class="f" d="M38 58h24l4 15H34z"/><path class="f" d="M22 73h56a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H22a3 3 0 0 1-3-3v-8a3 3 0 0 1 3-3z"/>',
    q: '<circle class="f" cx="18" cy="26" r="5"/><circle class="f" cx="34" cy="17" r="5"/><circle class="f" cx="50" cy="13" r="5"/><circle class="f" cx="66" cy="17" r="5"/><circle class="f" cx="82" cy="26" r="5"/><path class="f" d="M18 30l12 30 4-38 10 34 6-38 6 38 10-34 4 38 12-30-8 34H26z"/><path class="f" d="M26 64h48l3 9H23z"/><path class="f" d="M22 73h56a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H22a3 3 0 0 1-3-3v-8a3 3 0 0 1 3-3z"/>',
    k: '<path class="f" d="M46 8h8v7h7v8h-7v8h-8v-8h-7v-8h7z"/><path class="f" d="M50 31c6 0 9 4 9 9 8-6 22-4 22 8 0 7-5 12-10 16H29c-5-4-10-9-10-16 0-12 14-14 22-8 0-5 3-9 9-9z"/><path class="f" d="M28 64h44l3 9H25z"/><path class="f" d="M22 73h56a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H22a3 3 0 0 1-3-3v-8a3 3 0 0 1 3-3z"/><path class="l" d="M50 40v24"/>'
  };
  const pieceSvg = (piece) => `<svg viewBox="0 0 100 100" aria-hidden="true">${PIECE_SVG[piece.toLowerCase()]}</svg>`;
  const glyph = (piece) => `<span class="gx-pc ${sideOf(piece) === 0 ? "w" : "b"}">${pieceSvg(piece)}</span>`;
  const fmtClock = (ms) => { const total = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`; };
  const fmtDuration = (ms) => { const total = Math.max(0, Math.round(ms / 1000)); const h = Math.floor(total / 3600); const m = Math.floor((total % 3600) / 60); const s = total % 60; return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`; };
  const ago = (at) => { const diff = Date.now() - at; const min = Math.round(diff / 60000); if (min < 1) return "just now"; if (min < 60) return `${min} min ago`; const h = Math.round(min / 60); if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`; const d = Math.round(h / 24); return d === 1 ? "yesterday" : `${d} days ago`; };

  const I = {
    play: '<path d="M7 4l13 8-13 8z"/>', eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', left: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
    volume: '<path d="M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>', mute: '<path d="M11 5L6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>', flip: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
    scale: '<path d="M12 3v18M7 21h10M5 7h14M5 7l-3 6a3 3 0 0 0 6 0zM19 7l-3 6a3 3 0 0 0 6 0z"/>', flag: '<path d="M4 22V4M4 4h13l-2 4 2 4H4"/>',
    first: '<path d="M6 5v14M18 6l-8 6 8 6z"/>', prev: '<path d="M15 6l-6 6 6 6"/>', next: '<path d="M9 6l6 6-6 6"/>', last: '<path d="M18 5v14M6 6l8 6-8 6z"/>',
    pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>', x: '<path d="M18 6L6 18M6 6l12 12"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', swords: '<path d="M14.5 17.5L3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M9.5 6.5L14 2h3v3l-4.5 4.5M5 14l-2 2 2 2 2-2"/>',
    swap: '<path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>', trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>', plus: '<path d="M12 5v14M5 12h14"/>', handshake: '<path d="M8 12l3 3 6-6M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>'
  };
  const icon = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[name] || ""}</svg>`;

  /* ---------- storage ---------- */
  function load() {
    try {
      const data = { totals: { w: 0, l: 0, d: 0 }, vs: {}, recent: [], streak: 0, muted: false, saved: null, ...JSON.parse(localStorage.getItem(STORE_KEY) || "{}") };
      if (!data.games) { data.games = {}; (data.recent || []).forEach((r) => { if (!/^(Chess|Tic-tac-toe|Connect Four|Checkers|Word duel|Logic grid) vs /.test(r.title || "")) return; data.games[r.game] ||= { w: 0, l: 0, d: 0 }; data.games[r.game][r.result] += 1; }); }
      return data;
    }
    catch (_) { return { totals: { w: 0, l: 0, d: 0 }, vs: {}, recent: [], streak: 0, muted: false, saved: null }; }
  }
  function save(data) { try { localStorage.setItem(STORE_KEY, JSON.stringify(data)); } catch (_) { /* storage full or blocked: stats are best-effort */ } }
  let store = load();

  /* ---------- agents ---------- */
  const HINTS = { chess: /chess/i, checkers: /checker|draughts/i, "tic-tac-toe": /tic.?tac|game/i, "connect-four": /connect|game/i, "word-duel": /word|vocab|language|writ/i, "logic-grid": /logic|memory|puzzle|game/i };
  const FEATURE_ORDER = ["chess", "checkers", "word-duel", "connect-four", "logic-grid", "tic-tac-toe"];
  const FEATURE_HEAD = { chess: (n) => `Outthink <span class="gx-serif">${n}</span> at chess.`, checkers: (n) => `Out-jump <span class="gx-serif">${n}</span> at checkers.`, "word-duel": (n) => `Out-word <span class="gx-serif">${n}</span> in a word duel.`, "connect-four": (n) => `Drop four before <span class="gx-serif">${n}</span> does.`, "logic-grid": (n) => `Out-remember <span class="gx-serif">${n}</span>.`, "tic-tac-toe": (n) => `Beat <span class="gx-serif">${n}</span> at tic-tac-toe.` };
  const FEATURE_LEAD = { chess: "Choose your side and difficulty, then make your first move.", checkers: "Captures are required and jumps chain. Crown a king to turn the game.", "word-duel": "Claim the best words, build category combos and deny the high-value picks.", "connect-four": "Build threats from the middle and block the diagonal before it lands.", "logic-grid": "Flip cards, remember where they were and match every pair first.", "tic-tac-toe": "Three in a row. Play a single game or a best-of-3 series." };
  /* Which game and agent the hub features: the first game, in FEATURE_ORDER, that has an
     agent suited to it. With no specialist installed, the card becomes a general invitation. */
  function featuredPick() {
    for (const game of FEATURE_ORDER) { const rec = pool(game).recommended; if (rec.length) return { game, agent: rec[0], partner: rec[1] || orderedAgents(game).find((a) => a.id !== rec[0].id) || null, special: true }; }
    const all = orderedAgents("chess"); return all.length ? { game: null, agent: all[0], partner: all[1] || null, special: false } : null;
  }
  function pool(gameId = "chess") {
    const override = window.RuxtGames?.__agents;
    if (Array.isArray(override)) { const hint = HINTS[gameId]; const all = override; const fits = (a) => Boolean(hint) && hint.test(`${a.name} ${a.role} ${a.id}`); return { recommended: all.filter(fits), others: all.filter((a) => !fits(a)), all }; }
    try { return B()?.agents(gameId) || { recommended: [], others: [], all: [] }; } catch (_) { return { recommended: [], others: [], all: [] }; }
  }
  const orderedAgents = (gameId = "chess") => { const p = pool(gameId); return [...p.recommended, ...p.others]; };
  const findAgent = (id) => pool("chess").all.find((agent) => agent.id === id) || null;
  const asPlayer = (agent) => ({ kind: "agent", id: agent.id, name: agent.name || "Agent", image: agent.image || "", role: agent.role || agent.type || "" });
  function humanPlayer() { const first = (() => { try { return B()?.owner().first || ""; } catch (_) { return ""; } })(); return { kind: "human", id: "human", name: "You", initial: (first[0] || "Y").toUpperCase() }; }
  function initials(name) { const parts = String(name || "?").replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/).filter(Boolean); return ((parts[0]?.[0] || "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase(); }
  function avatar(player, extra = "") {
    if (!player) return `<span class="gx-av ${extra}">?</span>`;
    if (player.kind === "human") return `<span class="gx-av ${extra}" style="background:#5550D6;color:#fff">${esc(player.initial || "Y")}</span>`;
    if (player.image) return `<img class="gx-av ${extra}" src="${esc(player.image)}" alt="" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'gx-av ${extra}',textContent:'${esc(initials(player.name))}'}))" />`;
    const hue = [...String(player.id || player.name)].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 360;
    return `<span class="gx-av ${extra}" style="background:hsl(${hue} 70% 92%);color:hsl(${hue} 45% 34%)">${esc(initials(player.name))}</span>`;
  }

  /* ---------- sound ---------- */
  let audio = null;
  function tick(kind = "move") {
    try {
      if (store.muted || B()?.soundEnabled?.() === false) return;
      audio ||= new (window.AudioContext || window.webkitAudioContext)();
      const osc = audio.createOscillator(); const gain = audio.createGain();
      osc.type = "triangle"; osc.frequency.value = kind === "capture" ? 220 : kind === "end" ? 523 : 330;
      gain.gain.setValueAtTime(0.0001, audio.currentTime); gain.gain.exponentialRampToValueAtTime(0.12, audio.currentTime + 0.01); gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + (kind === "end" ? 0.5 : 0.09));
      osc.connect(gain).connect(audio.destination); osc.start(); osc.stop(audio.currentTime + 0.55);
    } catch (_) { /* audio unavailable */ }
  }

  /* ---------- catalog and mini art ---------- */
  function miniChess(sq = 15) { return `<div style="transform:perspective(500px) rotateX(38deg) rotateZ(-20deg);filter:drop-shadow(0 20px 18px #0008)">${boardHtml({ board: fenToBoard("r.bqkb.r/pppp.ppp/..n..n../....p.../..B.P.../.....N../PPPP.PPP/RNBQK..R"), sq, coords: false })}</div>`; }
  function miniTTT() { const X = '<svg viewBox="0 0 24 24" width="26" height="26" stroke="#fff" stroke-width="3.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>'; const O = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#9FF0DA" stroke-width="3.2"><circle cx="12" cy="12" r="7"/></svg>'; return `<div style="display:grid;grid-template-columns:repeat(3,40px);gap:6px;position:relative">${[X, O, "", "", X, O, O, "", X].map((v) => `<div style="height:40px;border-radius:10px;background:#ffffff1f;border:1px solid #ffffff2a;display:grid;place-items:center">${v}</div>`).join("")}<svg style="position:absolute;inset:0" viewBox="0 0 132 132"><path d="M14 14L118 118" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".9"/></svg></div>`; }
  function miniC4() { return `<div style="display:grid;grid-template-columns:repeat(7,16px);gap:4px;padding:7px;border-radius:12px;background:#2E2B96;box-shadow:0 14px 24px #0006">${".........................A.....BA.....BAB...ABBAA.".split("").slice(0, 42).map((v) => `<i style="width:16px;height:16px;border-radius:50%;background:${v === "A" ? "#F0A030" : v === "B" ? "#E5485D" : "#14102e"}"></i>`).join("")}</div>`; }
  function miniCk() { const p = { "01": "b", "03": "b", "05": "b", "07": "b", "10": "b", "12": "b", "14": "b", "16": "b", "52": "r", "54": "r", "61": "r", "63": "r", "65": "r", "67": "r", "70": "r", "72": "r" }; let h = ""; for (let r = 0; r < 8; r += 1) for (let c = 0; c < 8; c += 1) { const k = p[`${r}${c}`]; h += `<div style="width:15px;height:15px;background:${(r + c) % 2 ? "#5C4030" : "#E7D3AE"};display:grid;place-items:center">${k ? `<i style="width:11px;height:11px;border-radius:50%;background:${k === "r" ? "#D63A3A" : "#1d1714"}"></i>` : ""}</div>`; } return `<div style="display:grid;grid-template-columns:repeat(8,15px);border-radius:4px;overflow:hidden;transform:perspective(500px) rotateX(38deg) rotateZ(18deg);filter:drop-shadow(0 18px 16px #0008)">${h}</div>`; }
  function miniWord() { return `<div style="display:grid;grid-template-columns:repeat(3,54px);gap:6px">${[["REEF", "y"], ["ORCA", ""], ["TIDE", "a"], ["KELP", ""], ["WAVE", "y"], ["PEARL", "a"]].map(([t, c]) => `<div style="height:34px;border-radius:8px;display:grid;place-items:center;font:700 11px Inter,system-ui,sans-serif;letter-spacing:.5px;background:${c === "y" ? "#fff" : c === "a" ? "#F7C98E" : "#ffffff26"};color:${c ? "#2b1f5c" : "#fff"};box-shadow:0 2px 0 #0003">${t}</div>`).join("")}</div>`; }
  function miniLogic() { return `<div style="display:grid;grid-template-columns:repeat(4,30px);gap:6px">${["?", "◆", "?", "?", "●", "?", "◆", "?"].map((v) => `<div style="height:38px;border-radius:8px;display:grid;place-items:center;font-size:15px;background:${v === "?" ? "#ffffff22" : "#fff"};color:${v === "?" ? "#ffffff99" : "#1d7a50"};border:1px solid #ffffff30">${v}</div>`).join("")}</div>`; }
  const GAMES = [
    { id: "chess", name: "Chess", cat: "Strategy", time: "10–20 min", desc: "Command a full board against a patient teacher or a sharp attacker.", bg: "radial-gradient(circle at 70% 40%,#B47A45,#5a3820 55%,#2a1a10)", art: () => miniChess(), icon: "♞︎", color: "#6b4227" },
    { id: "tic-tac-toe", name: "Tic-tac-toe", cat: "Quick", time: "1 min", desc: "Three in a row. Quick matches you can finish in a minute.", bg: "linear-gradient(140deg,#1F8A7A,#195E73 60%,#1B3F63)", art: miniTTT, icon: "✕", color: "#195E73" },
    { id: "connect-four", name: "Connect Four", cat: "Quick", time: "3 min", desc: "Drop discs, build threats and block the diagonal before it is too late.", bg: "linear-gradient(140deg,#5B57E0,#3A35B0 55%,#25217A)", art: miniC4, icon: "●", color: "#3A35B0" },
    { id: "checkers", name: "Checkers", cat: "Strategy", time: "8 min", desc: "Capture, chain jumps and crown your kings on a classic wood board.", bg: "linear-gradient(140deg,#C9423F,#8E2431 60%,#4E1620)", art: miniCk, icon: "◉", color: "#8E2431" },
    { id: "word-duel", name: "Word duel", cat: "Words", time: "5 min", desc: "Claim themed words, build category combos and deny the best plays.", bg: "linear-gradient(140deg,#8C54E8,#6234C4 60%,#3E1F8C)", art: miniWord, icon: "Aa", color: "#6234C4" },
    { id: "logic-grid", name: "Logic grid", cat: "Memory", time: "4 min", desc: "Flip cards, remember positions and match every pair first.", bg: "linear-gradient(140deg,#2D9B62,#1F7148 60%,#134A31)", art: miniLogic, icon: "▦", color: "#1F7148" }
  ];

  /* ---------- board ---------- */
  function fenToBoard(fen) { return fen.split("/").join("").split("").map((ch) => (ch === "." ? "" : ch)); }
  function visualIndex(index, flipped) { return flipped ? 63 - index : index; }
  function boardHtml({ board, sq, flipped = false, last = null, selected = null, legal = [], caps = [], check = null, hint = null, interactive = false, coords = true, movable = [] }) {
    let cells = "";
    for (let v = 0; v < 64; v += 1) {
      const index = visualIndex(v, flipped); const vr = Math.floor(v / 8); const vc = v % 8; const piece = board[index];
      const cls = ["gx-sq", (Math.floor(index / 8) + (index % 8)) % 2 ? "d" : "l"];
      if (last && (last.from === index || last.to === index)) cls.push("last");
      if (selected === index) cls.push("sel");
      if (legal.includes(index)) cls.push(caps.includes(index) ? "cap" : "lg");
      if (check === index) cls.push("chk");
      if (hint && (hint.from === index || hint.to === index)) cls.push("hint");
      if (interactive && (legal.includes(index) || movable.includes(index))) cls.push("can");
      let inner = piece ? glyph(piece) : "";
      if (coords) { if (vc === 0) inner += `<span class="gx-co r">${8 - Math.floor(index / 8)}</span>`; if (vr === 7) inner += `<span class="gx-co f">${FILES[index % 8]}</span>`; }
      const label = `${sqName(index)}${piece ? `, ${sideOf(piece) === 0 ? "white" : "black"} ${PIECE_NAME[piece.toLowerCase()]}` : ""}`;
      cells += interactive ? `<button type="button" class="${cls.join(" ")}" data-sq="${index}" aria-label="${label}">${inner}</button>` : `<div class="${cls.join(" ")}">${inner}</div>`;
    }
    let arrow = "";
    if (hint) {
      const pt = (index) => { const v = visualIndex(index, flipped); return [(v % 8) * 100 + 50, Math.floor(v / 8) * 100 + 50]; };
      const [x1, y1] = pt(hint.from); const [x2, y2] = pt(hint.to); const len = Math.hypot(x2 - x1, y2 - y1) || 1; const ex = x2 - ((x2 - x1) / len) * 30; const ey = y2 - ((y2 - y1) / len) * 30;
      arrow = `<svg class="gx-arrow" viewBox="0 0 800 800"><defs><marker id="gxah" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3.2" markerHeight="3.2" orient="auto"><path d="M0 0L10 5 0 10z" fill="#2F9E6B"/></marker></defs><line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke="#2F9E6B" stroke-width="18" stroke-linecap="round" opacity=".85" marker-end="url(#gxah)"/></svg>`;
    }
    return `<div class="gx-board" style="${sq ? `--sq:${sq}px` : ""}">${cells}${arrow}</div>`;
  }

  /* ---------- chess helpers on top of the engine ---------- */
  const engine = () => B().chess;
  const sessLike = (s, turn = s.turn) => ({ board: s.board, turn, chessRights: s.rights, mode: "gx" });
  /* En passant is not in the shared engine, so it is added here. ep is the square a pawn
     skipped over on its double step; it can be captured on the very next move only. */
  function epMovesFor(board, ep, side) {
    if (ep == null) return [];
    const pawn = side === 0 ? "P" : "p"; const victim = side === 0 ? ep + 8 : ep - 8; const epRow = Math.floor(ep / 8);
    if (epRow !== (side === 0 ? 2 : 5) || board[victim] !== (side === 0 ? "p" : "P") || board[ep]) return [];
    return [victim - 1, victim + 1].filter((from) => from >= 0 && from < 64 && Math.floor(from / 8) === Math.floor(victim / 8) && board[from] === pawn)
      .filter((from) => { const copy = [...board]; copy[ep] = pawn; copy[from] = ""; copy[victim] = ""; return !engine().inCheck(copy, side); })
      .map((from) => ({ from, to: ep, ep: true, victim }));
  }
  /* the engine's move chooser, told about any en passant capture available right now */
  const chooseFor = (s) => engine().choose({ ...sessLike(s), epMoves: epMovesFor(s.board, s.ep, s.turn) });
  function legalFrom(s, from) { return [...engine().legal(sessLike(s), from, s.turn), ...epMovesFor(s.board, s.ep, s.turn).filter((m) => m.from === from).map((m) => m.to)]; }
  function allMoves(s, side = s.turn) { return [...engine().available(sessLike(s, side), side), ...(side === s.turn ? epMovesFor(s.board, s.ep, side) : [])]; }
  function inCheck(board, side) { return engine().inCheck(board, side); }
  function kingIndex(board, side) { return board.findIndex((p) => p === (side === 0 ? "K" : "k")); }
  function evalWhite(board) { try { return engine().score(board, 0); } catch (_) { return 0; } }
  function sanFor(s, from, to, promo) {
    const piece = s.board[from]; const type = piece.toLowerCase(); const target = s.board[to];
    if (type === "k" && Math.abs(to - from) === 2) return to > from ? "O-O" : "O-O-O";
    let san = "";
    if (type === "p") { if (target || from % 8 !== to % 8) san = `${FILES[from % 8]}x`; }
    else {
      san = type.toUpperCase();
      const rivals = s.board.map((p, i) => (p === piece && i !== from ? i : -1)).filter((i) => i >= 0 && legalFrom(s, i).includes(to));
      if (rivals.length) { const sameFile = rivals.some((i) => i % 8 === from % 8); const sameRank = rivals.some((i) => Math.floor(i / 8) === Math.floor(from / 8)); san += !sameFile ? FILES[from % 8] : !sameRank ? String(8 - Math.floor(from / 8)) : sqName(from); }
      if (target) san += "x";
    }
    san += sqName(to);
    if (type === "p" && [0, 7].includes(Math.floor(to / 8))) san += `=${(promo || "Q").toUpperCase()}`;
    return san;
  }
  const OPENINGS = [
    ["e4 e5 Nf3 Nc6 Bc4 Bc5", "Italian Game · Giuoco Piano"], ["e4 e5 Nf3 Nc6 Bc4 Nf6", "Two Knights Defence"], ["e4 e5 Nf3 Nc6 Bc4", "Italian Game"], ["e4 e5 Nf3 Nc6 Bb5", "Ruy Lopez"], ["e4 e5 Nf3 Nc6 d4", "Scotch Game"], ["e4 e5 Nf3 Nf6", "Petrov's Defence"], ["e4 e5 Nf3 d6", "Philidor Defence"], ["e4 e5 Nf3 Nc6", "King's Knight Opening"], ["e4 e5 f4", "King's Gambit"], ["e4 e5 Nc3", "Vienna Game"], ["e4 e5 Bc4", "Bishop's Opening"], ["e4 e5", "King's Pawn Game"],
    ["e4 c5 Nf3 d6", "Sicilian Defence · Open"], ["e4 c5 Nc3", "Sicilian Defence · Closed"], ["e4 c5", "Sicilian Defence"], ["e4 e6 d4 d5", "French Defence"], ["e4 e6", "French Defence"], ["e4 c6 d4 d5", "Caro-Kann Defence"], ["e4 c6", "Caro-Kann Defence"], ["e4 d5", "Scandinavian Defence"], ["e4 d6", "Pirc Defence"], ["e4 g6", "Modern Defence"], ["e4 Nf6", "Alekhine's Defence"], ["e4", "King's Pawn Opening"],
    ["d4 d5 c4 e6", "Queen's Gambit Declined"], ["d4 d5 c4 dxc4", "Queen's Gambit Accepted"], ["d4 d5 c4 c6", "Slav Defence"], ["d4 d5 c4", "Queen's Gambit"], ["d4 d5 Bf4", "London System"], ["d4 d5 Nf3", "Queen's Pawn Game"], ["d4 Nf6 c4 g6", "King's Indian Defence"], ["d4 Nf6 c4 e6", "Indian Defence"], ["d4 Nf6 Bf4", "London System"], ["d4 Nf6 c4", "Indian Game"], ["d4 f5", "Dutch Defence"], ["d4 d5", "Queen's Pawn Game"], ["d4", "Queen's Pawn Opening"],
    ["c4 e5", "English Opening · Reversed Sicilian"], ["c4", "English Opening"], ["Nf3", "Réti Opening"], ["b3", "Nimzo-Larsen Attack"], ["g3", "King's Fianchetto Opening"], ["f4", "Bird's Opening"]
  ];
  function openingName(history) {
    const sans = history.map((h) => h.san.replace(/[+#]/g, ""));
    for (const [line, name] of OPENINGS) { const parts = line.split(" "); if (parts.length <= sans.length && parts.every((p, i) => p === sans[i])) return name; }
    return history.length ? "Unnamed line" : "Starting position";
  }
  /* pieces taken so far, read from the move list (a promotion is not a capture), and the
     material balance read from the board (a promoted queen counts as a queen) */
  function captured(board, history = []) {
    const taken = history.map((h) => h.captured).filter(Boolean);
    const material = (side) => board.reduce((sum, p) => sum + (p && sideOf(p) === side ? VALUE[p.toLowerCase()] : 0), 0);
    return { byWhite: taken.filter((p) => sideOf(p) === 1).map((p) => p.toLowerCase()), byBlack: taken.filter((p) => sideOf(p) === 0).map((p) => p.toLowerCase()), diff: material(0) - material(1) };
  }

  /* ---------- commentary ---------- */
  const LINES = {
    start: ["Good luck. I'll try to make this interesting.", "Let's see what you've prepared.", "Ready when you are. Take your time."],
    startWhite: ["I'll open. Let's see how you answer.", "My move first. Here goes."],
    capture: ["I'll take that {piece} on {sq}.", "{san}. That {piece} was a little loose.", "Thanks for the {piece}. I'll put it to good use."],
    lost: ["You took my {piece}. I'll have to earn it back.", "Ouch, the {piece} on {sq}. I saw it a move too late.", "Nice capture. I'm rethinking my plan."],
    check: ["Check. Your king needs some attention.", "{san}. Mind the king.", "Check. Let's see how you get out of this."],
    checked: ["Check, noted. My king isn't going anywhere dramatic.", "You're pushing. I like it."],
    castle: ["Castling. My king is safer over here.", "{san}. King tucked away, rook joins the game."],
    promote: ["A new queen. That should change things.", "Promotion! That pawn walked a long way."],
    quiet: ["{san}. Building slowly.", "Improving my pieces before anything sharp.", "{san}, keeping things solid.", "Let's see if this pressure turns into something."],
    hint: ["Look at your {piece} on {from}. {to} looks promising.", "If I were you, I'd consider {san}.", "Try {san}. It keeps the initiative."],
    drawNo: ["I'd rather keep playing. There's still something in this position.", "Not yet. I think the game has more in it."],
    drawYes: ["A draw sounds fair. Well played."],
    undo: ["Taking it back? Sure, let's try that again."],
    agentWon: ["Good game. You had real ideas. The ending just got away from you.", "That one went my way. Rematch? I suspect you'll be sharper.", "Thanks for the game. You made me work for it."],
    agentLost: ["Well played. I didn't see that finish coming.", "You earned that one. I'd like a rematch.", "Clean win. I'm going to study what happened there."],
    draw: ["A draw. Neither of us found the knockout.", "Balanced to the end. A fair result."],
    beat: ["Good game, {peer}. That went my way.", "That's the result I was hoping for. Rematch, {peer}?"],
    beaten: ["Well played, {peer}. I'll get you next time.", "{peer} earned that one."]
  };
  function line(kind, ctx = {}) { return pick(LINES[kind] || [""]).replace(/\{(\w+)\}/g, (_, key) => ctx[key] ?? ""); }
  function comment(s, playerIndex, kind, ctx) {
    if (!s.options.commentary) return;
    const player = s.players[playerIndex]; if (!player || player.kind !== "agent") return;
    const text = line(kind, ctx); if (!text) return;
    s.feed.push({ p: playerIndex, text, ply: s.history.length, at: Date.now() }); if (s.feed.length > 30) s.feed.shift();
  }

  /* ---------- app state ---------- */
  const ui = { filter: "All", setup: null, session: null, timer: null, clockTimer: null, confirm: null, showResult: false };
  let root = null; let layer = null;

  function ensureLayer() {
    if (layer && document.body.contains(layer)) return layer;
    layer = document.createElement("div"); layer.className = "gx-layer"; layer.hidden = true; layer.setAttribute("role", "dialog"); layer.setAttribute("aria-modal", "true");
    document.body.appendChild(layer);
    layer.addEventListener("click", onLayerClick); layer.addEventListener("pointerdown", onPointerDown); layer.addEventListener("input", onLayerInput); layer.addEventListener("change", onLayerChange);
    return layer;
  }
  const reduceMotion = () => { try { return Boolean(B()?.reduceMotion?.()); } catch (_) { return false; } };

  /* ---------- hub: your record ---------- */
  const PLAY_TITLE = /^(Chess|Tic-tac-toe|Connect Four|Checkers|Word duel|Logic grid) vs /;
  const isPlayEntry = (r) => r.mode ? r.mode === "play" : PLAY_TITLE.test(r.title || "");
  function recordCard(totals, played, rate) {
    if (!played) return `<div class="gx-card gx-rec2 empty"><div class="gx-rec2-head"><span class="gx-eyebrow" style="font-size:10px">Your record</span><span class="gx-rec2-pill">No games yet</span></div>
      <div class="gx-rec2-main"><div class="gx-rec2-rate"><b>–</b><span>win rate</span></div><p>Play your first match. Wins, losses and your last five results show up here.</p></div><div class="gx-rec2-bar"><i class="n" style="flex:1"></i></div></div>`;
    const form = (store.recent || []).filter(isPlayEntry).slice(0, 5).reverse();
    const games = Object.entries(store.games || {}).map(([id, r]) => ({ id, ...r, n: r.w + r.l + r.d })).filter((g) => g.n >= 2 && g.w > g.l).sort((a, b) => (b.w - b.l) - (a.w - a.l) || b.w - a.w);
    const nameOf = (id) => pool("chess").all.find((a) => a.id === id)?.name || (store.recent || []).find((r) => r.oppId === id)?.title.split(" vs ")[1] || null;
    const rivals = Object.entries(store.vs || {}).map(([id, r]) => ({ id, ...r, name: nameOf(id) })).filter((r) => r.name && r.l > r.w).sort((a, b) => (b.l - b.w) - (a.l - a.w));
    let foot;
    if (store.streak >= 2) foot = `<span class="gx-rec2-hot">🔥 ${store.streak}-game win streak</span>`;
    else if (games[0]) { const g = games[0]; foot = `Best at <b>${esc(gameOf(g.id).name)}</b> · ${g.w}–${g.l}${g.d ? `–${g.d}` : ""}`; }
    else if (rivals[0]) { const r = rivals[0]; foot = `Toughest opponent: <b>${esc(r.name.split(" ")[0])}</b> · ${r.w}–${r.l}${r.d ? `–${r.d}` : ""}`; }
    else foot = `${played} game${played === 1 ? "" : "s"} played against your agents`;
    const pct = (n) => `${(n / played) * 100}%`;
    const word = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    return `<div class="gx-card gx-rec2"><div class="gx-rec2-head"><span class="gx-eyebrow" style="font-size:10px">Your record</span><span class="gx-rec2-pill">${word(played, "game", "games")}</span></div>
      <div class="gx-rec2-main"><div class="gx-rec2-rate"><b>${rate}<small>%</small></b><span>win rate</span></div>
        <div class="gx-rec2-form"><span>Last ${form.length}</span><div>${form.map((r) => `<i class="${r.result}" title="${esc(`${({ w: "Win", l: "Loss", d: "Draw" })[r.result]} · ${r.title}`)}">${({ w: "W", l: "L", d: "D" })[r.result]}</i>`).join("")}</div></div></div>
      <div class="gx-rec2-bar" role="img" aria-label="${word(totals.w, "win", "wins")}, ${word(totals.l, "loss", "losses")}, ${word(totals.d, "draw", "draws")}">${totals.w ? `<i class="w" style="flex-basis:${pct(totals.w)}"></i>` : ""}${totals.l ? `<i class="l" style="flex-basis:${pct(totals.l)}"></i>` : ""}${totals.d ? `<i class="d" style="flex-basis:${pct(totals.d)}"></i>` : ""}</div>
      <div class="gx-rec2-legend"><span><i class="w"></i><b>${totals.w}</b> ${totals.w === 1 ? "win" : "wins"}</span><span><i class="l"></i><b>${totals.l}</b> ${totals.l === 1 ? "loss" : "losses"}</span><span><i class="d"></i><b>${totals.d}</b> ${totals.d === 1 ? "draw" : "draws"}</span></div>
      <div class="gx-rec2-foot">${foot}</div></div>`;
  }

  /* ---------- hub ---------- */
  function renderHub() {
    root = document.getElementById("gxRoot"); if (!root || !B()) return;
    root.classList.toggle("gx-reduce", reduceMotion());
    store = load();
    const agents = orderedAgents("chess"); const pickF = featuredPick(); const featured = pickF?.agent || null;
    const fGame = pickF?.game ? gameOf(pickF.game) : null; const first = (a) => esc(a.name.split(" ")[0]);
    const saved = store.saved && store.saved.board ? store.saved : null;
    const totals = store.totals; const played = totals.w + totals.l + totals.d; const rate = played ? Math.round((totals.w / played) * 100) : 0;
    const rec = featured ? store.vs[featured.id] : null;
    const hero = featured
      ? (pickF.special
        ? `<span class="gx-tag">FEATURED · ${fGame.cat.toUpperCase()}</span><h2>${FEATURE_HEAD[fGame.id](esc(featured.name))}</h2><p>${esc(featured.role ? `${featured.role}. ` : "")}${FEATURE_LEAD[fGame.id]}</p>
        <div class="gx-hero-actions"><button class="gx-btn warm" data-act="game" data-mode="play" data-game="${fGame.id}" data-agent="${esc(featured.id)}">${icon("play")}Play now</button>${pickF.partner ? `<button class="gx-btn glass" data-act="game" data-mode="compete" data-game="${fGame.id}">${icon("eye")}Watch ${first(featured)} vs ${first(pickF.partner)}</button>` : ""}</div>`
        : `<span class="gx-tag">CHALLENGE AN AGENT</span><h2>Challenge <span class="gx-serif">${esc(featured.name)}</span> to a game.</h2><p>None of your agents is a game specialist yet, so any of them can play. Pick one of the six games below, or start a one-minute quick match.</p>
        <div class="gx-hero-actions"><button class="gx-btn warm" data-act="game" data-mode="play" data-game="tic-tac-toe" data-agent="${esc(featured.id)}">${icon("play")}Quick match</button><button class="gx-btn glass" data-act="browse-games">${icon("search")}Browse games</button></div>`)
        + `<div class="gx-hero-who">${avatar(asPlayer(featured))}${rec ? `Your record vs ${first(featured)}: ${rec.w}–${rec.l}${rec.d ? `–${rec.d}` : ""}` : `You haven't played ${first(featured)} yet`}</div>`
      : `<span class="gx-tag">GET STARTED</span><h2>Add an agent to <span class="gx-serif">start playing.</span></h2><p>Games are played against your own agents. Add or activate an agent, then come back to challenge it.</p><div class="gx-hero-actions"><button class="gx-btn warm" data-act="goto-agents">${icon("plus")}Add an agent</button></div>`;
    const savedGame = saved ? gameOf(saved.game || "chess") : null; const savedMini = saved && isMini(saved);
    const cont = saved
      ? `<div class="gx-card gx-cont"><div>${savedMini ? `<div class="gx-cont-art" style="background:${savedGame.bg}">${savedGame.icon}</div>` : boardHtml({ board: saved.board, sq: 11, coords: false, flipped: saved.humanSide === 1 })}</div><div style="flex:1;min-width:0"><div class="gx-eyebrow" style="font-size:10px">Continue</div><h4>${esc(savedGame.name)} vs ${esc(saved.players.find((p) => p.kind === "agent")?.name || "agent")}</h4><p>${savedMini ? `Turn ${saved.history.length + 1}` : `Move ${Math.floor(saved.history.length / 2) + 1}`} · ${saved.turn === saved.humanSide ? "Your turn" : "Their turn"} · ${ago(saved.savedAt || Date.now())}</p><div class="gx-prog"><i style="width:${Math.min(95, 8 + saved.history.length * (savedMini ? 4 : 1.4))}%"></i></div></div><div style="display:flex;flex-direction:column;gap:6px"><button class="gx-btn sm primary" data-act="resume">Resume</button><button class="gx-btn sm light" data-act="discard">Discard</button></div></div>`
      : `<div class="gx-card gx-empty-cont"><div class="gx-eyebrow" style="font-size:10px">Continue</div><b>No game in progress</b>Start a match and your place is kept here if you leave.</div>`;
    const stats = recordCard(totals, played, rate);
    const filters = ["All", "Strategy", "Quick", "Words", "Memory"];
    const tiles = GAMES.filter((g) => ui.filter === "All" || g.cat === ui.filter).map((g) => {
      const opp = orderedAgents(g.id).slice(0, 2).map(asPlayer);
      return `<article class="gx-card gx-tile"><div class="gx-art" style="background:${g.bg}" data-act="game" data-game="${g.id}" data-mode="play" role="button" tabindex="0" aria-label="Play ${esc(g.name)}"><span class="gx-badge">${g.cat.toUpperCase()}</span>${(() => { const r = store.games?.[g.id]; return r && r.w + r.l + r.d ? `<span class="gx-recbadge ${r.w > r.l ? "up" : r.w < r.l ? "down" : ""}" title="Your record: ${r.w} won, ${r.l} lost, ${r.d} drawn">${r.w}–${r.l}${r.d ? `–${r.d}` : ""}</span>` : ""; })()}<div>${g.art()}</div></div><div class="gx-tile-body"><h4>${esc(g.name)}<small>${g.time}</small></h4><p>${esc(g.desc)}</p><div class="gx-foot"><span class="gx-meta">${opp.length ? `<span class="gx-stack">${opp.map((p) => avatar(p)).join("")}</span>Top opponents` : "No agents yet"}</span><button class="gx-btn sm light" data-act="game" data-game="${g.id}" data-mode="compete">Watch</button><button class="gx-btn sm primary" data-act="game" data-game="${g.id}" data-mode="play">Play</button></div></div></article>`;
    }).join("");
    const recent = (store.recent || []).slice(0, 5);
    const recentHtml = recent.length ? recent.map((r) => { const g = GAMES.find((x) => x.id === r.game) || GAMES[0]; return `<div class="gx-lrow"><div class="gx-gi" style="background:${g.color};font-family:'Apple Symbols',sans-serif">${g.icon}</div><div style="min-width:0"><b>${esc(r.title)}</b><div class="gx-m">${esc(r.detail)} · ${ago(r.at)}</div></div><span class="gx-res ${r.result}">${({ w: "WIN", l: "LOSS", d: "DRAW" })[r.result]}</span></div>`; }).join("") : `<div class="gx-empty">Finished games show up here with the result and how they ended.</div>`;
    const weekAgo = Date.now() - 7 * 864e5; const wins = {};
    (store.recent || []).forEach((r) => { if (r.at > weekAgo && r.winnerAgent) { wins[r.winnerAgent.id] ||= { ...r.winnerAgent, n: 0 }; wins[r.winnerAgent.id].n += 1; } });
    const board = Object.values(wins).sort((a, b) => b.n - a.n).slice(0, 4); const max = board[0]?.n || 1;
    const leadHtml = board.length ? board.map((a, i) => `<div class="gx-lrow"><span class="gx-rk">${i + 1}</span>${avatar({ kind: "agent", ...a }, "")}<b style="width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(a.name)}</b><div class="gx-bar"><i style="width:${Math.round((a.n / max) * 100)}%"></i></div><b style="width:24px;text-align:right">${a.n}</b></div>`).join("") : `<div class="gx-empty">Agents that win games this week are ranked here.</div>`;
    root.innerHTML = `
      <div class="gx-head"><div><div class="gx-eyebrow">Agent games</div><h1>Play them, or watch them <span class="gx-serif">play.</span></h1></div>
        <div class="gx-head-actions">${agents.length > 1 ? `<button class="gx-btn light" data-act="setup" data-mode="compete">${icon("eye")}Watch agents play</button>` : ""}${agents.length ? `<button class="gx-btn primary" data-act="quick">${icon("play")}Quick match</button>` : ""}</div></div>
      <div class="gx-hero-row"><div class="gx-hero" ${fGame && fGame.id !== "chess" ? `style="background:linear-gradient(100deg,#000000b0 0,#00000060 55%,#00000010),${fGame.bg}"` : ""}>${fGame && fGame.id !== "chess" ? `<div class="gx-hero-art">${fGame.art()}</div>` : `<div class="gx-hero-board">${boardHtml({ board: fenToBoard("r..qk..r/ppp..ppp/..np.n../..b.p.../..B.P.b./..PP.N../PP...PPP/RNBQ.RK."), sq: 44, coords: false })}</div>`}${hero}</div><div class="gx-side-col">${cont}${stats}</div></div>
      <div class="gx-row-head"><h3>All games</h3><div class="gx-chips" role="tablist">${filters.map((f) => `<button class="gx-chip ${ui.filter === f ? "on" : ""}" data-act="filter" data-filter="${f}" role="tab" aria-selected="${ui.filter === f}">${f}</button>`).join("")}</div></div>
      <div class="gx-tiles">${tiles}</div>
      <div class="gx-bottom"><div class="gx-card gx-list"><div class="gx-row-head"><h3>Recent matches</h3></div>${recentHtml}</div><div class="gx-card gx-list"><div class="gx-row-head"><h3>Top agents this week</h3><span style="font-size:12.5px;color:var(--gx-muted)">by wins</span></div>${leadHtml}</div></div>`;
  }
  function onHubClick(event) {
    const el = event.target.closest("[data-act]"); if (!el || !root?.contains(el)) return;
    const act = el.dataset.act;
    if (act === "filter") { ui.filter = el.dataset.filter; renderHub(); }
    else if (act === "goto-agents") B().showPage("agents");
    else if (act === "setup") openSetup(el.dataset.mode, el.dataset.agent);
    else if (act === "quick") { const f = featuredPick(); if (f) startMatch({ game: f.game || "tic-tac-toe", mode: "play", white: humanPlayer(), black: asPlayer(f.agent), humanSide: 0, difficulty: "balanced", options: { legal: true, commentary: true, clock: false } }); }
    else if (act === "game") openSetup(el.dataset.mode, el.dataset.agent || null, el.dataset.game);
    else if (act === "browse-games") root.querySelector(".gx-row-head")?.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" });
    else if (act === "resume") resumeSaved();
    else if (act === "discard") { store.saved = null; save(store); renderHub(); B().toast?.("Saved game discarded."); }
  }

  /* ---------- setup drawer ---------- */
  function openSetup(mode = "play", agentId = null, game = "chess") {
    if (!GAMES.some((g) => g.id === game)) game = "chess";
    const agents = orderedAgents(game);
    const first = agents.find((a) => a.id === agentId) || agents[0] || null;
    ui.setup = { game, mode: mode === "compete" ? "compete" : "play", opponent: first?.id || null, white: agents[0]?.id || null, black: agents.find((a) => a.id !== agents[0]?.id)?.id || null, slot: "white", side: "w", difficulty: "balanced", legal: true, commentary: true, clock: false, series: 1, browse: false, query: "" };
    renderSetup();
  }
  function renderSetup() {
    const s = ui.setup; const l = ensureLayer(); l.hidden = false; l.classList.toggle("gx-reduce", reduceMotion());
    const p = pool(s.game); const agents = [...p.recommended, ...p.others]; const byId = (id) => agents.find((a) => a.id === id);
    const g = gameOf(s.game); const chess = s.game === "chess"; const sides = chess ? ["White", "Black"] : META[s.game].sides; const sw = chess ? ["w", "b"] : META[s.game].swatch;
    const seriesHtml = SERIES_GAMES.includes(s.game) ? `<div><div class="gx-fl">Match length</div><div class="gx-seg three">${[[1, "Single game"], [3, "Best of 3"], [5, "Best of 5"]].map(([n, label]) => `<button type="button" class="${s.series === n ? "on" : ""}" data-act="series" data-n="${n}">${label}</button>`).join("")}</div>${s.series > 1 ? `<div class="gx-help">First to ${Math.ceil(s.series / 2)} wins. The first move alternates each game.</div>` : ""}</div>` : "";
    const card = (agent, on, act, extra = "") => `<button type="button" class="gx-ag ${on ? "on" : ""}" data-act="${act}" data-id="${esc(agent.id)}">${avatar(asPlayer(agent))}<div><b>${esc(agent.name)}</b><small>${esc(agent.role || agent.type || "Agent")}</small></div>${extra}</button>`;
    const matches = agents.filter((a) => !s.query || `${a.name} ${a.role || ""}`.toLowerCase().includes(s.query.toLowerCase()));
    const grid = (selectedId) => `<div class="gx-search">${icon("search")}<input data-input="query" placeholder="Search ${agents.length} agents" value="${esc(s.query)}" aria-label="Search agents" /></div><div class="gx-agrid">${matches.map((a) => `<button type="button" class="${a.id === selectedId ? "on" : ""}" data-act="${s.mode === "play" ? "pick" : "pick-slot"}" data-id="${esc(a.id)}">${avatar(asPlayer(a))}<span class="n">${esc(a.name.split(" ")[0])}</span></button>`).join("") || `<div class="gx-help">No agents match “${esc(s.query)}”.</div>`}</div>`;
    let body = "";
    if (!agents.length) body = `<div class="gx-noagents"><b>No active agents yet</b>Games are played against your own agents. Add or activate one, then come back.<div style="margin-top:14px"><button class="gx-btn primary" data-act="goto-agents">${icon("plus")}Add an agent</button></div></div>`;
    else if (s.mode === "play") {
      const reco = (p.recommended.length ? p.recommended : agents).slice(0, 2);
      const opp = byId(s.opponent);
      const showGrid = s.browse || !reco.some((a) => a.id === s.opponent);
      body = `<div><div class="gx-fl">Opponent ${agents.length > 2 ? `<button class="gx-link" data-act="browse">${s.browse ? "Show fewer" : `Browse all ${agents.length}`}</button>` : ""}</div><div class="gx-reco">${reco.map((a) => card(a, a.id === s.opponent, "pick")).join("")}</div>${showGrid && agents.length > 2 ? `<div style="margin-top:12px">${grid(s.opponent)}</div>` : ""}</div>
        <div><div class="gx-fl">Play as</div><div class="gx-sides">${[["w", sides[0], sw[0]], ["r", "Random", "r"], ["b", sides[1], sw[1]]].map(([v, label, cls]) => `<button type="button" class="${s.side === v ? "on" : ""}" data-act="side" data-side="${v}"><span class="gx-swatch ${cls}"></span>${label}</button>`).join("")}</div>${chess ? "" : `<div class="gx-help">${esc(META[s.game].first)}.</div>`}</div>
        ${seriesHtml}<div><div class="gx-fl">Difficulty</div><div class="gx-seg three">${Object.entries(DIFFICULTY).map(([k, d]) => `<button type="button" class="${s.difficulty === k ? "on" : ""}" data-act="difficulty" data-level="${k}">${d.label}</button>`).join("")}</div><div class="gx-help">${esc(opp?.name?.split(" ")[0] || "Your opponent")} ${DIFFICULTY[s.difficulty].help}</div></div>
        <div>${chess || META[s.game].legal ? `<label class="gx-tog"><div>Show legal moves<small>Dots on squares you can move to</small></div><input type="checkbox" data-opt="legal" ${s.legal ? "checked" : ""}/><span class="gx-sw"></span></label>` : ""}<label class="gx-tog"><div>Agent commentary<small>${esc(opp?.name?.split(" ")[0] || "Your opponent")} talks about the game as it plays</small></div><input type="checkbox" data-opt="commentary" ${s.commentary ? "checked" : ""}/><span class="gx-sw"></span></label>${chess ? `<label class="gx-tog"><div>Chess clock<small>10 minutes each, off by default</small></div><input type="checkbox" data-opt="clock" ${s.clock ? "checked" : ""}/><span class="gx-sw"></span></label>` : ""}</div>`;
    } else {
      const white = byId(s.white); const black = byId(s.black);
      body = agents.length < 2 ? `<div class="gx-noagents"><b>Agent matches need two agents</b>Add or activate another agent to watch them play each other.<div style="margin-top:14px"><button class="gx-btn primary" data-act="goto-agents">${icon("plus")}Add an agent</button></div></div>`
        : `<div><div class="gx-fl">Players <span style="font-weight:500">Tap a side, then pick an agent</span></div><div class="gx-reco">${[["white", white, sides[0], sw[0]], ["black", black, sides[1], sw[1]]].map(([slot, a, label, cls]) => `<button type="button" class="gx-ag ${s.slot === slot ? "on" : ""}" data-act="slot" data-slot="${slot}">${a ? avatar(asPlayer(a)) : `<span class="gx-av">?</span>`}<div><b>${esc(a?.name || "Choose agent")}</b><small>${chess ? `${label} pieces` : META[s.game].score ? `${label} to play` : label}</small></div><span class="gx-side-tag"><span class="gx-swatch ${cls}" style="width:14px;height:14px;display:inline-block;vertical-align:middle"></span></span></button>`).join("")}</div><div style="margin-top:12px">${grid(s.slot === "white" ? s.white : s.black)}</div></div>
        ${seriesHtml}<div><label class="gx-tog"><div>Agent commentary<small>Both agents talk about the game as they play</small></div><input type="checkbox" data-opt="commentary" ${s.commentary ? "checked" : ""}/><span class="gx-sw"></span></label></div>`;
    }
    const sumPlay = () => { const opp = byId(s.opponent); return `<b>You (${({ w: sides[0], b: sides[1], r: "random side" })[s.side]}) vs ${esc(opp?.name || "—")}</b>${s.series > 1 && SERIES_GAMES.includes(s.game) ? `Best of ${s.series} · ` : ""}${DIFFICULTY[s.difficulty].label}${chess ? ` · legal moves ${s.legal ? "on" : "off"} · ${s.clock ? "10 min clock" : "no clock"}` : ` · commentary ${s.commentary ? "on" : "off"}`}`; };
    const sumCompete = () => `<b>${esc(byId(s.white)?.name || "—")} vs ${esc(byId(s.black)?.name || "—")}</b>${sides[0]} vs ${sides[1]} · you watch`;
    const canStart = agents.length && (s.mode === "play" ? byId(s.opponent) : byId(s.white) && byId(s.black) && s.white !== s.black);
    l.innerHTML = `<div class="gx-dim" data-act="close-setup"></div><aside class="gx-drawer" aria-label="New ${esc(g.name)} match">
      <div class="gx-dhead"><div class="gx-gicon" style="${chess ? "" : `background:${g.bg};color:#fff`}">${g.icon}</div><div><h3>New ${chess ? "chess" : esc(g.name)} match</h3><p>${g.cat} · usually ${g.time}</p></div><button class="gx-x" data-act="close-setup" aria-label="Close">${icon("x")}</button></div>
      <div class="gx-dbody"><div><div class="gx-fl">Mode</div><div class="gx-seg"><button type="button" class="${s.mode === "play" ? "on" : ""}" data-act="mode" data-mode="play">${icon("user")}You vs agent</button><button type="button" class="${s.mode === "compete" ? "on" : ""}" data-act="mode" data-mode="compete">${icon("swords")}Agent vs agent</button></div></div>${body}</div>
      <div class="gx-dfoot"><div class="gx-sum">${agents.length ? (s.mode === "play" ? sumPlay() : sumCompete()) : "<b>No agents available</b>Add an agent to play"}${(() => { const sv = s.mode === "play" ? store.saved : null; return sv?.board ? `<span class="gx-replace">Starting this match replaces the saved ${esc(gameOf(sv.game || "chess").name)} game vs ${esc(sv.players?.find((x) => x.kind === "agent")?.name?.split(" ")[0] || "your agent")}.</span>` : ""; })()}</div><button class="gx-btn primary" data-act="start" ${canStart ? "" : "disabled style=\"opacity:.5;cursor:not-allowed\""}>${icon("play")}${s.mode === "play" ? "Start match" : "Start agent match"}</button></div></aside>`;
    if (s.focusQuery) { const input = $("[data-input=query]", l); if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); } s.focusQuery = false; }
  }
  function closeLayer() { stopTimers(); if (layer) { layer.hidden = true; layer.innerHTML = ""; } ui.setup = null; ui.session = null; ui.confirm = null; ui.showResult = false; renderHub(); }
  function startFromSetup() {
    const s = ui.setup; const agents = orderedAgents(s.game); const byId = (id) => agents.find((a) => a.id === id);
    if (s.mode === "play") {
      const opp = byId(s.opponent); if (!opp) return;
      const humanSide = s.side === "w" ? 0 : s.side === "b" ? 1 : Math.random() < 0.5 ? 0 : 1;
      const me = humanPlayer(); const them = asPlayer(opp);
      startMatch({ game: s.game, mode: "play", white: humanSide === 0 ? me : them, black: humanSide === 0 ? them : me, humanSide, difficulty: s.difficulty, options: { legal: s.legal, commentary: s.commentary, clock: s.clock }, series: newSeries(s) });
    } else {
      const w = byId(s.white); const b = byId(s.black); if (!w || !b || w.id === b.id) return;
      startMatch({ game: s.game, mode: "compete", white: asPlayer(w), black: asPlayer(b), humanSide: null, difficulty: "balanced", options: { legal: false, commentary: s.commentary, clock: false }, series: newSeries(s) });
    }
  }

  /* ---------- match lifecycle ---------- */
  function startMatch(cfg) {
    if (cfg.game && cfg.game !== "chess") return startMini(cfg);
    stopTimers();
    const s = {
      v: 1, id: (crypto.randomUUID?.() || String(Date.now())), game: "chess", mode: cfg.mode, players: [cfg.white, cfg.black], humanSide: cfg.humanSide, difficulty: cfg.difficulty || "balanced", options: { legal: true, commentary: true, clock: false, ...cfg.options },
      board: engine().initial(), rights: { K: true, Q: true, k: true, q: true }, turn: 0, history: [], last: null, selected: null, hint: null, winner: null, reason: null,
      startedAt: Date.now(), endedAt: null, clocks: [CLOCK_MS, CLOCK_MS], clockAt: Date.now(), flipped: cfg.humanSide === 1, view: null, feed: [], positions: {}, paused: false, speed: 1, hints: 0, ep: null, halfmove: 0, drawOfferPly: -99, animate: null, thinking: false
    };
    s.positions[posKey(s)] = 1;
    ui.setup = null; ui.session = s; ui.showResult = false; ui.confirm = null;
    const agentIndex = s.mode === "play" ? 1 - s.humanSide : 0;
    comment(s, agentIndex, s.mode === "play" && s.humanSide === 1 ? "startWhite" : "start");
    renderArena(); schedule();
  }
  const keyOf = (st) => `${st.board.join(",")}|${st.turn}|${Object.entries(st.rights).filter(([, v]) => v).map(([k]) => k).join("")}|${epMovesFor(st.board, st.ep ?? null, st.turn).length ? st.ep : "-"}`;
  const posKey = (s) => keyOf(s);
  function snapshot(s) { return { board: [...s.board], rights: { ...s.rights }, turn: s.turn, clocks: [...s.clocks], last: s.last, ep: s.ep ?? null, halfmove: s.halfmove || 0 }; }
  function applyMove(s, from, to, promo = "Q") {
    const piece = s.board[from]; const mover = s.turn;
    const isEp = piece.toLowerCase() === "p" && to === s.ep && from % 8 !== to % 8 && !s.board[to];
    const epVictim = isEp ? (mover === 0 ? to + 8 : to - 8) : null;
    const target = isEp ? s.board[epVictim] : s.board[to];
    const san = sanFor(s, from, to, promo);
    s.history.push({ from, to, san, piece, captured: target || null, before: snapshot(s) });
    engine().move(sessLike(s), from, to, mover === 0 ? promo.toUpperCase() : promo.toLowerCase());
    if (isEp) s.board[epVictim] = "";
    s.ep = piece.toLowerCase() === "p" && Math.abs(to - from) === 16 ? (from + to) / 2 : null;
    s.halfmove = piece.toLowerCase() === "p" || target ? 0 : (s.halfmove || 0) + 1;
    s.turn = 1 - mover; s.last = { from, to }; s.selected = null; s.hint = null; s.animate = { from, to };
    const opp = s.turn; const oppMoves = allMoves(s, opp); const check = inCheck(s.board, opp);
    s.history[s.history.length - 1].san += check ? (oppMoves.length ? "+" : "#") : "";
    s.positions[posKey(s)] = (s.positions[posKey(s)] || 0) + 1;
    if (!oppMoves.length) { s.winner = check ? mover : "draw"; s.reason = check ? "checkmate" : "stalemate"; }
    else if (insufficient(s.board)) { s.winner = "draw"; s.reason = "insufficient material"; }
    else if (s.halfmove >= 100) { s.winner = "draw"; s.reason = "fifty moves"; }
    else if (s.positions[posKey(s)] >= 3) { s.winner = "draw"; s.reason = "repetition"; }
    else if (s.history.length >= 300) { s.winner = "draw"; s.reason = "move limit"; }
    const ctx = { san: s.history[s.history.length - 1].san, sq: sqName(to), piece: target ? PIECE_NAME[target.toLowerCase()] : "" };
    const castled = piece.toLowerCase() === "k" && Math.abs(to - from) === 2; const promoted = piece.toLowerCase() === "p" && [0, 7].includes(Math.floor(to / 8));
    const moverIsAgent = s.players[mover].kind === "agent"; const otherIsAgent = s.players[opp].kind === "agent";
    if (!s.winner) {
      if (moverIsAgent) { if (check) comment(s, mover, "check", ctx); else if (promoted) comment(s, mover, "promote", ctx); else if (target) comment(s, mover, "capture", ctx); else if (castled) comment(s, mover, "castle", ctx); else if (Math.random() < (s.mode === "compete" ? 0.3 : 0.18)) comment(s, mover, "quiet", ctx); }
      if (otherIsAgent && s.mode === "play") { if (target && ["q", "r", "b", "n"].includes(target.toLowerCase())) comment(s, opp, "lost", ctx); else if (check) comment(s, opp, "checked", ctx); }
    }
    tick(target ? "capture" : "move");
    if (s.winner != null) finish(s); else persist(s);
  }
  function insufficient(board) {
    const pieces = board.map((p, i) => ({ t: p.toLowerCase(), i })).filter((x) => x.t && x.t !== "k");
    if (!pieces.length || (pieces.length === 1 && ["b", "n"].includes(pieces[0].t))) return true;
    // only bishops left, all on the same square colour: no mate is possible
    return pieces.every((x) => x.t === "b") && new Set(pieces.map((x) => (Math.floor(x.i / 8) + (x.i % 8)) % 2)).size === 1;
  }
  /* can this side still deliver mate at all? (used when the other side's clock runs out) */
  function canMate(board, side) {
    const own = board.filter((p) => p && sideOf(p) === side && p.toLowerCase() !== "k").map((p) => p.toLowerCase());
    return !(own.length === 0 || (own.length === 1 && ["b", "n"].includes(own[0])));
  }
  function isHumanTurn(s) { return s.mode === "play" && s.turn === s.humanSide && s.winner == null && s.view == null && !ui.confirm; }
  function schedule() {
    const s = ui.session; if (!s || s.winner != null) return;
    if (isMini(s) && (s.locked || s.revealed?.length)) return;
    clearTimeout(ui.timer); ui.timer = null;
    if (s.options.clock && s.mode === "play") startClock();
    const current = s.players[s.turn]; if (current.kind !== "agent") { s.thinking = false; return; }
    if (s.mode === "compete" && s.paused) { s.thinking = false; renderStatus(); return; }
    s.thinking = true; renderStatus();
    const delay = s.mode === "compete" ? Math.round(1100 / s.speed) : 650 + Math.random() * 500;
    ui.timer = setTimeout(() => agentMove(s), reduceMotion() ? Math.min(delay, 300) : delay);
  }
  function agentMove(s) {
    if (isMini(s)) return miniAgentMove(s);
    if (ui.session !== s || s.winner != null) return;
    ui.timer = null;
    const moves = allMoves(s); if (!moves.length) return;
    const random = s.mode === "play" ? DIFFICULTY[s.difficulty].random : DIFFICULTY.balanced.random;
    let move = null;
    if (Math.random() < random) move = pick(moves);
    else { try { move = chooseFor(s); } catch (_) { move = null; } }
    move ||= pick(moves);
    s.thinking = false;
    if (s.view != null) s.view = null;
    applyMove(s, move.from, move.to, "Q");
    renderArena(); schedule();
  }
  function stopTimers() { clearTimeout(ui.timer); ui.timer = null; clearInterval(ui.clockTimer); ui.clockTimer = null; }
  function startClock() {
    const s = ui.session; if (ui.clockTimer) return;
    s.clockAt = Date.now();
    ui.clockTimer = setInterval(() => {
      const cur = ui.session; if (!cur || cur !== s || s.winner != null) { clearInterval(ui.clockTimer); ui.clockTimer = null; return; }
      if (ui.confirm) { s.clockAt = Date.now(); return; }
      const now = Date.now(); s.clocks[s.turn] -= now - s.clockAt; s.clockAt = now;
      if (s.clocks[s.turn] <= 0) { s.clocks[s.turn] = 0; const other = 1 - s.turn; if (canMate(s.board, other)) { s.winner = other; s.reason = "time"; } else { s.winner = "draw"; s.reason = "time vs material"; } clearTimeout(ui.timer); finish(s); renderArena(); return; }
      layer?.querySelectorAll("[data-clock]").forEach((el) => { const i = Number(el.dataset.clock); el.textContent = fmtClock(s.clocks[i]); el.classList.toggle("on", i === s.turn); el.classList.toggle("low", s.clocks[i] < 30000); });
    }, 250);
  }
  function persist(s) {
    if (s.mode !== "play") return;
    const { animate, thinking, view, selected, hint, ...rest } = s;
    store = load(); store.saved = { ...rest, elapsed: Date.now() - s.startedAt, savedAt: Date.now(), feed: s.feed.slice(-8) }; save(store);
  }
  function resumeSaved() {
    store = load(); const saved = store.saved; if (!saved?.board) return;
    const s = { ...saved, startedAt: Date.now() - (saved.elapsed || 0), clockAt: Date.now(), view: null, selected: saved.keepFrom ?? null, hint: null, animate: null, thinking: false, revealed: [], locked: false };
    ui.session = s; ui.showResult = false; ui.confirm = null; renderArena(); schedule();
  }
  function finish(s) {
    stopTimers(); s.endedAt = Date.now(); s.thinking = false; const gid = s.game || "chess";
    if (s.series && !s.series.counted) { const sr = s.series; sr.counted = true; if (s.winner !== "draw") { const id = s.players[s.winner].id; sr.wins[id] = (sr.wins[id] || 0) + 1; } const best = Math.max(0, ...Object.values(sr.wins)); sr.done = best >= Math.ceil(sr.bestOf / 2) || sr.game >= sr.bestOf; }
    store = load();
    const agentIdx = s.mode === "play" ? 1 - s.humanSide : null;
    const outcome = s.winner === "draw" ? "d" : s.mode === "play" ? (s.winner === s.humanSide ? "w" : "l") : "w";
    let winnerAgent = null;
    if (s.winner !== "draw" && s.players[s.winner]?.kind === "agent") { const w = s.players[s.winner]; winnerAgent = { id: w.id, name: w.name, image: w.image }; }
    if (s.mode === "play") {
      const opp = s.players[agentIdx];
      store.totals[outcome] += 1; store.vs[opp.id] ||= { w: 0, l: 0, d: 0 }; store.vs[opp.id][outcome] += 1; store.games ||= {}; store.games[gid] ||= { w: 0, l: 0, d: 0 }; store.games[gid][outcome] += 1;
      store.streak = outcome === "w" ? (store.streak || 0) + 1 : 0; store.saved = null;
      store.recent.unshift({ mode: "play", oppId: opp.id, game: gid, title: `${gameOf(gid).name} vs ${opp.name}`, detail: isMini(s) ? miniDetail(s) : `${reasonLabel(s)} · ${Math.ceil(s.history.length / 2)} move${Math.ceil(s.history.length / 2) === 1 ? "" : "s"}`, result: outcome, at: Date.now(), winnerAgent });
      comment(s, agentIdx, outcome === "w" ? "agentLost" : outcome === "l" ? "agentWon" : "draw");
    } else {
      store.recent.unshift({ game: gid, title: `${gameOf(gid).name}: ${s.players[0].name} vs ${s.players[1].name}`, detail: `${s.winner === "draw" ? "Draw" : `${s.players[s.winner].name} won`} · ${isMini(s) ? miniDetail(s) : reasonLabel(s)}`, result: s.winner === "draw" ? "d" : "w", at: Date.now(), winnerAgent });
      if (s.winner !== "draw") { comment(s, s.winner, "beat", { peer: s.players[1 - s.winner].name.split(" ")[0] }); comment(s, 1 - s.winner, "beaten", { peer: s.players[s.winner].name.split(" ")[0] }); }
      else comment(s, 0, "draw");
    }
    store.recent = store.recent.slice(0, 30); save(store);
    tick("end");
    try {
      if (!window.RuxtGames?.__noAnnounce) {
        const players = s.players.map((p) => (p.kind === "human" ? { id: "human", name: "You", avatar: p.initial } : B().agentById(p.id) || { id: p.id, name: p.name, image: p.image }));
        B().announceResult({ gameId: gid, players, winner: s.winner, eventId: s.id });
      }
    } catch (_) { /* announcements are optional */ }
    setTimeout(() => { if (ui.session === s) { ui.showResult = true; renderArena(); } }, reduceMotion() ? 50 : 700);
  }
  function reasonLabel(s) { return ({ checkmate: "Checkmate", stalemate: "Stalemate", resignation: "Resignation", time: "Time out", agreement: "Draw agreed", repetition: "Threefold repetition", "insufficient material": "Insufficient material", "fifty moves": "Fifty-move rule", "time vs material": "Time out, no mating material", "move limit": "Move limit" })[s.reason] || "Game over"; }

  /* ---------- arena rendering ---------- */
  function viewState(s) {
    if (s.view == null || s.view >= s.history.length) return { board: s.board, last: s.last, live: true };
    const entry = s.history[s.view]; return { board: entry.before.board, last: s.view > 0 ? { from: s.history[s.view - 1].from, to: s.history[s.view - 1].to } : null, live: false };
  }
  function statusHtml(s) {
    if (isMini(s)) return miniStatus(s);
    if (s.winner != null) return `<span class="gx-status end">Game over</span>`;
    if (s.view != null) return `<span class="gx-status end">Reviewing move ${Math.ceil(s.view / 2) || 0}</span>`;
    if (s.mode === "compete" && s.paused) return `<span class="gx-status end">Paused</span>`;
    const cur = s.players[s.turn];
    if (cur.kind === "human") return inCheck(s.board, s.turn) ? `<span class="gx-status warn">Check · your move</span>` : `<span class="gx-status go">Your move</span>`;
    return `<span class="gx-status think">${esc(cur.name.split(" ")[0])} is thinking…</span>`;
  }
  function renderStatus() { const el = layer?.querySelector("[data-status]"); const s = ui.session; if (el && s) el.innerHTML = statusHtml(s); }
  function playerStrip(s, index, cap) {
    const p = s.players[index]; const turn = s.turn === index && s.winner == null;
    const capList = index === 0 ? cap.byWhite : cap.byBlack; const adv = index === 0 ? cap.diff : -cap.diff;
    const capGlyphs = capList.sort((a, b) => VALUE[b] - VALUE[a]).map((t) => `<span class="gx-pc ${index === 0 ? "b" : "w"}">${pieceSvg(t)}</span>`).join("");
    const sideLabel = s.mode === "compete" ? (index === 0 ? "White" : "Black") : p.kind === "human" ? (index === 0 ? "White" : "Black") : `${index === 0 ? "White" : "Black"} · ${DIFFICULTY[s.difficulty].label}`;
    return `<div class="gx-pstrip ${turn ? "turn" : ""}">${avatar(p)}<div style="min-width:0"><div class="gx-nm">${esc(p.name)}</div><div class="gx-sub">${sideLabel}${capGlyphs ? ` <span class="gx-capt">${capGlyphs}</span>` : ""}${adv > 0 ? ` +${adv}` : ""}</div></div>${s.options.clock && s.mode === "play" ? `<div class="gx-clock ${turn ? "on" : ""} ${s.clocks[index] < 30000 ? "low" : ""}" data-clock="${index}">${fmtClock(s.clocks[index])}</div>` : ""}</div>`;
  }
  function renderArena() {
    const s = ui.session; if (!s) return;
    if (isMini(s)) return renderMini();
    const l = ensureLayer(); l.hidden = false; l.classList.toggle("gx-reduce", reduceMotion());
    const vs = viewState(s); const cap = captured(vs.board, s.history.slice(0, s.view == null ? s.history.length : s.view));
    const human = isHumanTurn(s) && vs.live;
    const legal = human && s.selected != null ? legalFrom(s, s.selected) : [];
    const movable = human ? s.board.map((p, i) => (sideOf(p) === s.turn ? i : -1)).filter((i) => i >= 0) : [];
    const sideInCheck = [0, 1].find((side) => inCheck(vs.board, side));
    const checkSq = sideInCheck != null ? kingIndex(vs.board, sideInCheck) : null;
    const top = s.flipped ? 0 : 1; const bottom = 1 - top;
    const ev = evalWhite(vs.board); const whiteShare = s.winner === 0 ? 100 : s.winner === 1 ? 0 : Math.round(50 + 50 * Math.tanh(ev / 700));
    const agentIdx = s.mode === "play" ? 1 - s.humanSide : null;
    const title = s.mode === "play" ? `<b>Chess</b><span class="gx-dot"></span>You vs ${esc(s.players[agentIdx].name)}<span class="gx-hide-sm"><span class="gx-dot"></span>${DIFFICULTY[s.difficulty].label}</span>` : `<b>Chess</b><span class="gx-dot"></span>${esc(s.players[0].name)} vs ${esc(s.players[1].name)}<span class="gx-hide-sm"><span class="gx-dot"></span>Agent match</span>`;
    const rows = []; for (let i = 0; i < s.history.length; i += 2) rows.push([i, s.history[i], s.history[i + 1]]);
    const curPly = s.view == null ? s.history.length - 1 : s.view - 1;
    const movesHtml = rows.length ? rows.map(([i, a, b]) => `<div class="gx-mrow"><span>${i / 2 + 1}.</span><span><button class="gx-mv ${curPly === i ? "cur" : ""}" data-act="goto" data-ply="${i + 1}">${esc(a.san)}</button></span><span>${b ? `<button class="gx-mv ${curPly === i + 1 ? "cur" : ""}" data-act="goto" data-ply="${i + 2}">${esc(b.san)}</button>` : ""}</span></div>`).join("") : `<div class="gx-moves-empty">${s.mode === "play" && s.humanSide === 0 ? "Make your first move. White starts." : "Moves appear here as the game goes."}</div>`;
    const lastSay = [...s.feed].reverse()[0];
    const sayHtml = (f) => `<div class="gx-say">${avatar(s.players[f.p])}<div><b>${esc(s.players[f.p].name)}</b><small>${ago(f.at)}</small><p>“${esc(f.text)}”</p></div></div>`;
    const canUndo = s.mode === "play" && s.winner == null && s.history.some((h, i) => (i % 2 === 0 ? 0 : 1) === s.humanSide) && !s.thinking;
    const panel = s.mode === "play"
      ? `${lastSay && s.options.commentary ? sayHtml(lastSay) : ""}
         ${s.winner == null ? `<div class="gx-hintcard"><span class="gx-qi">?</span><div><b>Stuck?</b>Ask ${esc(s.players[agentIdx].name.split(" ")[0])} for a hint. The suggested move is shown with an arrow.</div><button class="gx-btn sm" data-act="hint" ${human ? "" : "disabled style=\"opacity:.5\""}>Hint</button></div>` : ""}
         <div class="gx-ctrls"><div class="gx-navrow">${navButtons(s)}</div><div class="gx-actrow"><button class="gx-act" data-act="undo" ${canUndo ? "" : "disabled"}>${icon("undo")}Undo</button><button class="gx-act" data-act="flip">${icon("flip")}Flip</button><button class="gx-act" data-act="draw" ${s.winner == null && human ? "" : "disabled"}>${icon("scale")}Draw</button><button class="gx-act danger" data-act="resign" ${s.winner == null ? "" : "disabled"}>${icon("flag")}Resign</button></div></div>`
      : `<div><div class="gx-opening"><b style="margin:0">Win chance</b><span>from material and position</span></div><div class="gx-winbar"><i style="width:${whiteShare}%"></i></div><div style="display:flex;justify-content:space-between;font-size:12.5px;font-weight:700"><span>${esc(s.players[0].name.split(" ")[0])} ${whiteShare}%</span><span style="color:#A79B8C">${esc(s.players[1].name.split(" ")[0])} ${100 - whiteShare}%</span></div></div>
         ${s.options.commentary ? `<div class="gx-eyebrow" style="color:#7d7062">Commentary</div><div class="gx-feed">${[...s.feed].reverse().slice(0, 6).map((f) => `<div class="gx-bub">${avatar(s.players[f.p])}<div><small>${esc(s.players[f.p].name.split(" ")[0])} · move ${Math.ceil(f.ply / 2) || 1}</small>${esc(f.text)}</div></div>`).join("") || `<div class="gx-moves-empty" style="padding:0">The agents comment as the game develops.</div>`}</div>` : ""}
         <div class="gx-ctrls"><div class="gx-navrow">${navButtons(s)}</div><div class="gx-actrow" style="grid-template-columns:repeat(3,1fr)"><button class="gx-act" data-act="swap">${icon("swap")}Swap sides</button><button class="gx-act" data-act="restart">${icon("flip")}Restart</button><button class="gx-act" data-act="stop">${icon("stop")}End match</button></div></div>`;
    const promoHtml = s.pendingPromo ? `<div class="gx-promo"><div><b>Promote your pawn</b><div class="gx-promo-row">${["q", "r", "b", "n"].map((t) => { const piece = s.turn === 0 ? t.toUpperCase() : t; return `<button data-act="promote" data-piece="${t}">${glyph(piece)}${PIECE_NAME[t]}</button>`; }).join("")}</div><button class="gx-btn sm light" data-act="promote-cancel">Cancel</button></div></div>` : "";
    const reviewBanner = !vs.live ? `<div class="gx-review">Viewing move ${Math.ceil(s.view / 2) || "start"}<button data-act="live">Back to live</button></div>` : "";
    const playback = s.mode === "compete" ? `<div class="gx-playback"><button class="gx-pbtn" data-act="pause" aria-label="${s.paused ? "Play" : "Pause"}">${icon(s.paused ? "play" : "pause")}</button><button class="gx-pbtn s" data-act="step" aria-label="Next move" ${s.paused && s.winner == null ? "" : "disabled style=\"opacity:.45\""}>${icon("next")}</button><span class="gx-pcount">Move ${Math.ceil(s.history.length / 2) || 0}</span><div class="gx-speed">${SPEEDS.map((sp) => `<button class="${s.speed === sp ? "on" : ""}" data-act="speed" data-speed="${sp}">${sp}×</button>`).join("")}</div></div>` : "";
    l.innerHTML = `<div class="gx-stage ${s.mode === "compete" ? "gx-watch" : ""}">
      <div class="gx-abar"><button class="gx-back" data-act="exit">${icon("left")}Games</button><span class="gx-atitle">${title}</span><span data-status style="margin-left:auto;display:flex">${statusHtml(s)}</span><button class="gx-ibtn ${store.muted ? "off" : ""}" data-act="mute" aria-label="${store.muted ? "Turn sound on" : "Turn sound off"}">${icon(store.muted ? "mute" : "volume")}</button></div>
      <div class="gx-abody"><div class="gx-play"><div class="gx-evalbar ${s.flipped ? "flip" : ""}" title="Advantage"><i style="height:${s.flipped ? whiteShare : 100 - whiteShare}%"></i></div>
        <div class="gx-bcol">${playerStrip(s, top, cap)}<div class="gx-frame">${reviewBanner}${boardHtml({ board: vs.board, flipped: s.flipped, last: vs.last, selected: human ? s.selected : null, legal: s.options.legal || s.mode === "compete" ? legal : legal, caps: legal.filter((i) => s.board[i] || (i === s.ep && s.selected != null && s.board[s.selected]?.toLowerCase() === "p")), check: checkSq, hint: s.hint, interactive: true, movable })}${promoHtml}</div>${playerStrip(s, bottom, cap)}${playback}</div></div>
        <aside class="gx-panel"><div class="gx-pbody"><div class="gx-opening"><div><div class="gx-eyebrow" style="font-size:10px;color:#7d7062">Opening</div><b>${esc(openingName(s.history))}</b></div><span class="gx-mvpill">Move ${Math.floor(s.history.length / 2) + 1}</span></div><div class="gx-moves" data-moves>${movesHtml}</div>${panel}</div></aside></div>
      ${ui.confirm ? confirmHtml(ui.confirm) : ""}${ui.showResult && s.winner != null ? resultHtml(s) : ""}</div>`;
    if (!s.options.legal && s.mode === "play") l.querySelectorAll(".gx-sq.lg,.gx-sq.cap").forEach((el) => el.classList.remove("lg", "cap"));
    const moves = $("[data-moves]", l); if (moves && s.view == null) moves.scrollTop = moves.scrollHeight;
    animateLast(s);
  }
  function navButtons(s) { const n = s.history.length; const v = s.view == null ? n : s.view; return `<button data-act="goto" data-ply="0" aria-label="First move" ${v > 0 ? "" : "disabled"}>${icon("first")}</button><button data-act="goto" data-ply="${Math.max(0, v - 1)}" aria-label="Previous move" ${v > 0 ? "" : "disabled"}>${icon("prev")}</button><button data-act="goto" data-ply="${Math.min(n, v + 1)}" aria-label="Next move" ${v < n ? "" : "disabled"}>${icon("next")}</button><button data-act="live" aria-label="Latest move" ${v < n ? "" : "disabled"}>${icon("last")}</button>`; }
  function animateLast(s) {
    const a = s.animate; s.animate = null; if (!a || reduceMotion() || s.view != null || s.dropped) return;
    const attr = isMini(s) ? "data-cell" : "data-sq";
    const el = layer.querySelector(`[${attr}="${a.to}"] .gx-pc,[${attr}="${a.to}"] .gx-ck`); const sqEl = layer.querySelector(`[${attr}="${a.to}"]`); if (!el || !sqEl) return;
    const size = sqEl.offsetWidth; const vf = visualIndex(a.from, s.flipped); const vt = visualIndex(a.to, s.flipped);
    const dx = ((vf % 8) - (vt % 8)) * size; const dy = (Math.floor(vf / 8) - Math.floor(vt / 8)) * size;
    el.style.transform = `translate(${dx}px,${dy}px)`; el.getBoundingClientRect(); el.classList.add("moving"); requestAnimationFrame(() => { el.style.transform = ""; });
  }
  function confirmHtml(c) { return `<div class="gx-modal-wrap"><div class="gx-confirm" role="alertdialog"><h4>${esc(c.title)}</h4><p>${esc(c.text)}</p><div class="gx-crow"><button class="gx-btn light" data-act="confirm-no">${esc(c.no || "Cancel")}</button><button class="gx-btn ${c.danger ? "danger" : "primary"}" data-act="confirm-yes">${esc(c.yes)}</button></div></div></div>`; }
  function resultHtml(s) {
    const agentIdx = s.mode === "play" ? 1 - s.humanSide : s.winner === "draw" ? 0 : s.winner;
    const outcome = s.winner === "draw" ? "draw" : s.mode === "play" ? (s.winner === s.humanSide ? "win" : "loss") : "win";
    const heading = s.winner === "draw" ? `A <span class="gx-serif">draw.</span>` : s.mode === "play" ? (outcome === "win" ? `You <span class="gx-serif">win.</span>` : `${esc(s.players[s.winner].name.split(" ")[0])} <span class="gx-serif">wins.</span>`) : `${esc(s.players[s.winner].name.split(" ")[0])} <span class="gx-serif">wins.</span>`;
    if (isMini(s)) return miniResultHtml(s, agentIdx, outcome, heading);
    const leads = { "fifty moves": "Fifty moves passed with no capture or pawn move.", "time vs material": "The clock ran out, but the other side had too little left to checkmate.", checkmate: "The king had nowhere left to go.", stalemate: "No legal moves, but no check. The game is drawn.", resignation: s.mode === "play" ? "You resigned the game." : "The game was resigned.", time: "The clock ran out.", agreement: "Both sides agreed to a draw.", repetition: "The same position came up three times.", "insufficient material": "Neither side has enough pieces left to checkmate.", "move limit": "The game reached the move limit." };
    const cap = captured(s.board, s.history); const yourCaps = s.mode === "play" ? (s.humanSide === 0 ? cap.byWhite : cap.byBlack).length : cap.byWhite.length + cap.byBlack.length;
    const quote = [...s.feed].reverse().find((f) => f.p === agentIdx) || null;
    const rec = s.mode === "play" ? load().vs[s.players[agentIdx].id] : null;
    const confetti = outcome === "win" && !reduceMotion() ? `<div class="gx-confetti">${Array.from({ length: 28 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${["#F3C478", "#7FE0AE", "#9F9BFF", "#FF8A9A", "#fff"][i % 5]};animation-delay:${(i % 7) * 0.08}s"></i>`).join("")}</div>` : "";
    return `${confetti}<div class="gx-modal-wrap"><div class="gx-result" role="dialog" aria-label="Game result">
      <div class="gx-medal ${outcome}">${icon(outcome === "draw" ? "scale" : outcome === "loss" ? "flag" : "trophy")}</div>
      <div class="gx-eyebrow">${reasonLabel(s)} · ${Math.ceil(s.history.length / 2)} move${Math.ceil(s.history.length / 2) === 1 ? "" : "s"}</div><h2>${heading}</h2><p class="gx-lead">${esc(leads[s.reason] || "")}</p>
      <div class="gx-rstats"><div><b>${fmtDuration((s.endedAt || Date.now()) - s.startedAt)}</b><span>Game time</span></div><div><b>${yourCaps}</b><span>${s.mode === "play" ? "Your captures" : "Pieces captured"}</span></div><div><b>${s.mode === "play" ? s.hints : Math.ceil(s.history.length / 2)}</b><span>${s.mode === "play" ? "Hints used" : "Moves"}</span></div></div>
      ${quote && s.options.commentary ? `<div class="gx-rquote">${avatar(s.players[quote.p])}<div><p>“${esc(quote.text)}”</p><small>${esc(s.players[quote.p].name)}</small></div></div>` : ""}
      <div class="gx-rbtns"><button class="gx-btn primary" data-act="rematch">${icon("flip")}Rematch</button><button class="gx-btn light" data-act="switch">${icon("swap")}Switch sides</button><button class="gx-btn light" data-act="review">${icon("eye")}Review</button></div>
      <div class="gx-rec">${rec ? `Record vs ${esc(s.players[agentIdx].name.split(" ")[0])}: <b style="color:${rec.w > rec.l ? "var(--gx-green)" : rec.w < rec.l ? "var(--gx-red)" : "var(--gx-ink)"}">${rec.w}–${rec.l}${rec.d ? `–${rec.d}` : ""}</b> ·` : ""}<button class="gx-link" data-act="exit">Back to games</button></div></div></div>`;
  }

  /* ---------- the other five games ---------- */
  const META = {
    "tic-tac-toe": { sides: ["X", "O"], swatch: ["x", "o"], first: "X moves first", legal: false, hint: true, flip: false, score: false },
    "connect-four": { sides: ["Amber", "Red"], swatch: ["amber", "red"], first: "Amber drops first", legal: false, hint: true, flip: false, score: false },
    checkers: { sides: ["Red", "Black"], swatch: ["red", "black"], first: "Red moves first", legal: true, hint: true, flip: true, score: false },
    "word-duel": { sides: ["First", "Second"], swatch: ["p0", "p1"], first: "First player picks first", legal: false, hint: true, flip: false, score: true },
    "logic-grid": { sides: ["First", "Second"], swatch: ["p0", "p1"], first: "First player flips first", legal: false, hint: false, flip: false, score: true }
  };
  const SERIES_GAMES = ["tic-tac-toe", "connect-four"];
  const newSeries = (st) => (SERIES_GAMES.includes(st.game) && st.series > 1 ? { bestOf: st.series, wins: {}, game: 1 } : null);
  const seriesScore = (s, i) => s.series?.wins[s.players[i].id] || 0;
  function seriesLine(s) {
    const sr = s.series; if (!sr) return "";
    const me = s.mode === "play" ? s.humanSide : 0; const a = seriesScore(s, me); const b = seriesScore(s, 1 - me);
    if (!sr.done) return `Series ${a}–${b} · first to ${Math.ceil(sr.bestOf / 2)}`;
    if (a === b) return `Series drawn ${a}–${b}`;
    const lead = a > b ? me : 1 - me; const who = s.players[lead].kind === "human" ? "You win" : `${s.players[lead].name.split(" ")[0]} wins`;
    return `${who} the series ${Math.max(a, b)}–${Math.min(a, b)}`;
  }
  const gameOf = (id) => GAMES.find((g) => g.id === id) || GAMES[0];
  const isMini = (s) => Boolean(s && s.game && s.game !== "chess");
  const sideName = (s, i) => (META[s.game]?.sides[i]) || (i === 0 ? "White" : "Black");
  const SYM = ["X", "O"];
  const MINI_LINES = {
    "tic-tac-toe": { block: ["Blocked. Not this time.", "I saw that line coming."], threat: ["Two in a row. Your move.", "That corner sets something up."], quiet: ["Taking the {cell}.", "The {cell} feels right."], hint: ["Try the {cell}.", "I'd take the {cell} if I were you."] },
    "connect-four": { block: ["Blocked column {col}. That one was close.", "Not on my watch. Column {col}."], threat: ["Three in a line. Watch column {col}.", "There's a threat building here."], quiet: ["Column {col}.", "Building from the middle.", "Column {col}, keeping my options open."], hint: ["Column {col} looks strong for you.", "Drop in column {col}."] },
    checkers: { capture: ["I'll take that piece.", "A capture on {to}."], multi: ["Double jump!", "And another one."], king: ["Crowned. This one moves both ways now.", "A king on {to}."], lost: ["You took my piece. I'll have to earn it back.", "Nice jump. I should have seen it."], quiet: ["{from} to {to}.", "Edging forward.", "Keeping my back row safe."], hint: ["Move {from} to {to}.", "Try {from} to {to}. It's the strongest I see."] },
    "word-duel": { quiet: ["{word} for {pts}.", "I'll claim {word}.", "{word}. {category} is coming together."], combo: ["{word} completes my {category} set.", "That's three in {category}. Combo bonus."], deny: ["Taking {word} before you get it.", "{word} was worth a lot to you, so I took it."], hint: ["{word} is worth {pts} to you right now.", "Look at {word}: {pts} points with your combos."] },
    "logic-grid": { pair: ["Found the {sym} pair.", "I remembered where that {sym} was."], miss: ["Hmm, I thought that was the one.", "Not a match. I'll remember those two."], humanPair: ["Good memory. That's a pair.", "You found the {sym} pair."], quiet: ["Let's see what's under here."] }
  };
  function miniLine(s, kind, ctx = {}) { const pool = MINI_LINES[s.game]?.[kind] || LINES[kind] || [""]; return pick(pool).replace(/\{(\w+)\}/g, (_, key) => ctx[key] ?? ""); }
  function miniComment(s, playerIndex, kind, ctx) {
    if (!s.options.commentary) return; const player = s.players[playerIndex]; if (!player || player.kind !== "agent") return;
    const text = miniLine(s, kind, ctx); if (text) { s.feed.push({ p: playerIndex, text, ply: s.history.length, at: Date.now() }); if (s.feed.length > 30) s.feed.shift(); }
  }
  const TTT_CELLS = ["top-left corner", "top edge", "top-right corner", "left edge", "centre", "right edge", "bottom-left corner", "bottom edge", "bottom-right corner"];
  const ckName = (i) => "abcdefgh"[i % 8] + (8 - Math.floor(i / 8));

  function miniInitial(game) {
    if (game === "tic-tac-toe") return { board: Array(9).fill("") };
    if (game === "connect-four") return { board: Array(42).fill("") };
    if (game === "checkers") return { board: B().checkers.initial() };
    if (game === "word-duel") { const board = B().word.board(); return { board: board.map((item) => ({ ...item })), theme: board.theme || "Mixed" }; }
    return { board: B().logic.board() };
  }
  function startMini(cfg) {
    stopTimers();
    const init = miniInitial(cfg.game);
    const s = {
      v: 1, id: (crypto.randomUUID?.() || String(Date.now())), game: cfg.game, mode: cfg.mode, players: [cfg.white, cfg.black], humanSide: cfg.humanSide, difficulty: cfg.difficulty || "balanced", options: { legal: true, commentary: true, clock: false, ...cfg.options, clock: false },
      board: init.board, theme: init.theme || null, turn: 0, history: [], last: null, selected: null, hint: null, winner: null, reason: null, winLine: null,
      startedAt: Date.now(), endedAt: null, flipped: cfg.game === "checkers" && cfg.humanSide === 1, view: null, feed: [], paused: false, speed: 1, hints: 0, thinking: false,
      scores: [0, 0], matched: [], revealed: [], memory: [{}, {}], keepFrom: null, locked: false, clocks: [0, 0],
      series: cfg.series ? { ...cfg.series, wins: { ...cfg.series.wins } } : null
    };
    ui.setup = null; ui.session = s; ui.showResult = false; ui.confirm = null;
    miniComment(s, s.mode === "play" ? 1 - s.humanSide : 0, "start");
    renderArena(); schedule();
  }
  const miniSnap = (s) => ({ quiet: s.quiet || 0, board: JSON.parse(JSON.stringify(s.board)), turn: s.turn, scores: [...s.scores], matched: [...s.matched], last: s.last, keepFrom: s.keepFrom, memory: JSON.parse(JSON.stringify(s.memory)) });
  function miniRestore(s, snap) { s.quiet = snap.quiet || 0; s.board = JSON.parse(JSON.stringify(snap.board)); s.turn = snap.turn; s.scores = [...snap.scores]; s.matched = [...snap.matched]; s.last = snap.last; s.keepFrom = snap.keepFrom; s.memory = JSON.parse(JSON.stringify(snap.memory)); s.revealed = []; s.locked = false; }

  /* legal moves for the side to move, in each game's own move format */
  function miniMoves(s) {
    const b = s.board;
    if (s.game === "tic-tac-toe") return b.map((c, i) => (c ? -1 : i)).filter((i) => i >= 0);
    if (s.game === "connect-four") return [3, 2, 4, 1, 5, 0, 6].filter((c) => !b[c]);
    if (s.game === "checkers") { const all = B().checkers.available(b, s.turn); return s.keepFrom == null ? all : all.filter((m) => m.from === s.keepFrom && m.capture != null); }
    if (s.game === "word-duel") return b.map((item, i) => (item.owner == null ? i : -1)).filter((i) => i >= 0);
    return b.map((_, i) => (s.matched.includes(i) || s.revealed.includes(i) ? -1 : i)).filter((i) => i >= 0);
  }
  function lineOf(board, lines, sym) { return lines.find((ln) => ln.every((i) => board[i] === sym)) || null; }
  function c4Lines() { const out = []; for (let r = 0; r < 6; r += 1) for (let c = 0; c < 7; c += 1) { const i = r * 7 + c; if (c < 4) out.push([i, i + 1, i + 2, i + 3]); if (r < 3) out.push([i, i + 7, i + 14, i + 21]); if (c < 4 && r < 3) out.push([i, i + 8, i + 16, i + 24]); if (c >= 3 && r < 3) out.push([i, i + 6, i + 12, i + 18]); } return out; }
  const C4_LINES = c4Lines();
  function wordGain(s, index, owner) { try { return B().word.value(s.board, s.board[index], owner); } catch (_) { return s.board[index].score; } }
  /* the move the engine recommends for whoever is to move */
  function miniBest(s) {
    const sym = SYM[s.turn];
    try {
      if (s.game === "tic-tac-toe") {
        const wins = (who) => miniMoves(s).find((i) => { const t = [...s.board]; t[i] = who; return B().ttt.winner(t) === who; });
        // the shared minimax scores every move equally once a loss is forced, so take wins and blocks first
        return wins(sym) ?? wins(SYM[1 - s.turn]) ?? B().ttt.best([...s.board], sym);
      }
      if (s.game === "connect-four") return B().connect.best([...s.board], sym);
      if (s.game === "checkers") return B().checkers.choose(s.board, s.turn, s.keepFrom);
      if (s.game === "word-duel") { const opp = 1 - s.turn; return miniMoves(s).map((i) => ({ i, v: wordGain(s, i, s.turn) + wordGain(s, i, opp) * 0.35 })).sort((a, b) => b.v - a.v)[0]?.i ?? null; }
    } catch (_) { return null; }
    return null;
  }

  /* apply one move for the side to move; returns false when it was not legal */
  function miniApply(s, move) {
    const mover = s.turn; const sym = SYM[mover]; const before = miniSnap(s); const moverAgent = s.players[mover].kind === "agent"; const other = 1 - mover;
    let label = ""; let switchTurn = true; let sound = "move";
    if (s.game === "tic-tac-toe") {
      if (s.board[move]) return false;
      const oppThreat = B().ttt.lines.some((ln) => ln.filter((i) => s.board[i] === SYM[other]).length === 2 && ln.includes(move) && ln.filter((i) => !s.board[i]).length === 1);
      s.board[move] = sym; s.last = move; label = `${sym} ${TTT_CELLS[move]}`;
      const w = B().ttt.winner(s.board);
      if (w && w !== "draw") { s.winner = mover; s.reason = "line"; s.winLine = lineOf(s.board, B().ttt.lines, sym); }
      else if (w === "draw") { s.winner = "draw"; s.reason = "full"; }
      else if (moverAgent) { const threat = B().ttt.lines.some((ln) => ln.filter((i) => s.board[i] === sym).length === 2 && ln.filter((i) => !s.board[i]).length === 1); miniComment(s, mover, oppThreat ? "block" : threat ? "threat" : Math.random() < 0.35 ? "quiet" : "", { cell: TTT_CELLS[move] }); }
    } else if (s.game === "connect-four") {
      const next = B().connect.drop(s.board, move, sym); if (!next) return false;
      const oppWouldWin = (() => { const t = B().connect.drop(s.board, move, SYM[other]); return t && B().connect.winner(t, SYM[other]); })();
      const index = next.findIndex((c, i) => c !== s.board[i]); s.board = next; s.last = index; label = `${s.players[mover].kind === "human" ? "You" : s.players[mover].name.split(" ")[0]} · column ${move + 1}`;
      if (B().connect.winner(s.board, sym)) { s.winner = mover; s.reason = "line"; s.winLine = lineOf(s.board, C4_LINES, sym); }
      else if (s.board.every(Boolean)) { s.winner = "draw"; s.reason = "full"; }
      else if (moverAgent) { const threat = [0, 1, 2, 3, 4, 5, 6].some((c) => { const t = B().connect.drop(s.board, c, sym); return t && B().connect.winner(t, sym); }); miniComment(s, mover, oppWouldWin ? "block" : threat ? "threat" : Math.random() < 0.3 ? "quiet" : "", { col: move + 1 }); }
    } else if (s.game === "checkers") {
      const legal = miniMoves(s).find((m) => m.from === move.from && m.to === move.to); if (!legal) return false;
      const piece = s.board[move.from]; s.board = B().checkers.after(s.board, legal); const promoted = s.board[legal.to] !== piece;
      s.last = { from: legal.from, to: legal.to }; label = `${ckName(legal.from)}${legal.capture != null ? "×" : "–"}${ckName(legal.to)}${promoted ? " ♛" : ""}`;
      if (legal.capture != null) sound = "capture";
      const more = legal.capture != null && !promoted ? B().checkers.moves(s.board, legal.to, mover).filter((m) => m.capture != null) : [];
      const ctx = { from: ckName(legal.from), to: ckName(legal.to) };
      if (more.length) { s.keepFrom = legal.to; switchTurn = false; } else s.keepFrom = null;
      const oppHas = s.board.some((p) => B().checkers.side(p) === other) && B().checkers.available(s.board, other).length;
      s.quiet = legal.capture != null || piece === piece.toLowerCase() ? 0 : (s.quiet || 0) + 1;
      if (!more.length && !oppHas) { s.winner = mover; s.reason = s.board.some((p) => B().checkers.side(p) === other) ? "blocked" : "captured"; }
      else if (s.quiet >= 80) { s.winner = "draw"; s.reason = "no progress"; }
      else if (moverAgent) miniComment(s, mover, promoted ? "king" : legal.capture != null && s.history.length && s.history[s.history.length - 1].p === mover && s.history[s.history.length - 1].capture ? "multi" : legal.capture != null ? "capture" : Math.random() < 0.2 ? "quiet" : "", ctx);
      else if (legal.capture != null && s.players[other].kind === "agent" && s.mode === "play") miniComment(s, other, "lost", ctx);
      s.history.push({ p: mover, label, before, capture: legal.capture != null });
      s.selected = s.keepFrom; s.hint = null; s.animate = { from: legal.from, to: legal.to };
      if (switchTurn && s.winner == null) s.turn = other;
      tick(sound); if (s.winner != null) finish(s); else persist(s);
      return true;
    } else if (s.game === "word-duel") {
      const item = s.board[move]; if (!item || item.owner != null) return false;
      const gain = wordGain(s, move, mover); const deny = wordGain(s, move, other); const combo = s.board.filter((x) => x.owner === mover && x.category === item.category).length >= 2;
      item.owner = mover; s.scores[mover] += gain; s.last = move; label = `${item.word.toUpperCase()} +${gain}`;
      if (moverAgent) miniComment(s, mover, combo ? "combo" : deny >= gain + 3 ? "deny" : Math.random() < 0.4 ? "quiet" : "", { word: item.word.toUpperCase(), pts: gain, category: item.category });
      if (s.board.every((x) => x.owner != null)) { s.winner = s.scores[0] === s.scores[1] ? "draw" : s.scores[0] > s.scores[1] ? 0 : 1; s.reason = "score"; }
    }
    s.history.push({ p: mover, label, before });
    s.selected = null; s.hint = null;
    if (switchTurn && s.winner == null) s.turn = other;
    tick(sound); if (s.winner != null) finish(s); else persist(s);
    return true;
  }

  /* logic grid: reveal two cards, then resolve them */
  function logicFlip(s, index) {
    if (s.locked || s.matched.includes(index) || s.revealed.includes(index)) return;
    s.revealed.push(index); tick("move");
    if (s.revealed.length < 2) { renderArena(); return; }
    s.locked = true; renderArena();
    const [a, b] = s.revealed; const mover = s.turn;
    ui.timer = setTimeout(() => {
      if (ui.session !== s || s.winner != null) return;
      const before = miniSnap(s); before.matched = [...s.matched];
      // each player remembers the cards they turned over; a Sharp agent also remembers yours
      const watchers = new Set([mover]); if (s.mode === "play" && s.difficulty === "sharp") watchers.add(1 - s.humanSide);
      watchers.forEach((w) => { const mem = s.memory[w]; [a, b].forEach((i) => { const sym = s.board[i]; mem[sym] = [...new Set([...(mem[sym] || []), i])]; }); });
      const match = s.board[a] === s.board[b];
      s.history.push({ p: mover, label: `${s.board[a]} ${match ? "=" : "≠"} ${s.board[b]}${match ? " pair" : ""}`, before });
      if (match) { s.matched.push(a, b); s.scores[mover] += 1; tick("capture"); miniComment(s, mover, "pair", { sym: s.board[a] }); if (s.players[mover].kind === "human" && s.mode === "play") miniComment(s, 1 - mover, "humanPair", { sym: s.board[a] }); }
      else { if (s.players[mover].kind === "agent" && Math.random() < 0.4) miniComment(s, mover, "miss"); s.turn = 1 - mover; }
      s.revealed = []; s.locked = false; s.last = match ? [a, b] : null;
      if (s.matched.length === s.board.length) { s.winner = s.scores[0] === s.scores[1] ? "draw" : s.scores[0] > s.scores[1] ? 0 : 1; s.reason = "score"; finish(s); }
      else persist(s);
      renderArena(); schedule();
    }, reduceMotion() ? 450 : 900);
  }
  function logicAgentPick(s, forgetful) {
    const open = s.board.map((_, i) => i).filter((i) => !s.matched.includes(i));
    const mem = forgetful ? {} : s.memory[s.turn];
    const known = Object.values(mem).map((ix) => ix.filter((i) => open.includes(i))).find((ix) => ix.length >= 2);
    if (known) return known.slice(0, 2);
    const seen = new Set(Object.values(mem).flat()); const unknown = open.filter((i) => !seen.has(i));
    const first = pick(unknown.length ? unknown : open);
    const remembered = (mem[s.board[first]] || []).find((i) => i !== first && open.includes(i));
    const rest = unknown.filter((i) => i !== first);
    return [first, remembered ?? (rest.length ? pick(rest) : pick(open.filter((i) => i !== first)))];
  }

  function miniAgentMove(s) {
    if (ui.session !== s || s.winner != null) return;
    ui.timer = null; s.thinking = false; if (s.view != null) s.view = null;
    const random = s.mode === "play" ? DIFFICULTY[s.difficulty].random : DIFFICULTY.balanced.random;
    if (s.game === "logic-grid") {
      const [a, b] = logicAgentPick(s, Math.random() < random);
      logicFlip(s, a);
      ui.timer = setTimeout(() => { if (ui.session === s && s.winner == null) logicFlip(s, b); }, reduceMotion() ? 200 : 520);
      return;
    }
    const moves = miniMoves(s); if (!moves.length) return;
    let move = Math.random() < random ? pick(moves) : miniBest(s);
    if (move == null) move = pick(moves);
    miniApply(s, move); renderArena(); schedule();
  }
  function miniHint(s) {
    const move = miniBest(s); if (move == null) return;
    s.hints += 1; const agent = 1 - s.humanSide;
    if (s.game === "checkers") { s.hint = move; s.selected = move.from; miniComment(s, agent, "hint", { from: ckName(move.from), to: ckName(move.to) }); }
    else { s.hint = move; const ctx = s.game === "tic-tac-toe" ? { cell: TTT_CELLS[move] } : s.game === "connect-four" ? { col: move + 1 } : { word: s.board[move].word.toUpperCase(), pts: wordGain(s, move, s.humanSide) }; miniComment(s, agent, "hint", ctx); }
  }
  function miniUndo(s) {
    let popped = null; let sawHuman = false;
    while (s.history.length) { const entry = s.history.pop(); popped = entry; if (entry.p === s.humanSide) sawHuman = true; if (sawHuman && (!s.history.length || s.history[s.history.length - 1].p !== s.humanSide)) break; }
    if (popped) miniRestore(s, popped.before);
    s.winner = null; s.reason = null; s.winLine = null; s.view = null; s.selected = s.keepFrom; s.hint = null;
  }
  function onMiniCell(index) {
    const s = ui.session; if (!s || !isHumanTurn(s) || s.locked) return;
    if (s.game === "logic-grid") return logicFlip(s, index);
    if (s.game === "checkers") {
      const moves = miniMoves(s);
      if (s.selected != null) { const m = moves.find((x) => x.from === s.selected && x.to === index); if (m) { miniApply(s, m); renderArena(); return schedule(); } }
      if (s.keepFrom != null) return;
      s.selected = moves.some((m) => m.from === index) && s.selected !== index ? index : null;
      if (s.selected == null && B().checkers.side(s.board[index]) === s.turn && moves.length && moves.every((m) => m.capture != null)) B().toast?.("A capture is available, and captures are required.");
      s.hint = null; return renderArena();
    }
    if (miniApply(s, index)) { renderArena(); schedule(); }
  }

  /* ---------- rendering for the five games ---------- */
  const XSVG = '<svg viewBox="0 0 24 24" fill="none" stroke="#F3ECE2" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  const OSVG = '<svg viewBox="0 0 24 24" fill="none" stroke="#F3C478" stroke-width="3"><circle cx="12" cy="12" r="7.5"/></svg>';
  function miniView(s) {
    if (s.view == null || s.view >= s.history.length) return { board: s.board, scores: s.scores, matched: s.matched, last: s.last, live: true };
    const snap = s.history[s.view].before; return { board: snap.board, scores: snap.scores, matched: snap.matched, last: snap.last, live: false };
  }
  function tttHtml(s, v, human) {
    const cells = v.board.map((c, i) => { const can = human && !c; const hint = s.hint === i && v.live; return `<button type="button" class="gx-tc ${can ? "can" : ""} ${hint ? "hint" : ""} ${v.last === i && v.live ? "new" : ""}" data-cell="${i}" aria-label="${TTT_CELLS[i]}${c ? `, ${c}` : ""}" ${can ? "" : "tabindex=\"-1\""}>${c === "X" ? XSVG : c === "O" ? OSVG : ""}</button>`; }).join("");
    let line = "";
    if (s.winLine && v.live) { const pt = (i) => [(i % 3) * 100 + 50, Math.floor(i / 3) * 100 + 50]; const [x1, y1] = pt(s.winLine[0]); const [x2, y2] = pt(s.winLine[2]); const dx = (x2 - x1) * 0.12; const dy = (y2 - y1) * 0.12; line = `<svg class="gx-wline" viewBox="0 0 300 300"><path d="M${x1 - dx} ${y1 - dy}L${x2 + dx} ${y2 + dy}" pathLength="1"/></svg>`; }
    return `<div class="gx-ttt">${cells}${line}</div>`;
  }
  function c4Html(s, v, human) {
    const cols = [];
    for (let c = 0; c < 7; c += 1) {
      const can = human && !v.board[c];
      let discs = ""; for (let r = 0; r < 6; r += 1) { const i = r * 7 + c; const p = v.board[i]; const cls = [p === "X" ? "A" : p === "O" ? "B" : "", v.last === i && v.live ? "last" : "", s.winLine?.includes(i) && v.live ? "win" : ""].join(" "); discs += `<i class="${cls}" style="--r:${r}"></i>`; }
      cols.push(`<button type="button" class="gx-c4col ${can ? "can" : ""} ${s.hint === c && v.live ? "hint" : ""}" data-cell="${c}" aria-label="Column ${c + 1}" ${can ? "" : "tabindex=\"-1\""}><span class="gx-c4ghost ${s.turn === 0 ? "A" : "B"}"></span>${discs}</button>`);
    }
    return `<div class="gx-c4">${cols.join("")}</div>`;
  }
  function ckHtml(s, v, human) {
    const moves = human ? miniMoves(s) : []; const from = new Set(moves.map((m) => m.from));
    const targets = s.selected != null ? moves.filter((m) => m.from === s.selected) : [];
    let cells = "";
    for (let vi = 0; vi < 64; vi += 1) {
      const i = s.flipped ? 63 - vi : vi; const p = v.board[i]; const dark = (Math.floor(i / 8) + (i % 8)) % 2 === 1;
      const t = targets.find((m) => m.to === i);
      const cls = ["gx-q", dark ? "d" : "l", v.live && v.last && (v.last.from === i || v.last.to === i) ? "last" : "", s.selected === i && v.live ? "sel" : "", t && s.options.legal ? (t.capture != null ? "jump" : "lg") : "", from.has(i) || t ? "can" : "", v.live && s.hint && (s.hint.from === i || s.hint.to === i) ? "hint" : ""].filter(Boolean).join(" ");
      const piece = p ? `<span class="gx-ck ${p.toLowerCase() === "r" ? "r" : "b"} ${p === p.toUpperCase() ? "k" : ""}">${p === p.toUpperCase() ? "♛︎" : ""}</span>` : "";
      cells += `<button type="button" class="${cls}" data-cell="${i}" aria-label="${ckName(i)}${p ? `, ${p.toLowerCase() === "r" ? "red" : "black"}${p === p.toUpperCase() ? " king" : ""}` : ""}" ${dark ? "" : "tabindex=\"-1\""}>${piece}</button>`;
    }
    let arrow = "";
    if (s.hint && v.live) { const pt = (i) => { const x = s.flipped ? 63 - i : i; return [(x % 8) * 100 + 50, Math.floor(x / 8) * 100 + 50]; }; const [x1, y1] = pt(s.hint.from); const [x2, y2] = pt(s.hint.to); arrow = `<svg class="gx-arrow" viewBox="0 0 800 800"><polyline points="${x1},${y1} ${x2},${y2}" fill="none" stroke="#7FE0AE" stroke-width="12" stroke-dasharray="26 20" stroke-linecap="round"/><circle cx="${x2}" cy="${y2}" r="34" fill="#7FE0AE44" stroke="#7FE0AE" stroke-width="10"/></svg>`; }
    return `<div class="gx-ckb">${cells}${arrow}</div>`;
  }
  function scoreBars(s, scores) {
    const max = Math.max(10, scores[0], scores[1]) * (s.game === "logic-grid" ? 1 : 1.15); const target = s.game === "logic-grid" ? 8 : max;
    return `<div class="gx-sbars">${[0, 1].map((i) => `<div class="gx-sbar"><span>${esc(s.players[i].kind === "human" ? "You" : s.players[i].name.split(" ")[0])}</span><div><i class="p${i}" style="width:${Math.min(100, Math.round((scores[i] / target) * 100))}%"></i></div><b>${scores[i]}</b></div>`).join("")}</div>`;
  }
  function wordHtml(s, v, human) {
    const tiles = v.board.map((item, i) => {
      const owned = item.owner != null; const can = human && !owned; const gain = can ? wordGain(s, i, s.humanSide) : 0;
      return `<button type="button" class="gx-wt ${owned ? `p${item.owner}` : ""} ${can ? "can" : ""} ${s.hint === i && v.live ? "hint" : ""} ${v.last === i && v.live ? "new" : ""}" data-cell="${i}" title="${esc(item.clue)}" aria-label="${esc(item.word)}, ${esc(item.category)}, ${item.score} points${owned ? ", claimed" : ""}" ${can ? "" : "tabindex=\"-1\""}>${item.bonus ? '<span class="gx-gem">◆</span>' : ""}<b>${esc(item.word.toUpperCase())}</b><small>${esc(item.category)} · ${item.score} pts${can && gain !== item.score ? ` <em>+${gain}</em>` : ""}</small></button>`;
    }).join("");
    return `<div class="gx-wcol">${scoreBars(s, v.scores)}<div class="gx-wd">${tiles}</div></div>`;
  }
  function logicHtml(s, v, human) {
    const cards = v.board.map((sym, i) => {
      const matched = v.matched.includes(i); const up = v.live && s.revealed.includes(i); const can = human && !matched && !up && !s.locked;
      const fresh = v.live && Array.isArray(s.last) && s.last.includes(i);
      return `<button type="button" class="gx-lc ${matched ? "match" : up ? "up" : "down"} ${can ? "can" : ""} ${fresh ? "new" : ""}" data-cell="${i}" aria-label="${matched || up ? sym : "Hidden card"}" ${can ? "" : "tabindex=\"-1\""}><span class="gx-lcin"><span class="gx-lcf back"></span><span class="gx-lcf front">${sym}</span></span></button>`;
    }).join("");
    return `<div class="gx-wcol">${scoreBars(s, v.scores)}<div class="gx-lg">${cards}</div></div>`;
  }
  function miniStatus(s) {
    if (s.winner != null) return `<span class="gx-status end">Game over</span>`;
    if (s.view != null) return `<span class="gx-status end">Reviewing turn ${s.view}</span>`;
    if (s.mode === "compete" && s.paused) return `<span class="gx-status end">Paused</span>`;
    const cur = s.players[s.turn];
    if (cur.kind === "human") { if (s.keepFrom != null) return `<span class="gx-status warn">Jump again</span>`; if (s.game === "logic-grid" && s.revealed.length === 1) return `<span class="gx-status go">Pick a second card</span>`; return `<span class="gx-status go">Your turn</span>`; }
    return `<span class="gx-status think">${esc(cur.name.split(" ")[0])} is thinking…</span>`;
  }
  function miniStrip(s, index, v) {
    const p = s.players[index]; const turn = s.turn === index && s.winner == null; const meta = META[s.game];
    let extra = "";
    if (meta.score) extra = ` · <b class="gx-pscore">${v.scores[index]} ${s.game === "logic-grid" ? (v.scores[index] === 1 ? "pair" : "pairs") : "pts"}</b>`;
    if (s.series) extra += ` · <b class="gx-pscore">${seriesScore(s, index)} won</b>`;
    if (s.game === "checkers") { const n = v.board.filter((x) => B().checkers.side(x) === index).length; const k = v.board.filter((x) => x && B().checkers.side(x) === index && x === x.toUpperCase()).length; extra = ` · ${n} piece${n === 1 ? "" : "s"}${k ? ` · ${k} ♛︎` : ""}`; }
    const label = s.mode === "play" && p.kind === "agent" ? `${meta.sides[index]} · ${DIFFICULTY[s.difficulty].label}` : meta.sides[index];
    return `<div class="gx-pstrip ${turn ? "turn" : ""}">${avatar(p)}<div style="min-width:0"><div class="gx-nm">${esc(p.name)}</div><div class="gx-sub"><span class="gx-swatch ${meta.swatch[index]}"></span>${label}${extra}</div></div></div>`;
  }
  function renderMini() {
    const s = ui.session; const l = ensureLayer(); l.hidden = false; l.classList.toggle("gx-reduce", reduceMotion());
    const g = gameOf(s.game); const meta = META[s.game]; const v = miniView(s);
    const human = isHumanTurn(s) && v.live && !s.locked;
    const top = s.flipped ? 0 : 1; const bottom = 1 - top;
    const agentIdx = s.mode === "play" ? 1 - s.humanSide : null;
    const boardBody = s.game === "tic-tac-toe" ? tttHtml(s, v, human) : s.game === "connect-four" ? c4Html(s, v, human) : s.game === "checkers" ? ckHtml(s, v, human) : s.game === "word-duel" ? wordHtml(s, v, human) : logicHtml(s, v, human);
    const seriesPill = s.series ? `<span class="gx-seriespill">Game ${s.series.game} of ${s.series.bestOf} · ${seriesScore(s, s.mode === "play" ? s.humanSide : 0)}–${seriesScore(s, s.mode === "play" ? 1 - s.humanSide : 1)}</span>` : "";
    const title = (s.mode === "play" ? `<b>${esc(g.name)}</b><span class="gx-dot"></span>You vs ${esc(s.players[agentIdx].name)}<span class="gx-hide-sm"><span class="gx-dot"></span>${DIFFICULTY[s.difficulty].label}</span>` : `<b>${esc(g.name)}</b><span class="gx-dot"></span>${esc(s.players[0].name)} vs ${esc(s.players[1].name)}<span class="gx-hide-sm"><span class="gx-dot"></span>Agent match</span>`) + seriesPill;
    const cur = s.view == null ? s.history.length - 1 : s.view - 1;
    const log = s.history.length ? s.history.map((h, i) => `<div class="gx-lrow2"><span>${i + 1}.</span>${avatar(s.players[h.p], "xs")}<button class="gx-mv ${cur === i ? "cur" : ""}" data-act="goto" data-ply="${i + 1}">${esc(h.label)}</button></div>`).join("") : `<div class="gx-moves-empty">${s.mode === "play" && s.humanSide === 0 ? `${meta.first}. Your turn.` : "Turns appear here as the game goes."}</div>`;
    const lastSay = [...s.feed].reverse()[0];
    const sayHtml = (f) => `<div class="gx-say">${avatar(s.players[f.p])}<div><b>${esc(s.players[f.p].name)}</b><small>${ago(f.at)}</small><p>“${esc(f.text)}”</p></div></div>`;
    const canUndo = s.mode === "play" && s.game !== "logic-grid" && s.winner == null && s.history.some((h) => h.p === s.humanSide) && !s.thinking;
    const hintText = { "tic-tac-toe": "The suggested cell lights up.", "connect-four": "The suggested column lights up.", checkers: "The suggested move is shown with an arrow.", "word-duel": "The best word for you right now lights up." }[s.game];
    const context = s.game === "word-duel" ? `<div><div class="gx-eyebrow" style="font-size:10px;color:#7d7062">Theme</div><b>${esc(s.theme || "Mixed")}</b></div>` : s.game === "logic-grid" ? `<div><div class="gx-eyebrow" style="font-size:10px;color:#7d7062">Pairs left</div><b>${(v.board.length - v.matched.length) / 2} of 8</b></div>` : `<div><div class="gx-eyebrow" style="font-size:10px;color:#7d7062">Game</div><b>${esc(g.name)}</b></div>`;
    const rules = { "tic-tac-toe": "Get three in a row across, down or diagonally.", "connect-four": "Connect four discs in a row. Click a column to drop.", checkers: "Move diagonally forward. Captures are required, and chained jumps continue.", "word-duel": "Claim words to score. Three from one category earns a combo bonus. ◆ words are worth extra in a combo.", "logic-grid": `Flip two cards. A match scores a pair and you go again. ${s.mode === "play" && s.difficulty === "sharp" ? "On Sharp the agent remembers every card it sees, yours included." : "The agent only remembers cards it turned over itself."}` }[s.game];
    const flipBtn = meta.flip ? `<button class="gx-act" data-act="flip">${icon("flip")}Flip</button>` : `<button class="gx-act" data-act="restart-confirm" ${s.winner == null ? "" : "disabled"}>${icon("flip")}Restart</button>`;
    const panel = s.mode === "play"
      ? `${lastSay && s.options.commentary ? sayHtml(lastSay) : ""}
         ${s.winner == null && meta.hint ? `<div class="gx-hintcard"><span class="gx-qi">?</span><div><b>Stuck?</b>Ask ${esc(s.players[agentIdx].name.split(" ")[0])} for a hint. ${hintText}</div><button class="gx-btn sm" data-act="hint" ${human ? "" : "disabled style=\"opacity:.5\""}>Hint</button></div>` : ""}
         <div class="gx-ctrls"><div class="gx-navrow">${navButtons(s)}</div><div class="gx-actrow" style="grid-template-columns:repeat(3,1fr)"><button class="gx-act" data-act="undo" ${canUndo ? "" : "disabled"}>${icon("undo")}Undo</button>${flipBtn}<button class="gx-act danger" data-act="resign" ${s.winner == null ? "" : "disabled"}>${icon("flag")}Resign</button></div></div>`
      : `${meta.score ? "" : `<div class="gx-rules">${esc(rules)}</div>`}
         ${s.options.commentary ? `<div class="gx-eyebrow" style="color:#7d7062">Commentary</div><div class="gx-feed">${[...s.feed].reverse().slice(0, 6).map((f) => `<div class="gx-bub">${avatar(s.players[f.p])}<div><small>${esc(s.players[f.p].name.split(" ")[0])} · turn ${f.ply || 1}</small>${esc(f.text)}</div></div>`).join("") || `<div class="gx-moves-empty" style="padding:0">The agents comment as the game develops.</div>`}</div>` : ""}
         <div class="gx-ctrls"><div class="gx-navrow">${navButtons(s)}</div><div class="gx-actrow" style="grid-template-columns:repeat(3,1fr)"><button class="gx-act" data-act="swap">${icon("swap")}Swap sides</button><button class="gx-act" data-act="restart">${icon("flip")}Restart</button><button class="gx-act" data-act="stop">${icon("stop")}End match</button></div></div>`;
    const reviewBanner = !v.live ? `<div class="gx-review">Viewing turn ${s.view || "start"}<button data-act="live">Back to live</button></div>` : "";
    const playback = s.mode === "compete" ? `<div class="gx-playback"><button class="gx-pbtn" data-act="pause" aria-label="${s.paused ? "Play" : "Pause"}">${icon(s.paused ? "play" : "pause")}</button><button class="gx-pbtn s" data-act="step" aria-label="Next turn" ${s.paused && s.winner == null ? "" : "disabled style=\"opacity:.45\""}>${icon("next")}</button><span class="gx-pcount">Turn ${s.history.length}</span><div class="gx-speed">${SPEEDS.map((sp) => `<button class="${s.speed === sp ? "on" : ""}" data-act="speed" data-speed="${sp}">${sp}×</button>`).join("")}</div></div>` : "";
    const chain = s.keepFrom != null && s.winner == null && s.players[s.turn].kind === "human" ? `<div class="gx-chain">Double jump available. Keep jumping with the same piece.</div>` : "";
    l.innerHTML = `<div class="gx-stage gx-mini gx-g-${s.game} ${s.mode === "compete" ? "gx-watch" : ""}">
      <div class="gx-abar"><button class="gx-back" data-act="exit">${icon("left")}Games</button><span class="gx-atitle">${title}</span><span data-status style="margin-left:auto;display:flex">${miniStatus(s)}</span><button class="gx-ibtn ${store.muted ? "off" : ""}" data-act="mute" aria-label="${store.muted ? "Turn sound on" : "Turn sound off"}">${icon(store.muted ? "mute" : "volume")}</button></div>
      <div class="gx-abody"><div class="gx-play"><div class="gx-bcol">${miniStrip(s, top, v)}<div class="gx-frame gx-mframe">${reviewBanner}${boardBody}${chain}</div>${miniStrip(s, bottom, v)}${playback}</div></div>
        <aside class="gx-panel"><div class="gx-pbody"><div class="gx-opening">${context}<span class="gx-mvpill">Turn ${s.history.length + 1}</span></div>${s.mode === "play" ? `<div class="gx-rules">${esc(rules)}</div>` : ""}<div class="gx-moves" data-moves>${log}</div>${panel}</div></aside></div>
      ${ui.confirm ? confirmHtml(ui.confirm) : ""}${ui.showResult && s.winner != null ? resultHtml(s) : ""}</div>`;
    const moves = $("[data-moves]", l); if (moves && s.view == null) moves.scrollTop = moves.scrollHeight;
    if (s.game === "checkers") animateLast(s);
  }
  const MINI_REASON = { line: "Line complete", full: "Board full", captured: "All pieces captured", blocked: "No moves left", "no progress": "No progress", score: "Final score", resignation: "Resignation", "move limit": "Move limit" };
  const MINI_LEAD = { "tic-tac-toe": { line: "Three in a row.", full: "Every cell is filled and nobody has a line." }, "connect-four": { line: "Four in a row.", full: "The board filled up without a line of four." }, checkers: { captured: "Every opposing piece was captured.", blocked: "The other side had no legal moves left.", "no progress": "Forty moves each passed with only kings moving and no captures." }, "word-duel": { score: "All twelve words are claimed." }, "logic-grid": { score: "Every pair has been found." } };
  function miniResultHtml(s, agentIdx, outcome, heading) {
    const lead = s.reason === "resignation" ? (s.mode === "play" ? "You resigned the game." : "The game was resigned.") : (MINI_LEAD[s.game]?.[s.reason] || "");
    const score = META[s.game].score; const me = s.mode === "play" ? s.humanSide : s.winner === "draw" ? 0 : s.winner;
    const quote = [...s.feed].reverse().find((f) => f.p === agentIdx) || null;
    const rec = s.mode === "play" ? load().vs[s.players[agentIdx].id] : null;
    const confetti = outcome === "win" && !reduceMotion() ? `<div class="gx-confetti">${Array.from({ length: 28 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${["#F3C478", "#7FE0AE", "#9F9BFF", "#FF8A9A", "#fff"][i % 5]};animation-delay:${(i % 7) * 0.08}s"></i>`).join("")}</div>` : "";
    const mid = score ? [`${s.scores[me]}–${s.scores[1 - me]}`, s.mode === "play" ? "Your score" : "Final score"] : [String(s.history.length), "Turns"];
    return `${confetti}<div class="gx-modal-wrap"><div class="gx-result" role="dialog" aria-label="Game result">
      <div class="gx-medal ${outcome}">${icon(outcome === "draw" ? "scale" : outcome === "loss" ? "flag" : "trophy")}</div>
      <div class="gx-eyebrow">${esc(gameOf(s.game).name)}${s.series ? ` · Game ${s.series.game} of ${s.series.bestOf}` : ""} · ${esc(miniDetail(s))}</div><h2>${heading}</h2><p class="gx-lead">${esc(lead)}</p>${s.series ? `<div class="gx-serieswin ${s.series.done ? "done" : ""}">${esc(seriesLine(s))}</div>` : ""}
      <div class="gx-rstats"><div><b>${fmtDuration((s.endedAt || Date.now()) - s.startedAt)}</b><span>Game time</span></div><div><b>${mid[0]}</b><span>${mid[1]}</span></div><div><b>${s.mode === "play" ? s.hints : s.history.length}</b><span>${s.mode === "play" ? "Hints used" : "Turns"}</span></div></div>
      ${quote && s.options.commentary ? `<div class="gx-rquote">${avatar(s.players[quote.p])}<div><p>“${esc(quote.text)}”</p><small>${esc(s.players[quote.p].name)}</small></div></div>` : ""}
      <div class="gx-rbtns">${s.series && !s.series.done ? `<button class="gx-btn primary" data-act="next-game">${icon("play")}Next game</button><button class="gx-btn light" data-act="review">${icon("eye")}Review</button>` : `<button class="gx-btn primary" data-act="rematch">${icon("flip")}${s.series ? "New series" : "Rematch"}</button><button class="gx-btn light" data-act="switch">${icon("swap")}${s.mode === "play" ? "Go second" : "Switch sides"}</button><button class="gx-btn light" data-act="review">${icon("eye")}Review</button>`}</div>
      <div class="gx-rec">${rec ? `Record vs ${esc(s.players[agentIdx].name.split(" ")[0])}: <b style="color:${rec.w > rec.l ? "var(--gx-green)" : rec.w < rec.l ? "var(--gx-red)" : "var(--gx-ink)"}">${rec.w}–${rec.l}${rec.d ? `–${rec.d}` : ""}</b> ·` : ""}<button class="gx-link" data-act="exit">Back to games</button></div></div></div>`;
  }
  function miniDetail(s) { const n = s.history.length; return `${MINI_REASON[s.reason] || "Game over"}${META[s.game].score ? ` · ${s.scores[0]}–${s.scores[1]}` : ` · ${n} turn${n === 1 ? "" : "s"}`}`; }

  /* ---------- arena interaction ---------- */
  function onSquare(index) {
    const s = ui.session; if (!s || !isHumanTurn(s) || s.pendingPromo) return;
    const piece = s.board[index];
    if (s.selected != null) {
      const legal = legalFrom(s, s.selected);
      if (legal.includes(index)) {
        const moving = s.board[s.selected];
        if (moving.toLowerCase() === "p" && [0, 7].includes(Math.floor(index / 8))) { s.pendingPromo = { from: s.selected, to: index }; renderArena(); return; }
        applyMove(s, s.selected, index); renderArena(); schedule(); return;
      }
    }
    s.selected = piece && sideOf(piece) === s.turn && s.selected !== index ? index : null;
    s.hint = null; renderArena();
  }
  function onLayerClick(event) {
    if (Date.now() < suppressClickUntil && event.target.closest("[data-sq],[data-cell]")) return;
    const sq = event.target.closest("[data-sq]");
    if (sq && ui.session && !ui.confirm && !ui.showResult) { onSquare(Number(sq.dataset.sq)); return; }
    const cell = event.target.closest("[data-cell]");
    if (cell && isMini(ui.session) && !ui.confirm && !ui.showResult) { onMiniCell(Number(cell.dataset.cell)); return; }
    const el = event.target.closest("[data-act]"); if (!el || el.disabled) return;
    const act = el.dataset.act; const s = ui.session; const st = ui.setup;
    // setup drawer
    if (act === "close-setup") return closeLayer();
    if (act === "goto-agents") { closeLayer(); B().showPage("agents"); return; }
    if (st && !s) {
      if (act === "mode") { st.mode = el.dataset.mode; st.query = ""; }
      else if (act === "pick") { st.opponent = el.dataset.id; }
      else if (act === "browse") { st.browse = !st.browse; st.query = ""; }
      else if (act === "side") st.side = el.dataset.side;
      else if (act === "difficulty") st.difficulty = el.dataset.level;
      else if (act === "series") st.series = Number(el.dataset.n);
      else if (act === "slot") st.slot = el.dataset.slot;
      else if (act === "pick-slot") { const id = el.dataset.id; if (st.slot === "white") { if (st.black === id) st.black = st.white; st.white = id; st.slot = "black"; } else { if (st.white === id) st.white = st.black; st.black = id; } }
      else if (act === "start") return startFromSetup();
      return renderSetup();
    }
    if (!s) return;
    if (act === "exit") { if (s.winner == null && s.mode === "play" && s.history.length) { persist(s); B().toast?.("Game saved. Continue it from the Games page."); } return closeLayer(); }
    if (act === "mute") { store = load(); store.muted = !store.muted; save(store); return renderArena(); }
    if (act === "flip") { s.flipped = !s.flipped; return renderArena(); }
    if (act === "goto") { const ply = Number(el.dataset.ply); s.view = ply >= s.history.length ? null : ply; s.selected = null; return renderArena(); }
    if (act === "live") { s.view = null; return renderArena(); }
    if (act === "promote") { const p = s.pendingPromo; s.pendingPromo = null; applyMove(s, p.from, p.to, el.dataset.piece); renderArena(); return schedule(); }
    if (act === "promote-cancel") { s.pendingPromo = null; s.selected = null; return renderArena(); }
    if (act === "hint" && isMini(s)) { if (isHumanTurn(s)) miniHint(s); return renderArena(); }
    if (act === "undo" && isMini(s)) { clearTimeout(ui.timer); ui.timer = null; s.thinking = false; miniUndo(s); miniComment(s, 1 - s.humanSide, "undo"); persist(s); renderArena(); return schedule(); }
    if (act === "next-game" && s.series && !s.series.done) return startMatch({ game: s.game, mode: s.mode, white: s.players[1], black: s.players[0], humanSide: s.mode === "play" ? 1 - s.humanSide : null, difficulty: s.difficulty, options: s.options, series: { bestOf: s.series.bestOf, wins: { ...s.series.wins }, game: s.series.game + 1 } });
    if (act === "restart-confirm") { ui.confirm = { kind: "restart", title: "Start over?", text: "This game is cleared and a new one starts with the same players.", yes: "Restart" }; return renderArena(); }
    if (act === "hint") {
      if (!isHumanTurn(s)) return;
      let move = null; try { move = chooseFor(s); } catch (_) { move = null; }
      if (!move) return;
      s.hint = move; s.selected = move.from; s.hints += 1;
      comment(s, 1 - s.humanSide, "hint", { piece: PIECE_NAME[s.board[move.from].toLowerCase()], from: sqName(move.from), to: sqName(move.to), san: sanFor(s, move.from, move.to, "Q") });
      return renderArena();
    }
    if (act === "undo") {
      clearTimeout(ui.timer); ui.timer = null; s.thinking = false;
      let popped = false;
      while (s.history.length) { const entry = s.history.pop(); restore(s, entry.before); if (s.turn === s.humanSide) { popped = true; break; } }
      if (!popped && s.turn !== s.humanSide) { /* only the agent's opening move remained */ }
      s.positions = {}; rebuildPositions(s); s.winner = null; s.reason = null; s.view = null; s.selected = null; s.hint = null;
      comment(s, 1 - s.humanSide, "undo"); persist(s); renderArena(); return schedule();
    }
    if (act === "draw") {
      const agentIdx = 1 - s.humanSide;
      if (s.history.length - s.drawOfferPly < 10) { comment(s, agentIdx, "drawNo"); return renderArena(); }
      s.drawOfferPly = s.history.length;
      const ev = evalWhite(s.board) * (agentIdx === 0 ? 1 : -1);
      if (s.history.length >= 20 && ev < 120) { s.winner = "draw"; s.reason = "agreement"; comment(s, agentIdx, "drawYes"); finish(s); }
      else comment(s, agentIdx, "drawNo");
      return renderArena();
    }
    if (act === "resign") { ui.confirm = { kind: "resign", title: "Resign this game?", text: `${s.players[1 - s.humanSide].name} will be recorded as the winner.`, yes: "Resign", danger: true }; return renderArena(); }
    if (act === "confirm-no") { ui.confirm = null; renderArena(); return schedule(); }
    if (act === "confirm-yes") {
      const c = ui.confirm; ui.confirm = null;
      if (c?.kind === "resign") { clearTimeout(ui.timer); s.locked = false; s.revealed = []; s.winner = 1 - s.humanSide; s.reason = "resignation"; finish(s); }
      if (c?.kind === "restart") return startMatch({ game: s.game, mode: s.mode, white: s.players[0], black: s.players[1], humanSide: s.humanSide, difficulty: s.difficulty, options: s.options, series: s.series ? { ...s.series, counted: false, done: false } : null });
      return renderArena();
    }
    if (act === "pause") { s.paused = !s.paused; renderArena(); return schedule(); }
    if (act === "step") { if (s.paused && s.winner == null && s.players[s.turn].kind === "agent") { clearTimeout(ui.timer); agentMove(s); } return; }
    if (act === "speed") { s.speed = Number(el.dataset.speed); renderArena(); return schedule(); }
    if (act === "swap" || act === "restart" || act === "rematch" || act === "switch") {
      const swap = act === "swap" || act === "switch";
      const white = swap ? s.players[1] : s.players[0]; const black = swap ? s.players[0] : s.players[1];
      const humanSide = s.mode === "play" ? (swap ? 1 - s.humanSide : s.humanSide) : null;
      return startMatch({ game: s.game, mode: s.mode, white, black, humanSide, difficulty: s.difficulty, options: s.options, series: s.series ? { bestOf: s.series.bestOf, wins: {}, game: 1 } : null });
    }
    if (act === "stop") { stopTimers(); return closeLayer(); }
    if (act === "review") { ui.showResult = false; s.view = s.history.length ? s.history.length - 1 : null; return renderArena(); }
  }
  function restore(s, snap) { s.board = [...snap.board]; s.rights = { ...snap.rights }; s.turn = snap.turn; s.clocks = [...snap.clocks]; s.last = snap.last; s.ep = snap.ep ?? null; s.halfmove = snap.halfmove || 0; }
  function rebuildPositions(s) { s.positions = {}; s.history.forEach((h) => { const k = keyOf(h.before); s.positions[k] = (s.positions[k] || 0) + 1; }); s.positions[posKey(s)] = (s.positions[posKey(s)] || 0) + 1; }
  function onLayerInput(event) { const st = ui.setup; if (st && event.target.dataset.input === "query") { st.query = event.target.value; st.focusQuery = true; renderSetup(); } }
  function onLayerChange(event) { const st = ui.setup; const opt = event.target.dataset.opt; if (st && opt) { st[opt] = event.target.checked; renderSetup(); } }
  document.addEventListener("keydown", (event) => {
    if (!layer || layer.hidden) return;
    if (event.key === "Escape") { if (ui.confirm) { ui.confirm = null; renderArena(); schedule(); } else if (ui.setup && !ui.session) closeLayer(); else if (ui.session?.pendingPromo) { ui.session.pendingPromo = null; renderArena(); } return; }
    const s = ui.session; if (!s || ui.confirm || ui.showResult || event.target.closest?.("input,textarea")) return;
    if (event.key === "ArrowLeft") { const v = s.view == null ? s.history.length : s.view; s.view = Math.max(0, v - 1); renderArena(); event.preventDefault(); }
    if (event.key === "ArrowRight") { const v = s.view == null ? s.history.length : s.view; s.view = v + 1 >= s.history.length ? null : v + 1; renderArena(); event.preventDefault(); }
  });

  /* ---------- drag to move (chess and checkers) ---------- */
  let drag = null; let suppressClickUntil = 0;
  function dragSource(event) {
    const s = ui.session; if (!s || ui.confirm || ui.showResult || event.button !== 0) return null;
    if (!isHumanTurn(s) || s.pendingPromo || s.locked) return null;
    const chess = !isMini(s); if (!chess && s.game !== "checkers") return null;
    const cellEl = event.target.closest(chess ? "[data-sq]" : "[data-cell]"); if (!cellEl) return null;
    const index = Number(chess ? cellEl.dataset.sq : cellEl.dataset.cell);
    if (chess) return sideOf(s.board[index]) === s.turn ? { index, chess } : null;
    return miniMoves(s).some((m) => m.from === index) ? { index, chess } : null;
  }
  function onPointerDown(event) {
    const src = dragSource(event); if (!src) return;
    drag = { ...src, x: event.clientX, y: event.clientY, active: false, ghost: null };
  }
  function onPointerMove(event) {
    if (!drag) return;
    if (!drag.active) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
      const s = ui.session; if (!s) { drag = null; return; }
      const attr = drag.chess ? "data-sq" : "data-cell";
      if (s.selected !== drag.index) { if (drag.chess) onSquare(drag.index); else onMiniCell(drag.index); }
      const cellEl = layer.querySelector(`[${attr}="${drag.index}"]`); const pieceEl = cellEl?.querySelector(".gx-pc,.gx-ck");
      if (!cellEl || !pieceEl) { drag = null; return; }
      const size = cellEl.offsetWidth; const ghost = pieceEl.cloneNode(true);
      ghost.classList.add("gx-ghost"); ghost.style.width = ghost.style.height = `${Math.round(size * (drag.chess ? 0.95 : 0.8))}px`; ghost.style.setProperty("--sq", `${size}px`);
      document.body.appendChild(ghost); pieceEl.classList.add("gx-lifted");
      drag.active = true; drag.ghost = ghost; drag.size = size; document.documentElement.classList.add("gx-dragging");
    }
    drag.ghost.style.transform = `translate(${event.clientX - drag.ghost.offsetWidth / 2}px,${event.clientY - drag.ghost.offsetHeight / 2}px)`;
    const over = document.elementFromPoint(event.clientX, event.clientY)?.closest(drag.chess ? "[data-sq]" : "[data-cell]");
    layer.querySelectorAll(".gx-over").forEach((el) => { if (el !== over) el.classList.remove("gx-over"); }); over?.classList.add("gx-over");
    event.preventDefault();
  }
  function endDrag(event, cancel = false) {
    if (!drag) return; const d = drag; drag = null;
    if (!d.active) return;
    d.ghost.remove(); document.documentElement.classList.remove("gx-dragging"); suppressClickUntil = Date.now() + 80;
    layer.querySelectorAll(".gx-lifted,.gx-over").forEach((el) => el.classList.remove("gx-lifted", "gx-over"));
    if (cancel) return;
    const over = document.elementFromPoint(event.clientX, event.clientY)?.closest(d.chess ? "[data-sq]" : "[data-cell]");
    const target = over ? Number(d.chess ? over.dataset.sq : over.dataset.cell) : null; const s = ui.session;
    if (target == null || target === d.index || !s) return;
    s.dropped = true; if (d.chess) onSquare(target); else onMiniCell(target); s.dropped = false;
  }
  document.addEventListener("pointermove", onPointerMove, { passive: false });
  document.addEventListener("pointerup", (e) => endDrag(e));
  document.addEventListener("pointercancel", (e) => endDrag(e, true));

  /* ---------- mount ---------- */
  function mount() {
    const page = document.getElementById("gamesPage"); const target = document.getElementById("gxRoot");
    if (!page || !target || !B()) return false;
    if (!target.dataset.gxBound) { target.addEventListener("click", onHubClick); target.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-act=game]")) { e.preventDefault(); onHubClick(e); } }); target.dataset.gxBound = "1"; }
    const refresh = () => { if (!page.classList.contains("hidden")) renderHub(); };
    new MutationObserver(refresh).observe(page, { attributes: true, attributeFilter: ["class"] });
    refresh();
    return true;
  }
  window.RuxtGames = Object.assign(window.RuxtGames || {}, { renderHub, openSetup, resumeSaved });
  Object.defineProperty(window.RuxtGames, "session", { get: () => ui.session, configurable: true });
  if (!mount()) document.addEventListener("ruxt:games-bridge-ready", () => setTimeout(mount, 0), { once: true });
})();
