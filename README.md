<p align="center"><img src="dist/ruxt-mark.png" width="96" alt="RuXt logo"></p>

<h1 align="center">RuXt</h1>

<p align="center"><b>A local-first AI agent dashboard.</b><br>
Run Codex, Claude Code, Cursor, Gemini and other AI tools as a team of agents, on your own computer.</p>

<p align="center">
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="MIT License"></a>
<img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-blue" alt="Windows and macOS">
</p>

![RuXt home](docs/images/1-home.jpg)

## What RuXt does

- **Agents with their own skills.** Each agent has a role, chats, memory and a page of its own.
- **Uses the AI tools you already have.** RuXt finds the AI command-line tools on your computer and uses them as its AI servers. You sign in to them yourself. RuXt never sees your password.
- **Local first.** Your agents, chats and files stay on your computer, in a SQLite database.
- **Planning room.** Share an idea; your agents debate it and give you a plan with owners and risks.
- **You stay in control.** Agents ask before they send, submit or delete anything.

| Planning room | An agent's own screen |
|---|---|
| ![Planning room](docs/images/4-planning.jpg) | ![Lucia Brennan, a maths tutor agent](docs/images/3-agent-lucia.jpg) |

Every agent can bring its own screen. Above: Lucia Brennan, a maths tutor agent from the RuXt Marketplace (agents are added separately; this repository starts with none).

## Install

**Most people:** download RuXt from [ruxt.org](https://ruxt.org). It includes everything it needs.

**From this repository** (for developers). You need Node.js 22 or newer and Python 3.10 or newer.

```bash
git clone <this repository> RuXt
cd RuXt
npm install
npm start
```

Then open http://127.0.0.1:12345. If your installed RuXt already uses that port, start this copy on another one:

```bash
PORT=12400 npm start
```

To install it the full way (starts when you sign in, adds the start helper on port 54321):

- **Mac:** `bash scripts/setup-from-folder.sh`
- **Windows:** `node scripts\ruxt-windows.cjs install`

A new RuXt starts with no agents. Add them from the dashboard, or make your own.

## Make your own agent

```bash
npm run create-agent -- --slug trip-planner --concept "Plans trips with day-by-day routes"
```

This makes a new agent in `agents/trip-planner`.

See [`templates/ruxt-agent`](templates/ruxt-agent) for the agent layout, and [`agents/AGENT_RUNTIME_TEMPLATE.md`](agents/AGENT_RUNTIME_TEMPLATE.md) for how agents run.

## Folder map

| Path | What it is |
|---|---|
| `server.js`, `lib/` | The RuXt server (Node.js) |
| `dist/` | The dashboard |
| `helper/` | The start helper (Python, port 54321) |
| `launcher/`, `desktop/` | RuXt Control Center and the recovery pages |
| `scripts/` | Install, start, stop and agent tools |
| `templates/` | Starting points for agents and starters |
| `data/`, `agents/`, `outputs/` | Your own database, agents and files (not in Git) |

## Contributing

Questions, bug reports and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Report security problems privately: see [SECURITY.md](SECURITY.md).

## License

RuXt's code is under the [MIT License](LICENSE). The RuXt name and logo are not part of that license: see [TRADEMARK.md](TRADEMARK.md).

RuXt uses AI tools made by other companies. Their names and logos belong to them, and RuXt is not made or endorsed by them.
