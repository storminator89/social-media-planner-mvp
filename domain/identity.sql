-- Provisioned after the planner migrations in a dedicated D1 database.
-- The provisioning command appends the installation row with the exact origin.
CREATE TABLE domain_installation (
  id INTEGER PRIMARY KEY CHECK(id=1),
  site_id TEXT NOT NULL UNIQUE,
  origin TEXT NOT NULL UNIQUE
);
CREATE TABLE domain_accounts (
  owner_id TEXT PRIMARY KEY NOT NULL,
  subject_hash TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('operator','member')),
  created_ms INTEGER NOT NULL,
  last_login_ms INTEGER NOT NULL,
  disabled_ms INTEGER,
  access_version INTEGER NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX domain_one_operator ON domain_accounts(role) WHERE role='operator';

CREATE TABLE domain_sessions (
  session_hash TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL REFERENCES domain_accounts(owner_id) ON DELETE CASCADE,
  started_ms INTEGER NOT NULL,
  used_ms INTEGER NOT NULL,
  expires_ms INTEGER NOT NULL
);
CREATE INDEX domain_session_expiry ON domain_sessions(expires_ms);
CREATE INDEX domain_session_owner ON domain_sessions(owner_id,started_ms DESC);

CREATE TABLE domain_invites (
  invite_hash TEXT PRIMARY KEY NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('operator','member')),
  issued_ms INTEGER NOT NULL,
  expires_ms INTEGER NOT NULL,
  granted_to TEXT REFERENCES domain_accounts(owner_id)
);
CREATE INDEX domain_invite_expiry ON domain_invites(expires_ms);

CREATE TABLE domain_authorizations (
  state_hash TEXT PRIMARY KEY NOT NULL,
  verifier_hash TEXT NOT NULL,
  client_id TEXT NOT NULL,
  nonce_hash TEXT NOT NULL,
  invite_hash TEXT,
  destination TEXT NOT NULL,
  expires_ms INTEGER NOT NULL
);
CREATE INDEX domain_authorization_expiry ON domain_authorizations(expires_ms);
CREATE TABLE domain_login_limits (
  bucket TEXT PRIMARY KEY NOT NULL,
  attempts INTEGER NOT NULL,
  expires_ms INTEGER NOT NULL
);
CREATE INDEX domain_limit_expiry ON domain_login_limits(expires_ms);

-- Runs inside the compare-and-set statement that disables access. A user
-- who is enabled again must explicitly reschedule. Provider-side schedules,
-- in-flight writes and receipts stay untouched.
CREATE TRIGGER domain_lock_member AFTER UPDATE OF disabled_ms ON domain_accounts
WHEN NEW.disabled_ms IS NOT NULL AND OLD.disabled_ms IS NULL AND NEW.role='member'
BEGIN
  DELETE FROM domain_sessions WHERE owner_id=NEW.owner_id;
  DELETE FROM delivery_alert_devices WHERE owner_id=NEW.owner_id;
  UPDATE social_publications SET state='cancelled',recorded_at_ms=MAX(recorded_at_ms,NEW.disabled_ms)
      WHERE owner_id=NEW.owner_id AND state='scheduled';
  UPDATE pinterest_publications SET state='cancelled',recorded_at_ms=MAX(recorded_at_ms,NEW.disabled_ms)
      WHERE owner_id=NEW.owner_id AND state='scheduled';
  UPDATE meta_scheduled_publications SET state='cancelled',reason='CANCELLED_BY_USER',
      updated_at_ms=MAX(updated_at_ms,NEW.disabled_ms)
      WHERE owner_id=NEW.owner_id AND state='active' AND EXISTS (
        SELECT 1 FROM meta_publications r WHERE r.id=meta_scheduled_publications.id
         AND r.owner_id=NEW.owner_id AND r.site_origin=meta_scheduled_publications.site_origin
         AND COALESCE(r.warning,'') NOT IN ('FACEBOOK_NATIVE','FACEBOOK_NATIVE_REEL')
         AND (r.status='review' OR (r.status='processing' AND COALESCE(r.warning,'')<>'FACEBOOK_REEL'))
      );
END;
