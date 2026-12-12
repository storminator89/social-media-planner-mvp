-- TikTok's inbox handoff is a one-off user action. A notification is not a published video.
CREATE TABLE tiktok_publications (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=43),
  provider TEXT NOT NULL CHECK(provider='tiktok'),
  site_origin TEXT NOT NULL,
  site_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  connection_id TEXT NOT NULL,
  connection_revision INTEGER NOT NULL CHECK(connection_revision>0),
  target_subject TEXT NOT NULL,
  target_label TEXT NOT NULL,
  post_text TEXT NOT NULL,
  media_id TEXT NOT NULL,
  media_name TEXT NOT NULL,
  media_type TEXT NOT NULL CHECK(media_type IN ('video/mp4','video/webm')),
  media_size INTEGER NOT NULL CHECK(media_size BETWEEN 1 AND 8388608),
  media_digest TEXT NOT NULL CHECK(length(media_digest)=64),
  media_origin TEXT NOT NULL,
  source_post_id TEXT,
  source_variant_id TEXT,
  source_channel_id TEXT,
  source_revision INTEGER,
  state TEXT NOT NULL CHECK(state IN ('review','sending','processing','inbox','published','rejected','unconfirmed','cancelled')),
  review_until_ms INTEGER NOT NULL,
  recorded_at_ms INTEGER NOT NULL,
  scheduled_at TEXT CHECK(scheduled_at IS NULL),
  due_at_ms INTEGER CHECK(due_at_ms IS NULL),
  timezone TEXT CHECK(timezone IS NULL),
  remote_id TEXT CHECK(remote_id IS NULL OR length(remote_id) BETWEEN 1 AND 64),
  started_at_ms INTEGER,
  ticket_hash TEXT UNIQUE CHECK(ticket_hash IS NULL OR length(ticket_hash)=64),
  ticket_until_ms INTEGER,
  last_check_ms INTEGER,
  cancel_requested_ms INTEGER,
  CHECK ((source_post_id IS NULL AND source_variant_id IS NULL AND source_channel_id IS NULL AND source_revision IS NULL)
    OR (source_post_id IS NOT NULL AND source_variant_id IS NOT NULL AND source_channel_id IS NOT NULL AND source_revision IS NOT NULL)),
  CHECK ((state='review')=(started_at_ms IS NULL)),
  CHECK (state NOT IN ('processing','inbox','published','cancelled') OR remote_id IS NOT NULL),
  CHECK ((ticket_hash IS NULL AND ticket_until_ms IS NULL)
    OR (ticket_hash IS NOT NULL AND ticket_until_ms IS NOT NULL AND started_at_ms IS NOT NULL
      AND state IN ('sending','processing') AND ticket_until_ms BETWEEN started_at_ms AND started_at_ms+3600000 AND cancel_requested_ms IS NULL))
);
--> statement-breakpoint
CREATE INDEX tiktok_publications_history ON tiktok_publications(site_origin,owner_id,site_id,recorded_at_ms DESC);
--> statement-breakpoint
CREATE INDEX tiktok_publications_target ON tiktok_publications(site_origin,owner_id,site_id,target_subject,media_digest,state);
--> statement-breakpoint
CREATE INDEX tiktok_publications_usage ON tiktok_publications(site_origin,owner_id,site_id,target_subject,started_at_ms);
