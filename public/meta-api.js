import {scheduleIssueMessage} from './schedule-feedback.js';
import {boundedRequest} from './request-deadline.js';
import {isSavedImage} from './saved-images.js';
import {metaMediaLimit} from './data-client/planner-targets.mjs';
const OAUTH = '/api/providers/meta/oauth/';
const INSTAGRAM_OAUTH = '/api/providers/instagram/oauth/';
const PUBLISHING = '/api/providers/meta/publishing/';
const PLATFORM = {facebook: 'Facebook', instagram: 'Instagram'};
const missingStorage = 'Instagram · Medienspeicher fehlt';
const ID = /^[A-Za-z0-9_-]{1,100}$/;
const ACCOUNT_ID = /^\d{1,40}$/;
const RECEIPT_ID = /^[a-f0-9]{64}$/;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const REASON = /^[A-Z0-9_]{1,80}$/;
const REMOTE_ID = /^\d{1,40}(?:_\d{1,40})?$/;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const string = (value, pattern) => typeof value === 'string' && pattern.test(value);
const label = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 255;
const timestamp = value => Number.isSafeInteger(value) && value > 0;
const invalid = () => Error('Ungültige Serverantwort.');

export function metaSavedMedia(records) {
  if (!Array.isArray(records)) throw invalid();
  const result = new Map(),
    blocked = new Set();
  for (const record of records) {
    if (!object(record) || !string(record.id, ID)) continue;
    if (result.has(record.id)) blocked.add(record.id);
    const media = {
      id: record.id,
      url: record.url,
      name: record.filename,
      type: record.mimeType,
      alt: record.altText
    };
    const reel =
      media.type === 'video/mp4' &&
      media.url === '/api/planner/media/' + media.id &&
      typeof media.alt === 'string' &&
      media.alt.length <= 2000;
    if (
      Object.hasOwn(record, 'dataUrl') ||
      !(reel || isSavedImage(media)) ||
      !label(media.name) ||
      !Number.isSafeInteger(record.size) ||
      record.size < 1 ||
      record.size > metaMediaLimit(media.type)
    )
      blocked.add(record.id);
    else result.set(media.id, media);
  }
  for (const id of blocked) result.delete(id);
  return result;
}

export function readMetaSchedule(value) {
  if (
    !object(value) ||
    !string(value.scheduledAt, INSTANT) ||
    !Number.isFinite(Date.parse(value.scheduledAt)) ||
    new Date(value.scheduledAt).toISOString() !== value.scheduledAt ||
    !label(value.timezone) ||
    value.timezone.length > 100 ||
    /^[+-]/.test(value.timezone)
  )
    throw invalid();
  try {
    new Intl.DateTimeFormat('de-DE', {timeZone: value.timezone});
  } catch {
    throw invalid();
  }
  return {
    scheduledAt: value.scheduledAt,
    timezone: value.timezone,
    ...(value.nativeFacebook === true ? {nativeFacebook: true} : value.hourly === true ? {hourly: true} : {})
  };
}

// Only an exact server confirmation can authorize the stored planner time.
// The original slot remains useful even when automatic sending is unavailable.
export function readMetaReviewSchedule(value, planned) {
  const slot = planned ? readMetaSchedule(planned) : null;
  const candidate = Object.hasOwn(value, 'schedule') ? readMetaSchedule(value.schedule) : null;
  const issue = Object.hasOwn(value, 'scheduleIssue');
  if ((candidate && !slot) || (issue && (!slot || candidate))) throw invalid();
  const schedule =
    candidate && candidate.scheduledAt === slot.scheduledAt && candidate.timezone === slot.timezone
      ? candidate
      : null;
  const message = issue ? scheduleIssueMessage(value.scheduleIssue) : '';
  return {
    planned: slot,
    schedule,
    scheduleMessage: slot && !schedule ? message || scheduleIssueMessage('unavailable') : ''
  };
}

function readPreview(value, input, account, now, planned, media) {
  const targetId = input.provider === 'facebook' ? account.pageId : account.instagramAccountId;
  const expectedKind = media?.type === 'video/mp4' ? 'reel' : undefined;
  if (
    !object(value) ||
    !string(value.id, RECEIPT_ID) ||
    value.state !== 'review' ||
    value.provider !== input.provider ||
    value.text !== input.text ||
    !timestamp(value.expiresAtMs) ||
    value.expiresAtMs <= now ||
    !object(value.target) ||
    !targetId ||
    value.target.id !== targetId ||
    !label(value.target.label) ||
    !(
      (input.mediaId === null && value.media === null) ||
      (object(value.media) &&
        value.media.id === input.mediaId &&
        value.media.kind === expectedKind &&
        label(value.media.name))
    )
  )
    throw invalid();
  return {
    id: value.id,
    provider: value.provider,
    text: value.text,
    media: value.media ? {id: value.media.id, name: value.media.name} : null,
    target: {id: value.target.id, label: value.target.label},
    expiresAtMs: value.expiresAtMs,
    ...readMetaReviewSchedule(value, planned)
  };
}

