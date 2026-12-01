import {boundedMastodonRequest as boundedRequest} from './mastodon-request.js';
import {isSavedImage} from './saved-images.js';
import {metaPublicationSource,readMetaHandoff,savedMetaPost} from './meta-handoff.js';

const OAUTH = '/api/providers/meta/oauth/';
const PUBLISHING = '/api/providers/meta/publishing/';
const LIMIT = {facebook:5000, instagram:2200};
const PLATFORM = {facebook:'Facebook', instagram:'Instagram'};
const ID = /^[A-Za-z0-9_-]{1,100}$/;
const ACCOUNT_ID = /^\d{1,40}$/;
const RECEIPT_ID = /^[a-f0-9]{64}$/;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const REASON = /^[A-Z0-9_]{1,80}$/;
const REMOTE_ID = /^\d{1,40}(?:_\d{1,40})?$/;
const USERNAME = /^[A-Za-z0-9._]{1,30}$/;
const CONFIG = /^\d{1,40}$/;
const STATE = /^[A-Za-z0-9_-]{32,160}$/;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const string = (value, pattern) => typeof value === 'string' && pattern.test(value);
const label = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 255;
const timestamp = value => Number.isSafeInteger(value) && value > 0;
const invalid = () => Error('Ungültige Serverantwort.');

export function readMetaReadiness(value) {
  if (!object(value) || value.schemaVersion !== 1 || value.provider !== 'meta' ||
    !['not_configured','ready','linked','expired'].includes(value.stage) ||
    typeof value.canStart !== 'boolean' || typeof value.canDisconnect !== 'boolean' || typeof value.publishingEnabled !== 'boolean' ||
    typeof value.instagramPublishingEnabled !== 'boolean' || value.instagramPublishingEnabled && !value.publishingEnabled) throw invalid();
  const {stage,canStart,canDisconnect,publishingEnabled,instagramPublishingEnabled} = value;
  if (value.connection === null) {
    if (['linked','expired'].includes(stage) || canDisconnect || canStart !== (stage === 'ready') || stage === 'not_configured' && publishingEnabled) throw invalid();
    return {stage,canStart,canDisconnect,publishingEnabled,instagramPublishingEnabled,connection:null};
  }
  const account = value.connection;
  if (!object(account) || !['linked','expired'].includes(stage) || !canDisconnect || canStart !== (stage === 'expired') ||
    !string(account.id,ID) || !Number.isSafeInteger(account.revision) || account.revision < 1 ||
    !string(account.pageId,ACCOUNT_ID) || !label(account.pageName) || !timestamp(account.expiresAtMs) ||
    !(account.instagramAccountId === null && account.instagramUsername === null && !instagramPublishingEnabled ||
      string(account.instagramAccountId,ACCOUNT_ID) && string(account.instagramUsername,USERNAME))) throw invalid();
  const {id,revision,pageId,pageName,instagramAccountId,instagramUsername,expiresAtMs} = account;
  return {stage,canStart,canDisconnect,publishingEnabled,instagramPublishingEnabled,connection:{id,revision,pageId,pageName,instagramAccountId,instagramUsername,expiresAtMs}};
}

export function metaAuthorizationURL(value, origin, now = Date.now()) {
  if (!object(value) || typeof value.authorizationUrl !== 'string' || value.authorizationUrl.length > 2000 ||
    !timestamp(value.expiresAtMs) || value.expiresAtMs <= now) throw invalid();
  const url = new URL(value.authorizationUrl);
  const params = url.searchParams;
  if (url.origin !== 'https://www.facebook.com' || url.username || url.password || url.hash ||
    !/^\/v(?:25|26|27)\.0\/dialog\/oauth$/.test(url.pathname) ||
    [...params.keys()].sort().join(',') !== 'client_id,config_id,redirect_uri,response_type,state' ||
    !string(params.get('client_id'),CONFIG) || !string(params.get('config_id'),CONFIG) ||
    !string(params.get('state'),STATE) || params.get('response_type') !== 'code' ||
    params.get('redirect_uri') !== origin + OAUTH + 'callback') throw invalid();
  return url.href;
}

