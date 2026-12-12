-- Interactive Reddit submissions only. No pending/scheduled state, refresh jobs or external rules archive.
CREATE TABLE reddit_publications (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=43),
  provider TEXT NOT NULL CHECK(provider='reddit'),
  site_origin TEXT NOT NULL,
  site_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  connection_id TEXT NOT NULL,
  connection_revision INTEGER NOT NULL CHECK(connection_revision>0),
  target_subject TEXT NOT NULL,
  target_label TEXT NOT NULL,
  post_text TEXT NOT NULL,
  post_title TEXT NOT NULL,
  community TEXT NOT NULL CHECK(length(community) BETWEEN 2 AND 21),
  flair_id TEXT,
  flair_text TEXT,
  nsfw INTEGER NOT NULL CHECK(nsfw IN (0,1)),
  spoiler INTEGER NOT NULL CHECK(spoiler IN (0,1)),
  policy_id TEXT NOT NULL CHECK(length(policy_id)=64),
  post_digest TEXT NOT NULL CHECK(length(post_digest)=64),
  source_title TEXT,
  source_post_id TEXT,
  source_variant_id TEXT,
  source_channel_id TEXT,
  source_revision INTEGER,
  state TEXT NOT NULL CHECK(state IN ('review','sending','published','rejected','unconfirmed')),
  review_until_ms INTEGER NOT NULL,
  recorded_at_ms INTEGER NOT NULL,
  scheduled_at TEXT CHECK(scheduled_at IS NULL),
  due_at_ms INTEGER CHECK(due_at_ms IS NULL),
  timezone TEXT CHECK(timezone IS NULL),
  remote_id TEXT,
  CHECK ((source_post_id IS NULL AND source_variant_id IS NULL AND source_channel_id IS NULL AND source_revision IS NULL AND source_title IS NULL)
    OR (source_post_id IS NOT NULL AND source_variant_id IS NOT NULL AND source_channel_id IS NOT NULL AND source_revision IS NOT NULL AND source_title IS NOT NULL)),
  CHECK ((flair_id IS NULL)=(flair_text IS NULL)),
  CHECK ((state='published')=(remote_id IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX reddit_publications_history ON reddit_publications(site_origin,owner_id,site_id,recorded_at_ms DESC);
--> statement-breakpoint
CREATE INDEX reddit_publications_target ON reddit_publications(site_origin,owner_id,site_id,target_subject,post_digest,state);
