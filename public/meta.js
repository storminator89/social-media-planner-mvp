import {linkBackToPost} from './queue-return.js';
import {continueMetaBatchLogin,forgetBatchLogin,takeMetaBatchLogin} from './queue-batch-return.js';
import {scheduleIssueMessage,scheduleTooSoon,watchScheduleDeadline} from './schedule-feedback.js';
import {boundedMastodonRequest as boundedRequest} from './mastodon-request.js';
import {isSavedImage} from './saved-images.js';
import {facebookTextKey,facebookPostUrl,META_TEXT_LIMITS,metaMediaLimit,metaMediaSupported} from './data-client/planner-targets.mjs';
import {rememberPost,rememberMetaAccount,restorePost,metaRetryHandoff,metaPublicationSource,readMetaHandoff,savedMetaPost} from './meta-handoff.js';
import {readMetaReadiness,readMetaTargets,metaAuthorizationURL,readInstagramReadiness,instagramUpgradeBody} from './meta-auth.js';
import {validateInstagramAuthorization} from './social-accounts.js';
export {readMetaReadiness,readMetaTargets,metaAuthorizationURL,readInstagramReadiness};

const OAUTH = '/api/providers/meta/oauth/';
const INSTAGRAM_OAUTH = '/api/providers/instagram/oauth/';
const PUBLISHING = '/api/providers/meta/publishing/';
const PLATFORM = {facebook:'Facebook', instagram:'Instagram'};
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
  const result = new Map(), blocked = new Set();
  for (const record of records) {
    if (!object(record) || !string(record.id,ID)) continue;
    if (result.has(record.id)) blocked.add(record.id);
    const media = {id:record.id,url:record.url,name:record.filename,type:record.mimeType,alt:record.altText};
    const reel = media.type === 'video/mp4' && media.url === '/api/planner/media/' + media.id &&
      typeof media.alt === 'string' && media.alt.length <= 2000;
    if (Object.hasOwn(record,'dataUrl') || !(reel || isSavedImage(media)) || !label(media.name) ||
      !Number.isSafeInteger(record.size) || record.size < 1 || record.size > metaMediaLimit(media.type)) blocked.add(record.id);
    else result.set(media.id,media);
  }
  for (const id of blocked) result.delete(id);
  return result;
}

export function readMetaSchedule(value) {
  if (!object(value) || !string(value.scheduledAt,INSTANT) || !Number.isFinite(Date.parse(value.scheduledAt)) ||
    new Date(value.scheduledAt).toISOString() !== value.scheduledAt || !label(value.timezone) || value.timezone.length > 100 || /^[+-]/.test(value.timezone)) throw invalid();
  try { new Intl.DateTimeFormat('de-DE',{timeZone:value.timezone}); } catch { throw invalid(); }
  return {scheduledAt:value.scheduledAt,timezone:value.timezone,...(value.nativeFacebook===true ? {nativeFacebook:true} : value.hourly===true ? {hourly:true} : {})};
}

// Only an exact server confirmation can authorize the stored planner time.
// The original slot remains useful even when automatic sending is unavailable.
export function readMetaReviewSchedule(value,planned) {
  const slot = planned ? readMetaSchedule(planned) : null;
  const candidate = Object.hasOwn(value,'schedule') ? readMetaSchedule(value.schedule) : null;
  const issue = Object.hasOwn(value,'scheduleIssue');
  if (candidate && !slot || issue && (!slot || candidate)) throw invalid();
  const schedule = candidate && candidate.scheduledAt === slot.scheduledAt && candidate.timezone === slot.timezone ? candidate : null;
  const message = issue ? scheduleIssueMessage(value.scheduleIssue) : '';
  return {planned:slot,schedule,scheduleMessage:slot && !schedule ? message || scheduleIssueMessage('unavailable') : ''};
}

function readPreview(value, input, account, now, planned, media) {
  const targetId = input.provider === 'facebook' ? account.pageId : account.instagramAccountId;
  const expectedKind = media?.type === 'video/mp4' ? 'reel' : undefined;
  if (!object(value) || !string(value.id,RECEIPT_ID) || value.state !== 'review' || value.provider !== input.provider || value.text !== input.text ||
    !timestamp(value.expiresAtMs) || value.expiresAtMs <= now || !object(value.target) || !targetId || value.target.id !== targetId || !label(value.target.label) ||
    !(input.mediaId === null && value.media === null || object(value.media) && value.media.id === input.mediaId &&
      value.media.kind === expectedKind && label(value.media.name))) throw invalid();
  return {id:value.id,provider:value.provider,text:value.text,media:value.media ? {id:value.media.id,name:value.media.name} : null,
    target:{id:value.target.id,label:value.target.label},expiresAtMs:value.expiresAtMs,...readMetaReviewSchedule(value,planned)};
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
    return {id,state,remoteId:remoteId ?? null,warning,schedule:null,...(state==='processing'&&value.provider==='facebook'?{provider:'facebook'}:{})};
  }
  const {provider,reason} = value;
  const schedule = readMetaSchedule(value);
  const remotePattern = provider === 'facebook' && warning!=='FACEBOOK_REEL' ? /^\d{1,40}_\d{1,40}$/ : ACCOUNT_ID;
  if (!Object.hasOwn(PLATFORM,provider) || state === 'published' && !string(remoteId,remotePattern) ||
    state !== 'published' && remoteId != null || reason != null && !string(reason,REASON) || expectedSchedule &&
    (provider !== expectedSchedule.provider || schedule.scheduledAt !== expectedSchedule.scheduledAt || schedule.timezone !== expectedSchedule.timezone)) throw invalid();
  return {id,state,remoteId:remoteId ?? null,warning,schedule:{...schedule,provider},reason:reason ?? null};
}