export function metaSavedImages(records) {
  if (!Array.isArray(records)) throw invalid();
  const result = new Map(), blocked = new Set();
  for (const record of records) {
    if (!object(record) || !string(record.id,ID)) continue;
    if (result.has(record.id)) blocked.add(record.id);
    const media = {id:record.id,url:record.url,name:record.filename,type:record.mimeType,alt:record.altText};
    if (Object.hasOwn(record,'dataUrl') || !isSavedImage(media) || !label(media.name) ||
      !Number.isSafeInteger(record.size) || record.size < 1 || record.size > 2 * 1024 * 1024) blocked.add(record.id);
    else result.set(media.id,media);
  }
  for (const id of blocked) result.delete(id);
  return result;
}

function imageSupported(image, provider) {
  return image?.type === 'image/jpeg' || provider === 'facebook' && image?.type === 'image/png';
}

export function readMetaSchedule(value) {
  if (!object(value) || !string(value.scheduledAt,INSTANT) || !Number.isFinite(Date.parse(value.scheduledAt)) ||
    new Date(value.scheduledAt).toISOString() !== value.scheduledAt || !label(value.timezone) || value.timezone.length > 100 || /^[+-]/.test(value.timezone)) throw invalid();
  try { new Intl.DateTimeFormat('de-DE',{timeZone:value.timezone}); } catch { throw invalid(); }
  return {scheduledAt:value.scheduledAt,timezone:value.timezone};
}

function readPreview(value, input, account, now, planned) {
  const targetId = input.provider === 'facebook' ? account.pageId : account.instagramAccountId;
  if (!object(value) || !string(value.id,RECEIPT_ID) || value.state !== 'review' || value.provider !== input.provider || value.text !== input.text ||
    !timestamp(value.expiresAtMs) || value.expiresAtMs <= now || !object(value.target) || !targetId || value.target.id !== targetId || !label(value.target.label) ||
    !(input.mediaId === null && value.media === null || object(value.media) && value.media.id === input.mediaId && label(value.media.name))) throw invalid();
  const candidate = Object.hasOwn(value,'schedule') ? readMetaSchedule(value.schedule) : null;
  const schedule = candidate && planned && candidate.scheduledAt === planned.scheduledAt && candidate.timezone === planned.timezone ? candidate : null;
  return {id:value.id,provider:value.provider,text:value.text,media:value.media ? {id:value.media.id,name:value.media.name} : null,
    target:{id:value.target.id,label:value.target.label},expiresAtMs:value.expiresAtMs,schedule};
}

export function readMetaReceipt(value, id, {statusRead = false, expectedSchedule = null} = {}) {
  const states = ['published','processing','unconfirmed','rejected'];
  const scheduled = value?.scheduled === true;
  if (scheduled) states.push('scheduled','cancelled','expired','blocked');
  else if (statusRead) states.push('review');
  if (!object(value) || value.id !== id || !states.includes(value.state) ||
    (value.remoteId != null && !string(value.remoteId,REMOTE_ID)) || value.state === 'published' && !string(value.remoteId,REMOTE_ID)) throw invalid();
  const {state,remoteId,warning} = value;
  if (!scheduled) {
    if (expectedSchedule) throw invalid();
    return {id,state,remoteId:remoteId ?? null,warning,schedule:null};
  }
  const {provider,reason} = value;
  const schedule = readMetaSchedule(value);
  const remotePattern = provider === 'facebook' ? /^\d{1,40}_\d{1,40}$/ : ACCOUNT_ID;
  if (!Object.hasOwn(PLATFORM,provider) || state === 'published' && !string(remoteId,remotePattern) ||
    state !== 'published' && remoteId != null || reason != null && !string(reason,REASON) || expectedSchedule &&
    (provider !== expectedSchedule.provider || schedule.scheduledAt !== expectedSchedule.scheduledAt || schedule.timezone !== expectedSchedule.timezone)) throw invalid();
  return {id,state,remoteId:remoteId ?? null,warning,schedule:{...schedule,provider},reason:reason ?? null};
}

