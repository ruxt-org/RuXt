/* Envelope and wax seal shapes. Included by the starter templates; see lib/starter-cards.js. */
  const EW = 4.7, EH = 3.3;
  M.envBack = mesh(slab(boxOutline(EW, EH, .1), .04));
  M.liner = mesh(slab(boxOutline(EW - .22, EH - .2, .06), .012, .004));
  const notch = Array.from({ length: 13 }, (_, k) => { const t = k / 12 * 2 - 1; return [t * .42, -.12 + .34 * t * t]; });
  M.pocket = mesh(slab([[-EW / 2, EH / 2 - .13], ...boxOutline(EW, EH, .1).slice(14, 28), [EW / 2, EH / 2 - .13], ...notch.slice().reverse()], .03, .008, [0, -.9]));
  M.fold = mesh(slab([[-EW / 2 + .09, -EH / 2 + .05], [-EW / 2 + .1, -EH / 2 + .012], [EW / 2 - .1, -EH / 2 + .012], [EW / 2 - .09, -EH / 2 + .05], [.46, -.26], [.24, -.12], [0, -.07], [-.24, -.12], [-.46, -.26]], .022, .012));
  const flapLine = (g) => [[-EW / 2 + g * 1.4, -.1 - g * .3], [-EW / 2 + .03 + g * 1.2, -.03 - g * .5], [-EW / 2 + .1 + g, -g * .5], [EW / 2 - .1 - g, -g * .5], [EW / 2 - .03 - g * 1.2, -.03 - g * .5], [EW / 2 - g * 1.4, -.1 - g * .3], [.42, -1.62 + g], [.22, -1.76 + g], [0, -1.81 + g], [-.22, -1.76 + g], [-.42, -1.62 + g]];
  M.flap = mesh(slab(flapLine(0), .026, .012)); M.flapIn = mesh(slab(flapLine(.13), .01, .004));
  const sealLine = Array.from({ length: 64 }, (_, k) => { const a = PI / 2 - k / 64 * TAU, r = .37 + .022 * sin(a * 3 + 1) + .016 * sin(a * 7); return [r * cos(a), r * sin(a)]; }), crack = [[.03, .2], [-.05, .1], [.04, 0], [-.04, -.1], [.03, -.2]];
  const halves = (line, scale, depthOf, bevel) => { const n = line.length / 2, zig = crack.map(([x, y]) => [x, y * scale]); return [slab([...line.slice(0, n + 1), ...zig.slice().reverse()], depthOf, bevel), slab([...line.slice(n), line[0], ...zig], depthOf, bevel)]; };
  const wax = halves(sealLine, 1.4, .11, .055), stamp = halves(heartOutline(.19), .6, .05, .02);
  M.sealWhole = mesh(join(slab(sealLine, .11, .055), add(shape(), slab(heartOutline(.2), .05, .02), T(0, 0, .065))));
  M.seal = [0, 1].map((k) => mesh(join(wax[k], add(shape(), stamp[k], T(0, 0, .065)))));

