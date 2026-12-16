# Agent-managed workspace

This directory contains the developer-owned product source that the agent manages. RuXt should copy the selected source into the new chat project before the first task. The package source remains a reusable baseline.

Keep mutable project state in the copied project. A new chat receives a new copy. An existing chat continues using its current copy and its verified artifacts.
