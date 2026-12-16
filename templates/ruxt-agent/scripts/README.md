# Package scripts

Put small, deterministic, reviewable helpers here. A script should validate its inputs, make its side effects explicit, return a machine-readable result, and never print secrets.

Reference scripts from `workflow.rwxb` by resource ID. The workflow loader validates that referenced script paths stay inside this directory; it does not execute arbitrary paths from user input.

When a tool window sends a selection back to chat, pass a small structured record to `attach-context.mjs`. The record should identify the project, tool, action, selected data, and verification time. Keep secrets and raw private file contents out of the handoff.
