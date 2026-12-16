// Install page of the RuXt Control Center (served by the helper, so its manifest installs the
// Control Center app). RuXt setup opens it and finishes when the helper hears the app is installed.
(() => {
  const $ = (id) => document.getElementById(id);
  const MODES = ["standalone", "minimal-ui", "fullscreen", "window-controls-overlay"];
  const installedView = () => navigator.standalone === true || MODES.some((mode) => matchMedia(`(display-mode: ${mode})`).matches);
  const ua = navigator.userAgent;
  const isEdge = /Edg\//.test(ua);
  const isFirefox = /Firefox\//.test(ua);
  const isSafari = /Safari\//.test(ua) && !/Chrome|Chromium|Edg\//.test(ua);
  const canInstall = "onbeforeinstallprompt" in window;
  const address = `${location.origin}/install.html`;
  let prompt = null;
  let current = "checking";

  // Tell the helper, so RuXt setup (in the dashboard) can finish.
  const report = (how) => fetch("/control/installed", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ how }) }).catch(() => {});

  function show(view) {
    if (current === "done") return;
    current = view;
    for (const id of ["checking", "ready", "manual", "other", "done"]) $(id).hidden = id !== view;
  }

  // Opened as the installed app: go to the Control Center itself.
  async function enterApp() {
    show("done");
    await report("opened");
    location.replace("./");
  }

  async function installed() {
    await report("installed");
    if (installedView()) return enterApp();
    show("done");
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    prompt = event;
    if (!installedView()) show("ready");
  });
  window.addEventListener("appinstalled", installed);
  for (const mode of MODES) matchMedia(`(display-mode: ${mode})`).addEventListener("change", () => { if (installedView()) enterApp(); });

  $("install").addEventListener("click", async () => {
    if (!prompt) return show("manual");
    const event = prompt;
    prompt = null;
    $("install").disabled = true;
    try {
      await event.prompt();
      const choice = await event.userChoice;
      if (choice.outcome === "accepted") { $("ready-note").textContent = "Installing…"; return; }
      $("ready-note").textContent = "Not installed. RuXt needs it: try again, or install from the browser's menu.";
    } catch (_) {
      return show("manual");
    } finally {
      $("install").disabled = false;
    }
  });

  $("already").addEventListener("click", async () => {
    await report("already");
    $("manual-note").textContent = "Thanks. Go back to RuXt setup: it finishes by itself. Open the Control Center from your Dock, Launchpad or Start menu.";
  });

  function manualSteps() {
    $("manual-browser").textContent = isEdge ? "Edge" : "Chrome";
    $("manual-steps").innerHTML = isEdge
      ? `<li>Click <b>App available</b> <kbd>⊞</kbd> at the right of the address bar, then <b>Install</b>.</li><li>Or open the <kbd>⋯</kbd> menu › <b>Apps</b> › <b>Install this site as an app</b>.</li>`
      : `<li>Click the install icon <kbd>⊕</kbd> at the right of the address bar, then <b>Install</b>.</li><li>Or open the <kbd>⋮</kbd> menu › <b>Cast, save, and share</b> › <b>Install page as app…</b></li>`;
  }

  async function otherBrowser() {
    $("other-browser").textContent = isSafari ? "Safari" : isFirefox ? "Firefox" : "This browser";
    $("other-address").textContent = address;
    $("other-copy").addEventListener("click", async (event) => {
      try { await navigator.clipboard.writeText(address); event.currentTarget.textContent = "Copied"; } catch (_) {}
    });
    show("other");
    try {
      const list = (await (await fetch("/browsers", { cache: "no-store" })).json()).browsers || [];
      for (const item of list) {
        const button = Object.assign(document.createElement("button"), { type: "button", className: "primary", textContent: `Open in ${item.name}` });
        button.addEventListener("click", async () => {
          button.disabled = true;
          try {
            const res = await fetch("/open-in-browser", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ browser: item.id, target: "install" }) });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.ok) throw Error();
            $("other-note").textContent = `Opened in ${item.name}. Finish there; you can close this window.`;
          } catch (_) {
            $("other-note").textContent = "That didn't open. Copy the address instead.";
          }
          button.disabled = false;
        });
        $("other-buttons").append(button);
      }
    } catch (_) {}
  }

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
  if (installedView()) enterApp();
  else if (!canInstall) otherBrowser();
  else {
    manualSteps();
    // Chrome and Edge offer the install box within a moment of loading, unless the app is already
    // installed or the box was dismissed recently. Then the menu is the way.
    setTimeout(() => { if (!prompt && current === "checking") show("manual"); }, 2500);
  }
})();