const errors = {
  ACCOUNT_REQUIRED:'Verbinde die Facebook-Seite erneut und prüfe das gewählte Konto.',
  CONNECTION_REQUIRED:'Verbinde die Facebook-Seite, bevor du den Beitrag prüfst.',
  IG_ACCOUNT_REQUIRED:'Für diese Seite wurde kein Instagram-Profikonto bestätigt.',
  MEDIA_NOT_FOUND:'Das ausgewählte Bild ist nicht mehr verfügbar. Aktualisiere den Status und wähle es erneut.',
  INVALID_MEDIA:'Dieses Dateiformat kann für das ausgewählte Ziel nicht verwendet werden.',
  JPEG_REQUIRED:'Für Instagram ist ein gespeichertes JPG-Bild erforderlich.',
  CONTENT_REQUIRED:'Ergänze einen Text oder wähle ein Bild.',
  TEXT_TOO_LONG:'Der Beitragstext überschreitet die erlaubte Länge.',
  META_PUBLISHING_DISABLED:'Die Veröffentlichung ist für diese Instanz nicht freigeschaltet.',
  META_INSTAGRAM_MEDIA_DISABLED:'Der Bildabruf für Instagram ist auf dieser Instanz nicht freigeschaltet.',
  META_DUPLICATE:'Für genau diesen Text und dieses Bild gibt es bereits einen Versandversuch. Prüfe den bisherigen Versandstatus.',
  META_CONNECTION_REQUIRED:'Für diese Veröffentlichung fehlt eine gültige Meta-Verbindung. Aktualisiere den Status.',
  META_CONNECTION_CHANGED:'Die Meta-Verbindung hat sich geändert. Aktualisiere den Status.',
  META_TARGET_UNAVAILABLE:'Das gewählte Konto ist für diese Meta-Verbindung nicht verfügbar.',
  META_MEDIA_UNAVAILABLE:'Das gespeicherte Bild kann nicht mehr verwendet werden. Aktualisiere den Status.',
  META_SOURCE_CHANGED:'Der gespeicherte Planerstand hat sich geändert. Öffne den Beitrag erneut im Planer.',
  META_SCHEDULING_UNAVAILABLE:'Der automatische Versand steht gerade nicht zur Verfügung.',
  META_SCHEDULE_SOURCE_CHANGED:'Beitrag oder Kalendertermin wurden geändert. Öffne den Eintrag erneut im Planer.',
  META_SCHEDULE_CONFLICT:'Für diesen Beitrag liegt bereits ein Versand vor. Prüfe den bisherigen Versandstatus.',
  META_ALREADY_MANUALLY_PUBLISHED:'Für diese Kanalvariante ist bereits eine manuelle Veröffentlichung bestätigt.',
  META_SCHEDULE_TOO_SOON:'Der Kalendertermin liegt zu nah am aktuellen Zeitpunkt. Wähle im Planer einen späteren Termin.',
  META_SCHEDULE_TOO_FAR:'Der Kalendertermin liegt außerhalb des verfügbaren Zeitraums für den automatischen Versand.',
  META_SCHEDULE_MISSED:'Der Versand konnte nicht innerhalb des verfügbaren Zeitfensters gestartet werden.',
  META_INSTAGRAM_PROCESSING_TIMEOUT:'Instagram hat das Bild innerhalb des verfügbaren Zeitfensters nicht verarbeitet.',
  META_REVIEW_EXPIRED:'Die Vorschau ist abgelaufen. Prüfe den Beitrag erneut.',
  INVALID_POST:'Meta akzeptiert diese Eingaben nicht. Prüfe Text und Bild.',
  OWNER_REQUIRED:'Dieser Bereich steht dem eingerichteten Inhaber im geschützten Planer zur Verfügung.',
  SIGN_IN_REQUIRED:'Melde dich im geschützten Planer an, um die Meta-Verbindung zu prüfen.'
};
const preClaimErrors = new Set(['META_DUPLICATE','META_REVIEW_EXPIRED','META_CONNECTION_REQUIRED','META_CONNECTION_CHANGED',
  'META_MEDIA_UNAVAILABLE','META_PUBLISHING_DISABLED','META_INSTAGRAM_MEDIA_DISABLED']);
const preScheduleErrors = new Set([...preClaimErrors,'META_SCHEDULING_UNAVAILABLE','META_SCHEDULE_SOURCE_CHANGED',
  'META_SCHEDULE_CONFLICT','META_SCHEDULE_TOO_SOON','META_SCHEDULE_TOO_FAR','META_ALREADY_MANUALLY_PUBLISHED']);
const terminalStates = new Set(['published','rejected','cancelled','expired','blocked']);

