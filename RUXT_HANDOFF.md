# RuXt handoff (fresh install)

You are setting up RuXt on this computer for its user. This copy is clean: `agents/`, `data/` and `outputs/` are empty. RuXt creates its SQLite database in `data/` the first time it starts, and asks the user what to call them.

## 1. Check requirements

- Node.js 20 or newer (on Windows: 22, 24, 25 or 26): `node --version`. If missing, ask the user before installing it (Mac or Linux: https://nodejs.org or the system package manager; Windows: `winget install OpenJS.NodeJS.LTS`).
- Python 3.10 or newer: `python3 --version` (the start helper uses it). On Debian or Ubuntu, `python3-venv` is also required.
- Ports 12345 (dashboard) and 54321 (start helper) must be free, or already used by RuXt.

## 2. Install and start

From the unzipped `ruxt-workspace` folder:

Mac or Linux:

```bash
bash scripts/setup-from-folder.sh
```

Windows (this copies RuXt to `%USERPROFILE%\RuXt\workspace`; it asks before installing Python):

```bat
node scripts\ruxt-windows.cjs install
```

Or double-click `Start RuXt.command` (Mac) or `Start RuXt.bat` (Windows).

This installs dependencies, starts the dashboard on port 12345, and starts the helper on port 54321.

## 3. Verify

```bash
curl -fsS http://127.0.0.1:12345/api/version
```

The JSON `build` field must be present. Then tell the user to open http://127.0.0.1:12345.

## 4. Hand back to the user

Tell the user:
1. Open http://127.0.0.1:12345 and enter their name when asked.
2. Connect an AI from the setup wizard, or later in Settings.
3. Add an agent when they are ready. This copy starts with none.

## The RuXt app and recovery

- Install the dashboard as an app from http://127.0.0.1:12345 in Chrome or Edge.
- The helper at http://127.0.0.1:54321 is the start page used when the dashboard is closed.
- Recovery kit: `launcher/recovery/` holds `Repair RuXt.command` (Mac), `Repair RuXt.bat` (Windows), and the install guide.
- If RuXt won't start: run the repair script for the user's system. It reinstalls `node_modules` and starts RuXt with `node scripts/start-local.cjs`. It never touches `data/`, `agents/` or `outputs/`.

## Stop and restart

- Double-click `Start RuXt.command` or `Start RuXt.bat` again, or run `node scripts/start-local.cjs`.
- The helper Start button on http://127.0.0.1:54321 starts the dashboard when it is closed.

## Folder map

| Path | What it is |
|---|---|
| `server.js`, `lib/` | The RuXt server |
| `dist/` | The dashboard page |
| `launcher/` | The helper page on port 54321 |
| `scripts/` | Start, stop and agent-making scripts |
| `templates/` | Starting point for new agents |
| `agents/` | Agents the user adds (empty) |
| `data/` | The user's database and settings (created on first start) |
| `outputs/` | Files agents make |
