import {digest, generateSecret, idleAge, sessionAge, invitationAge} from './policy.mjs';

export async function beginSession(db, config, identity, now) {
  const {subjectHash, email, inviteHash} = identity;
  const token = generateSecret(),
    sessionHash = await digest(token),
    candidate = 'g_' + generateSecret();
  const open = config.registration === 'open' && !inviteHash;
  // D1 serializes batches. An invitation can create exactly one account,
  // even when different Google callbacks complete at the same instant.
  // Only an explicit operator bootstrap grant, created offline before an
  // operator exists, can promote a previously registered account.
  const statements = [
    db
      .prepare(
        `INSERT INTO domain_accounts (owner_id,subject_hash,email,role,created_ms,last_login_ms)
      SELECT ?,?,?,coalesce(i.role,'member'),?,?
      FROM (SELECT 1) LEFT JOIN domain_invites i ON i.invite_hash=? AND i.expires_ms>? AND i.granted_to IS NULL
      WHERE (?=1 OR (i.invite_hash IS NOT NULL AND (?<>'closed' OR i.role='operator')))
      ON CONFLICT(subject_hash) DO NOTHING`
      )
      .bind(candidate, subjectHash, email, now, now, inviteHash, now, Number(open), config.registration),
    db
      .prepare(
        `UPDATE domain_accounts SET role='operator' WHERE subject_hash=? AND disabled_ms IS NULL
      AND NOT EXISTS(SELECT 1 FROM domain_accounts WHERE role='operator')
      AND EXISTS(SELECT 1 FROM domain_invites WHERE invite_hash=? AND role='operator'
          AND expires_ms>? AND granted_to IS NULL)`
      )
      .bind(subjectHash, inviteHash, now),
    db
      .prepare(
        `DELETE FROM domain_sessions WHERE owner_id IN
      (SELECT owner_id FROM domain_accounts WHERE subject_hash=? AND role='operator')
      AND EXISTS(SELECT 1 FROM domain_invites WHERE invite_hash=? AND role='operator'
          AND expires_ms>? AND granted_to IS NULL)`
      )
      .bind(subjectHash, inviteHash, now),
    db
      .prepare(
        `UPDATE domain_invites SET granted_to=(SELECT owner_id FROM domain_accounts WHERE subject_hash=?)
      WHERE invite_hash=? AND granted_to IS NULL AND expires_ms>?
      AND EXISTS(SELECT 1 FROM domain_accounts WHERE subject_hash=? AND disabled_ms IS NULL
        AND (owner_id=? OR (role='operator' AND domain_invites.role='operator')))`
      )
      .bind(subjectHash, inviteHash, now, subjectHash, candidate),
    db
      .prepare(
        `UPDATE domain_accounts SET email=?,last_login_ms=?
      WHERE subject_hash=? AND disabled_ms IS NULL`
      )
      .bind(email, now, subjectHash),
    db
      .prepare(
        `INSERT INTO domain_sessions (session_hash,owner_id,started_ms,used_ms,expires_ms)
      SELECT ?,owner_id,?,?,? FROM domain_accounts WHERE subject_hash=? AND disabled_ms IS NULL`
      )
      .bind(sessionHash, now, now, now + sessionAge, subjectHash),
    db
      .prepare(
        `DELETE FROM domain_sessions WHERE session_hash IN
      (SELECT session_hash FROM domain_sessions
       WHERE owner_id=(SELECT owner_id FROM domain_accounts WHERE subject_hash=?)
       ORDER BY started_ms DESC,rowid DESC LIMIT -1 OFFSET 5)`
      )
      .bind(subjectHash)
  ];
  const results = await db.batch(statements);
  if (results.length !== statements.length || results.some(r => r.success === false)) throw Error('Login failed');
  // The final statement prunes older sessions. Require positive confirmation
  // of the session insert before issuing the account cookie.
  return results.at(-2).meta?.changes === 1 ? token : null;
}

