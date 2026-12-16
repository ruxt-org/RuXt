# Agent data

Commit schemas and migrations here, not mutable databases or secrets. RuXt-managed runtime state should live outside the installed package so upgrading the package cannot erase it. Scope application state by agent and project where possible.

The private `.uam` file is created automatically by RuXt when this agent is installed. It stores learning and experience; it is not a general-purpose application database and must not be edited directly by package scripts.

Tool-window selections are short-lived project context. Store only the structured record needed for the current question or action. Save reusable lessons from verified results to UAM through the workflow feedback step.