export function readMetaReceipt(value, id, {statusRead = false, expectedSchedule = null} = {}) {
  const states = ['published', 'processing', 'unconfirmed', 'rejected'];
  const scheduled = value?.scheduled === true;
  if (scheduled) states.push('scheduled', 'cancelled', 'expired', 'blocked');
  else if (statusRead) states.push('review');
  if (
    !object(value) ||
    value.id !== id ||
    !states.includes(value.state) ||
    (value.remoteId != null && !string(value.remoteId, REMOTE_ID)) ||
    (value.state === 'published' && !string(value.remoteId, REMOTE_ID))
  )
    throw invalid();
  const {state, remoteId, warning} = value;
  if (!scheduled) {
    if (expectedSchedule) throw invalid();
    return {
      id,
      state,
      remoteId: remoteId ?? null,
      warning,
      schedule: null,
      ...(state === 'processing' && value.provider === 'facebook' ? {provider: 'facebook'} : {})
    };
  }
  const {provider, reason} = value;
  const schedule = readMetaSchedule(value);
  const remotePattern =
    provider === 'facebook' && warning !== 'FACEBOOK_REEL' ? /^\d{1,40}_\d{1,40}$/ : ACCOUNT_ID;
  if (
    !Object.hasOwn(PLATFORM, provider) ||
    (state === 'published' && !string(remoteId, remotePattern)) ||
    (state !== 'published' && remoteId != null) ||
    (reason != null && !string(reason, REASON)) ||
    (expectedSchedule &&
      (provider !== expectedSchedule.provider ||
        schedule.scheduledAt !== expectedSchedule.scheduledAt ||
        schedule.timezone !== expectedSchedule.timezone))
  )
    throw invalid();
  return {
    id,
    state,
    remoteId: remoteId ?? null,
    warning,
    schedule: {...schedule, provider},
    reason: reason ?? null
  };
}