export async function currentSession(db, token, now) {
  if (!token) return null;
  const sessionHash = await digest(token);
  const row = await db
    .prepare(
      `SELECT a.owner_id,a.role,a.email,s.started_ms,s.used_ms FROM domain_sessions s
      JOIN domain_accounts a ON a.owner_id=s.owner_id
      WHERE s.session_hash=? AND s.expires_ms>? AND s.used_ms>? AND a.disabled_ms IS NULL`
    )
    .bind(sessionHash, now, now - idleAge)
    .first();
  if (!row) return null;
  // Avoid a D1 write on every subresource of a page.
  if (row.used_ms < now - 5 * 60000) {
    const touch = await db
      .prepare('UPDATE domain_sessions SET used_ms=max(used_ms,?) WHERE session_hash=?')
      .bind(now, sessionHash)
      .run();
    if (touch.meta?.changes !== 1) return null;
  }
  return {
    owner: row.owner_id,
    role: row.role,
    email: row.email,
    started: row.started_ms,
    sessionHash,
    proof: await digest('takt-window-v1:' + token),
    scope: await digest('takt-browser-v1:' + row.owner_id)
  };
}

export async function endSession(db, session, everywhere, device) {
  const statements = [
    everywhere
      ? db.prepare('DELETE FROM domain_sessions WHERE owner_id=?').bind(session.owner)
      : db.prepare('DELETE FROM domain_sessions WHERE session_hash=?').bind(session.sessionHash)
  ];
  if (everywhere || device)
    statements.push(
      everywhere
        ? db.prepare('DELETE FROM delivery_alert_devices WHERE owner_id=?').bind(session.owner)
        : db.prepare('DELETE FROM delivery_alert_devices WHERE owner_id=? AND id=?').bind(session.owner, device)
    );
  await db.batch(statements);
}

export async function newInvite(db, session, now) {
  if (session.role !== 'operator') return null;
  const code = generateSecret();
  const result = await db
    .prepare(
      `INSERT INTO domain_invites(invite_hash,role,issued_ms,expires_ms)
    SELECT ?,'member',?,? WHERE (SELECT count(*) FROM domain_invites
      WHERE granted_to IS NULL AND expires_ms>?)<25
      AND EXISTS(SELECT 1 FROM domain_sessions WHERE session_hash=? AND owner_id=?)`
    )
    .bind(await digest(code), now, now + invitationAge, now, session.sessionHash, session.owner)
    .run();
  return result.meta?.changes === 1 ? code : null;
}

export async function cancelInvites(db, session) {
  if (session.role !== 'operator') return;
  await db.prepare("DELETE FROM domain_invites WHERE granted_to IS NULL AND role='member'").run();
}

export async function listAccess(db, session, now) {
  if (session.role !== 'operator') return null;
  const count = await db
    .prepare(
      `SELECT count(*) AS total FROM domain_invites
    WHERE granted_to IS NULL AND role='member' AND expires_ms>?`
    )
    .bind(now)
    .first();
  return {pending: count.total};
}

// Periodic cleanup is independent of browser sessions and of a successful
// delivery tick. No account or planner data is removed here.
export async function cleanIdentity(db, now) {
  await db.batch([
    db.prepare('DELETE FROM domain_sessions WHERE expires_ms<=? OR used_ms<=?').bind(now, now - idleAge),
    db.prepare('DELETE FROM domain_invites WHERE expires_ms<=? OR granted_to IS NOT NULL').bind(now),
    db.prepare('DELETE FROM domain_authorizations WHERE expires_ms<=?').bind(now),
    db.prepare('DELETE FROM domain_login_limits WHERE expires_ms<=?').bind(now)
  ]);
}

// The edge supplies CF-Connecting-IP. Never persist an IP address or trust
// client-controlled forwarding headers. Keep an independent ceiling per site.
export async function loginAllowed(db, request, now) {
  const minute = Math.floor(now / 60000);
  const group = Math.floor(minute / 10);
  const client = await digest(JSON.stringify([group, request.headers.get('CF-Connecting-IP') ?? 'local']));
  const bump = `INSERT INTO domain_login_limits (bucket,attempts,expires_ms) VALUES (?,1,?)
      ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 WHERE attempts<?`;
  const results = await db.batch([
    db.prepare(bump).bind('site:' + minute, (minute + 1) * 60000, 150),
    db.prepare(bump).bind(client, (group + 1) * 600000, 30)
  ]);
  return results.every(r => r.meta?.changes === 1);
}
