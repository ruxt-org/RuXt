/* Words and buttons on top of the scene. Included by the starter templates; see lib/starter-cards.js. */
  // In the preview, never take the keyboard away from the form beside it.
  const focus = (el) => { if (!framed || document.hasFocus()) el?.focus({ preventScroll: true }); };
  const tell = (text) => { $("live").textContent = text; };
  const button = (text, act, cls = "go") => { const b = make("button", text, cls); b.type = "button"; b.onclick = act; return b; };
  const say = (title, ...rest) => $("say").replaceChildren(...(title ? [make("h2", title, title.length > 50 ? "long" : "")] : []), ...rest);
