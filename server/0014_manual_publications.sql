CREATE TABLE planner_manual_publications (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  post_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  confirmed_at TEXT NOT NULL,
  url TEXT CHECK (url IS NULL OR length(url) BETWEEN 1 AND 2048),
  PRIMARY KEY (owner_id, id),
  UNIQUE (owner_id, post_id, channel_id),
  FOREIGN KEY (owner_id) REFERENCES planner_profiles(owner_id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX planner_manual_publications_owner_history ON planner_manual_publications(owner_id, confirmed_at DESC, id);
