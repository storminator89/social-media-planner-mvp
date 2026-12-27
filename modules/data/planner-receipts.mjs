import {validateState} from './domain.mjs';
import {PlannerClientError} from './client.mjs';

// Only known application rejections prove that this save did not commit.
// Transient/proxy statuses and unfamiliar responses retain a bounded candidate,
// never a retry or a restoration right without a matching private server proof.
const DEFINITIVE_SAVE_REJECTIONS = new Set([
  '409:REVISION_CONFLICT',
  '409:STATE_SCHEMA_CHANGED',
  '401:SIGN_IN_REQUIRED',
  '403:CROSS_ORIGIN_REQUEST',
  '400:INVALID_JSON',
  '413:PAYLOAD_TOO_LARGE',
  '415:JSON_REQUIRED'
]);
// Property order is not meaningful in the UI projection; list order is.
export function sameData(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b))
    return false;
  const ak = Object.keys(a).sort(),
    bk = Object.keys(b).sort();
  return ak.length === bk.length && ak.every((key, index) => key === bk[index] && sameData(a[key], b[key]));
}
// The repository orders records and timestamps modified groups on save.
// Everything else in a split receipt must match the requested canonical state.
export function splitReceipt(state) {
  if (
    !state ||
    !Array.isArray(state.channels) ||
    !Array.isArray(state.media) ||
    !Array.isArray(state.posts) ||
    state.posts.some(post => !post || !Array.isArray(post.variants))
  )
    return null;
  const byId = values => values.map(value => structuredClone(value)).sort((a, b) => a.id.localeCompare(b.id));
  return {
    schemaVersion: state.schemaVersion,
    settings: state.settings,
    channels: byId(state.channels),
    media: byId(state.media),
    posts: byId(state.posts).map(post => {
      delete post.updatedAt;
      post.variants = byId(post.variants);
      return post;
    })
  };
}
const canonicalUtc = value =>
  typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
export function snapshotBookkeepingValid(state, prior) {
  if (state.revision === 0) return state.updatedAt === null && state.posts.length === 0;
  if (!canonicalUtc(state.updatedAt)) return false;
  const previous = new Map(prior?.posts.map(p => [p.id, p.updatedAt]));
  // createdAt can be imported from a different clock. Only server update
  // timestamps provide a reliable ordering for the same persisted record.
  return state.posts.every(
    p =>
      canonicalUtc(p.updatedAt) &&
      (p.updatedAt === state.updatedAt ||
        (p.updatedAt <= state.updatedAt && (!previous.has(p.id) || p.updatedAt >= previous.get(p.id))))
  );
}

export function error(message, code = 'UI_SCHEMA_UNSUPPORTED', status = 400) {
  throw new PlannerClientError(message, status, code);
}

export function scheduling(fn) {
  try {
    return fn();
  } catch (cause) {
    error(cause.message, cause.code ?? 'INVALID_SCHEDULE');
  }
}

export function uncertainWrite(cause, received) {
  return received || !DEFINITIVE_SAVE_REJECTIONS.has(cause?.status + ':' + cause?.code);
}

export function canonicalSnapshot(snapshot, code, message = 'Planung zuerst neu laden.') {
  const verified = scheduling(() => validateState(snapshot));
  if (!sameData(splitReceipt(snapshot), splitReceipt({...verified, media: snapshot.media}))) error(message, code);
}

// The response must describe exactly what was approved, including fields
// that the UI cannot display. Never accept a partially decoded collection.
export function confirmsChange(saved, prior, intended, strict) {
  try {
    if (!saved || saved.revision !== intended.revision + 1) return false;
    const receipt = splitReceipt(saved);
    if (!receipt || !sameData(receipt, splitReceipt({...intended, media: prior.media}))) return false;
    if (strict) {
      const verified = validateState(saved);
      return (
        snapshotBookkeepingValid(saved, prior) &&
        sameData(receipt, splitReceipt({...verified, media: saved.media}))
      );
    }
    return true;
  } catch {
    return false;
  }
}
