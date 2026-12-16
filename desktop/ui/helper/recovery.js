"use strict";

const $ = selector => document.querySelector(selector);
const macCommand = "\"$HOME/RuXt/.venv/bin/python\" -u \"$HOME/RuXt/workspace/helper/ruxt_helper.py\"";
const windowsCommand = "py -3 \"$env:USERPROFILE\\RuXt\\workspace\\helper\\ruxt_helper.py\"";
const mac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform + " " + navigator.userAgent);
let selectedOS = mac ? "mac" : "windows";
let lastRoot = "";
let checking = false;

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
    ? "Open the downloaded .bat file from the complete RuXt folder."
    : "Keep the downloaded .command file in the complete RuXt folder, then double-click it. macOS may ask you to confirm Terminal access.";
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
    const response = await fetch("./control/status", { cache: "no-store", signal: AbortSignal.timeout(3000) });
    if (!response.ok) throw Error();
    const state = await response.json();
    if (!state || typeof state.bridge !== "boolean") throw Error();
    try { if (state.root) localStorage.setItem("ruxt.lastRoot", state.root); } catch (_) {}
    $("#restart").disabled = false;
    $("#guide").classList.remove("primary");
    $("#badge").textContent = state.bridge ? "Helper online" : "Dashboard offline";
    $("#badge").dataset.state = state.bridge ? "online" : "offline";
    $("#checked").textContent = state.bridge
      ? "The helper is reachable. Opening the live Control Center…"
      : "The helper is reachable, but the dashboard bridge is still offline.";
    if (state.bridge) {
      window.location.replace("./index.html?reconnected=" + Date.now());
      return;
    }
    setFeedback("The helper responded, but the bridge is still offline. Try Restart local Ruxt.");
  } catch (_) {
    $("#badge").textContent = "Helper offline";
    $("#badge").dataset.state = "offline";
    $("#checked").textContent = "No local helper response yet.";
    $("#restart").disabled = true;
    $("#guide").classList.add("primary");
    setFeedback("Still offline. Run the start script, then check again.");
  } finally {
    checking = false;
    $("#retry").disabled = false;
  }
}

async function restartLocal() {
  if (checking) return;
  checking = true;
  $("#restart").disabled = true;
  $("#retry").disabled = true;
  $("#badge").textContent = "Restarting…";
  $("#badge").dataset.state = "checking";
  $("#checked").textContent = "Restarting the local Ruxt service…";
  setFeedback("Restarting Ruxt and checking the bridge…");
  try {
    const response = await fetch("./restart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw Error();
    await new Promise(resolve => setTimeout(resolve, 700));
    checking = false;
    await checkConnection();
    if ($("#badge").dataset.state !== "online") {
      setFeedback("Ruxt did not reconnect yet. Use Guide to reconnect for the manual Windows or Mac steps.");
    }
  } catch (_) {
    $("#badge").textContent = "Helper offline";
    $("#badge").dataset.state = "offline";
    $("#checked").textContent = "The local helper is not running, so the browser cannot start it automatically.";
    $("#restart").disabled = true;
    $("#guide").classList.add("primary");
    setFeedback("Use Guide to reconnect to start Ruxt from its folder.");
  } finally {
    checking = false;
    $("#retry").disabled = false;
  }
}

$("#mac").addEventListener("click", () => { selectedOS = "mac"; render(); });
$("#windows").addEventListener("click", () => { selectedOS = "windows"; render(); });
$("#copy").addEventListener("click", () => copy(command(), "Command copied to the clipboard."));
$("#copyPath").addEventListener("click", () => copy(lastRoot, "RuXt folder path copied to the clipboard."));
$("#restart").addEventListener("click", restartLocal);
$("#retry").addEventListener("click", checkConnection);
render();
checkConnection();
setInterval(checkConnection, 5000);
