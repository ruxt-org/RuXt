// AI Server Monitor map: your agents on the left, your AI servers on the right.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RuxtServerMap = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const LOCAL = /ollama|lm ?studio|lmstudio|local/i;
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
  const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

  // Same matching as the "Usage by Server" table: recorded providers first, else the agent's assigned server.
  function summarise(tools, history, agents, isLive, enabled = {}) {
    return tools.map((tool, index) => {
      const id = String(tool.id || "").toLowerCase();
      const matching = (history || []).filter((task) => {
        if (task.planningProvider || task.executionProvider) {
          return [task.planningProvider, task.executionProvider].some((p) => String(p || "").toLowerCase() === id);
        }
        const assigned = (agents || []).find((agent) => agent.id === task.agent)?.aiServer || "auto";
        return assigned === tool.id || (assigned === "auto" && index === 0);
      });
      return {
        id: tool.id,
        name: tool.name || tool.id,
        local: LOCAL.test(`${tool.id || ""} ${tool.name || ""}`),
        // A desktop app (e.g. the ChatGPT app) running tasks with its own built-in engine.
        appEngine: tool.appEngine === true,
        on: enabled[tool.id] !== false,
        tasks: matching.length,
        active: matching.filter(isLive).length
      };
    });
  }

  function ago(at, now) {
    const seconds = Math.max(0, Math.round((now - at) / 1000));
    if (seconds < 10) return "checked just now";
    if (seconds < 60) return "checked under a minute ago";
    return `checked ${plural(Math.round(seconds / 60), "minute")} ago`;
  }

  function headline({ checkedAt, servers, working, bridgeDown, now }) {
    if (!checkedAt) return { kind: "wait", title: "Checking your AI servers…", sub: "This can take a few seconds." };
    const ready = servers.filter((server) => server.on).length;
    if (!ready) {
      return { kind: "bad", title: "Your agents can’t work yet", sub: `${servers.length ? "Every connected server is turned off" : "No AI server is ready"} · ${ago(checkedAt, now)}` };
    }
    const parts = [`${plural(ready, "AI server")} ready`, working ? `${plural(working, "task")} running` : "nothing running", ago(checkedAt, now)];
    if (bridgeDown) return { kind: "warn", title: "Ready, but the bridge is reported down", sub: `${parts.join(" · ")} · see details below` };
    return { kind: "good", title: "Your agents can work", sub: parts.join(" · ") };
  }

  function svg({ servers, agentCount, working }) {
    const shown = servers.slice(0, 6);
    const rows = shown.length + 1;
    const height = Math.max(260, rows * 78 + 20);
    const top = (height - (rows * 78 - 16)) / 2;
    const middle = height / 2;
    const most = Math.max(1, ...shown.map((server) => server.tasks));
    const curve = (y) => `M196 ${middle} C 320 ${middle}, 320 ${y}, 432 ${y}`;
    let lines = "";
    let nodes = "";
    shown.forEach((server, index) => {
      const y = top + index * 78;
      const mid = y + 31;
      const width = Math.round(2 + (14 * server.tasks) / most);
      const state = !server.on ? "off" : server.active ? "busy" : "ready";
      lines += `<path class="smap-line is-${state}" d="${curve(mid)}" stroke-width="${server.on ? width : 2}"/>`;
      if (server.active && server.on) lines += `<path class="smap-flow" d="${curve(mid)}"/>`;
      const status = !server.on ? "turned off" : server.active ? `${server.active} running` : "ready";
      nodes += `<g class="smap-node is-${state}" role="button" tabindex="0" data-map-test="${escape(server.id)}" aria-label="${escape(server.name)}, ${status}, ${plural(server.tasks, "task")}. Check connection">`
        + `<rect x="432" y="${y}" width="236" height="62" rx="14"/><circle cx="452" cy="${y + 23}" r="5"/>`
        + `<text class="smap-name" x="466" y="${y + 28}">${escape(clip(server.name, 18))} · ${status}</text>`
        + `<text class="smap-meta" x="466" y="${y + 47}">${plural(server.tasks, "task")} · ${server.local ? "on this computer" : "cloud"}</text>`
        + (server.appEngine ? `<g class="smap-badge"><title>Runs through the desktop app's built-in engine</title><rect x="584" y="${y + 34}" width="76" height="18" rx="9"/><text x="622" y="${y + 47}">App engine</text></g>` : "")
        + `</g>`;
    });
    const addY = top + shown.length * 78;
    const hasLocal = servers.some((server) => server.local);
    lines += `<path class="smap-line is-none" d="${curve(addY + 31)}" stroke-width="1.5"/>`;
    nodes += `<g class="smap-node is-add" role="button" tabindex="0" data-map-add aria-label="Add an AI server">`
      + `<rect x="432" y="${addY}" width="236" height="62" rx="14"/>`
      + `<text class="smap-name" x="452" y="${addY + 28}">+ Add ${hasLocal ? "another" : "a local"} server</text>`
      + `<text class="smap-meta" x="452" y="${addY + 47}">${hasLocal ? "more choice for your agents" : "keeps work on this computer"}</text></g>`;
    const label = `${plural(agentCount, "agent")} and ${plural(servers.length, "AI server")}`;
    return `<svg viewBox="0 0 680 ${height}" role="group" aria-label="Map of ${label}">${lines}`
      + `<g class="smap-agents${working ? " is-busy" : ""}"><circle cx="126" cy="${middle}" r="70"/>`
      + `<text class="smap-count" x="126" y="${middle - 2}">${agentCount}</text>`
      + `<text class="smap-meta" x="126" y="${middle + 20}">${agentCount === 1 ? "agent" : "agents"}</text>`
      + `<text class="smap-meta" x="126" y="${middle + 38}">${working ? `${plural(working, "task")} running` : "all resting"}</text></g>${nodes}</svg>`;
  }

  // Servers RuXt knows about that are not connected yet.
  function connectList(others, connectedIds = []) {
    const list = [...(others || [])];
    for (const [id, name] of [["ollama", "Ollama"], ["lmstudio", "LM Studio"]]) {
      if (!connectedIds.includes(id) && !list.some((tool) => tool.id === id)) list.push({ id, name, detail: "Runs models on this computer" });
    }
    return list.map((tool) => `<button type="button" class="smap-chip" data-map-add title="${escape(tool.detail || "")}">`
      + `<b>${escape(tool.name || tool.id)}</b><small>${escape(tool.state === "idle" ? tool.label || "Not open" : "Not connected")}</small><span>Connect</span></button>`).join("");
  }

  // Redraws only what changed, so the moving lines and keyboard focus survive the 2 second refresh.
  function render(container, data, actions) {
    if (!container) return;
    const head = headline({ ...data, now: Date.now() });
    if (!container.firstElementChild) {
      container.innerHTML = `<div class="smap-head" aria-live="polite"><span class="smap-mark" aria-hidden="true"></span><div><h2></h2><p></p></div></div><div class="smap-canvas"></div><div class="smap-connect"><strong>Connect more</strong><div></div></div>`;
    }
    const mark = container.querySelector(".smap-head");
    mark.dataset.kind = head.kind;
    const set = (element, text) => { if (element.textContent !== text) element.textContent = text; };
    set(container.querySelector(".smap-mark"), head.kind === "good" ? "✓" : head.kind === "wait" ? "…" : "!");
    set(container.querySelector("h2"), head.title);
    set(container.querySelector(".smap-head p"), head.sub);
    const drawing = svg(data);
    const canvas = container.querySelector(".smap-canvas");
    if (container.ruxtDrawing !== drawing) { canvas.innerHTML = drawing; container.ruxtDrawing = drawing; }
    const chips = connectList(data.others, data.servers.map((server) => server.id));
    if (container.ruxtChips !== chips) { container.querySelector(".smap-connect > div").innerHTML = chips; container.ruxtChips = chips; }
    container.ruxtActions = actions || {};
    if (container.ruxtBound) return;
    container.ruxtBound = true;
    const act = (event) => {
      const test = event.target.closest("[data-map-test]");
      if (test) container.ruxtActions.test?.(test.getAttribute("data-map-test"));
      else if (event.target.closest("[data-map-add]")) container.ruxtActions.add?.();
      else return;
      event.preventDefault();
    };
    container.addEventListener("click", act);
    container.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") act(event); });
  }

  return { summarise, headline, svg, connectList, render };
});
