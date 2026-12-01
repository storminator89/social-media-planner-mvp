ALTER TABLE meta_publications ADD COLUMN automation_review INTEGER NOT NULL DEFAULT 0 CHECK(automation_review IN (0, 1));
--> statement-breakpoint
CREATE TABLE meta_scheduled_publications_next (
  id TEXT PRIMARY KEY NOT NULL,
  site_origin TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  scheduled_at TEXT NOT NULL,
  scheduled_at_ms INTEGER NOT NULL CHECK(scheduled_at_ms >= 0),
  deadline_at_ms INTEGER NOT NULL,
  timezone TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('active', 'cancelled', 'expired', 'blocked')),
  reason TEXT,
  created_at_ms INTEGER NOT NULL CHECK(created_at_ms >= 0),
  updated_at_ms INTEGER NOT NULL CHECK(updated_at_ms >= created_at_ms),
  dispatch_immediate INTEGER NOT NULL DEFAULT 0 CHECK(dispatch_immediate IN (0, 1)),
  CHECK(
    (dispatch_immediate = 0 AND scheduled_at_ms BETWEEN created_at_ms + 60000 AND created_at_ms + 2592000000) OR
    (dispatch_immediate = 1 AND scheduled_at_ms BETWEEN created_at_ms - 120000 AND created_at_ms)
  ),
  CHECK(deadline_at_ms = scheduled_at_ms + 7200000),
  CHECK((state = 'active') = (reason IS NULL)),
  FOREIGN KEY(id) REFERENCES meta_publications(id) ON DELETE RESTRICT
);
--> statement-breakpoint
INSERT INTO meta_scheduled_publications_next (
  id, site_origin, owner_id, scheduled_at, scheduled_at_ms, deadline_at_ms, timezone, state,
  reason, created_at_ms, updated_at_ms
)
SELECT id, site_origin, owner_id, scheduled_at, scheduled_at_ms, deadline_at_ms, timezone, state,
  reason, created_at_ms, updated_at_ms
FROM meta_scheduled_publications;
--> statement-breakpoint
DROP TABLE meta_scheduled_publications;
--> statement-breakpoint
ALTER TABLE meta_scheduled_publications_next RENAME TO meta_scheduled_publications;
--> statement-breakpoint
CREATE INDEX meta_scheduled_publications_due ON meta_scheduled_publications(site_origin, scheduled_at_ms, id)
  WHERE state = 'active';
--> statement-breakpoint
CREATE INDEX meta_scheduled_publications_owner ON meta_scheduled_publications(site_origin, owner_id, scheduled_at_ms, id);
