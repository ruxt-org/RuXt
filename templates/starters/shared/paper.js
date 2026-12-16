/* Printed paper: lettering and small patterns. Included by the starter templates; see lib/starter-cards.js. */
  const font = (px, style = "") => `${style} ${px}px "Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",Georgia,serif`;
  function wrap(x, text, width) {
    const lines = []; let line = "";
    for (const word of text.split(" ")) { const next = line ? `${line} ${word}` : word; if (line && x.measureText(next).width > width) { lines.push(line); line = word; } else line = next; }
    if (line) lines.push(line);
    return lines;
  }
  const dots = (x, w, h, gap, r) => { for (let j = -1, odd = 0; j * gap < h + gap; j += 1, odd ^= 1) for (let i = -1; i * gap < w + gap; i += 1) { x.beginPath(); x.arc(i * gap + odd * gap / 2, j * gap, r, 0, TAU); x.fill(); } };
  const heart2d = (x, cx, cy, s) => { x.beginPath(); heartOutline(s).forEach(([a, b], k) => x[k ? "lineTo" : "moveTo"](cx + a, cy - b)); x.fill(); };
  const ink = { lines: [], show: 1 };
  function writePage(x, w, h) {  // greeting and message, line by line as ink.lines fade in
    if (ink.show <= 0) return;
    const wide = w * .76, left = w * .12; let px = 84, all, height;
    do { px -= 2; x.font = font(px * 1.3); const first = wrap(x, words.greeting, wide); x.font = font(px); all = [first, ...data.message.map((m) => wrap(x, m, wide))]; height = first.length * px * 1.5 + all.slice(1).reduce((s, l) => s + l.length * px * 1.3 + px * .62, 0) + px * .5; } while (px > 34 && height > h * .70);
    let y = h * .52 - height / 2 + px;
    x.textBaseline = "alphabetic";
    all.forEach((lines, k) => {
      const on = clamp(ink.lines[k] || 0); x.globalAlpha = on * ink.show; x.fillStyle = k ? look.ink : look.env; x.font = font(k ? px : px * 1.3);
      for (const l of lines) { x.fillText(l, left, y + (1 - on) * 14); y += px * (k ? 1.3 : 1.5); }
      y += px * (k ? .62 : .3);
    });
  }
