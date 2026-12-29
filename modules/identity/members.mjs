import {opaquePattern} from './policy.mjs';

const memberId = value =>
  typeof value === 'string' && value.startsWith('g_') && opaquePattern.test(value.slice(2));

// Membership management never returns post data, provider access, Google
// subjects, invites or session identifiers. Page through at most 20 names.
export async function listMembers(db, session, after) {
  if (session.role !== 'operator' || (after !== '' && !memberId(after))) return null;
  const {results} = await db
    .prepare(
      `SELECT owner_id,email,disabled_ms,access_version FROM domain_accounts
      WHERE role='member' AND owner_id>? ORDER BY owner_id LIMIT 21`
    )
    .bind(after)
    .all();
  return {
    members: results.slice(0, 20).map(row => ({
      id: row.owner_id,
      email: row.email,
      blocked: row.disabled_ms !== null,
      version: row.access_version
    })),
    more: results.length > 20
  };
}

export async function setAccess(db, session, fields, now) {
  const id = fields.get('member'),
    action = fields.get('action'),
    version = fields.get('version');
  if (
    session.role !== 'operator' ||
    !memberId(id) ||
    !['block', 'enable'].includes(action) ||
    !/^[1-9]\d{0,9}$/.test(version) ||
    id === session.owner
  )
    return false;
  const block = action === 'block';
  // The domain_lock_member trigger handles session, device and pending job
  // revocation atomically. A stale tab cannot overwrite a more recent change.
  // D1 may count every affected row in meta.changes, including the trigger.
  // Confirm the one account's new revision directly instead.
  const result = await db
    .prepare(
      `UPDATE domain_accounts SET disabled_ms=?,access_version=access_version+1
    WHERE owner_id=? AND role='member' AND access_version=? AND (disabled_ms IS NULL)=?
      AND EXISTS(SELECT 1 FROM domain_sessions WHERE session_hash=? AND owner_id=? AND expires_ms>?)
    RETURNING owner_id,access_version`
    )
    .bind(block ? now : null, id, Number(version), Number(block), session.sessionHash, session.owner, now)
    .first();
  return result?.owner_id === id && result.access_version === Number(version) + 1;
}
