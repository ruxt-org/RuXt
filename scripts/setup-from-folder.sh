#!/usr/bin/env bash
# Manual install: run this from inside the unzipped ruxt-workspace folder.
#   bash scripts/setup-from-folder.sh
set -euo pipefail

say() { printf '%s\n' "$*"; }
have() { command -v "$1" >/dev/null 2>&1; }

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${RUXT_WORKSPACE_PORT:-12345}"
INSTALL_HOME="${RUXT_HOME:-$HOME/RuXt}"
VENV="${RUXT_VENV:-$INSTALL_HOME/.venv}"
LOG="${TMPDIR:-/tmp}/ruxt-workspace-server.log"
PID_FILE="${TMPDIR:-/tmp}/ruxt-workspace-server.pid"

cd "$ROOT"
if [[ -f "$ROOT/server.js" && ! -f "$ROOT/server.py" ]]; then
  DASHBOARD=1
elif [[ ! -f "$ROOT/server.py" ]]; then
  say "Open Terminal inside the unzipped ruxt-workspace folder, then run:"
  say "  bash scripts/setup-from-folder.sh"
  exit 1
else
  DASHBOARD=0
fi

say "RuXt setup from folder → $ROOT"

if ! have python3; then
  say "Python 3.10+ is required. Install it, then re-run this script."
  exit 1
fi

ver="$(python3 -c 'import sys; print("%d.%d"%sys.version_info[:2])' 2>/dev/null || true)"
major="${ver%%.*}"
minor="${ver#*.}"
if [[ -z "$ver" || "$major" -lt 3 || ( "$major" -eq 3 && "$minor" -lt 10 ) ]]; then
  say "Python $ver is too old (need 3.10+)."
  exit 1
fi
say "Python $ver found."

mkdir -p "$INSTALL_HOME"
if [[ ! -x "$VENV/bin/python" ]]; then
  say "Creating Python environment in $VENV …"
  if ! python3 -m venv "$VENV"; then
    say "Could not create a Python environment. On Debian or Ubuntu, install python3-venv and re-run."
    exit 1
  fi
fi
"$VENV/bin/python" -m pip install -q --upgrade pip
if [[ -x "$INSTALL_HOME/.node/bin/node" ]]; then
  export PATH="$INSTALL_HOME/.node/bin:$PATH"
fi
if [[ "$DASHBOARD" == "1" ]]; then
  if ! have node; then
    say "Node.js 20 or newer is required. Install it from https://nodejs.org/ then re-run this script."
    exit 1
  fi
  node_major="$(node -p 'Number(process.versions.node.split(".")[0])' 2>/dev/null || echo 0)"
  if [[ "$node_major" -lt 20 ]]; then
    say "Node $(node -v) is too old (need 20 or newer)."
    exit 1
  fi
  say "Node $(node -v) found."
  say "Installing dashboard packages…"
  (cd "$ROOT" && npm install --omit=dev)
elif [[ -f "$ROOT/requirements.txt" ]]; then
  say "Installing RuXt packages…"
  "$VENV/bin/python" -m pip install -q -r "$ROOT/requirements.txt"
  say "Installing Playwright Chromium (for live browser tools)…"
  "$VENV/bin/python" -m playwright install chromium >/dev/null 2>&1 || {
    say "Playwright Chromium install skipped or failed — chat still works."
  }
fi

HELPER_PORT="${RUXT_HELPER_PORT:-54321}"

say "Installing RuXt helper (Start / Quit / Restart from the app)…"
if [[ -f "$ROOT/helper/install_autostart.py" ]]; then
  RUXT_HOME="$INSTALL_HOME" RUXT_WORKSPACE_ROOT="$ROOT" RUXT_WORKSPACE_PORT="$PORT" \
    RUXT_HELPER_PORT="$HELPER_PORT" \
    "$VENV/bin/python" "$ROOT/helper/install_autostart.py" install --workspace "$ROOT" \
    && say "Helper registered for login." \
    || say "Helper autostart skipped — you can still start RuXt from Terminal."
fi

if ! curl -fsS "http://127.0.0.1:${HELPER_PORT}/status" >/dev/null 2>&1; then
  if [[ -f "$ROOT/helper/ruxt_helper.py" ]]; then
    say "Starting RuXt helper on port ${HELPER_PORT}…"
    (
      export RUXT_HOME="$INSTALL_HOME"
      export RUXT_WORKSPACE_ROOT="$ROOT"
      export RUXT_WORKSPACE_PORT="$PORT"
      export RUXT_HELPER_PORT="$HELPER_PORT"
      nohup "$VENV/bin/python" -u "$ROOT/helper/ruxt_helper.py" \
        >"${TMPDIR:-/tmp}/ruxt-helper.log" 2>&1 &
    )
    for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
      curl -fsS "http://127.0.0.1:${HELPER_PORT}/status" >/dev/null 2>&1 && break
      sleep 0.25
    done
  fi
fi

if curl -fsS "http://127.0.0.1:${PORT}/api/version" >/dev/null 2>&1; then
  say "RuXt already listening on port ${PORT}."
else
  say "Starting RuXt on port ${PORT}…"
  if [[ "$DASHBOARD" == "1" ]] && curl -fsS "http://127.0.0.1:${HELPER_PORT}/status" >/dev/null 2>&1; then
    say "Asking the helper to start the dashboard…"
    curl -fsS -X POST "http://127.0.0.1:${HELPER_PORT}/start" >/dev/null 2>&1 || true
  else
    (
      export RUXT_WORKSPACE_ROOT="$ROOT"
      export RUXT_WORKSPACE_PORT="$PORT"
      export PORT
      export RUXT_PORT="$PORT"
      export RUXT_HELPER_PORT="$HELPER_PORT"
      if [[ "$DASHBOARD" == "1" ]]; then
        nohup node server.js >"$LOG" 2>&1 &
      else
        nohup "$VENV/bin/python" -u server.py >"$LOG" 2>&1 &
      fi
      echo $! >"$PID_FILE"
    )
  fi
  for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40; do
    if curl -fsS "http://127.0.0.1:${PORT}/api/version" >/dev/null 2>&1; then
      say "RuXt is running."
      break
    fi
    sleep 0.5
  done
  if ! curl -fsS "http://127.0.0.1:${PORT}/api/version" >/dev/null 2>&1; then
    say "Server did not become ready. Check log: $LOG"
    tail -n 40 "$LOG" 2>/dev/null || true
    say "Opening anyway — helper stub may show the offline page on :${PORT}."
  fi
fi

URL="http://127.0.0.1:${PORT}/"
say ""
say "Setup wizard: $URL"
say "Use Chrome or Edge. After onboarding, choose Install app to pin RuXt."
say "Settings → Workspace: Start, Restart, or Quit."

if [[ "$(uname -s)" == "Darwin" ]]; then
  if [[ -d "/Applications/Google Chrome.app" ]]; then
    open -a "Google Chrome" "$URL" >/dev/null 2>&1 || true
  elif [[ -d "/Applications/Microsoft Edge.app" ]]; then
    open -a "Microsoft Edge" "$URL" >/dev/null 2>&1 || true
  else
    open "$URL" >/dev/null 2>&1 || true
  fi
else
  for bin in google-chrome google-chrome-stable microsoft-edge xdg-open; do
    if have "$bin"; then
      "$bin" "$URL" >/dev/null 2>&1 &
      break
    fi
  done
fi
