# RuXt agent starter template

This is the canonical starting point for a new RuXt agent package. It models an agent as a guided product with a permanent chat shell and developer-owned tools.

Copy this folder to `agents/<agent-slug>/`, then replace the placeholder identity, instructions, workflow steps, scripts, and UI. Keep the package small and declarative:

- `manifest.json` describes the installed agent, fixed project source, chat shell, and tool windows.
- `agent.md` is the canonical persona and operating contract.
- `AGENTS.md` and `CLAUDE.md` are adapters for coding tools.
- `workflow.rwxb` is the developer-authored workflow bundle. It controls project setup, buttons, tool windows, data handoff, verification, and feedback.
- `workspace/starter-project/` contains the product or application that this agent manages. RuXt copies it into a new chat project.
- `scripts/` contains package-owned helpers. Reference them by ID from the bundle.
- `data/schema.sql` is a versioned schema example. Mutable state must live outside the package directory.
- `ui/index.html` is the permanent chat shell. Tool windows in `ui/windows/` open over the shell and can return selected data to chat.
- RuXt creates the private `.uam` file automatically when the agent is installed. Do not ship a `.uam` file and do not write to it directly.

Validate the template from the repository root:

```sh
npm run validate-agent-template
```

## Workflow bundle

`workflow.rwxb` is JSON with a file-oriented extension so it remains easy to edit, diff, validate, and generate. It describes the project source, action buttons, inputs, transitions, tool windows, resources, data handoff, and verification rules. Scripts are referenced, not embedded or executed automatically by the workflow loader.

The permanent chat shell remains the user's home. A developer tool may open as a resizable window over that shell. A tool can send a structured selection back into the current chat so the user can ask the agent about it without losing context.

The runtime accepts both this format and the older `workflow.json` format. New agents should use `.rwxb`.

## Persistence boundary

There are four different kinds of state:

1. The fixed product source is copied from `workspace/starter-project` into the new chat project.
2. Project artifacts and tool results belong in the project workspace or `outputs/`.
3. Agent application data belongs in a RuXt-managed persistent data directory, with `data/schema.sql` as its schema source.
4. Agent learning belongs in the private `.uam` file created by RuXt under the dashboard data directory.

Never put credentials, secrets, or mutable databases in the package archive. Never treat UAM as a general application database.

## Feedback and memory

Show stars after a verified result. Store the rating and optional comment with the completed task. Promote only reusable, evidence-backed lessons into UAM. Keep one-time tool results, raw file listings, source code, credentials, and secret-file contents out of UAM.
