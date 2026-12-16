#!/usr/bin/env bash
# Remove RuXt from this Mac or Linux computer.
#
#   Double-click launcher/Uninstall RuXt.command, use Settings → Workspace → Uninstall RuXt, or:
#   curl -fsSL https://agent.ruxt.org/uninstall.sh | bash
#
# Removes: the RuXt folder (~/RuXt: workspace, agents, chats, settings, memory key, Python env, Node),
# the login helper, RuXt's logs, the .ruxt file type, and AI service keys RuXt saved in the keychain.
# Keeps: Chrome, Edge, Python, Node and the AI tools themselves (Codex, Claude Code, Cursor, …).
#
# Options (environment):
#   RUXT_UNINSTALL_YES=1        don't ask for confirmation
#   RUXT_UNINSTALL_BACKUP=1|0   save agents, chats, files agents made, settings and the memory key to a zip first (asked if unset; default yes)
#   RUXT_UNINSTALL_BACKUP_TO    where to write that zip (default ~/Downloads/RuXt-backup-<date>.zip)
#   RUXT_HOME, RUXT_WORKSPACE_PORT, RUXT_HELPER_PORT   for a non-standard install
set -uo pipefail

PORT="${RUXT_WORKSPACE_PORT:-12345}"
HELPER_PORT="${RUXT_HELPER_PORT:-54321}"
INSTALL_HOME="${RUXT_HOME:-$HOME/RuXt}"
INSTALL_HOME="${INSTALL_HOME%/}"
WS="${RUXT_WORKSPACE_ROOT:-$INSTALL_HOME/workspace}"
WS="${WS%/}"
DATA="${RUXT_DATA_DIR:-$WS/data}"
STAMP="$(date +%Y-%m-%d-%H%M)"
BACKUP_TO="${RUXT_UNINSTALL_BACKUP_TO:-$HOME/Downloads/RuXt-backup-$STAMP.zip}"
PLIST="$HOME/Library/LaunchAgents/org.ruxt.helper.plist"
UNIT="$HOME/.config/systemd/user/ruxt-helper.service"
LABEL="org.ruxt.helper"
MAC=0; [[ "$(uname -s)" == "Darwin" ]] && MAC=1
OTHER_INSTALL=0

say() { printf '%s\n' "$*"; }
ask() { # ask "question" → reads from the terminal even under curl | bash
  local answer=""
  if [[ -r /dev/tty ]]; then printf '%s' "$1" > /dev/tty; read -r answer < /dev/tty || true
  elif [[ -t 0 ]]; then printf '%s' "$1"; read -r answer || true
  fi
  printf '%s' "$answer"
}

# Only ever delete a folder that is clearly a RuXt install.
safe_home() {
  case "$INSTALL_HOME" in ""|"/"|"$HOME"|"$HOME/"|"/Users"|"/home"|"/Applications"|"/usr"|"/opt") return 1;; esac
  [[ -f "$INSTALL_HOME/workspace/server.js" || -f "$INSTALL_HOME/workspace/helper/ruxt_helper.py" || -d "$INSTALL_HOME/.venv" || -d "$INSTALL_HOME/state" || "$(basename "$INSTALL_HOME")" == "RuXt" ]]
}

# A process belongs to this install when its command line or working folder is inside it.
owned() {
  local pid="$1" cmd cwd
  [[ -n "$pid" && "$pid" != "$$" ]] || return 1
  cmd="$(ps -o command= -p "$pid" 2>/dev/null || true)"
  [[ "$cmd" == *"Uninstall RuXt"* || "$cmd" == *"ruxt-uninstall"* ]] && return 1  # the window running this uninstall
  [[ "$cmd" == *"$INSTALL_HOME/"* || "$cmd" == *"$WS/"* ]] && return 0
  if [[ -r "/proc/$pid/cwd" ]]; then cwd="$(readlink "/proc/$pid/cwd" 2>/dev/null || true)"
  else cwd="$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -1)"; fi
  [[ -n "$cwd" && ( "$cwd" == "$INSTALL_HOME" || "$cwd" == "$INSTALL_HOME/"* || "$cwd" == "$WS" || "$cwd" == "$WS/"* ) ]]
}

listeners() {
  if command -v lsof >/dev/null 2>&1; then lsof -nP -tiTCP:"$1" -sTCP:LISTEN 2>/dev/null || true
  elif command -v ss >/dev/null 2>&1; then ss -ltnp "sport = :$1" 2>/dev/null | grep -o 'pid=[0-9]*' | cut -d= -f2 || true
  fi
}