const scheduleErrors = {
  META_FACEBOOK_REEL_TOO_FAR: scheduleIssueMessage('reel_too_far'),
  META_FACEBOOK_TOO_SOON: scheduleIssueMessage('facebook_too_soon'),
  META_SCHEDULING_UNAVAILABLE: scheduleIssueMessage('unavailable'),
  META_SCHEDULE_TOO_SOON: scheduleIssueMessage('too_soon'),
  META_SCHEDULE_TOO_FAR: scheduleIssueMessage('too_late'),
  META_SCHEDULE_ACCESS_EXPIRES: scheduleIssueMessage('access_expires')
};
const errors = {
  FACEBOOK_EDIT_CONFLICT:
    'Der Beitrag wurde zwischenzeitlich geändert. Sichere deinen Entwurf und rufe den Status neu ab.',
  FACEBOOK_EDIT_DENIED:
    'Facebook hat die Änderung abgelehnt. Prüfe den Seitenzugriff und ob der Beitrag bearbeitbar ist.',
  FACEBOOK_READ_FAILED: 'Der aktuelle Facebook-Text ist nicht verfügbar.',
  FACEBOOK_EDIT_UNCONFIRMED: 'Änderung nicht bestätigt. Bitte Status erneut abrufen.',
  META_REPLY_PERMISSION:
    'Facebook benötigt pages_manage_engagement. Gib das Recht in der Meta-App frei und verbinde die Seite erneut.',
  META_COMMENT_CHANGED: 'Der Kommentar wurde geändert oder erlaubt keine Antwort. Aktualisiere den Beitrag.',
  META_COMMENT_PERMISSION:
    'Facebook hat den Zugriff auf Kommentare verweigert. Prüfe pages_read_user_content in der Meta-App und verbinde die Seite erneut.',
  META_COMMENTS_DISABLED: 'Der Kommentarabruf ist deaktiviert.',
  META_COMMENT_NOT_FOUND: 'Der Beitrag gehört nicht zur verbundenen Seite.',
  ...scheduleErrors,
  ACCOUNT_REQUIRED: 'Verbinde die Facebook-Seite erneut.',
  CONNECTION_REQUIRED: 'Verbinde die Facebook-Seite.',
  IG_ACCOUNT_REQUIRED: 'Verknüpfe ein Instagram-Profikonto mit dieser Seite.',
  MEDIA_NOT_FOUND: 'Medium nicht verfügbar. Wähle ein anderes.',
  INVALID_MEDIA: 'Dieses Dateiformat ist für das Ziel nicht verfügbar.',
  INSTAGRAM_MEDIA_REQUIRED: 'Wähle für Instagram ein JPG oder ein MP4-Reel.',
  CONTENT_REQUIRED: 'Ergänze einen Text oder wähle ein Medium.',
  TEXT_TOO_LONG: 'Kürze den Beitragstext.',
  META_PUBLISHING_DISABLED: 'Versand nicht freigeschaltet.',
  META_INSTAGRAM_MEDIA_DISABLED: 'Instagram-Medienabruf nicht freigeschaltet.',
  META_INSTAGRAM_UNAVAILABLE:
    'Kein passendes Instagram-Konto. Gib bei Facebook eine Seite mit verknüpftem Instagram-Profikonto frei.',
  META_DUPLICATE: 'Diesen Beitrag findest du bereits im Versandverlauf.',
  META_CONNECTION_REQUIRED: 'Verbinde dein Meta-Konto erneut.',
  META_CONNECTION_CHANGED: 'Verbindung geändert. Prüfe den Status.',
  META_PUBLICATION_PENDING: 'Ein Versand ist noch offen. Versuche es danach erneut.',
  META_SELECTION_EXPIRED: 'Auswahl abgelaufen. Melde dich erneut bei Facebook an.',
  META_SELECTION_FAILED: 'Seite konnte nicht verbunden werden. Melde dich erneut bei Facebook an.',
  META_TARGET_MISMATCH: 'Die Seite hat sich geändert. Melde dich erneut bei Facebook an.',
  META_SCOPES_MISSING: 'Erlaube Takt, Beiträge auf deiner Facebook-Seite zu veröffentlichen.',
  META_STATE_LIMIT: 'Zu viele Anmeldungen. Versuche es in fünf Minuten erneut.',
  META_TARGET_UNAVAILABLE: 'Das gewählte Konto ist nicht verfügbar.',
  META_MEDIA_UNAVAILABLE: 'Gespeichertes Medium nicht verfügbar.',
  META_SOURCE_CHANGED: 'Beitrag geändert. Öffne ihn erneut im Planer.',
  META_SCHEDULE_SOURCE_CHANGED: 'Beitrag oder Termin geändert. Öffne den Eintrag erneut im Planer.',
  META_SCHEDULE_CONFLICT: 'Für diesen Beitrag existiert ein Versand. Prüfe den Verlauf.',
  META_ALREADY_MANUALLY_PUBLISHED: 'Für diesen Kanal manuell bestätigt.',
  META_SCHEDULE_MISSED: 'Das Versandfenster ist abgelaufen.',
  META_INSTAGRAM_PROCESSING_TIMEOUT: 'Zeitlimit für die Medienverarbeitung erreicht.',
  META_REVIEW_EXPIRED: 'Vorschau abgelaufen. Öffne sie erneut.',
  INVALID_POST: 'Prüfe Text und Medium.',
  OWNER_REQUIRED: 'Nur der eingerichtete Inhaber hat Zugriff.',
  SIGN_IN_REQUIRED: 'Melde dich im Planer an.'
};
const preClaimErrors = new Set([
  'META_DUPLICATE',
  'META_REVIEW_EXPIRED',
  'META_CONNECTION_REQUIRED',
  'META_CONNECTION_CHANGED',
  'META_MEDIA_UNAVAILABLE',
  'META_PUBLISHING_DISABLED',
  'META_INSTAGRAM_MEDIA_DISABLED',
  'META_SOURCE_CHANGED',
  'META_ALREADY_MANUALLY_PUBLISHED'
]);
const preScheduleErrors = new Set([
  ...preClaimErrors,
  ...Object.keys(scheduleErrors),
  'META_SCHEDULE_SOURCE_CHANGED',
  'META_SCHEDULE_CONFLICT'
]);
const terminalStates = new Set(['published', 'rejected', 'cancelled', 'expired', 'blocked']);

async function request(path, data, {empty = false, onIssue, signal} = {}) {
  const headers = {Accept: 'application/json', 'X-Planner-Request': '1'};
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  const {response, value} = await boundedRequest(
    path,
    {
      signal,
      method: data === undefined ? 'GET' : 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers,
      body: data === undefined ? undefined : JSON.stringify(data)
    },
    {timeoutMs: 30000, json: empty ? 'unless-empty' : true}
  );
  onIssue?.(response.headers.get('X-Takt-Login-Issue'));
  if (empty && response.status === 204) return;
  if (!response.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) throw invalid();
  if (!response.ok) {
    const code = typeof value?.error === 'string' ? value.error : value?.error?.code;
    const error = Error(Object.hasOwn(errors, code) ? errors[code] : 'Die Anfrage konnte nicht bestätigt werden.');
    error.status = response.status;
    error.code = Object.hasOwn(errors, code) ? code : null;
    throw error;
  }
  if (empty) throw invalid();
  return value;
}

export {
  OAUTH,
  INSTAGRAM_OAUTH,
  PUBLISHING,
  PLATFORM,
  missingStorage,
  ID,
  ACCOUNT_ID,
  RECEIPT_ID,
  string,
  invalid,
  readPreview,
  scheduleErrors,
  errors,
  preClaimErrors,
  preScheduleErrors,
  terminalStates,
  request
};
