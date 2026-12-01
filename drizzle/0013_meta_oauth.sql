CREATE TABLE planner_meta_credentials (
  site_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  config_fingerprint TEXT NOT NULL CHECK (length(config_fingerprint) = 64),
  connection_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  user_id TEXT,
  page_id TEXT,
  page_name TEXT,
  instagram_account_id TEXT,
  instagram_username TEXT,
  expires_at_ms INTEGER,
  user_envelope TEXT,
  page_envelope TEXT,
  updated_at_ms INTEGER NOT NULL CHECK (updated_at_ms >= 0),
  PRIMARY KEY (site_id,owner_id),
  CHECK ((instagram_account_id IS NULL) = (instagram_username IS NULL)),
  CHECK (
    (user_id IS NOT NULL AND page_id IS NOT NULL AND page_name IS NOT NULL AND expires_at_ms IS NOT NULL
      AND user_envelope IS NOT NULL AND page_envelope IS NOT NULL)
    OR
    (user_id IS NULL AND page_id IS NULL AND page_name IS NULL AND instagram_account_id IS NULL AND expires_at_ms IS NULL
      AND user_envelope IS NULL AND page_envelope IS NULL)
  )
);
--> statement-breakpoint
CREATE TABLE planner_meta_oauth_states (
  site_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  state_hash TEXT NOT NULL CHECK (length(state_hash) = 64),
  browser_hash TEXT NOT NULL CHECK (length(browser_hash) = 64),
  config_fingerprint TEXT NOT NULL CHECK (length(config_fingerprint) = 64),
  expected_revision INTEGER NOT NULL CHECK (expected_revision >= 0),
  created_at_ms INTEGER NOT NULL CHECK (created_at_ms >= 0),
  expires_at_ms INTEGER NOT NULL,
  consumed_at_ms INTEGER,
  PRIMARY KEY (site_id,owner_id,state_hash),
  CHECK (expires_at_ms = created_at_ms + 300000),
  CHECK (consumed_at_ms IS NULL OR (consumed_at_ms >= created_at_ms AND consumed_at_ms < expires_at_ms))
);
--> statement-breakpoint
CREATE INDEX planner_meta_oauth_states_expiry ON planner_meta_oauth_states(site_id,owner_id,expires_at_ms);
