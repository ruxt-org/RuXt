#!/bin/bash
# Start the RuXt helper. It listens on 54321 and starts the dashboard on 12345.
ROOT="${RUXT_WORKSPACE_ROOT:-$HOME/RuXt/workspace}"
PY="${RUXT_PYTHON:-$HOME/RuXt/.venv/bin/python}"
if [[ ! -x "$PY" ]]; then
  PY="$(command -v python3 || true)"
fi
cd "$ROOT"
exec "$PY" -u "$ROOT/helper/ruxt_helper.py"
