# RuXt — instructions for AI coding tools (Codex, Claude Code, Cursor, Gemini, Copilot…)

RuXt is a local-first AI agent dashboard. This folder is a fresh install: no agents, no data.

Read `RUXT_HANDOFF.md` first, then install and start RuXt for the user.

Rules:
- The published app listens on http://127.0.0.1:12345. The start helper listens on http://127.0.0.1:54321. Never stop, replace or reuse those ports for anything else.
- Never delete or reset `data/`. It holds the user's database once RuXt has run.
- Do not create agents, sample data or accounts unless the user asks.
- Do not open extra browser tabs. Tell the user the address instead.
- Install AI command-line tools only when the user asks; they can also do it from Settings → AI Servers.
