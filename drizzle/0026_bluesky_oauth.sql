CREATE TABLE bluesky_oauth_states (
  site_origin TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  state_hash TEXT NOT NULL CHECK(length(state_hash)=64),
  browser_hash TEXT NOT NULL CHECK(length(browser_hash)=64),
  expected_revision INTEGER NOT NULL CHECK(expected_revision>=0),
  expires_at_ms INTEGER NOT NULL CHECK(expires_at_ms>0),
  envelope TEXT NOT NULL,
  PRIMARY KEY(site_origin,owner_id,state_hash)
);
--> statement-breakpoint
CREATE INDEX bluesky_oauth_state_expiry ON bluesky_oauth_states(site_origin,owner_id,expires_at_ms);
--> statement-breakpoint
CREATE TABLE bluesky_oauth_credentials (
  site_origin TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  scope TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>0),
  connection_id TEXT,
  expires_at_ms INTEGER,
  refresh_claim_ms INTEGER,
  envelope TEXT,
  PRIMARY KEY(site_origin,owner_id),
  CHECK ((connection_id IS NULL AND expires_at_ms IS NULL AND envelope IS NULL AND refresh_claim_ms IS NULL)
    OR (connection_id IS NOT NULL AND expires_at_ms IS NOT NULL AND expires_at_ms>0 AND envelope IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE bluesky_publications ADD COLUMN oauth_connection_id TEXT;
