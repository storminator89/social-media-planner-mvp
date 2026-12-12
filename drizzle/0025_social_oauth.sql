CREATE TABLE planner_social_oauth_states (
  site_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK(provider IN ('threads','tiktok','pinterest','reddit','instagram')),
  state_hash TEXT NOT NULL CHECK(length(state_hash)=64),
  browser_hash TEXT NOT NULL CHECK(length(browser_hash)=64),
  config_fingerprint TEXT NOT NULL CHECK(length(config_fingerprint)=64),
  expected_revision INTEGER NOT NULL CHECK(expected_revision>=0),
  created_at_ms INTEGER NOT NULL,
  expires_at_ms INTEGER NOT NULL CHECK(expires_at_ms=created_at_ms+300000),
  PRIMARY KEY(site_id,owner_id,provider,state_hash)
);
--> statement-breakpoint
CREATE INDEX planner_social_login_expiry ON planner_social_oauth_states(site_id,owner_id,provider,expires_at_ms);
--> statement-breakpoint
CREATE TABLE planner_social_credentials (
  site_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK(provider IN ('threads','tiktok','pinterest','reddit','instagram')),
  config_fingerprint TEXT NOT NULL CHECK(length(config_fingerprint)=64),
  revision INTEGER NOT NULL CHECK(revision>0),
  connection_id TEXT,
  subject TEXT,
  label TEXT,
  expires_at_ms INTEGER,
  access_envelope TEXT,
  refresh_expires_at_ms INTEGER,
  refresh_envelope TEXT,
  PRIMARY KEY(site_id,owner_id,provider),
  CHECK ((refresh_envelope IS NULL)=(refresh_expires_at_ms IS NULL)),
  CHECK ((connection_id IS NULL AND subject IS NULL AND label IS NULL AND expires_at_ms IS NULL AND access_envelope IS NULL AND refresh_envelope IS NULL)
    OR (connection_id IS NOT NULL AND subject IS NOT NULL AND label IS NOT NULL AND expires_at_ms IS NOT NULL AND access_envelope IS NOT NULL))
);
--> statement-breakpoint
-- Expose just the fields needed for publication revision/expiry checks.
CREATE VIEW planner_instagram_login_credentials AS
  SELECT site_id,owner_id,connection_id,revision,expires_at_ms,subject AS instagram_account_id,NULL AS page_id
  FROM planner_social_credentials WHERE provider='instagram' AND connection_id IS NOT NULL;
