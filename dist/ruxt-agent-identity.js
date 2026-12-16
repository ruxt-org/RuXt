/*
 * RuXt agent identity — shows the name, title and photo the user chose for an agent
 * inside the agent's own page.
 *
 * RuXt serves this script into an agent page only when the user changed the package's
 * identity while adding it (Add agent → Choose their identity). The server already
 * rewrites manifest.json, avatar files and the package's full name in served files; this
 * script covers text the page builds at runtime: the full name, the first name used on
 * its own ("Ask Maya"), the package title, and <img> portraits.
 */
(function () {
  if (window.__ruxtAgentIdentity) return;
  window.__ruxtAgentIdentity = true;
  const match = /^\/agents\/([^/]+)\//.exec(window.location.pathname);
  if (!match) return;
  const slug = decodeURIComponent(match[1]);

  const escapeRe = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "SELECT", "CODE", "PRE", "NOSCRIPT", "TEMPLATE"]);
  const ATTRS = ["title", "alt", "placeholder", "aria-label"];

  function buildReplacements(identity) {
    const pairs = [];
    const from = String(identity.packageName || "").trim();
    const to = String(identity.name || "").trim();
    if (identity.nameChanged && from.length >= 3 && to) {
      pairs.push([new RegExp(escapeRe(from), "g"), to]);
      const fromFirst = from.split(/\s+/)[0];
      const toFirst = to.split(/\s+/)[0];
      // First names alone ("Ask Maya") only when the package name has a first and last name.
      if (from.split(/\s+/).length > 1 && fromFirst.length >= 3 && fromFirst !== toFirst && /^[\p{L}][\p{L}'’-]*$/u.test(fromFirst)) {
        pairs.push([new RegExp(`(?<![\\p{L}\\p{N}_-])${escapeRe(fromFirst)}(?![\\p{L}\\p{N}_-])`, "gu"), toFirst]);
      }
    }
    const fromRole = String(identity.packageRole || "").trim();
    if (identity.roleChanged && fromRole.length >= 4 && identity.role) pairs.push([new RegExp(escapeRe(fromRole), "g"), identity.role]);
    return pairs;
  }

  function apply(identity, pairs, rootNode) {
    if (pairs.length) {
      const walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          for (let el = node.parentElement; el; el = el.parentElement) {
            if (SKIP.has(el.tagName) || el.isContentEditable || el.hasAttribute("data-ruxt-identity-off")) return NodeFilter.FILTER_REJECT;
          }
          return node.nodeValue && node.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
        }
      });
      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      nodes.forEach((node) => {
        let value = node.nodeValue;
        pairs.forEach(([re, to]) => { value = value.replace(re, to); });
        if (value !== node.nodeValue) node.nodeValue = value;
      });
      const elements = rootNode.querySelectorAll ? rootNode.querySelectorAll(ATTRS.map((a) => `[${a}]`).join(",")) : [];
      elements.forEach((el) => ATTRS.forEach((attr) => {
        const before = el.getAttribute(attr);
        if (!before) return;
        let after = before;
        pairs.forEach(([re, to]) => { after = after.replace(re, to); });
        if (after !== before) el.setAttribute(attr, after);
      }));
      if (rootNode === document.body) {
        let title = document.title;
        pairs.forEach(([re, to]) => { title = title.replace(re, to); });
        if (title !== document.title) document.title = title;
      }
    }
    if (identity.image) {
      const imgs = rootNode.querySelectorAll ? rootNode.querySelectorAll("img") : [];
      imgs.forEach((img) => {
        const src = img.getAttribute("src") || "";
        if (!src || src === identity.image) return;
        if (/avatar|portrait/i.test(src) || (identity.packageAvatar && src.endsWith(identity.packageAvatar.replace(/^\.\//, "")))) img.setAttribute("src", identity.image);
      });
    }
  }

  fetch(`/api/agent-identity?slug=${encodeURIComponent(slug)}`, { cache: "no-store" })
    .then((response) => (response.ok ? response.json() : null))
    .then((identity) => {
      if (!identity || !identity.customized) return;
      window.RUXT_AGENT_IDENTITY = Object.freeze({ name: identity.name, role: identity.role, image: identity.image, packageName: identity.packageName });
      const pairs = buildReplacements(identity);
      const run = () => apply(identity, pairs, document.body || document.documentElement);
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run, { once: true });
      else run();
      // Agent pages draw chats and cards later; keep new content in step.
      let queued = false;
      const observer = new MutationObserver(() => {
        if (queued) return;
        queued = true;
        setTimeout(() => { queued = false; observer.disconnect(); run(); observe(); }, 120);
      });
      const observe = () => observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["src", ...ATTRS] });
      observe();
      window.dispatchEvent(new CustomEvent("ruxt:identity", { detail: window.RUXT_AGENT_IDENTITY }));
    })
    .catch(() => {});
})();
