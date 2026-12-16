#!/usr/bin/env bash
# RuXt Workspace — one-command bootstrap (Mac / Linux).
# Usage (from website / guides):
#   curl -fsSL https://agent.ruxt.org/install.sh | bash
#   curl -fsSL http://127.0.0.1:8765/install.sh | bash
#
# Downloads the workspace zip, installs Python deps into ~/RuXt/.venv,
# starts the local host, opens the setup wizard in Chrome/Edge.
set -euo pipefail

PORT="${RUXT_WORKSPACE_PORT:-12345}"
HELPER_PORT="${RUXT_HELPER_PORT:-54321}"
INSTALL_HOME="${RUXT_HOME:-$HOME/RuXt}"
WS="$INSTALL_HOME/workspace"
VENV="$INSTALL_HOME/.venv"
LOG="${TMPDIR:-/tmp}/ruxt-workspace-server.log"

# Where install.sh was fetched from (guides LAN URL or agent.ruxt.org).
# Guides server / static deploy may inject a default after this marker.
# __RUXT_DOWNLOAD_BASE_DEFAULT__=
DOWNLOAD_BASE="${RUXT_DOWNLOAD_BASE:-}"
ZIP_NAME="ruxt-workspace.zip"

say() { printf '%s\n' "$*"; }
have() { command -v "$1" >/dev/null 2>&1; }

detect_download_base() {
  if [[ -n "$DOWNLOAD_BASE" ]]; then
    printf '%s' "${DOWNLOAD_BASE%/}"
    return
  fi
  # When piped from curl, try to recover the URL from the invoking curl if present.
  # Fallback: local guides marketplace (dev) then production.
  if [[ -n "${RUXT_INSTALL_ORIGIN:-}" ]]; then
    printf '%s' "${RUXT_INSTALL_ORIGIN%/}"
    return
  fi
  if curl -fsS -o /dev/null --connect-timeout 1 "http://127.0.0.1:8765/download/${ZIP_NAME}" 2>/dev/null; then
    printf '%s' "http://127.0.0.1:8765"
    return
  fi
  printf '%s' "https://agent.ruxt.org"
}

ensure_python() {
  local ver major minor
  if have python3; then
    ver="$(python3 -c 'import sys; print("%d.%d"%sys.version_info[:2])' 2>/dev/null || true)"
    major="${ver%%.*}"
    minor="${ver#*.}"
    if [[ -n "$ver" && "$major" -ge 3 && "$minor" -ge 10 ]]; then
      say "Python $ver found."
      return 0
    fi
    say "Python $ver is too old (need 3.10+)."
  else
    say "Python 3 not found."
  fi

  if [[ "$(uname -s)" == "Darwin" ]] && have brew; then
    say "Installing Python via Homebrew…"
    brew install python@3.12
    # brew may leave python3 as older — prefer 3.12 if present
    if have python3.12; then
      export PATH="$(brew --prefix python@3.12 2>/dev/null)/bin:${PATH}"
    fi
    have python3 || {
      say "Homebrew Python installed but python3 not on PATH. Open a new Terminal and re-run."
      exit 1
    }
    return 0
  fi

  if [[ "$(uname -s)" == "Linux" ]]; then
    if have apt-get; then
      say "Installing Python via apt (may ask for your password)…"
      sudo apt-get update -y
      sudo apt-get install -y python3 python3-venv python3-pip
      have python3 && return 0
    elif have dnf; then
      say "Installing Python via dnf (may ask for your password)…"
      sudo dnf install -y python3 python3-pip
      have python3 && return 0
    fi
  fi

  say "Install Python 3.10+ then re-run this command:"
  say "  macOS:   brew install python@3.12"
  say "           (or https://www.python.org/downloads/ )"
  say "  Windows: use install.ps1 / winget install Python.Python.3.12"
  say "  Linux:   sudo apt install python3 python3-venv python3-pip"
  exit 1
}

