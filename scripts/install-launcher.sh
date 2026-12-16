#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

pick_dest() {
  if [ -n "${RUXT_LAUNCHER_DIR:-}" ]; then
    printf '%s\n' "$RUXT_LAUNCHER_DIR"
    return
  fi
  for candidate in "$HOME/Desktop/RuXt" "$HOME/Documents/RuXt" "$PROJECT_DIR/Open RuXt"; do
    if mkdir -p "$candidate" 2>/dev/null; then
      printf '%s\n' "$candidate"
      return
    fi
  done
  printf '%s\n' "$PROJECT_DIR/Open RuXt"
}

DEST="$(pick_dest)"
mkdir -p "$DEST"
cp "$PROJECT_DIR/launcher/index.html" "$DEST/Open RuXt.html"
cp "$PROJECT_DIR/launcher/index.html" "$DEST/index.html"
cp "$PROJECT_DIR/launcher/center.css" "$PROJECT_DIR/launcher/center.js" "$PROJECT_DIR/launcher/catalog.js" "$DEST/"
cp "$PROJECT_DIR/launcher/recovery.js" "$PROJECT_DIR/launcher/offline-recovery.html" "$DEST/" 2>/dev/null || true
cp "$PROJECT_DIR/launcher/Start RuXt.command" "$DEST/Start RuXt.command"
cp "$PROJECT_DIR/launcher/Start RuXt.bat" "$DEST/Start RuXt.bat"
cp "$PROJECT_DIR/launcher/manifest.webmanifest" "$DEST/manifest.webmanifest" 2>/dev/null || true
cp "$PROJECT_DIR/launcher/sw.js" "$DEST/sw.js" 2>/dev/null || true
cp "$PROJECT_DIR/launcher/icon-192.png" "$DEST/icon-192.png" 2>/dev/null || true
cp "$PROJECT_DIR/launcher/icon-512.png" "$DEST/icon-512.png" 2>/dev/null || true
cp "$PROJECT_DIR/launcher/ruxt-logo.png" "$DEST/ruxt-logo.png" 2>/dev/null || true
printf '%s\n' "$PROJECT_DIR" > "$DEST/ruxt-project-path.txt"
chmod +x "$DEST/Start RuXt.command" \
  "$PROJECT_DIR/scripts/start-bridge.sh" \
  "$PROJECT_DIR/scripts/stop-bridge.sh" \
  "$PROJECT_DIR/scripts/start-keeper.sh" \
  "$PROJECT_DIR/scripts/activate-project.sh" \
  "$PROJECT_DIR/scripts/install-launcher.sh" \
  "$PROJECT_DIR/launcher/Start RuXt.command" 2>/dev/null || true

if command -v xattr >/dev/null 2>&1; then
  xattr -dr com.apple.quarantine "$DEST" 2>/dev/null || true
fi

echo "RuXt door installed at: $DEST"
echo "  • Prefer installable app: http://127.0.0.1:17432/  (Chrome/Edge → Install app)"
echo "  • Open RuXt.html / Start RuXt.(command|bat) for first-time start"
echo "  • Connect tools uses Codex/Cursor CLI — apps stay closed"
