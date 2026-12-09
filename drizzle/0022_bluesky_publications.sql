CREATE TABLE bluesky_publications (
  id TEXT PRIMARY KEY NOT NULL,
  site_origin TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  target_did TEXT NOT NULL,
  target_handle TEXT NOT NULL,
  pds_origin TEXT NOT NULL,
  record_key TEXT NOT NULL,
  post_text TEXT NOT NULL,
  source_post_id TEXT,
  source_channel_id TEXT,
  source_revision INTEGER,
  status TEXT NOT NULL CHECK (status IN ('review','sending','published','unconfirmed')),
  reviewed_at_ms INTEGER NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  sent_at_ms INTEGER,
  CHECK ((source_post_id IS NULL AND source_channel_id IS NULL AND source_revision IS NULL)
    OR (source_post_id IS NOT NULL AND source_channel_id IS NOT NULL AND source_revision IS NOT NULL)),
  UNIQUE (target_did,record_key)
);
--> statement-breakpoint
CREATE INDEX bluesky_publications_history
  ON bluesky_publications (site_origin,owner_id,sent_at_ms DESC,id DESC)
  WHERE status<>'review';
