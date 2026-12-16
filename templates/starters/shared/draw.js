/* Camera, rendering and the frame loop. Included by the starter templates; see lib/starter-cards.js. */
  // ---------- draw ----------
  const FOV = Math.tan(.235), SUN = norm([-.52, .95, .62]);
  let quality = 1, W = 1, Hh = 1, VP = I(), eye = [0, 0, 9];
  function frameBox() {  // free space between the words and the buttons
    const side = innerHeight <= 520 && innerWidth >= 600, say = $("say").firstChild ? $("say").getBoundingClientRect().bottom + 14 : 78, act = $("acts").firstChild ? $("acts").getBoundingClientRect().top - 12 : innerHeight - 90;
    return side ? [10, 56, innerWidth * .5, innerHeight - 10] : [8, min(say, innerHeight * .5), innerWidth - 8, max(act, innerHeight * .6)];
  }
  function draw(dt) {
    const dpr = min(devicePixelRatio || 1, 2) * quality;
    W = innerWidth; Hh = innerHeight;
    const w = Math.round(W * dpr), h = Math.round(Hh * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const want = frameBox(); box = box && !calm.matches ? box.map((v, k) => v + (want[k] - v) * (1 - exp(-5 * dt))) : want;
    const bw = max(60, box[2] - box[0]), bh = max(60, box[3] - box[1]), dist = max(cam.h * Hh / bh, cam.w * Hh / bw) / (2 * FOV);
    const yaw = turn.hx * .07, pitch = cam.p + turn.hy * .04;
    eye = [cam.x + dist * sin(yaw) * cos(pitch), cam.y + dist * sin(pitch), cam.z + dist * cos(yaw) * cos(pitch)];
    const view = lookAt(eye, [cam.x, cam.y, cam.z]), near = max(.3, min(dist - 9, dist * .3)), far = dist + 45, f = 1 / FOV, cx = (box[0] + box[2]) / W - 1, cy = 1 - (box[1] + box[3]) / Hh;
    const proj = [f * Hh / W, 0, 0, 0, 0, f, 0, 0, -cx, -cy, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0];
    VP = mul(proj, view);
    const span = 8.2, sunView = lookAt([SUN[0] * 14, SUN[1] * 14 + 1.4, SUN[2] * 14 + .4], [0, 1.4, .4]), SVP = mul([1 / span, 0, 0, 0, 0, 1 / span, 0, 0, 0, 0, -2 / 24, 0, 0, 0, -28 / 24, 1], sunView);

    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowBuf); gl.viewport(0, 0, SIZE, SIZE); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(depth.p); gl.uniformMatrix4fv(depth.u.uSVP, false, SVP);
    for (const d of list) { gl.uniformMatrix4fv(depth.u.uM, false, d.at); gl.bindVertexArray(d.m.vao); gl.drawElements(gl.TRIANGLES, d.m.n, gl.UNSIGNED_INT, 0); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);

    const n = s.night, dark = 1 - (1 - n) ** 2.4, bg = [0, 1, 2].map((k) => mix(col.table[k] * 1.02, col.night[k], dark)), t = now / 1000;  // the room darkens before the things in it
    gl.depthMask(false);
    gl.useProgram(back.p); gl.uniform3fv(back.u.uBg, bg); gl.uniform2f(back.u.uRes, w, h); gl.bindVertexArray(emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    const u = solid.u, tri = (a, b) => a.map((v, k) => mix(v, b[k], n));
    gl.useProgram(solid.p);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shadowTex); gl.uniform1i(u.uSh, 1); gl.uniform1i(u.uTex, 0);
    gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniformMatrix4fv(u.uSVP, false, SVP); gl.uniform3fv(u.uCam, eye); gl.uniform3fv(u.uBg, bg); gl.uniform2f(u.uRes, w, h);
    gl.uniform3fv(u.uSunD, SUN); gl.uniform3fv(u.uSunC, tri([.84, .78, .70], [.040, .034, .050])); gl.uniform3fv(u.uSky, tri([.60, .59, .61], [.026, .020, .030]));
    gl.uniform3fv(u.uGnd, tri([0, 1, 2].map((k) => .10 + .30 * col.table[k]), [.012, .008, .01])); gl.uniform3fv(u.uPtC, [1, .68, .40]);
    const pts = new Float32Array(24);
    flames.forEach((q, k) => { const flick = calm.matches ? 1 : .9 + .1 * sin(t * 11 + k * 2.3) * sin(t * 7.3 + k); pts.set([q.p[0], q.p[1] + .04, q.p[2], q.lit * .72 * flick * mix(.12, 1, n)], k * 4); });
    gl.uniform4fv(u.uPt, pts); gl.uniform4f(u.uOcc, ...SCENE.shade());
    gl.uniform4fv(u.uBlob, SCENE.blob());
    const render = (d) => {
      const x = d.x;
      gl.uniformMatrix4fv(u.uM, false, d.at); gl.uniform3fv(u.uCol, col[x.c]); gl.uniform3fv(u.uCol2, col[x.c2]);
      gl.uniform1f(u.uRough, x.rough); gl.uniform1f(u.uCoat, x.coat); gl.uniform1f(u.uWrap, x.wrap); gl.uniform1f(u.uBump, x.bump); gl.uniform1f(u.uFreq, x.freq);
      gl.uniform1f(u.uStripe, x.stripe || 0); gl.uniform1f(u.uMetal, x.metal || 0); gl.uniform1f(u.uPores, x.pores || 0); gl.uniform1f(u.uNear, x.near || 1); gl.uniform1f(u.uFloor, x.floor || 0); gl.uniform1f(u.uGlow, d.glow || 0); gl.uniform1f(u.uTexOn, x.tex ? 1 : 0);
      if (x.tex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, x.tex); }
      gl.bindVertexArray(d.m.vao); gl.drawElements(gl.TRIANGLES, d.m.n, gl.UNSIGNED_INT, 0);
    };
    render({ m: M.floor, x: X.floor, at: I() });
    list.forEach(render);

    if (flames.length) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.useProgram(sprite.p); gl.bindVertexArray(emptyVao);
      const q = sprite.u; gl.uniformMatrix4fv(q.uV, false, view); gl.uniformMatrix4fv(q.uP, false, proj); gl.uniform1f(q.uTime, calm.matches ? 1 : t);
      const card = (kind, p, sx, sy, a, tint) => { gl.uniform1f(q.uKind, kind); gl.uniform3fv(q.uC, p); gl.uniform2f(q.uS, sx, sy); gl.uniform1f(q.uA, a); gl.uniform3fv(q.uTint, tint); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
      const lights = s.lit.reduce((a, b) => a + b, 0) / 6;
      gl.disable(gl.DEPTH_TEST);
      if (lights > .01 && n > .01) card(1, [0, 2.6, 0], 4.6, 3.6, .22 * lights * n, [1, .50, .18]);
      for (const l of flames) if (l.lit > .01) card(1, l.p, .55, .6, .30 * l.lit * mix(.4, 1, n), [1, .62, .26]);
      gl.enable(gl.DEPTH_TEST);
      flames.slice().sort((a, b) => hypot(...sub(b.p, eye)) - hypot(...sub(a.p, eye))).forEach((l, k) => {
        if (l.lit > .01) card(0, l.p, .19 * l.lit, .215 * l.lit, 1, [k / 6, 0, 0]);
        if (l.smoke > 0 && l.smoke < 1) for (let i = 0; i < 7; i += 1) { const v = l.smoke * 1.5 - i * .07; if (v > 0 && v < 1) card(2, [l.p[0] + .07 * sin(v * 7 + i * .4), l.p[1] - .1 + v * .95, l.p[2]], .05 + v * .13, .07 + v * .16, .5 * (1 - v) * smooth(0, .12, v), [i / 7, 0, 0]); }
      });
      gl.depthMask(true); gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
  }
  function toScreen(p) { const c = [0, 1, 3].map((r) => VP[r] * p[0] + VP[4 + r] * p[1] + VP[8 + r] * p[2] + VP[12 + r]); return [(c[0] / c[2] * .5 + .5) * W, (.5 - c[1] / c[2] * .5) * Hh]; }

  // ---------- loop ----------
  let last = 0, slow = 0, count = 0;
  function tick(time) {
    requestAnimationFrame(tick);
    const raw = last ? time - last : 16; last = time;
    const dt = min(raw, 50) / 1000; now += min(raw, 50);
    if (!document.hidden && raw < 250) { slow += raw; count += 1; if (count === 45) { if (slow / count > 26 && quality > .55) quality *= .82; slow = count = 0; } }
    for (const w of tweens) { if (now < w.t0) continue; if (w.from === null) w.from = w.o[w.key]; const t = clamp((now - w.t0) / w.ms); w.o[w.key] = t >= 1 ? w.to : w.from + (w.to - w.from) * w.f(t); w.done = t >= 1; w.each?.(); }
    tweens = tweens.filter((w) => !w.done);
    const due = timers.filter((w) => now >= w.t); timers = timers.filter((w) => now < w.t); due.forEach((w) => w.then());
    const free = SCENE.turns.includes(scene);
    if (!turn.down) {
      if (free) { turn.v *= exp(-2.2 * dt); turn.yaw += turn.v * dt; if (abs(turn.v) < .05 && turn.home !== null) turn.yaw += (turn.home - turn.yaw) * (1 - exp(-3 * dt)); } else { turn.yaw *= exp(-4 * dt); turn.v = 0; }
      turn.pitch *= exp(-4 * dt);
    }
    turn.hx += (turn.px - turn.hx) * (1 - exp(-3 * dt)); turn.hy += (turn.py - turn.hy) * (1 - exp(-3 * dt));
    if (bits.length) moveBits(dt);
    stage(); draw(dt);
    if (!$("wicks").hidden) flames.forEach((l, k) => {
      const a = toScreen(l.p), b = toScreen(l.foot), h = max(58, b[1] - a[1] + 44), w = max(40, min(64, h * .5));
      Object.assign(wicks[k].style, { width: `${w}px`, height: `${h}px`, transform: `translate(${(a[0] + b[0]) / 2 - w / 2}px, ${a[1] - 24}px)`, zIndex: String(10 + Math.round(l.p[2] * 4)) });
    });
  }

