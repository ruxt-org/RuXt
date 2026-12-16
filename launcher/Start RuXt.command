#!/bin/bash
# Double-click this file to start the RuXt dashboard.
HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE"

if [ -f "$HERE/server.js" ]; then
  PROJECT_DIR="$HERE"
elif [ -f "$HERE/ruxt-project-path.txt" ]; then
  PROJECT_DIR="$(cat "$HERE/ruxt-project-path.txt")"
else
  PROJECT_DIR="$(cd "$HERE/.." && pwd)"
fi

if [ ! -d "$PROJECT_DIR" ] || [ ! -f "$PROJECT_DIR/server.js" ]; then
  osascript -e 'display alert "RuXt project folder not found" message "Keep the RuXt folder together, then run this file again."' 2>/dev/null || true
  echo "RuXt project not found."
  read -r -p "Press Return to close…"
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  osascript -e 'display alert "Node.js required" message "Install Node.js 20 or newer from https://nodejs.org then run Start RuXt again."' 2>/dev/null || true
  open "https://nodejs.org" 2>/dev/null || true
  exit 1
fi

cd "$PROJECT_DIR"
if ! node scripts/start-local.cjs; then
  osascript -e 'display alert "RuXt did not start" message "See data/ruxt-bridge.log in the RuXt folder."' 2>/dev/null || true
  read -r -p "Press Return to close…"
  exit 1
fi

open "http://127.0.0.1:12345/"
exit 0
