CREATE TABLE meta_publications (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  site_origin TEXT NOT NULL,
  provider TEXT NOT NULL CHECK(provider IN ('facebook','instagram')),
  connection_id TEXT NOT NULL,
  connection_revision INTEGER NOT NULL,
  target_id TEXT NOT NULL,
  target_label TEXT NOT NULL,
  post_text TEXT NOT NULL,
  media_id TEXT,
  media_name TEXT,
  media_hash TEXT,
  fingerprint TEXT NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('review','preparing','processing','sending','published','rejected','unconfirmed')),
  container_id TEXT,
  remote_id TEXT,
  warning TEXT,
  media_ticket_hash TEXT,
  media_ticket_expires_at_ms INTEGER
);
--> statement-breakpoint
CREATE INDEX meta_publications_content ON meta_publications(site_origin,owner_id,provider,target_id,fingerprint)
  WHERE status IN ('preparing','processing','sending','unconfirmed','published');
--> statement-breakpoint
CREATE UNIQUE INDEX meta_publications_media_ticket ON meta_publications(media_ticket_hash)
  WHERE media_ticket_hash IS NOT NULL;
