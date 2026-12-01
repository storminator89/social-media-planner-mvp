CREATE TABLE planner_automation_requests (
  owner_id TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  request_digest TEXT NOT NULL,
  post_id TEXT NOT NULL,
  post_digest TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('draft','plan','schedule','publish')),
  created_at TEXT NOT NULL,
  scheduled_at TEXT,
  targets_json TEXT NOT NULL,
  PRIMARY KEY (owner_id,key_hash),
  UNIQUE (owner_id,post_id),
  FOREIGN KEY (owner_id) REFERENCES planner_profiles(owner_id) ON DELETE CASCADE
);
