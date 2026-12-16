#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${RUXT_PORT:-12345}"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is required. Install Node.js 20+ and run this script again." >&2
  exit 1
fi

cd "$PROJECT_DIR"
node --version
npm install
mkdir -p data logs

if [ ! -f .env ]; then
  cat > .env <<EOF
RUXT_PORT=$PORT
RUXT_PROJECT_DIR=$PROJECT_DIR
EOF
fi

chmod +x scripts/start-bridge.sh scripts/stop-bridge.sh scripts/activate-project.sh scripts/start-keeper.sh scripts/install-launcher.sh scripts/package-pwa-handoff.sh scripts/start-local.cjs launcher/Start\ RuXt.command 2>/dev/null || true
echo "RuXt bridge is prepared for http://localhost:$PORT"
echo "Next: ./scripts/start-bridge.sh"
echo "Non-tech door: ./scripts/install-launcher.sh"
