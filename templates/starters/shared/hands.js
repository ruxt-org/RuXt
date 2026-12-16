/* Turning, tapping, start-up and the link to RuXt's preview. Included by the starter templates; see lib/starter-cards.js. */
  // ---------- turning and tapping ----------
  const onScene = (e) => e.target === canvas || e.target.classList?.contains("wick");
  addEventListener("pointerdown", (e) => { if (onScene(e) && e.isPrimary) { turn.down = { x: e.clientX, y: e.clientY, yaw: turn.yaw, pitch: turn.pitch, t: e.timeStamp, lx: e.clientX }; turn.moved = false; } });
  addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse") { turn.px = e.clientX / innerWidth * 2 - 1; turn.py = e.clientY / innerHeight * 2 - 1; }
    const d = turn.down; if (!d || !e.isPrimary) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!turn.moved && hypot(dx, dy) > 8) { turn.moved = true; canvas.classList.add("turning"); }
    if (!turn.moved) return;
    const free = SCENE.turns.includes(scene);
    if (free) { turn.home = null; turn.yaw = d.yaw + dx * .009; turn.v = clamp((e.clientX - d.lx) / max(1, e.timeStamp - d.t) * 9, -7, 7); d.lx = e.clientX; d.t = e.timeStamp; } else { turn.yaw = clamp(d.yaw + dx * .004, -.6, .6); turn.pitch = clamp(d.pitch + dy * .003, -.35, .35); }
  });
  const lift = () => { turn.down = null; canvas.classList.remove("turning"); };
  addEventListener("pointerup", lift); addEventListener("pointercancel", lift);
  addEventListener("click", (e) => { if (turn.moved && onScene(e)) { e.stopPropagation(); e.preventDefault(); } turn.moved = false; }, true);
  canvas.addEventListener("click", (e) => { if (!$("wicks").hidden) SCENE.tap(nearest(e)); else main?.(); });
  addEventListener("keydown", (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d && SCENE.turns.includes(scene)) { turn.home = null; turn.v = clamp(turn.v + d * 1.6, -5, 5); e.preventDefault(); } });

  // ---------- start ----------
  const names = Object.keys(LOOKS);
  if (raw.preview === true) {
    for (const name of names) {
      const b = button("", () => setLook(name), ""), dot = make("i");
      b.dataset.look = name; b.setAttribute("aria-label", name[0].toUpperCase() + name.slice(1)); dot.style.background = LOOKS[name].dot; b.append(dot); $("looks").append(b);
    }
    $("looks").hidden = false;
  }
  s = fresh(); setLook(names.includes(raw.look) ? raw.look : names[0]);
  reset(true);
  requestAnimationFrame(tick);
  if (framed) {
    addEventListener("message", (e) => {
      const m = e.source === window.parent && e.data?.ruxtCard;
      if (!m) return;
      if (names.includes(m.look)) setLook(m.look);
      if (m.texts) { raw = { ...m.texts, preview: false }; readCard(); for (const k of ["name", "title"]) P[k].draw(); reset(true); }
      if (m.open && scene === "env" && main) openEnvelope();
      // Read the pixels right after drawing: WebGL clears them once the frame is shown.
      if (m.picture) { draw(0); window.parent.postMessage({ ruxtCard: "picture", url: canvas.toDataURL("image/png") }, "*"); }
    });
    window.parent.postMessage({ ruxtCard: "ready" }, "*");
  }
  function nearest(e) {  // turned candles overlap on screen, so a tap takes the closest lit flame
    let best = -1, reach = 80;
    flames.forEach((l, k) => { const p = toScreen(l.p), q = toScreen(l.foot), d = hypot(e.clientX - p[0], e.clientY - clamp(e.clientY, p[1], q[1])); if (!wicks[k].disabled && d < reach) { reach = d; best = k; } });
    return best;
  }