stop_pids() {
  local pid
  for pid in "$@"; do owned "$pid" && kill "$pid" 2>/dev/null; done
  sleep 0.6
  for pid in "$@"; do owned "$pid" && kill -9 "$pid" 2>/dev/null; done
  return 0
}

stop_ruxt() {
  curl -fsS -m 3 -X POST "http://127.0.0.1:${HELPER_PORT}/stop" >/dev/null 2>&1 || true
  local pids=() p
  for p in "$PORT" "$HELPER_PORT" 17890 17892; do while IFS= read -r x; do [[ -n "$x" ]] && pids+=("$x"); done < <(listeners "$p"); done
  if command -v pgrep >/dev/null 2>&1; then
    while IFS= read -r x; do [[ -n "$x" ]] && pids+=("$x"); done < <(pgrep -f 'ruxt_helper.py|server.js|start-local.cjs' 2>/dev/null || true)
  fi
  [[ ${#pids[@]} -gt 0 ]] && stop_pids "${pids[@]}"
  return 0
}

# The login helper restarts RuXt, so it goes first. It is only removed when it points at this install.
remove_login_helper() {
  if [[ "$MAC" == 1 ]]; then
    if [[ -f "$PLIST" ]]; then
      if grep -qF "$WS" "$PLIST" || grep -qF "$INSTALL_HOME/" "$PLIST"; then
        launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || launchctl unload -w "$PLIST" 2>/dev/null || true
        rm -f "$PLIST"
        say "  Login helper removed."
      else
        OTHER_INSTALL=1
        say "  The login helper belongs to another RuXt folder, so it stays."
      fi
    fi
  elif [[ -f "$UNIT" ]]; then
    if grep -qF "$WS" "$UNIT" || grep -qF "$INSTALL_HOME/" "$UNIT"; then
      systemctl --user disable --now ruxt-helper.service 2>/dev/null || true
      rm -f "$UNIT"; systemctl --user daemon-reload 2>/dev/null || true
      say "  Login helper removed."
    else
      OTHER_INSTALL=1
    fi
  fi
}

backup_data() {
  # Everything the user would lose: data (chats, settings, memory), agents, and outputs (files agents made).
  local parent base extra=() name; parent="$(dirname "$DATA")"; base="$(basename "$DATA")"
  for name in agents outputs; do [[ -d "$WS/$name" ]] && extra+=("$name"); done
  [[ -f "$WS/ruxt-owner.json" ]] && extra+=("ruxt-owner.json")
  [[ -d "$DATA" || ${#extra[@]} -gt 0 ]] || { say "  No RuXt data to back up."; return 0; }
  mkdir -p "$(dirname "$BACKUP_TO")" || return 1
  rm -f "$BACKUP_TO"
  if command -v zip >/dev/null 2>&1; then
    if [[ -d "$DATA" ]]; then (cd "$parent" && zip -qr "$BACKUP_TO" "$base" -x "$base/logs/*" "$base/*.sqlite-shm") || return 1; fi
    # -y keeps links as links, so a broken one can't stop the backup.
    if [[ ${#extra[@]} -gt 0 ]]; then (cd "$WS" && zip -qry "$BACKUP_TO" "${extra[@]}") || return 1; fi
  else
    BACKUP_TO="${BACKUP_TO%.zip}.tar.gz"
    local parts=()
    [[ -d "$DATA" ]] && parts+=(-C "$parent" "$base")
    [[ ${#extra[@]} -gt 0 ]] && parts+=(-C "$WS" "${extra[@]}")
    tar -czf "$BACKUP_TO" --exclude "$base/logs" "${parts[@]}" || return 1
  fi
  [[ -s "$BACKUP_TO" ]] || return 1
  say "  Backup saved: $BACKUP_TO"
}

# AI service keys RuXt saved in the login keychain (service "RuXt AI · <id>").
remove_keychain_items() {
  [[ "$MAC" == 1 ]] || return 0
  local services n=0 s
  services="$(security dump-keychain 2>/dev/null | awk '/"svce"<blob>=/' \
    | sed -nE 's/.*"svce"<blob>=0x([0-9A-Fa-f]+).*/\1/p; s/.*"svce"<blob>="(RuXt AI [^"]*)".*/=\1/p' \
    | while IFS= read -r v; do if [[ "$v" == =* ]]; then printf '%s\n' "${v#=}"; else printf '%s' "$v" | xxd -r -p; printf '\n'; fi; done \
    | grep '^RuXt AI ' | sort -u)"
  while IFS= read -r s; do
    [[ -n "$s" ]] || continue
    security delete-generic-password -a ruxt -s "$s" >/dev/null 2>&1 && n=$((n + 1))
  done <<< "$services"
  say "  AI keys removed from the keychain: $n"
}

remove_file_type() {
  local app="$WS/launcher/RuXt Agent.app"
  local lsr=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
  if [[ "$MAC" == 1 && -d "$app" ]]; then "$lsr" -u "$app" >/dev/null 2>&1 || true; say "  .ruxt file type removed."; fi
}

remove_logs() {
  local t="${TMPDIR:-/tmp}"; t="${t%/}"
  rm -f "$t/ruxt-workspace-server.log" "$t/ruxt-workspace-server.pid" "$t/ruxt-helper.log" 2>/dev/null || true
  [[ "$MAC" == 1 && "$OTHER_INSTALL" == 0 ]] && rm -rf "$HOME/Library/Logs/RuXt"
  return 0
}

main() {
  [[ "${RUXT_UNINSTALL_DELAY:-}" =~ ^[0-9]+$ ]] && sleep "$RUXT_UNINSTALL_DELAY"
  say "Uninstall RuXt → $INSTALL_HOME"
  if [[ -f "$WS/scripts/package-fresh.sh" && "${RUXT_UNINSTALL_FORCE:-}" != "1" ]]; then
    say "This is a RuXt development copy. Nothing was removed."
    exit 2
  fi
  if [[ -e "$INSTALL_HOME" ]] && ! safe_home; then
    say "$INSTALL_HOME doesn't look like a RuXt folder, so nothing was removed."
    exit 2
  fi

  if [[ "${RUXT_UNINSTALL_YES:-}" != "1" && "${RUXT_UNINSTALL_YES:-}" != "yes" ]]; then
    say ""
    say "This removes RuXt and everything in it: your agents, chats, settings and memory key,"
    say "the login helper, RuXt's logs and the AI keys RuXt saved. Your AI tools, Chrome and Edge stay."
    say ""
    if [[ -z "${RUXT_UNINSTALL_BACKUP:-}" ]]; then
      case "$(ask "Save a backup of your agents, chats and files to Downloads first? [Y/n] ")" in n|N|no|No) RUXT_UNINSTALL_BACKUP=0;; *) RUXT_UNINSTALL_BACKUP=1;; esac
    fi
    if [[ "$(ask "Type UNINSTALL to remove RuXt: ")" != "UNINSTALL" ]]; then say "Cancelled. Nothing was removed."; exit 0; fi
  fi

  say "Stopping RuXt…"
  remove_login_helper
  stop_ruxt
  sleep 0.5
  stop_ruxt

  if [[ "${RUXT_UNINSTALL_BACKUP:-1}" != "0" ]]; then
    say "Backing up…"
    if ! backup_data; then
      say "The backup could not be saved to $BACKUP_TO, so RuXt was not removed."
      exit 1
    fi
  fi

  say "Removing…"
  remove_file_type
  if [[ "$OTHER_INSTALL" == 0 ]]; then remove_keychain_items; else say "  AI keys kept: another RuXt folder uses them."; fi
  remove_logs
  if [[ -e "$INSTALL_HOME" ]]; then
    rm -rf "$INSTALL_HOME" 2>/dev/null
    [[ -e "$INSTALL_HOME" ]] && { sleep 1; stop_ruxt; rm -rf "$INSTALL_HOME" 2>/dev/null; }
  fi
  [[ "$WS" != "$INSTALL_HOME/"* && -d "$WS" && -f "$WS/server.js" ]] && rm -rf "$WS"
  if [[ -e "$INSTALL_HOME" ]]; then
    say "Some files in $INSTALL_HOME are still in use. Restart the computer, then delete that folder."
    exit 1
  fi

  say ""
  say "RuXt is removed."
  [[ "${RUXT_UNINSTALL_BACKUP:-1}" != "0" && -f "$BACKUP_TO" ]] && say "Your backup: $BACKUP_TO"
  if [[ "${RUXT_APP:-}" == mac ]]; then
    say "Now quit RuXt and drag it from Applications to the Bin. To use RuXt again later, open the app again."
    exit 0
  fi
  say "If you installed the RuXt app from Chrome or Edge, remove it there: open the RuXt app, click ⋮ (top right) → Uninstall RuXt."
  say "To install again: curl -fsSL https://agent.ruxt.org/install.sh | bash"
  exit 0
}

# A temp copy (from Settings or the launcher) removes itself when done.
case "$0" in */ruxt-uninstall*) trap 'rm -f "$0"' EXIT;; esac

# Tests can source this file to call one function.
if [[ "${BASH_SOURCE[0]:-$0}" == "$0" ]]; then main "$@"; fi
