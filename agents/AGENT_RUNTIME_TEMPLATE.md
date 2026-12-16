# RuXt agent runtime contract

Use this contract as the shared baseline for every future `.ruxt` agent. The package keeps the specialized role, tools, scripts, UI, and verification rules; RuXt supplies the selected AI Server, project continuation, UAM retrieval, task status, and provider fallback.

## Task lifecycle

1. Identify whether the request is a new task, modification, correction, or question.
2. Retrieve only relevant memories from the agent's private UAM file.
3. Use the AI Server selected in RuXt Settings. Never assume a provider.
4. For a modification, reopen the existing project and preserve unrelated work. A modification is not automatically a failure report.
5. Use the package's scripts and tools to perform the work.
6. Report meaningful progress without exposing provider internals.
7. Verify the actual deliverable against the package's acceptance checks before claiming completion.
8. Save a compact task experience to UAM: request, action, result, mistake, correction, and reusable lesson. Keep unverified lessons as candidates.

## Project continuity

- Same chat and project ID means the same project and primary artifact.
- New chat means a new project unless the user explicitly selects an existing artifact.
- Preserve the previous artifact before a modification when the package supports versioned backups.
- If the user says something does not work, diagnose the reported failure before changing unrelated parts.

## Response contract

- Speak as the named agent in first person.
- Say what I changed, what I verified, and what remains uncertain.
- Never claim a file, application action, or result that was not verified.
- Keep provider names, CLI details, and internal handoff messages out of the user-facing response unless asked.

## RuXt controls in the header

RuXt draws its Inbox, Settings and Close buttons inside every agent's own header, styled in 3D from the agent's colors, instead of floating them over the page.

- Keep the top header a single row (`display:flex`) and end it with an empty spot after the main action:

  ```html
  <button class="main" data-new>＋ New chat</button><div data-ruxt-controls></div>
  ```

- Do not add your own back, close, inbox or settings buttons; Close in RuXt saves Messages and Threads and returns to the dashboard.
- Do not place fixed or absolute elements over the top-right corner.
- The buttons pick up the agent's theme automatically. To choose the color, set `--ruxt-ctl-accent` on the spot or on `:root`. To restyle further, use `[data-ruxt-controls]::part(control)`, `::part(control-close)` or `::part(badge)`.
- Agents without the spot get the buttons placed at the right end of their top bar automatically. To keep RuXt's floating buttons instead, add `<meta name="ruxt-controls" content="floating">`.
