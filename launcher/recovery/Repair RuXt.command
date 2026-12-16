#!/bin/bash
# RuXt repair (macOS). Reinstalls RuXt's parts and starts it again. Your agents and data are kept.
# Works from inside the RuXt folder, or from Downloads: it asks where RuXt is.
HERE="$(cd "$(dirname "$0")" && pwd)"
find_root() {
  for dir in "$HERE" "$HERE/.." "$HERE/../.." "$HOME/RuXt" "$HOME/Documents/RuXt" "$HOME/Desktop/RuXt-App" "$HOME/Applications/RuXt"; do
    [ -f "$dir/server.js" ] && [ -d "$dir/scripts" ] && { (cd "$dir" && pwd); return; }
  done
  [ -f "$HERE/ruxt-project-path.txt" ] && cat "$HERE/ruxt-project-path.txt"
}
ROOT="$(find_root)"
echo "RuXt repair"
echo "==========="
if [ -z "$ROOT" ] || [ ! -f "$ROOT/server.js" ]; then
  echo "Drag your RuXt folder (the one with server.js) into this window, then press Return:"
  read -r ROOT
  ROOT="${ROOT%/}"; ROOT="${ROOT//\\ / }"; ROOT="${ROOT//\'/}"
fi
if [ ! -f "$ROOT/server.js" ]; then
  echo ""
  echo "That folder has no server.js, so RuXt's files are missing."
  echo "Reinstall: download 'RuXt app files (ZIP)' from the RuXt recovery page,"
  echo "unzip it, and copy your old data, agents and outputs folders into the new RuXt folder."
  read -r -p "Press Return to close…"; exit 1
fi
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20+ is required. Opening nodejs.org — install it, then run this again."
  open "https://nodejs.org"; read -r -p "Press Return to close…"; exit 1
fi
cd "$ROOT" || exit 1
echo "RuXt folder: $ROOT"
echo "1/3 Stopping RuXt…"
./scripts/stop-bridge.sh >/dev/null 2>&1 || true
[ -f data/ruxt-keeper.pid ] && kill "$(cat data/ruxt-keeper.pid)" 2>/dev/null; rm -f data/ruxt-keeper.pid
mkdir -p data agents outputs logs
echo "2/3 Reinstalling RuXt's parts (needs internet)…"
rm -rf node_modules
if ! npm install --no-fund --no-audit; then
  echo "Reinstall failed. See the message above; the install guide's Troubleshooting section explains common causes."
  read -r -p "Press Return to close…"; exit 1
fi
echo "3/3 Starting RuXt…"
chmod +x scripts/*.sh "Start RuXt.command" 2>/dev/null || true
if node scripts/start-local.cjs; then
  echo ""; echo "RuXt is running: http://127.0.0.1:12345"
  open "http://127.0.0.1:12345/"
else
  echo "RuXt did not start. Read data/ruxt-bridge.log and data/ruxt-keeper.log for the reason."
fi
read -r -p "Press Return to close…"
