-- One review becomes at most one public write. Keep final receipts across edits and disconnects.
CREATE TABLE social_publications (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=43),
  provider TEXT NOT NULL CHECK(provider IN ('linkedin','threads')),
  site_origin TEXT NOT NULL,
  site_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  connection_id TEXT NOT NULL,
  connection_revision INTEGER NOT NULL CHECK(connection_revision>0),
  target_subject TEXT NOT NULL,
  target_label TEXT NOT NULL,
  post_text TEXT NOT NULL,
  source_post_id TEXT,
  source_variant_id TEXT,
  source_channel_id TEXT,
  source_revision INTEGER,
  state TEXT NOT NULL CHECK(state IN ('review','scheduled','sending','published','rejected','unconfirmed','blocked','cancelled','expired')),
  review_until_ms INTEGER NOT NULL,
  recorded_at_ms INTEGER NOT NULL,
  scheduled_at TEXT,
  due_at_ms INTEGER,
  timezone TEXT,
  remote_id TEXT,
  CHECK ((source_post_id IS NULL AND source_variant_id IS NULL AND source_channel_id IS NULL AND source_revision IS NULL)
    OR (source_post_id IS NOT NULL AND source_variant_id IS NOT NULL AND source_channel_id IS NOT NULL AND source_revision IS NOT NULL)),
  CHECK ((scheduled_at IS NULL AND due_at_ms IS NULL AND timezone IS NULL AND state<>'scheduled')
    OR (scheduled_at IS NOT NULL AND due_at_ms IS NOT NULL AND timezone IS NOT NULL AND source_variant_id IS NOT NULL)),
  CHECK ((state='published')=(remote_id IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX social_publications_history ON social_publications(site_origin,owner_id,recorded_at_ms DESC);
--> statement-breakpoint
CREATE INDEX social_publications_target ON social_publications(site_origin,owner_id,provider,target_subject,state);
--> statement-breakpoint
CREATE INDEX social_publications_due ON social_publications(site_origin,site_id,provider,due_at_ms) WHERE state='scheduled';
--> statement-breakpoint
CREATE TABLE social_schedule_heartbeats (
  site_origin TEXT NOT NULL,
  site_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK(provider IN ('linkedin','threads')),
  last_seen_at_ms INTEGER NOT NULL,
  PRIMARY KEY(site_origin,site_id,provider)
);
