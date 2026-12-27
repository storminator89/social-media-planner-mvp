import {OAUTH_HTTP_HEADERS} from '../oauth/http-primitives.mjs';
import {metaPublicationState} from './publication-history.mjs';
import {facebookReelMode, scheduleReceipt} from './schedule-store.mjs';

export const keyPattern = /^[a-f0-9]{64}$/;
export const mediaIdPattern = /^[A-Za-z0-9_-]{1,100}$/;
export const reviewWindow = 5 * 60 * 1000;

export const word = value => String(value ?? '');

export function json(value, status = 200) {
  return Response.json(value, {status, headers: OAUTH_HTTP_HEADERS});
}

export function fail(status, code) {
  return json({error: {code}}, status);
}

export function randomKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join(
    ''
  );
}

export async function hash(value) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    typeof value === 'string' ? new TextEncoder().encode(value) : value
  );
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export const publishingAvailable = env =>
  env.TAKT_META_ENABLED === 'true' && env.TAKT_META_PUBLISHING_ENABLED === 'true';
export const facebookScheduling = env =>
  publishingAvailable(env) && env.TAKT_FACEBOOK_NATIVE_SCHEDULING_ENABLED === 'true';
export const schedulingEnabled = env => publishingAvailable(env) && env.TAKT_META_SCHEDULING_ENABLED === 'true';

export function responseFor(row, {job = null, schedule = null, scheduleIssue = null} = {}) {
  if (job) return json(scheduleReceipt(job, row));
  const {id, provider, status, expires_at_ms, remote_id, warning} = row;
  if (status === 'review') {
    return json({
      id,
      provider,
      state: 'review',
      text: row.post_text,
      expiresAtMs: expires_at_ms,
      media: row.media_id
        ? {
            id: row.media_id,
            name: row.media_name,
            ...(row.media_kind === 'reel' || facebookReelMode(row) ? {kind: 'reel'} : {})
          }
        : null,
      target: {id: row.target_id, label: row.target_label},
      ...(schedule ? {schedule} : scheduleIssue ? {scheduleIssue} : {})
    });
  }
  const state = metaPublicationState(status);
  return json({
    id,
    provider,
    state,
    ...(remote_id ? {remoteId: remote_id} : {}),
    ...(warning && state === 'published' ? {warning} : {})
  });
}

export function targetInfo(connection, provider) {
  return provider === 'facebook'
    ? {id: connection.pageId, label: connection.pageName}
    : {
        id: connection.instagramAccountId,
        label: connection.instagramUsername ? '@' + connection.instagramUsername : 'Instagram'
      };
}