async function request(path, data, {empty = false} = {}) {
  const headers = {Accept:'application/json','X-Planner-Request':'1'};
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  const {response,value} = await boundedRequest(path,{
    method:data === undefined ? 'GET' : 'POST', credentials:'same-origin', cache:'no-store', redirect:'error',headers,
    body:data === undefined ? undefined : JSON.stringify(data)
  },{timeoutMs:30000,json:!empty});
  if (empty) {
    if (response.status !== 204) throw invalid();
    return;
  }
  if (!response.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) throw invalid();
  if (!response.ok) {
    const code = typeof value?.error === 'string' ? value.error : value?.error?.code;
    const error = Error(Object.hasOwn(errors,code) ? errors[code] : 'Die Anfrage konnte nicht bestätigt werden.');
    error.status = response.status;
    error.code = Object.hasOwn(errors,code) ? code : null;
    throw error;
  }
  return value;
}

export function initMetaPage(documentTarget = document, browser = window) {
  const ui = Object.fromEntries([...documentTarget.querySelectorAll('[id^="meta-"]')].map(element => [element.id.slice(5),element]));
  let readiness = null, mediaOptions = new Map(), catalogAvailable = false;
  let pending = false, navigating = false, preview = null, receiptId = null, receipt = null, plannerSource = null;
  let timer;
  const readyToPublish = () => readiness?.stage === 'linked' && readiness.publishingEnabled;
  const url = new URL(browser.location.href);
  const fragment = /^#receipt=([a-f0-9]{64})$/.exec(url.hash);
  if (fragment) receiptId = fragment[1];
  let handoff = url.hash.startsWith('#planner=') && !receiptId ? url.hash : null;
  const outcome = url.searchParams.get('meta');
  const outcomeCopy = {
    linked:'Rückkehr von Facebook. Der aktuelle Zugriff wird unten geprüft.',
    cancelled:'Die Freigabe wurde bei Facebook abgebrochen.',
    failed:'Facebook hat die Freigabe nicht bestätigt. Prüfe die Verbindung und die Einrichtung bei Meta.'
  };
  if (Object.hasOwn(outcomeCopy,outcome)) {
    ui.return.textContent = outcomeCopy[outcome];
    ui.return.hidden = false;
  }
  if (url.search) browser.history.replaceState(null,'',url.pathname + url.hash);

  function publishError(message = '') {
    ui['publish-error'].textContent = message;
    ui['publish-error'].hidden = !message;
  }
  function updateButtons() {
    const locked = pending || navigating;
    for (const name of ['ask-connect','refresh','ask-disconnect','start','disconnect','platform','text','image','prepare','send','edit','check-status','advance','new-post','schedule','ask-cancel-schedule','keep-schedule','cancel-schedule']) ui[name].disabled = locked;
    ui['cancel-connect'].disabled = locked;
    ui['cancel-disconnect'].disabled = locked;
    ui.image.disabled = locked || ui.image.options.length < 2;
    ui.send.disabled = locked || !preview || preview.expiresAtMs <= Date.now();
    ui.schedule.disabled = ui.send.disabled || !preview.schedule || Date.parse(preview.schedule.scheduledAt) <= Date.now();
    ui['new-post'].disabled = locked || !readyToPublish();
  }
  function setImage(figure, image, media) {
    figure.hidden = !media;
    image.alt = media?.alt || '';
    if (media) image.src = media.url;
    else image.removeAttribute('src');
  }
  function refreshFields() {
    const platform = ui.platform.value;
    const imageId = ui.image.value;
    const placeholder = documentTarget.createElement('option');
    placeholder.value = '';
    placeholder.textContent = platform === 'instagram' ? 'JPG-Bild auswählen' : 'Kein Bild';
    const choices = [...mediaOptions.values()].filter(item => imageSupported(item,platform));
    ui.image.replaceChildren(placeholder,...choices.map(item => {
      const option = documentTarget.createElement('option');
      option.value = item.id;
      option.textContent = item.name;
      return option;
    }));
    if (choices.some(item => item.id === imageId)) ui.image.value = imageId;
    ui['text-hint'].textContent = platform === 'instagram' ? 'Optional · höchstens 2.200 Zeichen' : 'Höchstens 5.000 Zeichen';
    ui['image-hint'].textContent = !catalogAvailable ? 'Gespeicherte Bilder konnten nicht geladen werden. Aktualisiere den Status.' :
      platform === 'instagram' ? choices.length ? 'Ein JPG-Bild ist erforderlich.' : 'Speichere zuerst ein JPG-Bild im Planer.' : 'Optional · JPG oder PNG aus dem Planer.';
    setImage(ui['image-preview'],ui['image-content'],mediaOptions.get(ui.image.value));
    updateButtons();
  }
  function renderConnection() {
    const stage = readiness?.stage;
    const account = readiness?.connection;
    ui['ask-connect'].hidden = !readiness?.canStart;
    ui['ask-disconnect'].hidden = !readiness?.canDisconnect;
    ui.account.hidden = !account;
    ui['page-name'].textContent = account?.pageName ?? '';
    ui['instagram-name'].textContent = account?.instagramUsername ? '@' + account.instagramUsername : 'Kein Profikonto verbunden';
    const instagramAvailable = !!account?.instagramAccountId && readiness.instagramPublishingEnabled;
    ui.platform.options[1].disabled = !instagramAvailable;
    ui.platform.options[1].textContent = account?.instagramAccountId && !instagramAvailable ?
      'Instagram-Profikonto · Bildabruf deaktiviert' : 'Instagram-Profikonto';
    if (!instagramAvailable) ui.platform.value = 'facebook';
    ui.editor.hidden = !readyToPublish() || !!preview || !!receiptId;
    const copy = {
      not_configured:'Für diese Instanz ist keine Meta-Verbindung eingerichtet.', ready:'Die Facebook-Seite kann jetzt verbunden werden.',
      linked:'Kontofreigabe bestätigt.', expired:'Die Freigabe ist abgelaufen. Verbinde die Seite erneut.'
    };
    ui['connection-status'].textContent = copy[stage] || 'Verbindungsstatus nicht verfügbar.';
    if (!receiptId) ui['publish-status'].textContent = readyToPublish() ? 'Wähle ein Ziel und prüfe den Beitrag in der Vorschau.' :
      stage === 'linked' ? errors.META_PUBLISHING_DISABLED : 'Eine bestätigte Kontofreigabe ist erforderlich.';
    refreshFields();
  }
  function forgetPreview() {
    clearTimeout(timer);
    preview = null;
    ui.review.hidden = true;
    setImage(ui['review-image'],ui['review-content'],null);
    ui.editor.hidden = !readyToPublish() || !!receiptId;
    updateButtons();
  }
  function showTime(node, schedule) {
    node.dateTime = schedule?.scheduledAt || '';
    node.textContent = schedule ? new Intl.DateTimeFormat('de-DE',{
      timeZone:schedule.timezone,dateStyle:'medium',timeStyle:'short'
    }).format(Date.parse(schedule.scheduledAt)) + ' · ' + schedule.timezone : '';
  }
  function canCancelSchedule() { return !!receipt?.schedule && ['scheduled','processing'].includes(receipt.state); }
  function showReceipt() {
    ui.receipt.hidden = !receiptId;
    if (!receiptId) return;
    ui.editor.hidden = true;
    ui.advance.hidden = !readyToPublish() || receipt?.state !== 'processing' || !!receipt.schedule;
    ui['new-post'].hidden = !terminalStates.has(receipt?.state);
    ui['ask-cancel-schedule'].hidden = !canCancelSchedule();
    ui['receipt-schedule'].hidden = !receipt?.schedule;
    showTime(ui['receipt-time'],receipt?.schedule);
    const warnings = {CAPTION_NOT_ATTACHED:'Meta meldet, dass die Bildunterschrift fehlt.',USER_TAGGING_FAILURE:'Meta meldet, dass die Kontomarkierung fehlgeschlagen ist.'};
    const warning = Object.hasOwn(warnings,receipt?.warning) ? ' ' + warnings[receipt.warning] : '';
    const copy = {
      published:'Die Veröffentlichung wurde bestätigt. Beitrags-ID ' + (receipt?.remoteId || '') + '.' + warning,
      scheduled:'Die Freigabe für den automatischen Versand ist gespeichert.',
      processing:receipt?.schedule ? 'Meta verarbeitet den Beitrag für den automatischen Versand.' :
        'Meta verarbeitet den Beitrag. Wenn er bereit ist, kannst du die Veröffentlichung hier ausdrücklich fortsetzen.',
      cancelled:'Der automatische Versand wurde abgebrochen.',
      expired:'Der Termin ist abgelaufen. Der automatische Versand wurde beendet.',
      blocked:'Der automatische Versand wurde gestoppt.',
      unconfirmed:'Der Ausgang ist unklar. Prüfe das Zielkonto bei Facebook oder Instagram, bevor du einen weiteren Versuch startest.',
      rejected:'Der Versand wurde abgelehnt. Prüfe die Verbindung und den Beitrag, bevor du neu beginnst.',
      review:'Der Versand ist noch nicht bestätigt. Prüfe das Zielkonto und rufe den Status erneut ab.'
    };
    const reason = Object.hasOwn(errors,receipt?.reason) ? ' ' + errors[receipt.reason] : '';
    ui['receipt-detail'].textContent = (copy[receipt?.state] || 'Der Ausgang ist derzeit nicht bestätigt. Rufe den Status ab und prüfe das Zielkonto.') + reason;
    ui['publish-status'].textContent = 'Der Versandstatus wird getrennt von deiner Planung geführt.';
    updateButtons();
  }

  function loadSavedPost(state) {
    if (!handoff) return;
    handoff = null;
    const reference = readMetaHandoff(url.hash);
    const saved = savedMetaPost(state,reference);
    if (saved.provider === 'instagram' && !readiness.instagramPublishingEnabled) throw Error(errors.META_INSTAGRAM_MEDIA_DISABLED);
    const image = mediaOptions.get(saved.mediaId);
    if (saved.mediaId && !imageSupported(image,saved.provider)) throw Error(errors.META_MEDIA_UNAVAILABLE);
    ui.platform.value = saved.provider;
    ui.text.value = saved.text;
    const post = state.posts.find(item => item.id === reference.id);
    const variant = post.variants.find(item => item.channelId === reference.channelId);
    const schedule = post.stage === 'planned' && variant.status === 'planned'
      ? {scheduledAt:variant.scheduledAt,timezone:variant.timezone} : null;
    plannerSource = {saved,reference,schedule};
    refreshFields();
    ui.image.value = saved.mediaId ?? '';
    setImage(ui['image-preview'],ui['image-content'],image);
    ui['publish-status'].textContent = 'Gespeicherte Kanalvariante übernommen. Prüfe den Beitrag in der Vorschau.';
  }

  async function load() {
    if (pending || navigating) return;
    pending = true;
    forgetPreview();
    ui['connection-status'].textContent = 'Verbindung wird geprüft …';
    try {
      readiness = readMetaReadiness(await request(OAUTH + 'readiness'));
      if (readiness.stage === 'linked' && readiness.connection.expiresAtMs <= Date.now()) {
        readiness = {...readiness,stage:'expired',canStart:true};
      }
      let state;
      if (readyToPublish()) {
        try {
          state = await request('/api/planner/state');
          mediaOptions = metaSavedImages(state?.media);
          catalogAvailable = true;
        } catch {
          mediaOptions = new Map();
          catalogAvailable = false;
        }
      } else {
        mediaOptions = new Map();
        catalogAvailable = false;
      }
      renderConnection();
      if (state && handoff) {
        try { loadSavedPost(state); } catch (error) { publishError(error.message); }
      }
    } catch (error) {
      readiness = null;
      mediaOptions = new Map();
      catalogAvailable = false;
      renderConnection();
      ui['connection-status'].textContent = error.code ? error.message : error.status === 404 ?
        'Die Meta-Verbindung ist in dieser Umgebung nicht verfügbar.' : 'Verbindungsstatus konnte nicht geprüft werden.';
    } finally {
      pending = false;
      if (receiptId) showReceipt();
      updateButtons();
    }
  }
  async function prepare(event) {
    event.preventDefault();
    if (pending || !readyToPublish() || receiptId) return;
    publishError();
    const provider = ui.platform.value;
    const text = ui.text.value;
    const media = mediaOptions.get(ui.image.value);
    if (!Object.hasOwn(PLATFORM,provider)) return;
    if ([...text].length > LIMIT[provider]) {
      publishError(errors.TEXT_TOO_LONG);
      ui.text.focus();
      return;
    }
    if (provider === 'instagram' && (!readiness.instagramPublishingEnabled || !imageSupported(media,provider))) {
      publishError(!readiness.instagramPublishingEnabled ? errors.META_INSTAGRAM_MEDIA_DISABLED : errors.JPEG_REQUIRED);
      (ui.image.disabled ? ui.platform : ui.image).focus();
      return;
    }
    if (ui.image.value && !imageSupported(media,provider) || !text.trim() && !media) {
      publishError(ui.image.value ? errors.INVALID_MEDIA : errors.CONTENT_REQUIRED);
      ui.text.focus();
      return;
    }
    const input = {provider,text,mediaId:media?.id ?? null};
    const source = plannerSource && metaPublicationSource(plannerSource.saved,plannerSource.reference,input);
    pending = true;
    updateButtons();
    ui['publish-status'].textContent = 'Vorschau wird vorbereitet …';
    try {
      preview = readPreview(await request(PUBLISHING + 'preview',source ? {...input,source} : input),input,readiness.connection,Date.now(),source ? plannerSource.schedule : null);
      ui['review-target'].textContent = PLATFORM[provider] + ' · ' + preview.target.label;
      ui['review-filename'].textContent = preview.media?.name || 'Kein Bild';
      setImage(ui['review-image'],ui['review-content'],media);
      ui['review-text'].textContent = preview.text || 'Kein Beitragstext';
      ui.send.textContent = provider === 'instagram' ? 'An Instagram zur Verarbeitung senden' : 'Jetzt veröffentlichen';
      const schedule = preview.schedule;
      ui.schedule.hidden = ui['review-time-label'].hidden = ui['review-time-value'].hidden = ui['review-schedule-note'].hidden = !schedule;
      showTime(ui['review-time'],schedule);
      ui.send.classList.toggle('primary',!schedule);
      ui['review-note'].hidden = !!schedule;
      ui['review-note'].textContent = provider === 'instagram' ? 'Du sendest das Bild und den Text an Instagram zur Verarbeitung. Die Veröffentlichung bestätigst du anschließend im Versandstatus.' : 'Mit „Jetzt veröffentlichen“ sendest du diesen Beitrag sofort an deine Facebook-Seite.';
      ui.editor.hidden = true;
      ui.review.hidden = false;
      ui['review-title'].focus();
      ui['publish-status'].textContent = 'Vorschau bereit.';
      timer = setTimeout(() => {
        publishError(errors.META_REVIEW_EXPIRED);
        updateButtons();
      },Math.min(preview.expiresAtMs - Date.now(),2147483647));
    } catch (error) {
      publishError(error.code ? error.message : 'Die Vorschau konnte nicht bestätigt werden. Prüfe die Eingaben und den Verbindungsstatus.');
      ui['publish-status'].textContent = 'Vorschau nicht verfügbar.';
    } finally {
      pending = false;
      updateButtons();
    }
  }
  async function submit(action) {
    const start = action === 'submit' || action === 'schedule';
    const scheduling = action === 'schedule';
    if (pending || !readyToPublish() || start && (!preview || preview.expiresAtMs <= Date.now()) ||
      scheduling && ui.schedule.disabled || action === 'advance' && (receipt?.state !== 'processing' || receipt.schedule)) return;
    const expectedSchedule = scheduling ? {...preview.schedule,provider:preview.provider} : null;
    publishError();
    if (start) {
      receiptId = preview.id;
      browser.history.replaceState(null,'',url.pathname + '#receipt=' + receiptId);
      forgetPreview();
    }
    pending = true;
    receipt = null;
    showReceipt();
    ui['receipt-detail'].textContent = scheduling ? 'Die Versandfreigabe wird gespeichert …' : 'Die Veröffentlichung wird geprüft …';
    ui['receipt-title'].focus();
    try {
      receipt = readMetaReceipt(await request(PUBLISHING + action,{id:receiptId,confirm:true}),receiptId,{expectedSchedule});
    } catch (error) {
      if (start && (scheduling ? preScheduleErrors : preClaimErrors).has(error.code)) {
        receiptId = null;
        browser.history.replaceState(null,'',url.pathname);
        renderConnection();
      }
      publishError(error.code ? error.message : 'Der Versandstatus konnte nicht bestätigt werden. Prüfe das Zielkonto.');
    } finally {
      pending = false;
      showReceipt();
    }
  }
  async function checkReceipt() {
    if (!receiptId || pending) return;
    pending = true;
    publishError();
    showReceipt();
    ui['receipt-detail'].textContent = 'Status wird abgerufen …';
    try {
      receipt = readMetaReceipt(await request(PUBLISHING + 'status?id=' + encodeURIComponent(receiptId)),receiptId,{statusRead:true});
    } catch {
      receipt = null;
      publishError('Der Status konnte nicht gelesen werden. Prüfe das Zielkonto.');
    } finally {
      pending = false;
      showReceipt();
    }
  }

  async function cancelScheduled() {
    if (pending || !canCancelSchedule() || !ui['cancel-schedule-dialog'].open) return;
    const expectedSchedule = receipt.schedule;
    pending = true;
    receipt = null;
    publishError();
    ui['cancel-schedule-dialog'].close();
    showReceipt();
    ui['receipt-detail'].textContent = 'Abbruch wird geprüft …';
    ui['receipt-title'].focus();
    try {
      receipt = readMetaReceipt(await request(PUBLISHING + 'cancel',{id:receiptId,confirm:true}),receiptId,{expectedSchedule});
      if (receipt.state !== 'cancelled') publishError('Der Abbruch wurde nicht bestätigt. Prüfe den aktuellen Versandstatus.');
    } catch (error) {
      publishError(error.code ? error.message : 'Der Abbruch konnte nicht bestätigt werden. Rufe den Versandstatus ab.');
    } finally {
      pending = false;
      showReceipt();
    }
  }

  ui.editor.addEventListener('submit',prepare);
  ui.platform.addEventListener('change',() => { publishError(); refreshFields(); });
  ui.image.addEventListener('change',() => {
    publishError();
    setImage(ui['image-preview'],ui['image-content'],mediaOptions.get(ui.image.value));
  });
  ui.text.addEventListener('input',() => publishError());
  ui.refresh.onclick = () => void load();
  ui['ask-connect'].onclick = () => ui.consent.showModal();
  ui['ask-disconnect'].onclick = () => ui['disconnect-confirm'].showModal();
  ui['cancel-connect'].onclick = () => ui.consent.close();
  ui['cancel-disconnect'].onclick = () => ui['disconnect-confirm'].close();
  for (const dialog of [ui.consent,ui['disconnect-confirm']]) dialog.addEventListener('cancel',event => {
    if (pending) event.preventDefault();
  });
  ui.start.onclick = async () => {
    if (pending || !readiness?.canStart || !ui.consent.open) return;
    pending = true;
    updateButtons();
    try {
      const location = metaAuthorizationURL(await request(OAUTH + 'start',{}),url.origin);
      navigating = true;
      browser.location.assign(location);
    } catch {
      navigating = false;
      ui.consent.close();
      ui['connection-status'].textContent = 'Die Weiterleitung zu Facebook wurde nicht bestätigt. Aktualisiere den Status.';
    } finally {
      pending = false;
      updateButtons();
    }
  };
  ui.disconnect.onclick = async () => {
    if (pending || !readiness?.canDisconnect || !ui['disconnect-confirm'].open) return;
    const {id:connectionId,revision} = readiness.connection;
    forgetPreview();
    pending = true;
    updateButtons();
    try {
      await request(OAUTH + 'disconnect',{connectionId,revision},{empty:true});
      pending = false;
      ui['disconnect-confirm'].close();
      await load();
      ui.refresh.focus();
    } catch {
      readiness = null;
      renderConnection();
      ui['disconnect-confirm'].close();
      ui['connection-status'].textContent = 'Trennung nicht bestätigt. Aktualisiere den Status.';
    } finally {
      pending = false;
      updateButtons();
    }
  };
  ui.edit.onclick = () => {
    if (pending) return;
    forgetPreview();
    publishError();
    ui['publish-status'].textContent = 'Du kannst den Beitrag weiter bearbeiten.';
    ui.text.focus();
  };
  ui.send.onclick = () => void submit('submit');
  ui.schedule.onclick = () => void submit('schedule');
  ui['ask-cancel-schedule'].onclick = () => { if (!pending && canCancelSchedule()) ui['cancel-schedule-dialog'].showModal(); };
  ui['keep-schedule'].onclick = () => ui['cancel-schedule-dialog'].close();
  ui['cancel-schedule'].onclick = () => void cancelScheduled();
  ui.advance.onclick = () => void submit('advance');
  ui['check-status'].onclick = () => void checkReceipt();
  ui['new-post'].onclick = () => {
    if (pending || !terminalStates.has(receipt?.state)) return;
    receiptId = null;
    plannerSource = null;
    if (receipt.state === 'published' || receipt.schedule) {
      ui.text.value = '';
      ui.image.value = '';
    }
    receipt = null;
    browser.history.replaceState(null,'',url.pathname);
    ui.receipt.hidden = true;
    publishError();
    renderConnection();
    ui.text.focus();
  };
  if (receiptId) showReceipt();
  void load().then(() => receiptId ? checkReceipt() : undefined);
}

if (typeof document !== 'undefined' && document.getElementById('meta-editor')) initMetaPage();