const scheduleErrors = {
  META_FACEBOOK_REEL_TOO_FAR:scheduleIssueMessage('reel_too_far'),
  META_FACEBOOK_TOO_SOON:scheduleIssueMessage('facebook_too_soon'),
  META_SCHEDULING_UNAVAILABLE:scheduleIssueMessage('unavailable'),
  META_SCHEDULE_TOO_SOON:scheduleIssueMessage('too_soon'),
  META_SCHEDULE_TOO_FAR:scheduleIssueMessage('too_late'),
  META_SCHEDULE_ACCESS_EXPIRES:scheduleIssueMessage('access_expires')
};
const errors = {
  FACEBOOK_EDIT_CONFLICT:'Der Beitrag wurde zwischenzeitlich geändert. Sichere deinen Entwurf und rufe den Status neu ab.',
  FACEBOOK_EDIT_DENIED:'Facebook hat die Änderung abgelehnt. Prüfe den Seitenzugriff und ob der Beitrag bearbeitbar ist.',
  FACEBOOK_READ_FAILED:'Der aktuelle Facebook-Text ist nicht verfügbar.',
  FACEBOOK_EDIT_UNCONFIRMED:'Änderung nicht bestätigt. Bitte Status erneut abrufen.',
  META_REPLY_PERMISSION:'Facebook benötigt pages_manage_engagement. Gib das Recht in der Meta-App frei und verbinde die Seite erneut.',
  META_COMMENT_CHANGED:'Der Kommentar wurde geändert oder erlaubt keine Antwort. Aktualisiere den Beitrag.',
  META_COMMENT_PERMISSION:'Facebook hat den Zugriff auf Kommentare verweigert. Prüfe pages_read_user_content in der Meta-App und verbinde die Seite erneut.',
  META_COMMENTS_DISABLED:'Der Kommentarabruf ist deaktiviert.',
  META_COMMENT_NOT_FOUND:'Der Beitrag gehört nicht zur verbundenen Seite.',
  ...scheduleErrors,
  ACCOUNT_REQUIRED:'Verbinde die Facebook-Seite erneut.',
  CONNECTION_REQUIRED:'Verbinde die Facebook-Seite.',
  IG_ACCOUNT_REQUIRED:'Verknüpfe ein Instagram-Profikonto mit dieser Seite.',
  MEDIA_NOT_FOUND:'Medium nicht verfügbar. Wähle ein anderes.',
  INVALID_MEDIA:'Dieses Dateiformat ist für das Ziel nicht verfügbar.',
  INSTAGRAM_MEDIA_REQUIRED:'Wähle für Instagram ein JPG oder ein MP4-Reel.',
  CONTENT_REQUIRED:'Ergänze einen Text oder wähle ein Medium.',
  TEXT_TOO_LONG:'Kürze den Beitragstext.',
  META_PUBLISHING_DISABLED:'Versand nicht freigeschaltet.',
  META_INSTAGRAM_MEDIA_DISABLED:'Instagram-Medienabruf nicht freigeschaltet.',
  META_INSTAGRAM_UNAVAILABLE:'Kein passendes Instagram-Konto. Gib bei Facebook eine Seite mit verknüpftem Instagram-Profikonto frei.',
  META_DUPLICATE:'Diesen Beitrag findest du bereits im Versandverlauf.',
  META_CONNECTION_REQUIRED:'Verbinde dein Meta-Konto erneut.',
  META_CONNECTION_CHANGED:'Verbindung geändert. Prüfe den Status.',
  META_PUBLICATION_PENDING:'Ein Versand ist noch offen. Versuche es danach erneut.',
  META_SELECTION_EXPIRED:'Auswahl abgelaufen. Melde dich erneut bei Facebook an.',
  META_SELECTION_FAILED:'Seite konnte nicht verbunden werden. Melde dich erneut bei Facebook an.',
  META_TARGET_MISMATCH:'Die Seite hat sich geändert. Melde dich erneut bei Facebook an.',
  META_SCOPES_MISSING:'Erlaube Takt, Beiträge auf deiner Facebook-Seite zu veröffentlichen.',
  META_STATE_LIMIT:'Zu viele Anmeldungen. Versuche es in fünf Minuten erneut.',
  META_TARGET_UNAVAILABLE:'Das gewählte Konto ist nicht verfügbar.',
  META_MEDIA_UNAVAILABLE:'Gespeichertes Medium nicht verfügbar.',
  META_SOURCE_CHANGED:'Beitrag geändert. Öffne ihn erneut im Planer.',
  META_SCHEDULE_SOURCE_CHANGED:'Beitrag oder Termin geändert. Öffne den Eintrag erneut im Planer.',
  META_SCHEDULE_CONFLICT:'Für diesen Beitrag existiert ein Versand. Prüfe den Verlauf.',
  META_ALREADY_MANUALLY_PUBLISHED:'Für diesen Kanal manuell bestätigt.',
  META_SCHEDULE_MISSED:'Das Versandfenster ist abgelaufen.',
  META_INSTAGRAM_PROCESSING_TIMEOUT:'Zeitlimit für die Medienverarbeitung erreicht.',
  META_REVIEW_EXPIRED:'Vorschau abgelaufen. Öffne sie erneut.',
  INVALID_POST:'Prüfe Text und Medium.',
  OWNER_REQUIRED:'Nur der eingerichtete Inhaber hat Zugriff.',
  SIGN_IN_REQUIRED:'Melde dich im Planer an.'
};
const preClaimErrors = new Set(['META_DUPLICATE','META_REVIEW_EXPIRED','META_CONNECTION_REQUIRED','META_CONNECTION_CHANGED',
  'META_MEDIA_UNAVAILABLE','META_PUBLISHING_DISABLED','META_INSTAGRAM_MEDIA_DISABLED',
  'META_SOURCE_CHANGED','META_ALREADY_MANUALLY_PUBLISHED']);
const preScheduleErrors = new Set([...preClaimErrors,...Object.keys(scheduleErrors),'META_SCHEDULE_SOURCE_CHANGED',
  'META_SCHEDULE_CONFLICT']);
const terminalStates = new Set(['published','rejected','cancelled','expired','blocked']);

async function request(path, data, {empty = false,onIssue} = {}) {
  const headers = {Accept:'application/json','X-Planner-Request':'1'};
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  const {response,value} = await boundedRequest(path,{
    method:data === undefined ? 'GET' : 'POST', credentials:'same-origin', cache:'no-store', redirect:'error',headers,
    body:data === undefined ? undefined : JSON.stringify(data)
  },{timeoutMs:30000,json:empty ? 'unless-empty' : true});
  onIssue?.(response.headers.get('X-Takt-Login-Issue'));
  if (empty && response.status === 204) return;
  if (!response.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) throw invalid();
  if (!response.ok) {
    const code = typeof value?.error === 'string' ? value.error : value?.error?.code;
    const error = Error(Object.hasOwn(errors,code) ? errors[code] : 'Die Anfrage konnte nicht bestätigt werden.');
    error.status = response.status;
    error.code = Object.hasOwn(errors,code) ? code : null;
    throw error;
  }
  if (empty) throw invalid();
  return value;
}