stop_previous_ruxt() {
  say "Stopping any previous RuXt…"
  # The login helper is stopped only when it runs this install (or none is registered).
  local plist="$HOME/Library/LaunchAgents/org.ruxt.helper.plist"
  if [[ "$(uname -s)" == "Darwin" ]] && { [[ ! -f "$plist" ]] || grep -qF "$INSTALL_HOME/" "$plist"; }; then
    launchctl bootout "gui/$(id -u)/org.ruxt.helper" 2>/dev/null || true
  fi
  if [[ "$(uname -s)" == "Linux" ]] && command -v systemctl >/dev/null 2>&1; then
    systemctl --user stop ruxt-helper.service 2>/dev/null || true
  fi
  local p pids
  for p in 17890 17892 "$PORT" "$HELPER_PORT"; do
    if command -v lsof >/dev/null 2>&1; then
      pids="$(lsof -nP -tiTCP:"$p" -sTCP:LISTEN 2>/dev/null || true)"
      if [[ -n "${pids// }" ]]; then
        # shellcheck disable=SC2086
        kill $pids 2>/dev/null || true
        sleep 0.2
        # shellcheck disable=SC2086
        kill -9 $pids 2>/dev/null || true
      fi
    fi
  done
  rm -f "$INSTALL_HOME/state/workspace-user-stopped"
}

