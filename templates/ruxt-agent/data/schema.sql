-- Optional application state for the agent package.
-- UAM is separate and is managed by RuXt.

CREATE TABLE IF NOT EXISTS agent_state (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
