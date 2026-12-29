-- The endpoint is a capability. Keep only a one-way ID and an authenticated
-- envelope bound to the exact owner, origin, site and browser subscription.
CREATE TABLE delivery_alert_devices (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=43),
  site_origin TEXT NOT NULL,
  site_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  sealed TEXT NOT NULL CHECK(length(sealed) BETWEEN 24 AND 16384),
  approvals INTEGER NOT NULL CHECK(approvals IN (0,1)),
  created_at_ms INTEGER NOT NULL,
  checked_at_ms INTEGER,
  notified_at_ms INTEGER,
  tested_at_ms INTEGER,
  delivery_error INTEGER NOT NULL DEFAULT 0 CHECK(delivery_error IN (0,1)),
  last_issues TEXT NOT NULL DEFAULT '[]' CHECK(length(last_issues)<=96000),
  lease_id TEXT,
  lease_until_ms INTEGER,
  CHECK ((lease_id IS NULL)=(lease_until_ms IS NULL))
);
--> statement-breakpoint
CREATE INDEX delivery_alert_owner ON delivery_alert_devices(site_origin,site_id,owner_id,created_at_ms);
--> statement-breakpoint
CREATE INDEX delivery_alert_tick ON delivery_alert_devices(site_origin,site_id,checked_at_ms);
