/* What every card can put on stage: the envelope and the balloons. Included by the starter templates; see lib/starter-cards.js. */
  // ---------- what is on stage this frame ----------
  let list = [], flames = [];
  const put = (m, material, matrix, more) => list.push({ m, x: material, at: matrix, ...more });
  function putEnvelope(air) {
    if (s.env > 0) {
      const e = mul(T(s.ex * -11, s.ex * 1.2, s.ex * -1), air, RZ(s.ex * .7));
      put(M.envBack, X.envDeep, mul(e, T(0, 0, -.17))); put(M.liner, X._liner, mul(e, T(0, 0, -.142)));
      put(M.pocket, X.envDeep, mul(e, T(0, 0, .16))); put(M.fold, X._name, mul(e, T(0, 0, .187)));
      const f = mul(e, T(0, EH / 2 - .01, mix(.215, -.15, smooth(.2, .9, s.flap))), RX(-s.flap * 2.98));
      put(M.flap, X.flap, f); put(M.flapIn, X._liner, mul(f, T(0, 0, -.018)));
      const fall = s.seal;
      if (!fall) put(M.sealWhole, X.wax, mul(e, T(0, -.1, .29))); else [1, -1].forEach((side, k) => fall < 1 && put(M.seal[k], X.wax, mul(e, T(side * fall * .9, -.1 - fall * fall * 3.4, .29 + fall * 1.5), RZ(-side * fall * 2.4), RY(side * fall * 3.5))));
    }
  }

  M.balloon = mesh(join(surf((u, v) => { const a = u * TAU, y = -cos(v * PI), r = sin(v * PI) * (.40 + .055 * y); return [r * sin(a), y * .5, r * cos(a)]; }, 36, 26), lathe([[.0, -.49], [.045, -.55], [.02, -.555]], 0, TAU, 14)));
  M.string = mesh(tube(Array.from({ length: 20 }, (_, k) => [.06 * sin(k * .5), -.55 - k * .1, .03 * cos(k * .6)]), .006, 5));
  const BALLOONS = [[-3.25, 2.95, -1.6, "a"], [-3.1, 1.75, -.5, "b"], [3.5, 3.0, -1.7, "b"], [3.2, 1.9, -.7, "a"], [-4.9, 3.1, -2.4, "cream"], [5.0, 3.2, -2.6, "flap"], [5.9, 1.9, -2.2, "cream"], [-5.7, 1.7, -2.0, "flap"]].map(([x, y, z, c], k) => ({ x, y, z, k, m: mat(c, { rough: .14, coat: 1.5, wrap: .5 }) }));
  function putBalloons(t, bob) {
    const tall = innerWidth / innerHeight < .8, side = innerHeight <= 520 && innerWidth >= 600;
    if (s.balloons > 0) for (const b of BALLOONS) {
      if ((tall && (b.k > 5 || s.fly >= 1)) || (side && b.x > 4)) continue;  // keep balloons in view and off the words
      const bx = tall ? b.x * .5 : b.x, by = tall ? b.y + 1.15 + s.fly * 9 : b.y, bz = tall ? b.z - 1.6 : b.z;
      const up = ease.out(clamp(s.balloons * 1.5 - b.k * .06)), m = mul(T(bx + .12 * sin(t * .7 + b.k) * bob, mix(-3, by, up) + .1 * sin(t * .9 + b.k * 2) * bob, bz), RZ(.07 * sin(t * .8 + b.k) * bob), S(1.15));
      put(M.balloon, b.m, m); put(M.string, X.string, m);
    }
  }