export function initMetaPage(documentTarget = document, browser = window) {
  const ui = Object.fromEntries([...documentTarget.querySelectorAll('[id^="meta-"]')].map(element => [element.id.slice(5),element]));
  let readiness = null, mediaOptions = new Map(), catalogAvailable = false;
  let pending = false, navigating = false, preview = null, receiptId = null, receipt = null, plannerSource = null;
  let timer, stopDeadline, accountStage, selectionTimer, selection = null;
  const readyToPublish = () => readiness?.stage === 'linked' && readiness.publishingEnabled;
  const url = new URL(browser.location.href);
  // Match the exact callback before cleaning the URL. A batch return only
  // reopens the Queue, where the planner, grants and receipts are read anew.
  let batchLogin = takeMetaBatchLogin(browser,browser.location.origin);
  function resumeBatch(result) {
    if (!batchLogin) return false;
    const ref = batchLogin;
    batchLogin = null;
    const path = continueMetaBatchLogin(browser,ref,result);
    if (!path) return false;
    try { browser.location.replace(path); return true; }
    catch { forgetBatchLogin(browser); return false; }
  }
  if (batchLogin && batchLogin.outcome !== 'choose' && resumeBatch(batchLogin.outcome)) return;
  // A return hint only selects UI copy. Resolve to a known constant and
  // reject duplicate or conflicting provider outcomes before restoring a post.
  const hint = (name,allowed) => {
    const values = url.searchParams.getAll(name);
    return values.length === 1 ? allowed.find(token=>token===values[0]) ?? null : null;
  };
  const sharedOutcomes = ['linked','failed','cancelled'];
  const mixed = url.searchParams.has('instagram') && url.searchParams.has('meta');
  const instagramOutcome = mixed ? null : hint('instagram',sharedOutcomes);
  let direct = Boolean(hint('channel',['instagram']) || instagramOutcome);
  let outcome = mixed ? null : direct ? instagramOutcome :
    hint('meta',[...sharedOutcomes,'choose','no_targets','no_instagram','permissions']);
  const pagePath = () => url.pathname + (direct ? '?channel=instagram' : '');
  const lockedPlatform = () => direct ? 'instagram' : readiness?.directInstagram ? 'facebook' : null;
  // Both login providers can append an empty fragment on return.
  if (outcome && (url.hash === '#_=_' || url.hash === '#_')) url.hash = '';
  const suppliedHandoff = url.hash.startsWith('#planner=') && (url.searchParams.has('meta') || url.searchParams.has('instagram'));
  let retryPost = null;
  const accountTarget = outcome && restorePost(browser,url,outcome,direct,(postId,retry) => {
    retryPost = retry;
    ui.back.href = '/#queue?post=' + postId;
    ui.back.querySelector('span').textContent = 'Zurück zum Beitrag';
  });
  // Back can recreate the clean page instead of restoring it from the browser cache.
  if (!outcome) rememberPost(browser,null,direct);
  // A login return may restore a handoff only from the current tab.
  if (suppliedHandoff) url.hash = '';
  const fragment = /^#receipt=([a-f0-9]{64})$/.exec(url.hash);
  if (fragment) receiptId = fragment[1];
  let handoff = url.hash.startsWith('#planner=') && !receiptId ? url.hash : null;
  // Keep the advertised account type when a picker expires. Its navigation
  // hint is cleared independently, so a new login cannot resume the old batch.
  const retryInstagram = !direct && (outcome === 'no_instagram' || accountTarget === 'instagram' ||
    batchLogin?.provider === 'instagram');
  let preselectInstagram = accountTarget === 'instagram';
  const retryHandoff = () => !selection && !browser.opener && browser.location.href === url.origin + pagePath() &&
    metaRetryHandoff(retryPost,readiness,direct);
  const needsInstagram = () => !direct && (retryInstagram || retryPost?.channelId === 'instagram' ||
    handoff && new URLSearchParams(handoff.slice(1)).get('channel') === 'instagram');
  const canUpgrade = () => !direct && !selection && !preview && !receiptId && readiness?.instagramUpgradeEnabled &&
    readiness.stage === 'linked' && readiness.connection.expiresAtMs > Date.now();
  const loginIssues = {
    code:'Meta konnte den Anmeldecode nicht einlösen. Starte die Anmeldung in einem neuen Versuch.',
    exchange:'Die Verlängerung des Facebook-Zugriffs ist fehlgeschlagen. Versuche es später erneut.',
    verify:'Takt konnte den Facebook-Zugang für diese Meta-App nicht verifizieren.',
    page:'Die Abfrage der Facebook-Seite ist fehlgeschlagen. Prüfe die Seitenfreigabe bei Meta.',
    save:'Takt konnte die geprüfte Verbindung nicht speichern. Versuche es erneut.',
    expired:'Der Facebook-Zugang ist bereits abgelaufen. Melde dich erneut an.',
    permissions:errors.META_SCOPES_MISSING,
    tasks:'Dein Facebook-Konto braucht die Berechtigung, Beiträge für die Seite zu erstellen.',
    target:'Die freigegebene Seite stimmt nicht mit der ausgewählten Seite überein.',
    changed:'Die Anmeldung ist abgelaufen oder wurde durch eine andere Anmeldung ersetzt.',
    timeout:'Meta hat nicht rechtzeitig geantwortet. Versuche es erneut.'
  };
  const outcomeCopy = {
    linked:'Freigabe wird geprüft …',
    choose:'Seiten werden geladen …',
    no_targets:'Keine passende Seite. Gib eine Facebook-Seite frei, auf der du Beiträge erstellen darfst.',
    no_instagram:errors.META_INSTAGRAM_UNAVAILABLE,
    permissions:errors.META_SCOPES_MISSING,
    cancelled:'Freigabe abgebrochen.',
    failed:direct ? 'Freigabe nicht bestätigt. Melde dich erneut bei Instagram an.' : 'Freigabe nicht bestätigt. Prüfe deine Meta-Einrichtung.'
  };
  function loginMessage(message = '') {
    ui.return.textContent = message;
    ui.return.hidden = !message;
  }
  if (Object.hasOwn(outcomeCopy,outcome)) loginMessage(outcomeCopy[outcome]);
  if (url.search) browser.history.replaceState(null,'',pagePath() + url.hash);

  function publishError(message = '') {
    ui['publish-error'].textContent = message;
    ui['publish-error'].hidden = !message;
  }
  function updateButtons() {
    const locked = pending || navigating;
    ui['instagram-upgrade'].hidden = !canUpgrade();
    ui['instagram-upgrade'].disabled = ui['open-facebook'].disabled = locked;
    for (const name of ['change','ask-connect','refresh','ask-disconnect','targets','disconnect','text','image','prepare','send','edit','check-status','advance','new-post','schedule','ask-cancel-schedule','keep-schedule','cancel-schedule']) ui[name].disabled = locked;
    ui.platform.disabled = locked || !!lockedPlatform();
    ui['cancel-disconnect'].disabled = locked;
    ui.image.disabled = locked || ui.image.options.length < 2;
    ui.send.disabled = locked || !preview || preview.expiresAtMs <= Date.now();
    ui.schedule.disabled = ui.send.disabled || !preview.schedule || scheduleTooSoon(preview.schedule.scheduledAt,Date.now(),preview.schedule.nativeFacebook);
    ui['new-post'].disabled = locked || !readyToPublish();
  }
  function setMedia(figure, image, video, media) {
    figure.hidden = !media;
    const reel = media?.type === 'video/mp4';
    image.hidden = !media || reel;
    image.alt = !media || reel ? '' : media.alt || '';
    if (image.hidden) image.removeAttribute('src');
    else if (image.getAttribute('src') !== media.url) image.src = media.url;
    video.hidden = !reel;
    if (reel) {
      video.setAttribute('aria-label',media.alt || media.name);
      if (video.getAttribute('src') !== media.url) video.src = media.url;
    } else if (video.hasAttribute('src')) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
  }
  function refreshFields() {
    const platform = ui.platform.value;
    const account = readiness?.connection;
    const sender = platform === 'instagram' ?
      (account?.instagramUsername && '@' + account.instagramUsername) : account?.pageName;
    ui['sender-name'].textContent = sender || PLATFORM[platform];
    ui['editor-title'].dataset.platform = platform;
    ui['editor-title'].querySelector('use').setAttribute('href','./takt-icons.svg#' + platform);
    const imageId = ui.image.value;
    const placeholder = documentTarget.createElement('option');
    placeholder.value = '';
    placeholder.textContent = platform === 'instagram' ? 'Bild oder Reel auswählen' : 'Kein Bild';
    const choices = [...mediaOptions.values()].filter(item => metaMediaSupported(platform,item.type));
    ui.image.replaceChildren(placeholder,...choices.map(item => {
      const option = documentTarget.createElement('option');
      option.value = item.id;
      option.textContent = item.type === 'video/mp4' ? item.name + ' · Reel' : item.name;
      return option;
    }));
    if (choices.some(item => item.id === imageId)) ui.image.value = imageId;
    ui['text-hint'].textContent = platform === 'instagram' ? 'Optional · höchstens 2.200 Zeichen' : 'Höchstens 5.000 Zeichen';
    ui['image-hint'].textContent = !catalogAvailable ? 'Medien nicht verfügbar. Prüfe den Status.' :
      platform === 'instagram' ? 'JPG bis 8 MiB oder MP4-Reel bis 8 MiB' : 'Optional · JPG, PNG oder MP4-Reel bis 8 MiB';
    setMedia(ui['image-preview'],ui['image-content'],ui['image-video'],mediaOptions.get(ui.image.value));
    updateButtons();
  }
  function renderTargets() {
    clearTimeout(selectionTimer);
    ui.targets.hidden = !selection;
    ui['connection-actions'].hidden = !!selection;
    ui['target-list'].replaceChildren();
    if (!selection) return;
    ui.accounts.open = true;
    ui['target-search'].value = '';
    ui['target-search'].hidden = selection.targets.length < 8;
    ui['no-match'].hidden = true;
    const names = new Set(), duplicateNames = new Set();
    for (const {pageName} of selection.targets) {
      if (names.has(pageName)) duplicateNames.add(pageName);
      names.add(pageName);
    }
    for (const {pageId,pageName,instagramUsername} of selection.targets) {
      const button = ui.target.content.firstElementChild.cloneNode(true);
      const [page,instagram] = button.querySelectorAll('bdi');
      page.textContent = duplicateNames.has(pageName) ? pageName + ' · ' + pageId : pageName;
      if (instagramUsername && !readiness.directInstagram) instagram.textContent = '@' + instagramUsername;
      else instagram.parentElement.remove();
      button.onclick = () => void finishSelection({pageId});
      ui['target-list'].append(button);
    }
    selectionTimer = setTimeout(() => {
      if (pending) return;
      selection = null;
      batchLogin = null;
      renderConnection();
      loginMessage(errors.META_SELECTION_EXPIRED);
      ui['ask-connect'].focus();
    },Math.min(selection.expiresAtMs - Date.now(),2147483647));
  }
  function renderConnection() {
    const stage = readiness?.stage;
    const account = readiness?.connection;
    if (stage !== accountStage) {
      const open = (stage !== 'linked' || canUpgrade()) && !receiptId;
      const restoreFocus = !open && ui.accounts.open && ui.accounts.contains(documentTarget.activeElement);
      ui.accounts.open = open;
      if (restoreFocus) ui.accounts.querySelector('summary').focus();
      accountStage = stage;
    }
    const platform = lockedPlatform();
    const login = direct ? 'instagram' : 'facebook';
    const name = PLATFORM[login];
    ui.heading.textContent = platform ? PLATFORM[platform] : 'Facebook & Instagram';
    ui.heading.previousElementSibling?.querySelector('use')?.setAttribute('href','./takt-icons.svg#' + (platform || 'meta'));
    documentTarget.title = 'Takt · ' + ui.heading.textContent;
    ui['connect-label'].textContent = needsInstagram() ? 'Instagram über Facebook verbinden' : 'Mit ' + name + ' verbinden';
    ui['ask-connect'].querySelector('use').setAttribute('href','./takt-icons.svg#' + login);
    ui['disconnect-provider'].textContent = name;
    ui.publication.hidden = stage !== 'linked' && !receiptId;
    ui.setup.hidden = stage !== 'not_configured';
    ui['ask-connect'].hidden = !readiness?.canStart || !!selection;
    ui['open-facebook'].hidden = true;
    ui['ask-disconnect'].hidden = !readiness?.canDisconnect;
    ui.account.hidden = !account || !!selection;
    renderTargets();
    ui['page-label'].hidden = ui['page-name'].hidden = direct;
    ui['instagram-label'].hidden = ui['instagram-name'].hidden = platform === 'facebook';
    ui['page-name'].textContent = account?.pageName ?? '';
    ui['instagram-name'].textContent = account?.instagramUsername ? '@' + account.instagramUsername :
      readiness?.instagramUpgradeEnabled || readiness?.instagramUpgradePending ? 'Nicht verbunden' : 'Kein Profikonto';
    const instagramAvailable = platform !== 'facebook' && !!account?.instagramAccountId && readiness.instagramPublishingEnabled;
    ui.platform.hidden = ui['platform-label'].hidden = !!platform;
    ui.platform.options[0].disabled = direct;
    ui.platform.options[1].disabled = !instagramAvailable;
    ui.platform.options[1].textContent = readiness?.instagramMediaUnavailable ? missingStorage : account?.instagramAccountId && !instagramAvailable ?
      'Instagram · Medienabruf deaktiviert' : 'Instagram-Profikonto';
    if (platform) ui.platform.value = platform;
    else if (preselectInstagram && instagramAvailable) {
      ui.platform.value = 'instagram';
      preselectInstagram = false;
    }
    else if (!instagramAvailable) ui.platform.value = 'facebook';
    ui.editor.hidden = !readyToPublish() || !!preview || !!receiptId ||
      !!readiness?.instagramMediaUnavailable && needsInstagram();
    const accountLabel = [!direct && account?.pageName,platform !== 'facebook' && account?.instagramUsername && '@'+account.instagramUsername].filter(Boolean).join(' · ');
    const copy = {
      not_configured:direct ? 'Instagram-Einrichtung fehlt.' : 'Meta-Einrichtung fehlt.', ready:'Bereit zum Verbinden.',
      linked:'Verbunden · ' + accountLabel, expired:'Freigabe abgelaufen.'
    };
    ui['connection-status'].textContent = selection ? (needsInstagram()?'Instagram-Konto wählen':'Facebook-Seite wählen') : copy[stage] || 'Status nicht verfügbar.';
    ui['connection-status'].dataset.stage = selection ? 'choose' : stage || '';
    if (selection && !selection.targets.length) loginMessage(errors.META_INSTAGRAM_UNAVAILABLE+' Beende zuerst die offene Auswahl.');
    else if (canUpgrade() && ['no_instagram','cancelled','failed'].includes(outcome)) {
      ui.accounts.open = true;
      loginMessage(outcome === 'no_instagram' ? 'Kein Instagram-Profikonto für diese Facebook-Seite freigegeben.' :
        outcome === 'cancelled' ? 'Freigabe abgebrochen. Facebook bleibt verbunden.' :
        'Instagram konnte nicht hinzugefügt werden. Facebook bleibt verbunden.');
    }
    else if (stage === 'linked' || selection || outcome === 'linked') loginMessage();
    else if (outcome === 'choose' && stage) loginMessage(errors.META_SELECTION_EXPIRED);
    if (!receiptId) ui['publish-status'].textContent = readiness?.instagramMediaUnavailable && (direct || needsInstagram()) ? missingStorage :
      readyToPublish() ? '' :
      stage === 'linked' ? errors.META_PUBLISHING_DISABLED : 'Verbinde zuerst ein Konto.';
    refreshFields();
  }
  function forgetPreview() {
    clearTimeout(timer);
    stopDeadline?.();
    stopDeadline = null;
    preview = null;
    ui.review.hidden = true;
    setMedia(ui['review-image'],ui['review-content'],ui['review-video'],null);
    ui.editor.hidden = !readyToPublish() || !!receiptId;
    updateButtons();
  }
  function showTime(node, schedule) {
    node.dateTime = schedule?.scheduledAt || '';
    node.textContent = schedule ? new Intl.DateTimeFormat('de-DE',{
      timeZone:schedule.timezone,dateStyle:'medium',timeStyle:'short'
    }).format(Date.parse(schedule.scheduledAt)) + ' · ' + schedule.timezone : '';
  }
  const queueHref = () => '/#queue?post=' + plannerSource.reference.id;
  function showReviewSchedule() {
    const {planned,schedule,scheduleMessage} = preview;
    ui['review-time-label'].hidden = ui['review-time-value'].hidden = !planned;
    showTime(ui['review-time'],planned);
    ui['review-schedule-note'].textContent = schedule?.nativeFacebook
      ? 'Facebook übernimmt den Termin. Änderungen und Stornierung danach in der Meta Business Suite.'
      : schedule?.hourly ? 'Takt startet den Cloud-Versand zur ersten vollen Stunde ab diesem Termin.'
      : 'Deine Freigabe startet den automatischen Versand ab diesem Termin.';
    ui.schedule.hidden = ui['review-schedule-note'].hidden = !schedule;
    ui['schedule-issue-text'].textContent = scheduleMessage;
    ui['schedule-issue'].hidden = ui['schedule-queue'].hidden = !scheduleMessage;
    if (scheduleMessage) ui['schedule-queue'].href = queueHref();
    else ui['schedule-queue'].removeAttribute('href');
    ui.send.classList.toggle('primary',!planned);
  }
  function expireSchedule() {
    if (!preview?.schedule) return;
    const focused = documentTarget.activeElement === ui.schedule;
    preview.scheduleMessage = scheduleIssueMessage(preview.schedule.nativeFacebook ? 'facebook_too_soon' : 'too_soon');
    preview.schedule = null;
    showReviewSchedule();
    updateButtons();
    if (focused) ui['schedule-queue'].focus();
  }
  function canCancelSchedule() { return !!receipt?.schedule && !receipt.schedule.nativeFacebook && (receipt.state==='scheduled'||receipt.schedule.provider==='instagram' && receipt.state==='processing'); }
  let viewVersion = 0;
  const publishedMedia = [ui['published-media'],ui['published-image'],ui['published-video']];
  function mediaError() {
    if (this.hidden || !this.hasAttribute('src')) return;
    setMedia(...publishedMedia,null);
    ui['published-note'].textContent = this.dataset.preview==='link' ? 'Keine Linkvorschau verfügbar.' : 'Medium nicht mehr verfügbar.';
  }
  ui['published-image'].onerror = ui['published-video'].onerror = mediaError;

  let livePost=null, updating=false, compared=null;
  const dialog=ui['change-dialog'], input=ui['change-text'], save=ui['change-send'];
  const validLive=(post,id,remoteId)=>post?.id===id && post.remoteId===remoteId &&
    string(post.version,RECEIPT_ID) && typeof post.text==='string';
  input.oninput=()=>{
    const count=[...input.value].length;
    ui['change-count'].textContent=count+' / '+META_TEXT_LIMITS.facebook;
    save.disabled=updating || !ui['change-check'].hidden || !livePost || !input.value.trim() || facebookTextKey(input.value)===facebookTextKey(livePost.text) || count>META_TEXT_LIMITS.facebook;
  };
  ui.change.onclick=()=>{
    if(pending || !livePost || livePost.id!==receiptId)return;
    compared=null;
    ui['change-diff'].hidden=ui['change-check'].hidden=true;
    input.value=livePost.text;
    ui['change-page'].textContent=ui['published-name'].textContent;
    ui['change-note'].textContent='';
    input.oninput();
    dialog.showModal();
    input.focus();
  };
  dialog.addEventListener('cancel',e=>{if(updating)e.preventDefault();});
  ui['change-close'].onclick=()=>{if(!updating)dialog.close();};
  function lockEdit(locked) {
    updating=input.disabled=ui['change-check'].disabled=ui['change-close'].disabled=ui['change-keep'].disabled=locked;
    input.oninput();
  }
  function displayLive(post) {
    livePost=post;
    ui['published-text'].textContent=post.text;
    if(ui['published-image'].dataset.preview==='link'){
      setMedia(...publishedMedia,null);
      ui['published-note'].textContent='';
    }
    if(ui['published-media'].hidden && /https?:\/\//i.test(post.text))showLink(post.remoteId);
  }
  async function checkEdit() {
    const {id,remoteId}=livePost;
    ui['change-diff'].hidden=true;
    ui['change-check'].hidden=false;
    ui['change-note'].textContent='Facebook-Text wird geprüft …';
    compared=null;
    try {
      const current=await request(PUBLISHING+'current?id='+id);
      if(!validLive(current,id,remoteId) || receiptId!==id)throw invalid();
      if(facebookTextKey(current.text)===facebookTextKey(input.value)){
        displayLive(current);
        ui['live-status'].textContent='Dein Text ist auf Facebook sichtbar.';
        dialog.close();
        return;
      }
      compared=current;
      ui['change-note'].textContent='Der Facebook-Text weicht ab. Dein Entwurf steht weiterhin oben.';
      ui['change-current'].textContent=current.text;
      ui['change-diff'].hidden=false;
    } catch {
      ui['change-note'].textContent='Facebook ist gerade nicht lesbar. Dein Entwurf bleibt in diesem Fenster erhalten.';
    }
  }
  ui['change-check'].onclick=async()=>{
    if(updating || !livePost)return;
    lockEdit(true);
    try { await checkEdit(); } finally {lockEdit(false);}
  };
  ui['change-keep'].onclick=()=>{
    if(!compared || updating)return;
    displayLive(compared);
    compared=null;
    ui['change-check'].hidden=ui['change-diff'].hidden=true;
    ui['change-note'].textContent='Beim Speichern wird der angezeigte Facebook-Text durch deinen Entwurf ersetzt.';
    input.oninput();
    input.focus();
  };
  save.onclick=async()=>{
    if(!livePost || updating || save.disabled || !dialog.open)return;
    const {id,remoteId,version}=livePost;
    lockEdit(true);
    ui['change-note'].textContent='Facebook wird aktualisiert …';
    try {
      const updated=await request(PUBLISHING+'update',{id,version,text:input.value,confirm:true});
      if(!validLive(updated,id,remoteId) || facebookTextKey(updated.text)!==facebookTextKey(input.value) || receiptId!==id)throw invalid();
      displayLive(updated);
      ui['live-status'].textContent='Auf Facebook aktualisiert.';
      dialog.close();
    } catch(error) {
      if(error.status<500 && error.code && error.code!=='FACEBOOK_EDIT_CONFLICT')ui['change-note'].textContent=error.message;
      else await checkEdit();
    } finally {lockEdit(false);}
  };
  function showLink(remoteId){
    ui['published-image'].dataset.preview='link';
    setMedia(...publishedMedia,{type:'image/jpeg',url:'/api/providers/meta/comments/picture?provider=facebook&postId='+encodeURIComponent(remoteId),alt:'Vorschaubild des Facebook-Beitrags'});
    ui['published-note'].textContent='Linkvorschau';
  }
  async function loadPublished(id,remoteId,provider,version) {
    const note = ui['published-note'];
    note.textContent = 'Beitrag wird geladen …';
    try {
      const data = await request(PUBLISHING + 'published?id=' + id);
      if (version !== viewVersion) return;
      if (data?.id !== id || data.remoteId !== remoteId || data.provider !== provider ||
          typeof data.text !== 'string' || typeof data.target !== 'string') throw invalid();
      ui['published-name'].textContent = data.target;
      const date = data.recordedAt && new Date(data.recordedAt);
      ui['published-date'].textContent = PLATFORM[provider] + (date && Number.isFinite(date.getTime())
        ? ' · ' + date.toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'}) : '');
      ui['published-text'].textContent = data.text;
      const media = data.media;
      note.textContent = data.mediaMissing ? 'Medium nicht mehr verfügbar.' : '';
      delete ui['published-image'].dataset.preview;
      if (!media && provider==='facebook' && (/https?:\/\//i.test(data.text) || data.mediaMissing)) {
        showLink(remoteId);
      } else if (media && string(media.id,ID) && metaMediaSupported(provider,media.type)) {
        setMedia(...publishedMedia,{...media,url:'/api/planner/media/' + media.id});
      }
      if(provider==='facebook'){
        ui['live-status'].textContent='Gespeicherter Versandstand';
        if(!readyToPublish())return;
        try {
          const post=await request(PUBLISHING+'current?id='+id);
          if(version!==viewVersion)return;
          if(!validLive(post,id,remoteId))throw invalid();
          livePost=post;
          ui.change.hidden=false;
          ui['published-text'].textContent=post.text;
          ui['live-status'].textContent='';
          if(!media && post.text!==data.text){
            setMedia(...publishedMedia,null);
            note.textContent='';
            if(/https?:\/\//i.test(post.text))showLink(remoteId);
          }
        } catch {
          if(version===viewVersion)ui['live-status'].textContent='Gespeicherter Versandstand · Facebook-Text nicht abrufbar.';
        }
      }
    } catch {
      if (version === viewVersion) note.textContent = 'Vorschau nicht verfügbar. Bitte Status erneut abrufen.';
    }
  }

  function addReply(item,comment,provider,postId,after) {
    const make=tag=>documentTarget.createElement(tag);
    const open=make('button'), form=make('form'), field=make('textarea'), send=make('button'), status=make('p');
    open.type='button';
    open.className='button quiet';
    open.textContent='Antworten';
    form.hidden=true;
    field.required=true;
    field.maxLength=2000;
    field.placeholder='Deine Antwort';
    field.setAttribute('aria-label','Antwort auf den Kommentar von '+(comment.author || PLATFORM[provider]));
    send.type='submit';
    send.className='button primary';
    send.textContent='Antwort veröffentlichen';
    send.disabled=true;
    status.setAttribute('role','status');
    form.append(field,send);
    item.append(open,form,status);
    open.onclick=()=>{
      form.hidden=!form.hidden;
      open.textContent=form.hidden?'Antworten':'Abbrechen';
      if(!form.hidden)field.focus();
    };
    field.oninput=()=>{send.disabled=!field.value.trim();};
    form.onsubmit=async event=>{
      event.preventDefault();
      if(send.disabled || !field.value.trim())return;
      open.disabled=field.disabled=send.disabled=true;
      status.textContent='Wird gesendet …';
      try {
        const result=await request('/api/providers/meta/comments/reply',{postId,commentId:comment.id,
          text:field.value.trim(),provider,receipt:true,after:after || null});
        if(result?.state!=='published')throw invalid();
        open.hidden=form.hidden=true;
        status.textContent='Veröffentlicht · '+field.value.trim();
      } catch(error) {
        if(error.code && error.status<500){
          open.disabled=field.disabled=send.disabled=false;
          status.textContent=error.message;
        }else status.textContent='Versand unklar. Prüfe den Verlauf vor einem erneuten Versuch.';
      }
    };
  }
  let updateComments;
  browser.addEventListener('takt-comments',event=>updateComments?.(event.detail));
  function showPublished(id,remoteId) {
    updateComments=null;
    livePost=null;
    ui.change.hidden=true;
    ui['live-status'].textContent='';
    const version = ++viewVersion;
    const fbReel = receipt?.warning==='FACEBOOK_REEL' && string(remoteId,ACCOUNT_ID);
    const href = fbReel?'https://www.facebook.com/reel/'+remoteId+'/':facebookPostUrl(remoteId);
    const provider = href ? 'facebook' : 'instagram';
    const list = ui['comments-list'], note = ui['comments-note'], more = ui['comments-more'], next = ui['comments-next'];
    ui.original.hidden = !href;
    ui.published.hidden = ui.comments.hidden = !remoteId;
    list.replaceChildren();
    more.hidden = next.hidden = true;
    next.onclick = null;
    ui.original.removeAttribute('href');
    more.removeAttribute('href');
    setMedia(...publishedMedia,null);
    for (const field of ['name','date','text','note']) ui['published-'+field].textContent = '';
    if (!remoteId) return;
    ui['inbox'].href='/comments.html?provider='+provider;
    ui.comments.querySelector('[data-comment-alerts]').hidden=!href;
    ui['published-icon'].setAttribute('href','./takt-icons.svg#' + provider);
    if (href) ui.original.href = more.href = href;
    void loadPublished(id,remoteId,provider,version);
    if(fbReel){ui.comments.hidden=true;return;}
    const seen = new Set();
    async function comments(after) {
      next.disabled = true;
      more.hidden = true;
      note.textContent = 'Kommentare werden geladen …';
      try {
        const params = new URLSearchParams({provider,postId:remoteId});
        if (after) params.set('after',after);
        const result = await request('/api/providers/meta/comments/post?' + params);
        if (version !== viewVersion) return;
        if (!Array.isArray(result?.comments) || result.comments.length > 12) throw invalid();
        for (const comment of result.comments) {
          if (comment.id && seen.has(comment.id)) continue;
          seen.add(comment.id);
          const item = documentTarget.createElement('li');
          const author = documentTarget.createElement('strong');
          author.textContent = comment.author || PLATFORM[provider] + '-Nutzer';
          item.append(author);
          if (comment.time && Number.isFinite(Date.parse(comment.time))) {
            const time = documentTarget.createElement('time');
            time.dateTime = comment.time;
            time.textContent = new Date(comment.time).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'});
            item.append(time);
          }
          const body = documentTarget.createElement('p');
          body.textContent = comment.text || 'Anhang auf ' + PLATFORM[provider] + ' ansehen';
          item.append(body);
          if(result.canPublish && comment.id && comment.canReply)addReply(item,comment,provider,remoteId,after);
          else if(result.canPublish && comment.canReply===false) {
            const denied=documentTarget.createElement('small');
            denied.textContent='Meta erlaubt hier keine Antwort. Prüfe die Kommentarrechte der Seite.';
            item.append(denied);
          }
          list.append(item);
        }
        note.textContent = list.children.length ? '' : 'Noch keine Kommentare.';
        next.hidden = !result.hasMore || !result.after;
        next.onclick = next.hidden ? null : () => void comments(result.after);
        more.hidden = !href || !result.hasMore || !next.hidden;
      } catch (error) {
        if (version !== viewVersion) return;
        note.textContent = error.code ? error.message : 'Kommentare konnten nicht geladen werden.';
        more.hidden = !href;
      } finally {
        if (version === viewVersion) next.disabled = false;
      }
    }
    updateComments=ids=>{
      if(!href || (ids && !ids.includes(remoteId)) || next.disabled || list.querySelector('form:not([hidden]),textarea:disabled'))return;
      seen.clear();
      list.replaceChildren();
      void comments();
    };
    void comments();
  }
  function showReceipt() {
    if (!pending) showPublished(receiptId,receipt?.state === 'published' ? receipt.remoteId : null);
    ui.receipt.hidden = !receiptId;
    if (!receiptId) return;
    ui.publication.hidden = false;
    ui.editor.hidden = true;
    ui.advance.hidden = receipt?.provider==='facebook' || !readyToPublish() || receipt?.state !== 'processing' || !!receipt.schedule;
    ui['new-post'].hidden = !terminalStates.has(receipt?.state);
    ui['facebook-calendar'].hidden = !receipt?.schedule?.nativeFacebook;
    ui['ask-cancel-schedule'].hidden = !canCancelSchedule();
    ui['receipt-schedule'].hidden = !receipt?.schedule;
    showTime(ui['receipt-time'],receipt?.schedule);
    const warnings = {CAPTION_NOT_ATTACHED:'Meta meldet, dass die Bildunterschrift fehlt.',USER_TAGGING_FAILURE:'Meta meldet, dass die Kontomarkierung fehlgeschlagen ist.'};
    const warning = Object.hasOwn(warnings,receipt?.warning) ? ' ' + warnings[receipt.warning] : '';
    const copy = {
      published:receipt?.warning==='FACEBOOK_REEL'?'Reel veröffentlicht.':(facebookPostUrl(receipt?.remoteId) ? 'Veröffentlicht.' : 'Veröffentlicht. Beitrags-ID ' + receipt?.remoteId + '.') + warning,
      scheduled:receipt?.schedule?.nativeFacebook
        ? (Date.parse(receipt.schedule.scheduledAt)<=Date.now() ? 'Veröffentlichung noch nicht bestätigt. Bitte bei Facebook prüfen.' : 'Termin von Facebook bestätigt.')
        : 'Versand freigegeben.',
      processing:receipt?.schedule ? 'Automatischer Versand läuft.' :
        'Meta verarbeitet den Beitrag.',
      cancelled:'Versand abgebrochen.',
      expired:'Termin abgelaufen.',
      blocked:'Versand gestoppt.',
      unconfirmed:'Versand unklar. Prüfe den Beitrag auf der Plattform.',
      rejected:'Versand abgelehnt. Prüfe Konto und Beitrag.',
      review:'Versand noch offen. Prüfe den Status.'
    };
    const reason = Object.hasOwn(errors,receipt?.reason) ? ' ' + errors[receipt.reason] : '';
    ui['receipt-detail'].textContent = (copy[receipt?.state] || 'Versandstatus offen. Rufe ihn erneut ab.') + reason;
    ui['publish-status'].textContent = '';
    updateButtons();
  }

  function loadSavedPost(state) {
    if (!handoff) return;
    const reference = readMetaHandoff(handoff);
    const saved = savedMetaPost(state,reference);
    if (lockedPlatform() && saved.provider !== lockedPlatform()) throw Error('Öffne den Beitrag erneut im passenden Kanal.');
    if (saved.provider === 'instagram' && readiness.instagramMediaUnavailable) {
      ui.accounts.open = true;
      ui.editor.hidden = true;
      ui['open-facebook'].hidden = direct;
      linkBackToPost(reference.id,documentTarget);
      ui['publish-status'].textContent = missingStorage;
      return;
    }
    if (saved.provider === 'instagram' && !readiness.connection?.instagramAccountId) {
      ui.accounts.open = true;
      if (canUpgrade() || readiness.instagramUpgradePending) {
        // Keep the original reference for consent. Never substitute the Page for the requested profile.
        ui.publication.hidden = ui.editor.hidden = true;
        ui['open-facebook'].hidden = false;
        if (readiness.instagramUpgradePending) loginMessage('Instagram nach dem Facebook-Versand hinzufügen.');
        linkBackToPost(reference.id,documentTarget);
        return;
      }
      throw Error(errors.IG_ACCOUNT_REQUIRED);
    }
    handoff = null;
    if (saved.provider === 'instagram' && !readiness.instagramPublishingEnabled) throw Error(errors.META_INSTAGRAM_MEDIA_DISABLED);
    const media = mediaOptions.get(saved.mediaId);
    if (saved.mediaId && !metaMediaSupported(saved.provider,media?.type)) throw Error(errors.META_MEDIA_UNAVAILABLE);
    ui.platform.value = saved.provider;
    ui.text.value = saved.text;
    const post = state.posts.find(item => item.id === reference.id);
    const variant = post.variants.find(item => item.channelId === reference.channelId);
    const schedule = post.stage === 'planned' && variant.status === 'planned'
      ? {scheduledAt:variant.scheduledAt,timezone:variant.timezone} : null;
    plannerSource = {saved,reference,schedule};
    publishError();
    linkBackToPost(reference.id,documentTarget);
    refreshFields();
    ui.image.value = saved.mediaId ?? '';
    setMedia(ui['image-preview'],ui['image-content'],ui['image-video'],media);
    ui['publish-status'].textContent = 'Kanalvariante übernommen.';
  }

  async function load() {
    if (pending || navigating) return;
    pending = true;
    selection = null;
    clearTimeout(selectionTimer);
    forgetPreview();
    ui['connection-status'].textContent = 'Verbindung wird geprüft …';
    ui['connection-status'].dataset.stage = '';
    try {
      if (!direct) {
        readiness = {...readMetaReadiness(await request(OAUTH + 'readiness',undefined,{onIssue:issue=>{
          if (outcome === 'failed' && Object.hasOwn(loginIssues,issue)) loginMessage(loginIssues[issue]);
        }})),loginProvider:'meta'};
        if (readiness.directInstagram && handoff && readMetaHandoff(handoff).channelId === 'instagram') {
          direct = true;
          browser.history.replaceState(null,'',pagePath() + url.hash);
        }
      }
      if (direct) readiness = {...readInstagramReadiness(await request(INSTAGRAM_OAUTH + 'readiness')),loginProvider:'instagram'};
      if (readiness.stage === 'linked' && readiness.connection.expiresAtMs <= Date.now()) {
        readiness = {...readiness,stage:'expired',canStart:true};
      }
      if (readiness.accountSelection && readiness.canStart) {
        const options = readMetaTargets(await request(OAUTH + 'targets'));
        if (options.targets.length && options.expiresAtMs > Date.now()) {
          retryPost = null;
          // A picker left open by an earlier Facebook login may include Page-only
          // grants. Keep the cancel action even when no Instagram profile fits.
          selection = needsInstagram() ?
            {...options,targets:options.targets.filter(target=>target.instagramAccountId)} : options;
        }
      }
      if (retryPost && !retryHandoff()) retryPost = null;
      let state;
      if (readyToPublish()) {
        try {
          state = await request('/api/planner/state');
          mediaOptions = metaSavedMedia(state?.media);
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
      retryPost = null;
      selection = null;
      loginMessage();
      mediaOptions = new Map();
      catalogAvailable = false;
      renderConnection();
      ui['connection-status'].textContent = error.code ? error.message : error.status === 404 ?
        'Kontoverbindung hier nicht verfügbar.' : 'Verbindung konnte nicht geprüft werden.';
    } finally {
      pending = false;
      outcome = null;
      if (!selection) batchLogin = null;
      if (receiptId) showReceipt();
      updateButtons();
      if (selection) (ui['target-search'].hidden ? ui.accounts.querySelector('summary') : ui['target-search']).focus();
    }
  }

  async function finishSelection(body) {
    if (pending || navigating || !selection) return;
    if (!body.cancel && !selection.targets.some(target=>target.pageId === body.pageId)) return;
    pending = true;
    updateButtons();
    loginMessage();
    ui['connection-status'].textContent = body.cancel ? 'Auswahl wird beendet …' : 'Konto wird verbunden …';
    let failure;
    try {
      await request(OAUTH + 'targets',body,{empty:true});
    } catch (error) {
      failure = error.code ? error.message : 'Auswahl nicht bestätigt. Prüfe die Verbindung.';
    }
    pending = false;
    if (!failure && resumeBatch(body.cancel ? 'cancelled' : 'linked')) {
      clearTimeout(selectionTimer);
      navigating = true;
      return;
    }
    await load();
    if (failure && readiness?.stage !== 'linked') loginMessage(failure);
    if (!selection) (readiness?.canStart ? ui['ask-connect'] : ui.accounts.querySelector('summary')).focus();
  }
  async function prepare(event) {
    event.preventDefault();
    if (pending || !readyToPublish() || receiptId) return;
    publishError();
    const provider = lockedPlatform() || ui.platform.value;
    const text = ui.text.value;
    const media = mediaOptions.get(ui.image.value);
    if (!Object.hasOwn(PLATFORM,provider)) return;
    if ([...text].length > META_TEXT_LIMITS[provider]) {
      publishError(errors.TEXT_TOO_LONG);
      ui.text.focus();
      return;
    }
    if (provider === 'instagram' && (!readiness.instagramPublishingEnabled || !metaMediaSupported(provider,media?.type))) {
      publishError(!readiness.instagramPublishingEnabled ? errors.META_INSTAGRAM_MEDIA_DISABLED : errors.INSTAGRAM_MEDIA_REQUIRED);
      (ui.image.disabled ? ui.platform.hidden ? ui.text : ui.platform : ui.image).focus();
      return;
    }
    if (ui.image.value && !metaMediaSupported(provider,media?.type) || !text.trim() && !media) {
      publishError(ui.image.value ? errors.INVALID_MEDIA : errors.CONTENT_REQUIRED);
      ui.text.focus();
      return;
    }
    const input = {provider,text,mediaId:media?.id ?? null};
    const source = plannerSource && metaPublicationSource(plannerSource.saved,plannerSource.reference,input);
    pending = true;
    updateButtons();
    ui['publish-status'].textContent = 'Vorschau wird geladen …';
    try {
      preview = readPreview(await request(PUBLISHING + 'preview',source ? {...input,source} : input),input,readiness.connection,Date.now(),source ? plannerSource.schedule : null,media);
      ui['review-target'].textContent = PLATFORM[provider] + ' · ' + preview.target.label + (media?.type === 'video/mp4' ? ' · Reel' : '');
      ui['review-filename'].textContent = preview.media?.name || 'Kein Medium';
      setMedia(ui['review-image'],ui['review-content'],ui['review-video'],media);
      ui['review-text'].textContent = preview.text || 'Kein Beitragstext';
      ui['send-label'].textContent = provider === 'instagram' ? (preview.planned ? 'Jetzt an Instagram senden' : 'An Instagram senden') : 'Jetzt veröffentlichen';
      showReviewSchedule();
      if (preview.schedule) stopDeadline = watchScheduleDeadline(preview.schedule.scheduledAt,expireSchedule,{nativeFacebook:preview.schedule.nativeFacebook});
      ui['review-note'].hidden = !!preview.planned || provider !== 'instagram';
      ui['review-note'].textContent = provider === 'instagram' ? 'Bestätige die Veröffentlichung nach der Verarbeitung durch Instagram.' : '';
      ui['image-video'].pause();
      ui.editor.hidden = true;
      ui.review.hidden = false;
      ui['review-title'].focus();
      ui['publish-status'].textContent = '';
      timer = setTimeout(() => {
        publishError(errors.META_REVIEW_EXPIRED);
        updateButtons();
      },Math.min(preview.expiresAtMs - Date.now(),2147483647));
    } catch (error) {
      publishError(error.code ? error.message : 'Vorschau konnte nicht bestätigt werden. Prüfe Konto und Beitrag.');
      ui['publish-status'].textContent = '';
    } finally {
      pending = false;
      updateButtons();
    }
  }
  async function submit(action) {
    const start = action === 'submit' || action === 'schedule';
    const scheduling = action === 'schedule';
    if (scheduling && preview?.schedule && scheduleTooSoon(preview.schedule.scheduledAt,Date.now(),preview.schedule.nativeFacebook)) return expireSchedule();
    if (pending || !readyToPublish() || start && (!preview || preview.expiresAtMs <= Date.now()) ||
      scheduling && ui.schedule.disabled || action === 'advance' && (receipt?.state !== 'processing' || receipt.schedule)) return;
    if (action === 'submit' && preview.planned) {
      if (!browser.confirm('Jetzt an ' + PLATFORM[preview.provider] + ' senden? Der geplante Termin gilt für diesen Versand nicht.')) return;
      if (preview.expiresAtMs <= Date.now()) return updateButtons();
    }
    const expectedSchedule = scheduling ? {...preview.schedule,provider:preview.provider} : null;
    publishError();
    if (start) {
      receiptId = preview.id;
      browser.history.replaceState(null,'',pagePath() + '#receipt=' + receiptId);
      forgetPreview();
    }
    pending = true;
    receipt = null;
    showReceipt();
    ui['receipt-detail'].textContent = scheduling ? 'Freigabe wird gespeichert …' : 'Versand wird geprüft …';
    ui['receipt-title'].focus();
    try {
      receipt = readMetaReceipt(await request(PUBLISHING + action,{id:receiptId,confirm:true}),receiptId,{expectedSchedule});
    } catch (error) {
      if (start && (scheduling ? preScheduleErrors : preClaimErrors).has(error.code)) {
        receiptId = null;
        browser.history.replaceState(null,'',pagePath());
        renderConnection();
      }
      publishError(error.code ? error.message : 'Versandstatus unklar. Prüfe den Beitrag auf der Plattform.');
      // Only a definitive refusal before scheduling may send the user back to change the slot.
      if (scheduling && Object.hasOwn(scheduleErrors,error.code)) {
        const time = documentTarget.createElement('time');
        showTime(time,expectedSchedule);
        const back = ui['schedule-queue'].cloneNode(true);
        back.removeAttribute('id');
        back.href = queueHref();
        back.hidden = false;
        ui['publish-error'].append(time,back);
        back.focus();
      }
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
      const data = await request(PUBLISHING + 'status?id=' + encodeURIComponent(receiptId));
      receipt = readMetaReceipt(data,receiptId,{statusRead:true});
      // Receipt links carry no platform. Only the authenticated receipt can
      // switch a Page view to the direct Instagram account (or back).
      if (!direct && readiness?.directInstagram && data.provider === 'instagram' ||
          direct && data.provider === 'facebook') {
        direct = data.provider === 'instagram';
        readiness = null;
        pending = false;
        browser.history.replaceState(null,'',pagePath() + '#receipt=' + receiptId);
        await load();
      }
    } catch {
      receipt = null;
      publishError('Versandstatus nicht verfügbar.');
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
      if (receipt.state !== 'cancelled') publishError('Abbruch offen. Prüfe den Versandstatus.');
    } catch (error) {
      publishError(error.code ? error.message : 'Abbruch offen. Rufe den Versandstatus ab.');
    } finally {
      pending = false;
      showReceipt();
    }
  }

  ui.editor.addEventListener('submit',prepare);
  ui.platform.addEventListener('change',() => { publishError(); refreshFields(); });
  ui.image.addEventListener('change',() => {
    publishError();
    setMedia(ui['image-preview'],ui['image-content'],ui['image-video'],mediaOptions.get(ui.image.value));
  });
  ui.text.addEventListener('input',() => publishError());
  ui.refresh.onclick = () => void load();
  ui['target-search'].oninput = () => {
    const query = ui['target-search'].value.trim().toLowerCase();
    for (const button of ui['target-list'].children) {
      button.hidden = !button.querySelector('.target-names').textContent.toLowerCase().includes(query);
    }
    ui['no-match'].hidden = !!ui['target-list'].querySelector('button:not([hidden])');
  };
  ui['cancel-selection'].onclick = () => void finishSelection({cancel:true});
  ui['ask-disconnect'].onclick = () => ui['disconnect-confirm'].showModal();
  ui['cancel-disconnect'].onclick = () => ui['disconnect-confirm'].close();
  ui['disconnect-confirm'].addEventListener('cancel',event => {
    if (pending) event.preventDefault();
  });
  ui['open-facebook'].onclick = () => {
    if (pending || navigating || ui['open-facebook'].hidden) return;
    handoff = null;
    browser.history.replaceState(null,'',pagePath());
    renderConnection();
    ui.text.focus();
  };
  ui['ask-connect'].onclick = () => startLogin(false);
  ui['instagram-upgrade'].onclick = () => startLogin(true);
  async function startLogin(upgrade) {
    if (pending || navigating || selection || (upgrade ? ui['instagram-upgrade'].hidden : !readiness?.canStart)) return;
    // Only the verified readiness response may select the login endpoint.
    const provider = readiness?.loginProvider;
    if (provider !== (direct ? 'instagram' : 'meta') || (upgrade && provider !== 'meta')) return;
    const retry = !upgrade && retryPost;
    const saved = retry ? retryHandoff() : upgrade && plannerSource ? url.hash : handoff;
    if (upgrade) {
      const input = {provider:ui.platform.value,text:ui.text.value,mediaId:ui.image.value || null};
      const changed = plannerSource ? !metaPublicationSource(plannerSource.saved,plannerSource.reference,input) : input.text || input.mediaId;
      if (changed && !browser.confirm('Ungespeicherte Änderungen verwerfen und zu Facebook wechseln?')) return;
      if (!canUpgrade()) {
        updateButtons();
        loginMessage(errors.META_CONNECTION_CHANGED);
        return;
      }
    }
    pending = true;
    loginMessage();
    if (upgrade) loginMessage('Weiter zu Facebook …');
    else ui['connection-status'].textContent = direct ? 'Weiter zu Instagram …' : 'Weiter zu Facebook …';
    updateButtons();
    try {
      if (saved) readMetaHandoff(saved);
      const body = upgrade ? instagramUpgradeBody(readiness) : needsInstagram() ? {target:'instagram'} : {};
      const location = provider === 'instagram' ? validateInstagramAuthorization(await request(INSTAGRAM_OAUTH + 'start',{}),url.origin)
        : metaAuthorizationURL(await request(OAUTH + 'start',body),url.origin);
      if (upgrade && !canUpgrade()) throw invalid();
      forgetBatchLogin(browser);
      if (retry) {
        // A slow /start response cannot renew the hint or restore a different route.
        rememberPost(browser,saved && retry === retryPost && retryHandoff(),direct,false,retry.expiresAtMs);
      } else if (!saved && (upgrade || needsInstagram())) rememberMetaAccount(browser,'instagram');
      else rememberPost(browser,saved,direct,upgrade);
      navigating = true;
      browser.top.location.href = location;
    } catch (error) {
      if (navigating) rememberPost(browser,null,direct);
      navigating = false;
      const message = error.code ? error.message : 'Weiterleitung fehlgeschlagen. Prüfe den Status.';
      if (upgrade) loginMessage(message);
      else ui['connection-status'].textContent = message;
    } finally {
      pending = false;
      updateButtons();
    }
  }
  ui.disconnect.onclick = async () => {
    if (pending || !readiness?.canDisconnect || !ui['disconnect-confirm'].open) return;
    const {id:connectionId,revision} = readiness.connection;
    forgetPreview();
    pending = true;
    updateButtons();
    try {
      await request((direct ? INSTAGRAM_OAUTH : OAUTH) + 'disconnect',{connectionId,revision},{empty:true});
      pending = false;
      ui['disconnect-confirm'].close();
      await load();
      ui.refresh.focus();
    } catch {
      readiness = null;
      renderConnection();
      ui['disconnect-confirm'].close();
      ui['connection-status'].textContent = 'Trennung offen. Prüfe den Status.';
    } finally {
      pending = false;
      updateButtons();
    }
  };
  ui.edit.onclick = () => {
    if (pending) return;
    forgetPreview();
    publishError();
    ui['publish-status'].textContent = '';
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
    showPublished(null,null);
    plannerSource = null;
    if (receipt.state === 'published' || receipt.schedule) {
      ui.text.value = '';
      ui.image.value = '';
    }
    receipt = null;
    browser.history.replaceState(null,'',pagePath());
    ui.receipt.hidden = true;
    publishError();
    renderConnection();
    ui.text.focus();
  };
  if (receiptId) showReceipt();
  for (const event of ['pagehide','popstate','hashchange']) browser.addEventListener(event,() => {
    retryPost = null;
    batchLogin = null;
  });
  browser.addEventListener('pageshow', event => {
    if (event.persisted && navigating) {
      navigating = false;
      rememberPost(browser,null,direct);
      void load();
    }
  });
  void load().then(() => receiptId ? checkReceipt() : undefined);
}

if (typeof document !== 'undefined' && document.getElementById('meta-editor')) initMetaPage();
