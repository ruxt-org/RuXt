/* Time, turning, looks and confetti. Included by the starter templates; see lib/starter-cards.js. */
  const turn = { yaw: 0, pitch: 0, v: 0, down: null, moved: false, hx: 0, hy: 0, px: 0, py: 0 };
  const ease = { out: (t) => 1 - (1 - t) ** 3, io: (t) => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2, spring: (t) => 1 - exp(-6.2 * t) * cos(t * 10.5) * (1 - t), line: (t) => t, in: (t) => t * t };
  function tween(o, key, to, ms, how = "io", delay = 0, each = null) {
    if (calm.matches) { ms = 1; delay = min(delay, 1); }
    tweens = tweens.filter((w) => !(w.o === o && w.key === key));
    tweens.push({ o, key, to, ms, f: ease[how], t0: now + delay, from: null, each });
  }
  const wait = (ms, then) => timers.push({ t: now + (calm.matches ? min(ms, 60) : ms), then });
  const shoot = (name, ms = 1100, delay = 0) => { const v = SHOTS[name]; ["x", "y", "z", "w", "h", "p"].forEach((k, i) => tween(cam, k, v[i], ms, "io", delay)); };

  function setLook(name) {
    look = LOOKS[name];
    document.documentElement.dataset.look = name;
    col = Object.fromEntries(Object.entries(look).map(([k, v]) => [k, lin(v)]));
    col.soot = [.02, .015, .015]; col.stem = lin("#5c7a2c"); col.floor = col.table;
    for (const k in P) P[k].draw();
    for (const b of $("looks").querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.look === name));
  }

  // ---------- confetti: 3D paper that lands on the table ----------
  const BITS = 220, bits = [], bitShape = shape();
  for (let k = 0; k < BITS; k += 1) { bitShape.p.push(...new Array(12).fill(-50)); bitShape.n.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0); const u = (k % 8 + .5) / 8; bitShape.t.push(u, .5, u, .5, u, .5, u, .5); const q = k * 4; bitShape.i.push(q, q + 1, q + 2, q, q + 2, q + 3); }
  const bitMesh = mesh(bitShape, true);
  function confetti() {
    bits.length = 0;
    if (calm.matches) return;
    for (let k = 0; k < BITS; k += 1) {
      const side = Math.random() < .5 ? 1 : -1, a = Math.random() * .9 + .25;
      bits.push({ p: [side * 3.2, .6, 1.4], v: [-side * (1 + Math.random() * 4.6) * cos(a) * 1.1, 5 + Math.random() * 5.2, (Math.random() - .62) * 4.6], r: [Math.random() * 6, Math.random() * 6], w: [(Math.random() - .5) * 13, (Math.random() - .5) * 9], s: .03 + Math.random() * .035, l: 1 + Math.random() * .9, down: false });
    }
  }
  function moveBits(dt) {
    const v = bitMesh.v;
    bits.forEach((b, k) => {
      if (!b.down) {
        const drag = exp(-1.5 * dt);
        b.v[0] *= drag; b.v[2] *= drag; b.v[1] = max(b.v[1] * exp(-.7 * dt) - 7 * dt, -1.5 - .5 * sin(k));
        b.p[0] += (b.v[0] + .5 * sin(now / 300 + k)) * dt; b.p[1] += b.v[1] * dt; b.p[2] += b.v[2] * dt; b.r[0] += b.w[0] * dt; b.r[1] += b.w[1] * dt;
        const top = SCENE.landing(hypot(b.p[0], b.p[2]));
        if (b.v[1] < 0 && (b.p[1] < max(top, .012) && (top > 0 || b.p[1] < .012))) { b.down = true; b.p[1] = max(.012, b.p[1] > top - .4 ? top : .012) + k * 2e-5; b.r[0] = (Math.random() - .5) * .3; }
      }
      const m = mul(T(...b.p), RY(b.r[1]), RX(b.r[0])), n = norm(sub(at(m, [0, 1, 0]), b.p));
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, z], c) => { v.set([...at(m, [x * b.s, 0, z * b.s * b.l]), ...n], (k * 4 + c) * 8); });
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, bitMesh.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, v);
  }

