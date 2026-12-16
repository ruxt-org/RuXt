#!/bin/bash
# Double-click to remove RuXt from this Mac. It asks before removing anything,
# and offers to save a backup of your agents, chats and files to Downloads first.
HERE="$(cd "$(dirname "$0")" && pwd)"
SCRIPT="$HERE/../scripts/uninstall.sh"
[ -f "$SCRIPT" ] || SCRIPT="$HERE/scripts/uninstall.sh"
if [ ! -f "$SCRIPT" ]; then
  echo "The uninstall script is missing. Run instead:"
  echo "  curl -fsSL https://agent.ruxt.org/uninstall.sh | bash"
  read -r -p "Press Return to close…"; exit 1
fi
# Run a copy: the RuXt folder, and this file with it, is about to be deleted.
COPY="$(mktemp "${TMPDIR:-/tmp}/ruxt-uninstall.XXXXXX")"
cp "$SCRIPT" "$COPY"
RUXT_WORKSPACE_ROOT="$(cd "$(dirname "$SCRIPT")/.." && pwd)" bash "$COPY"
rm -f "$COPY"
read -r -p "Press Return to close…"
