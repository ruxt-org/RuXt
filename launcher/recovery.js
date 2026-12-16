"use strict";

const $ = selector => document.querySelector(selector);
const macCommand = "node ./scripts/start-local.cjs";
const windowsCommand = "node .\\scripts\\start-local.cjs";
const mac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform + " " + navigator.userAgent);
let selectedOS = mac ? "mac" : "windows";
let lastRoot = "";
let checking = false;
// Opened from disk there is no cache and no same-origin helper, so ask the helper by address.
const fromFile = location.protocol === "file:";
const helperUrl = "http://127.0.0.1:17432/";

try { lastRoot = localStorage.getItem("ruxt.lastRoot") || ""; } catch (_) {}

function command() { return selectedOS === "windows" ? windowsCommand : macCommand; }
function setFeedback(message) { $("#feedback").textContent = message; }
function render() {
  $("#command").textContent = command();
  $("#mac").setAttribute("aria-pressed", String(selectedOS === "mac"));
  $("#windows").setAttribute("aria-pressed", String(selectedOS === "windows"));
  const download = $("#download");
  const isWindows = selectedOS === "windows";
  download.href = isWindows ? "./Start%20RuXt.bat" : "./Start%20RuXt.command";
  download.download = isWindows ? "Start RuXt.bat" : "Start RuXt.command";
  download.textContent = isWindows ? "Download Start RuXt.bat" : "Download Start RuXt.command";
  $("#scriptHelp").textContent = isWindows
    ? "Windows often blocks downloaded .bat files. The command above does not need one: open the RuXt folder, type powershell in the address bar, press Enter and paste it."
    : "macOS often blocks downloaded .command files. The command above does not need one: open Terminal in the RuXt folder and paste it.";
  const repair = $("#repairDownload");
  if (repair) {
    repair.href = isWindows ? "./recovery/Repair%20RuXt.bat" : "./recovery/Repair%20RuXt.command";
    repair.download = isWindows ? "Repair RuXt.bat" : "Repair RuXt.command";
    repair.textContent = isWindows ? "Download Repair RuXt.bat" : "Download Repair RuXt.command";
  }
  if (lastRoot) {
    $("#path").textContent = lastRoot;
    $("#pathBox").hidden = false;
    $("#copyPath").disabled = false;
    $("#pathMessage").textContent = "This is the last folder reported by the local helper. Confirm that it still exists before running the script.";
  }
}

async function copy(text, success) {
  try {
    await navigator.clipboard.writeText(text);
    setFeedback(success);
  } catch (_) {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    try { document.execCommand("copy"); setFeedback(success); }
    catch { setFeedback("Select the command and copy it manually."); }
    area.remove();
  }
}

async function checkConnection() {
  if (checking) return;
  checking = true;
  $("#retry").disabled = true;
  $("#badge").textContent = "Checking…";
  $("#badge").dataset.state = "checking";
  $("#checked").textContent = "Checking the local helper…";
  try {
    if (fromFile) {
      const found = await fetch(helperUrl + "status", { cache: "no-store", signal: AbortSignal.timeout(4000) });
      if (!found.ok) throw Error();
      $("#badge").textContent = "Helper online";
      $("#badge").dataset.state = "online";
      $("#checked").innerHTML = 'RuXt is running. <a class="control primary" href="' + helperUrl + '">Open Control Center</a>';
      setFeedback("The RuXt helper is running.");
      $(".recovery-hero h2").textContent = "RuXt is running";
      $(".recovery-hero p").textContent = "Continue in the live Control Center.";
      return;
    }
    const response = await fetch("./control/status", { cache: "no-store", signal: AbortSignal.timeout(3000) });
    if (!response.ok) throw Error();
    const state = await response.json();
    if (!state || typeof state.bridge !== "boolean") throw Error();
    try { if (state.root) localStorage.setItem("ruxt.lastRoot", state.root); } catch (_) {}
    $("#badge").textContent = state.bridge ? "Helper online" : "Dashboard offline";
    $("#badge").dataset.state = state.bridge ? "online" : "offline";
    $("#checked").textContent = state.bridge
      ? "The helper is reachable. Opening the live Control Center…"
      : "The helper is reachable, but the dashboard bridge is still offline.";
    if (state.bridge) {
      window.location.replace("./index.html?reconnected=" + Date.now());
      return;
    }
    setFeedback("The helper responded. Start the dashboard bridge from the live Control Center.");
  } catch (_) {
    $("#badge").textContent = "Helper offline";
    $("#badge").dataset.state = "offline";
    $("#checked").textContent = "No local helper response yet.";
    setFeedback("Still offline. Run the start script, then check again.");
  } finally {
    checking = false;
    $("#retry").disabled = false;
  }
}

$("#mac").addEventListener("click", () => { selectedOS = "mac"; render(); });
$("#windows").addEventListener("click", () => { selectedOS = "windows"; render(); });
$("#copy").addEventListener("click", () => copy(command(), "Command copied to the clipboard."));
$("#copyPath").addEventListener("click", () => copy(lastRoot, "RuXt folder path copied to the clipboard."));
$("#retry").addEventListener("click", checkConnection);
if (fromFile) {
  $(".recovery-hero p").textContent = "This recovery page was opened from a file. Start RuXt with the command below, or follow the guide.";
  setFeedback("Recovery guide loaded from your computer.");
}
// Say which recovery files are really available offline (a developer copy has no app ZIP).
async function checkKit() {
  const status = $("#kitStatus");
  if (!status) return;
  if (fromFile || !("caches" in window)) { status.textContent = "Open this page from the installed RuXt app to download the recovery files offline."; return; }
  const want = { zip: "./recovery/ruxt-app.zip", repair: "./recovery/Repair%20RuXt.command", guide: "./recovery/INSTALL-GUIDE.html" };
  const found = {};
  for (const [key, rel] of Object.entries(want)) found[key] = Boolean(await caches.match(new URL(rel, location.href).href));
  if (!found.zip) $("#zipDownload").hidden = true;
  status.textContent = found.repair && found.zip ? "Repair script, app files and guide are saved offline."
    : found.repair ? "Repair script and guide are saved offline. The app files ZIP isn't part of this copy."
    : "Recovery files aren't saved yet. Open the RuXt app once while RuXt is running.";
}

render();
checkKit();
checkConnection();
setInterval(checkConnection, 5000);
