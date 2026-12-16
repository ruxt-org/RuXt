#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
KEEPER_PORT="${RUXT_KEEPER_PORT:-17432}"
PID_FILE="$PROJECT_DIR/data/ruxt-keeper.pid"
LOG_FILE="$PROJECT_DIR/data/ruxt-keeper.log"

if curl -fsS "http://127.0.0.1:$KEEPER_PORT/health" >/dev/null 2>&1; then
  echo "RuXt keeper already running on :$KEEPER_PORT"
  exit 0
fi

if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  echo "RuXt keeper already running on :$KEEPER_PORT"
  exit 0
fi

cd "$PROJECT_DIR"
mkdir -p data
python3 - "$PROJECT_DIR" "$KEEPER_PORT" "$LOG_FILE" "$PID_FILE" <<'PY'
import os, sys, subprocess
root, port, log_file, pid_file = sys.argv[1:5]
env = os.environ.copy()
env["RUXT_KEEPER_PORT"] = port
proc = subprocess.Popen(
    ["node", "scripts/ruxt-keeper.js"],
    cwd=root,
    stdout=open(log_file, "a"),
    stderr=subprocess.STDOUT,
    stdin=subprocess.DEVNULL,
    env=env,
    start_new_session=True,
)
open(pid_file, "w").write(str(proc.pid))
print(proc.pid)
PY

sleep 0.6
if curl -fsS "http://127.0.0.1:$KEEPER_PORT/health" >/dev/null 2>&1; then
  echo "RuXt keeper running on http://127.0.0.1:$KEEPER_PORT"
else
  echo "Keeper failed to start. Check $LOG_FILE" >&2
  exit 1
fi
