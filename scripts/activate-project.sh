#!/usr/bin/env bash
set -euo pipefail
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"
if [[ -f scripts/setup-from-folder.sh ]]; then
  exec bash scripts/setup-from-folder.sh
fi
exec node scripts/start-local.cjs
