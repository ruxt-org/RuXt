#!/bin/bash
# Mac: make .ruxt (and .🔰) agent packages show the RuXt icon and open in RuXt on double-click.
# Creates "RuXt Agent.app" inside this RuXt folder and registers it with macOS. No admin password.
# Usage: scripts/register-file-type.sh [--port 1234] [--helper-port 54321] [--remove]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP="$ROOT/launcher/RuXt Agent.app"
LSR=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
PORT="${RUXT_PORT:-1234}"; HELPER="${RUXT_HELPER_PORT:-}"; REMOVE=0
while [ $# -gt 0 ]; do case "$1" in
  --port) PORT="$2"; shift 2;; --helper-port) HELPER="$2"; shift 2;; --remove) REMOVE=1; shift;;
  *) echo "Unknown option: $1"; exit 2;; esac; done
[ "$(uname -s)" = "Darwin" ] || { echo "This script is for macOS. On Windows run scripts\\register-file-type.bat"; exit 1; }

if [ -d "$APP" ]; then "$LSR" -u "$APP" 2>/dev/null || true; rm -rf "$APP"; fi
if [ "$REMOVE" = 1 ]; then echo "RuXt file type removed."; exit 0; fi

esc() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'; }
HANDLER="$(esc "$ROOT/scripts/open-ruxt-package.sh")"
ENVS="RUXT_PORT=$PORT${HELPER:+ RUXT_HELPER_PORT=$HELPER}${RUXT_OPEN_LOG:+ RUXT_OPEN_LOG=$RUXT_OPEN_LOG}"
osacompile -o "$APP" \
  -e 'on open theFiles' \
  -e "  set handlerPath to \"$HANDLER\"" \
  -e '  set args to ""' \
  -e '  repeat with f in theFiles' \
  -e '    set args to args & " " & quoted form of (POSIX path of f)' \
  -e '  end repeat' \
  -e "  do shell script \"$ENVS /bin/bash \" & quoted form of handlerPath & args & \" >/dev/null 2>&1 &\"" \
  -e 'end open' \
  -e 'on run' \
  -e '  display dialog "Double-click a .ruxt agent package to add that agent to RuXt." buttons {"OK"} default button 1 with title "RuXt Agent"' \
  -e 'end run'

RES="$APP/Contents/Resources"; PL="$APP/Contents/Info.plist"
cp "$ROOT/launcher/file-icons/ruxt-agent.icns" "$RES/applet.icns"
cp "$ROOT/launcher/file-icons/ruxt-agent.icns" "$RES/ruxt-agent.icns"
plutil -replace CFBundleIdentifier -string org.ruxt.agent-opener "$PL"
plutil -replace CFBundleName -string "RuXt Agent" "$PL"
plutil -replace UTExportedTypeDeclarations -json '[{"UTTypeIdentifier":"org.ruxt.agent-package","UTTypeDescription":"RuXt agent package","UTTypeIconFile":"ruxt-agent","UTTypeConformsTo":["public.data","public.archive"],"UTTypeTagSpecification":{"public.filename-extension":["ruxt","🔰"]}}]' "$PL"
plutil -replace CFBundleDocumentTypes -json '[{"CFBundleTypeName":"RuXt agent package","CFBundleTypeRole":"Viewer","LSHandlerRank":"Owner","CFBundleTypeIconFile":"ruxt-agent","LSItemContentTypes":["org.ruxt.agent-package"]}]' "$PL"
plutil -lint "$PL" >/dev/null
codesign --force --deep -s - "$APP" >/dev/null 2>&1 || true
"$LSR" -f "$APP"
echo "RuXt file type registered: .ruxt files open in RuXt (port $PORT) and show the RuXt icon."
echo "Finder may take a moment to update icons. Undo with: scripts/register-file-type.sh --remove"
