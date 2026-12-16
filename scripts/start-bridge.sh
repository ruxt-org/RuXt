#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${RUXT_PORT:-12345}"
PID_FILE="$PROJECT_DIR/data/ruxt-bridge.pid"
LOG_FILE="$PROJECT_DIR/data/ruxt-bridge.log"

# 0 = RuXt answers, 1 = port free, 2 = another app has it (the message is printed by the check).
state=0
node "$PROJECT_DIR/scripts/port-check.cjs" "$PORT" || state=$?
if [ "$state" = 0 ]; then
  echo "RuXt is already running at http://localhost:$PORT"
  exit 0
fi
[ "$state" = 1 ] || exit 1

if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  echo "RuXt is already running at http://localhost:$PORT"
  exit 0
fi

cd "$PROJECT_DIR"
# Detach into a new session so agent shells / SIGHUP cannot take RuXt down.
python3 - "$PROJECT_DIR" "$PORT" "$LOG_FILE" "$PID_FILE" <<'PY'
import os, sys, subprocess
root, port, log_file, pid_file = sys.argv[1:5]
env = os.environ.copy()
env["PORT"] = port
proc = subprocess.Popen(
    ["node", "server.js"],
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
sleep 1

if node "$PROJECT_DIR/scripts/port-check.cjs" "$PORT"; then
  echo "RuXt bridge running at http://localhost:$PORT"
else
  echo "Bridge failed to start. Check $LOG_FILE" >&2
  exit 1
fi