# Bring the user's own files from the previous workspace into the new one: data/ (chats,
# settings, memory), outputs/ (files agents made) and any agent in agents/ the new pack doesn't ship.
keep_user_files() {
  local old="$1" a name
  if [[ -d "$old/data" ]]; then
    rm -rf "$WS/data"
    cp -R "$old/data" "$WS/data"
  fi
  if [[ -d "$old/outputs" ]]; then
    rm -rf "$WS/outputs"
    cp -R "$old/outputs" "$WS/outputs"
  fi
  if [[ -d "$old/agents" ]]; then
    mkdir -p "$WS/agents"
    for a in "$old/agents"/*; do
      [[ -d "$a" ]] || continue
      name="$(basename "$a")"
      [[ -e "$WS/agents/$name" ]] || cp -R "$a" "$WS/agents/$name"
    done
  fi
  say "Kept your RuXt data, agents and outputs."
}

download_and_unpack() {
  local base zip_url tmp zip_path
  base="$(detect_download_base)"
  zip_url="${RUXT_ZIP_URL:-$base/download/$ZIP_NAME}"
  say "Download: $zip_url"
  mkdir -p "$INSTALL_HOME"
  tmp="$(mktemp -d "${TMPDIR:-/tmp}/ruxt-dl.XXXXXX")"
  zip_path="$tmp/$ZIP_NAME"
  if ! curl -fL --progress-bar -o "$zip_path" "$zip_url"; then
    say "Could not download RuXt workspace zip from:"
    say "  $zip_url"
    say "For local testing, pack and serve it:"
    say "  cd ruxt-workspace && ./scripts/pack-workspace-zip.sh"
    say "  # guides marketplace must be running on 8765"
    rm -rf "$tmp"
    exit 1
  fi
  say "Unpacking to $WS …"
  # Unpack and check the download before touching the installed workspace, so a damaged
  # download can never leave RuXt without one.
  if ! unzip -q "$zip_path" -d "$tmp/out"; then
    say "The download is damaged. Nothing was changed: run the install command again."
    rm -rf "$tmp"
    exit 1
  fi
  # zip contains top-level ruxt-workspace/ (or a single folder such as RuXt/ from a release pack)
  local only src=""
  only="$(find "$tmp/out" -mindepth 1 -maxdepth 1 ! -name '__MACOSX' ! -name '.DS_Store')"
  if [[ -d "$tmp/out/ruxt-workspace" ]]; then
    src="$tmp/out/ruxt-workspace"
  elif [[ -n "$only" && "$(printf '%s\n' "$only" | wc -l | tr -d ' ')" == 1 && -f "$only/server.js" ]]; then
    src="$only"
  else
    # flat zip fallback
    src="$tmp/out"
    rm -rf "$src/__MACOSX" "$src/.DS_Store"
  fi
  if [[ ! -f "$src/server.js" && ! -f "$src/server.py" ]]; then
    say "The download has no server.js or server.py. Nothing was changed."
    rm -rf "$tmp"
    exit 1
  fi
  # Reinstalling must never lose work: move the old workspace aside rather than delete it,
  # then bring the user's own files back into the new one (keep_user_files).
  local old=""
  mkdir -p "$INSTALL_HOME"
  if [[ -d "$WS" ]]; then
    old="$INSTALL_HOME/workspace.bak-install-$(date +%Y%m%d-%H%M%S)"
    rm -rf "$INSTALL_HOME"/workspace.bak-install-* 2>/dev/null || true
    mv "$WS" "$old"
    say "Kept your previous workspace at $old"
  fi
  if ! mv "$src" "$WS"; then
    say "Could not put the new RuXt in place. Your previous workspace was put back."
    rm -rf "$WS"
    [[ -n "$old" ]] && mv "$old" "$WS"
    rm -rf "$tmp"
    exit 1
  fi
  rm -rf "$tmp"
  [[ -n "$old" ]] && keep_user_files "$old"
  say "Workspace ready: $WS"
}

is_dashboard() {
  [[ -f "$WS/server.js" && ! -f "$WS/server.py" ]]
}

ensure_node() {
  if [[ -x "$INSTALL_HOME/.node/bin/node" ]]; then
    export PATH="$INSTALL_HOME/.node/bin:$PATH"
  fi
  local major
  if have node; then
    major="$(node -p 'Number(process.versions.node.split(".")[0])' 2>/dev/null || echo 0)"
    if [[ "$major" -ge 20 ]]; then
      say "Node $(node -v) found."
      return 0
    fi
    say "Node $(node -v) is too old (need 20+)."
  else
    say "Node.js not found."
  fi

  local os arch plat url tmp
  os="$(uname -s)"
  arch="$(uname -m)"
  case "$os-$arch" in
    Darwin-arm64) plat="darwin-arm64" ;;
    Darwin-x86_64) plat="darwin-x64" ;;
    Linux-x86_64) plat="linux-x64" ;;
    Linux-aarch64|Linux-arm64) plat="linux-arm64" ;;
    *)
      say "Install Node.js 22, then re-run this command: https://nodejs.org/"
      exit 1
      ;;
  esac
  url="https://nodejs.org/dist/v22.17.0/node-v22.17.0-${plat}.tar.gz"
  say "Installing Node.js 22.17.0 into $INSTALL_HOME/.node …"
  tmp="$(mktemp -d "${TMPDIR:-/tmp}/ruxt-node.XXXXXX")"
  if ! curl -fL --progress-bar -o "$tmp/node.tar.gz" "$url"; then
    say "Could not download Node.js from $url"
    rm -rf "$tmp"
    exit 1
  fi
  tar -xzf "$tmp/node.tar.gz" -C "$tmp"
  rm -rf "$INSTALL_HOME/.node"
  mv "$tmp/node-v22.17.0-${plat}" "$INSTALL_HOME/.node"
  rm -rf "$tmp"
  export PATH="$INSTALL_HOME/.node/bin:$PATH"
  have node || {
    say "Node.js install failed."
    exit 1
  }
  say "Node $(node -v) ready."
}

ensure_helper_python() {
  say "Setting up Python for the start helper in $VENV …"
  if [[ ! -x "$VENV/bin/python" ]]; then
    python3 -m venv "$VENV"
  fi
}

ensure_venv_and_deps() {
  say "Setting up Python environment in $VENV …"
  if [[ ! -x "$VENV/bin/python" ]]; then
    python3 -m venv "$VENV"
  fi
  # shellcheck disable=SC1091
  # Use venv pip directly
  "$VENV/bin/python" -m pip install -q --upgrade pip
  if [[ -f "$WS/requirements.txt" ]]; then
    say "Installing RuXt packages…"
    "$VENV/bin/python" -m pip install -q -r "$WS/requirements.txt"
  fi
  say "Installing Playwright Chromium (for live browser tools)…"
  "$VENV/bin/python" -m playwright install chromium || {
    say "Playwright Chromium install failed — chat still works; live browser tools may need:"
    say "  $VENV/bin/python -m playwright install chromium"
  }
}

start_server() {
  if curl -fsS "http://127.0.0.1:${PORT}/api/version" >/dev/null 2>&1; then
    say "RuXt already listening on port ${PORT}."
    return 0
  fi
  say "Starting RuXt on port ${PORT}…"
  # The helper parks an offline page on this port while the app is down.
  # Ask the helper to start the dashboard so that page is moved aside first.
  if [[ -f "$WS/server.js" && ! -f "$WS/server.py" ]] && curl -fsS "http://127.0.0.1:${HELPER_PORT}/status" >/dev/null 2>&1; then
    say "Asking the helper to start the dashboard…"
    curl -fsS -X POST "http://127.0.0.1:${HELPER_PORT}/start" >/dev/null 2>&1 || true
  else
    (
      cd "$WS"
      export RUXT_WORKSPACE_ROOT="$WS"
      export RUXT_WORKSPACE_PORT="$PORT"
      export PORT
      export RUXT_PORT="$PORT"
      export RUXT_HELPER_PORT="${HELPER_PORT}"
      if [[ -f server.js && ! -f server.py ]]; then
        nohup node server.js >"$LOG" 2>&1 &
      else
        nohup "$VENV/bin/python" -u server.py >"$LOG" 2>&1 &
      fi
    )
  fi
  local i
  for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40; do
    if curl -fsS "http://127.0.0.1:${PORT}/api/version" >/dev/null 2>&1; then
      say "RuXt is running."
      return 0
    fi
    sleep 0.5
  done
  say "Server did not become ready. Check log: $LOG"
  tail -n 40 "$LOG" 2>/dev/null || true
  return 1
}

chrome_signed_in_profile() {
  local state="${HOME}/Library/Application Support/Google/Chrome/Local State"
  [[ -f "$state" ]] || return 1
  python3 - "$state" <<'PY'
import json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
cache = (data.get("profile") or {}).get("info_cache") or {}
best, best_t = None, -1.0
for key, meta in cache.items():
    if not isinstance(meta, dict):
        continue
    signed = bool(meta.get("gaia_id") or meta.get("user_name"))
    if not signed:
        continue
    t = float(meta.get("active_time") or 0)
    if t >= best_t:
        best_t, best = t, key
if best:
    print(best)
    raise SystemExit(0)
raise SystemExit(1)
PY
}

open_ruxt_in_browser() {
  local url="$1"
  local app chrome_bin profile
  [[ "${RUXT_NO_BROWSER:-}" == "1" ]] && return 1

  if [[ "$(uname -s)" == "Darwin" ]]; then
    for app in \
      "/Applications/Google Chrome.app" \
      "$HOME/Applications/Google Chrome.app"
    do
      [[ -d "$app" ]] || continue
      chrome_bin="$app/Contents/MacOS/Google Chrome"
      [[ -x "$chrome_bin" ]] || continue
      profile="$(chrome_signed_in_profile 2>/dev/null || true)"
      if [[ -n "$profile" ]]; then
        say "Using Chrome profile: ${profile}"
        "$chrome_bin" --profile-directory="$profile" --new-window "$url" >/dev/null 2>&1 &
        return 0
      fi
      if open -a "$app" "$url" >/dev/null 2>&1; then
        return 0
      fi
    done
    for app in \
      "/Applications/Microsoft Edge.app" \
      "$HOME/Applications/Microsoft Edge.app"
    do
      [[ -d "$app" ]] || continue
      if open -a "$app" "$url" >/dev/null 2>&1; then
        return 0
      fi
    done
    if [[ -d "/Applications/Safari.app" ]]; then
      open -a "/Applications/Safari.app" "$url" >/dev/null 2>&1 && return 0
    fi
    return 1
  fi

  local bin resolved
  for bin in google-chrome google-chrome-stable microsoft-edge microsoft-edge-stable; do
    if have "$bin"; then
      resolved="$(command -v "$bin")"
      case "$resolved" in
        *ms-playwright*|*playwright*|*for.testing*|*For*Testing*|*chrome-sim*) continue ;;
      esac
      "$bin" "$url" >/dev/null 2>&1 &
      return 0
    fi
  done
  return 1
}

# --- main ---
say "RuXt install → $INSTALL_HOME"
have unzip || {
  say "unzip is required."
  if [[ "$(uname -s)" == "Darwin" ]] && have brew; then
    brew install unzip
  else
    exit 1
  fi
}
have curl || {
  say "curl is required."
  exit 1
}

ensure_python
stop_previous_ruxt
download_and_unpack
if is_dashboard; then
  ensure_node
  say "Installing dashboard packages…"
  (cd "$WS" && npm install --omit=dev)
  ensure_helper_python
else
  ensure_venv_and_deps
fi

HELPER_PORT="${RUXT_HELPER_PORT:-54321}"

HELPER_REGISTERED=0
ensure_helper_up() {
  # The login helper was just started by the system: give it a moment, so RuXt doesn't start two.
  if [[ "$HELPER_REGISTERED" == 1 ]]; then
    local n
    for n in {1..40}; do
      curl -fsS "http://127.0.0.1:${HELPER_PORT}/status" >/dev/null 2>&1 && break
      sleep 0.25
    done
  fi
  if curl -fsS "http://127.0.0.1:${HELPER_PORT}/status" >/dev/null 2>&1; then
    say "RuXt helper already listening on port ${HELPER_PORT}."
    return 0
  fi
  if [[ ! -f "$WS/helper/ruxt_helper.py" ]]; then
    say "Helper script missing — offline page on :${PORT} may not park until login."
    return 1
  fi
  say "Starting RuXt helper on port ${HELPER_PORT}…"
  (
    cd "$WS"
    export RUXT_HOME="$INSTALL_HOME"
    export RUXT_WORKSPACE_ROOT="$WS"
    export RUXT_WORKSPACE_PORT="$PORT"
    export RUXT_HELPER_PORT="$HELPER_PORT"
    nohup "$VENV/bin/python" -u "$WS/helper/ruxt_helper.py" \
      >"${TMPDIR:-/tmp}/ruxt-helper.log" 2>&1 &
  )
  local i
  for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
    if curl -fsS "http://127.0.0.1:${HELPER_PORT}/status" >/dev/null 2>&1; then
      say "RuXt helper is running."
      return 0
    fi
    sleep 0.25
  done
  say "Helper did not answer on :${HELPER_PORT} yet — continuing."
  return 1
}

say "Installing RuXt helper (Start / Quit / Restart from the app)…"
if [[ "${RUXT_SKIP_AUTOSTART:-}" == "1" ]]; then
  say "Login helper skipped (RUXT_SKIP_AUTOSTART=1)."
elif [[ -f "$WS/helper/install_autostart.py" ]]; then
  RUXT_HOME="$INSTALL_HOME" RUXT_WORKSPACE_ROOT="$WS" RUXT_WORKSPACE_PORT="$PORT" \
    RUXT_HELPER_PORT="$HELPER_PORT" \
    "$VENV/bin/python" "$WS/helper/install_autostart.py" install --workspace "$WS" \
    && { say "Helper registered for login."; HELPER_REGISTERED=1; } \
    || say "Helper autostart skipped — you can still start RuXt from Terminal."
else
  say "Helper installer missing from zip — skip."
fi

# Bind :54321 and park the offline stub on :12345 before opening the browser,
# so a refused connection is less likely during first open.
ensure_helper_up || true

if ! start_server; then
  say "The dashboard did not start, so the browser shows the start page instead of setup."
  say "On that page, click Start workspace and wait. Setup replaces the page when the dashboard is up."
  say "Log: $LOG"
fi

URL="http://127.0.0.1:${PORT}/"
say ""
say "Setup wizard: $URL"
say "Use Chrome or Edge. After onboarding, choose Install app to pin RuXt."
say "Settings → Workspace: Start, Restart, or Quit. The helper keeps Start working after Quit."
say "Uninstall later: curl -fsSL https://agent.ruxt.org/uninstall.sh | bash"
say ""

if open_ruxt_in_browser "$URL"; then
  say "Opened the setup wizard in your browser."
else
  say "Open this URL in Chrome or Edge:"
  say "  $URL"
fi
