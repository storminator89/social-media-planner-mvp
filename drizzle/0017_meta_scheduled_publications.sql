CREATE TABLE meta_scheduled_publications (
  id TEXT PRIMARY KEY NOT NULL,
  site_origin TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  scheduled_at TEXT NOT NULL,
  scheduled_at_ms INTEGER NOT NULL,
  deadline_at_ms INTEGER NOT NULL,
  timezone TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('active', 'cancelled', 'expired', 'blocked')),
  reason TEXT,
  created_at_ms INTEGER NOT NULL CHECK(created_at_ms >= 0),
  updated_at_ms INTEGER NOT NULL CHECK(updated_at_ms >= created_at_ms),
  CHECK(scheduled_at_ms BETWEEN created_at_ms + 60000 AND created_at_ms + 2592000000),
  CHECK(deadline_at_ms = scheduled_at_ms + 7200000),
  CHECK((state = 'active') = (reason IS NULL)),
  FOREIGN KEY(id) REFERENCES meta_publications(id) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE INDEX meta_scheduled_publications_due ON meta_scheduled_publications(site_origin, scheduled_at_ms, id)
  WHERE state = 'active';
--> statement-breakpoint
CREATE INDEX meta_scheduled_publications_owner ON meta_scheduled_publications(site_origin, owner_id, scheduled_at_ms, id);
--> statement-breakpoint
CREATE TABLE meta_schedule_heartbeats (
  site_origin TEXT PRIMARY KEY NOT NULL,
  last_seen_at_ms INTEGER NOT NULL CHECK(last_seen_at_ms >= 0)
);
