#!/bin/bash
# Opens RuXt agent packages (.ruxt) in RuXt: starts RuXt if needed, hands each file to the
# dashboard's agent inbox and opens the Add Agent screen. Used by the "RuXt Agent" file-type app.
# Usage: scripts/open-ruxt-package.sh <file.ruxt>...   (RUXT_PORT, optional RUXT_HELPER_PORT)
set -u
DIR="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${RUXT_PORT:-1234}"
BASE="http://localhost:$PORT"
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"

notify() { osascript -e "display notification \"${1//\"/}\" with title \"RuXt\"" >/dev/null 2>&1 || echo "$1"; }
fail() { osascript -e "display alert \"RuXt\" message \"${1//\"/}\" as critical" >/dev/null 2>&1 || echo "$1" >&2; exit 1; }
up() { curl -fsS -m 2 -o /dev/null "$BASE/" 2>/dev/null; }

[ "$#" -gt 0 ] || fail "Choose a .ruxt agent package to open."

if ! up; then
  notify "Starting RuXt…"
  if [ -n "${RUXT_HELPER_PORT:-}" ] && curl -fsS -m 2 -o /dev/null "http://127.0.0.1:$RUXT_HELPER_PORT/status" 2>/dev/null; then
    curl -fsS -m 90 -X POST "http://127.0.0.1:$RUXT_HELPER_PORT/start" >/dev/null 2>&1
  else
    # A login shell finds the same Node.js the user installed RuXt with (nvm, Homebrew, ...).
    /bin/zsh -lc "cd $(printf '%q' "$DIR") && RUXT_PORT=$PORT node scripts/start-local.cjs" >/dev/null 2>&1
  fi
  for _ in $(seq 1 90); do up && break; sleep 1; done
  up || fail "RuXt didn't start. Open the RuXt folder and double-click Start RuXt."
fi

# RuXt accepts changes only with its local session cookie, which a page load hands out.
JAR="$(mktemp "${TMPDIR:-/tmp}/ruxt-session.XXXXXX")"; trap 'rm -f "$JAR"' EXIT
curl -sS -m 10 -c "$JAR" -o /dev/null "$BASE/" || fail "Couldn't reach RuXt at $BASE."

for file in "$@"; do
  [ -f "$file" ] || { notify "Not found: $file"; continue; }
  name="$(basename "$file" | LC_ALL=C tr -c 'A-Za-z0-9._-' '_')"
  out="$(curl -sS -m 120 -b "$JAR" -w '\n%{http_code}' --data-binary @"$file" -H 'Content-Type: application/octet-stream' "$BASE/api/agent-inbox?name=$name")"
  code="${out##*$'\n'}"; body="${out%$'\n'*}"
  if [ "$code" != "200" ]; then
    msg="$(printf '%s' "$body" | sed -n 's/.*"error":"\([^"]*\)".*/\1/p')"
    fail "Couldn't open $(basename "$file"): ${msg:-RuXt answered $code}"
  fi
  path="$(printf '%s' "$body" | sed -n 's/.*"open":"\([^"]*\)".*/\1/p')"
  # RUXT_OPEN_LOG (testing): write the link to that file instead of opening the browser.
  if [ -n "${RUXT_OPEN_LOG:-}" ]; then echo "$BASE$path" >> "$RUXT_OPEN_LOG"; continue; fi
  open "$BASE$path" 2>/dev/null || xdg-open "$BASE$path" 2>/dev/null || echo "Open $BASE$path"
done
