CREATE TABLE planner_meta_oauth_targets (
  site_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  state_hash TEXT NOT NULL,
  selection_hash TEXT NOT NULL CHECK (length(selection_hash) = 64),
  user_id TEXT NOT NULL,
  grant_expires_at_ms INTEGER NOT NULL CHECK (grant_expires_at_ms > 0),
  targets_json TEXT NOT NULL CHECK (json_valid(targets_json) AND json_type(targets_json) = 'array' AND json_array_length(targets_json) BETWEEN 2 AND 500),
  user_envelope TEXT NOT NULL,
  PRIMARY KEY (site_id,owner_id,selection_hash),
  UNIQUE (site_id,owner_id,state_hash),
  FOREIGN KEY (site_id,owner_id,state_hash) REFERENCES planner_meta_oauth_states(site_id,owner_id,state_hash) ON DELETE CASCADE
);
