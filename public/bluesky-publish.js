import {linkBackToPost} from './queue-return.js';
import {blueskyPublishRoute,forgetBlueskyLogin,loadBlueskyPublisher,startBlueskyPublisherLogin} from './bluesky-login.js';
import {BLUESKY_MAX_IMAGES,BLUESKY_MAX_IMAGE_BYTES,blueskyImageType} from './data-client/planner-targets.mjs';
import {createPlannerClient} from './data-client/client.mjs';
import {createActionIcon} from './takt-icons.js';

const prefix = '/api/providers/bluesky/publishing/';
const idPattern = /^[A-Za-z0-9_-]{43}$/;
const mediaId = /^[A-Za-z0-9_-]{1,100}$/;
const linkPattern = /^https:\/\/bsky\.app\/profile\/did:plc:[2-7a-z]{24}\/post\/[234567a-z]{13}$/;
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('und',{granularity:'grapheme'}) : null;
const encoder = new TextEncoder();
const planner = createPlannerClient({fetcher:(url,options) => fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(10000)})});
const labels = {
  BLUESKY_DISABLED:'Bluesky-Versand ist für diesen Arbeitsbereich noch nicht eingerichtet.',
  BLUESKY_SOURCE_CHANGED:'Der gespeicherte Beitrag hat sich geändert. Öffne ihn erneut im Planer.',
  BLUESKY_TEXT_INVALID:'Schreibe einen Text oder wähle Bilder. Der Text darf höchstens 300 Zeichen und 3.000 UTF-8-Bytes belegen.',
  BLUESKY_MEDIA_INVALID:'Wähle bis zu vier unterschiedliche Bilder.',
  BLUESKY_MEDIA_UNAVAILABLE:'Bluesky braucht gespeicherte JPG-, PNG- oder WebP-Bilder bis 2 MB mit Alternativtext. Prüfe die Bilder im Planer.',
  BLUESKY_UPLOAD_FAILED:'Bluesky hat den Bildupload abgelehnt. Du kannst es aus der Vorschau erneut versuchen.',
  BLUESKY_REVIEW_EXPIRED:'Die Vorschau ist abgelaufen. Öffne eine neue Vorschau.',
  BLUESKY_DUPLICATE:'Dieser Beitrag wurde bereits freigegeben. Prüfe den Versandverlauf.',
  BLUESKY_LOGIN_FAILED:'Bluesky konnte das konfigurierte Konto nicht bestätigen.',
  BLUESKY_REVIEW_LIMIT:'Zu viele offene Vorschauen. Versuche es in fünf Minuten erneut.',
  BLUESKY_REVIEW_MISSING:'Der Versandbeleg ist nicht verfügbar.',
  BLUESKY_UNAVAILABLE:'Bluesky ist gerade nicht erreichbar.'
};
const element = id => document.getElementById('bluesky-' + id);
const fields = Object.fromEntries(['message','editor','text','limit','preview','review','review-heading','target','review-text',
  'selection','chooser','catalog','image-status','review-images','edit','send','outcome','outcome-heading','remote','check','new',
  'history','history-list','history-status','setup','connect','recheck'].map(id => [id,element(id)]));
const route = blueskyPublishRoute(location);
forgetBlueskyLogin(window);
let review = null;
let source = route?.source;
if (source) linkBackToPost(source.postId);
let savedInput = null;
let selection = [], catalog = null, loadingImages = false;
let busy = false;
let canSend = false;
let activeReceipt = route?.receipt;

function display(section) {
  for (const id of ['editor','review','outcome']) fields[id].hidden = id !== section;
}

function message(value) { fields.message.textContent = value; }

function updateCounter() {
  const text = fields.text.value;
  const length = segmenter ? [...segmenter.segment(text)].length : Array.from(text).length;
  const tooManyBytes = encoder.encode(text).length > 3000;
  fields.limit.textContent = tooManyBytes ? '3.000 UTF-8-Bytes überschritten' : `${length} / 300 Zeichen`;
  fields.preview.disabled = busy || length > 300 || tooManyBytes || !(text.trim() || selection.length);
}

function setBusy(next) {
  busy = next;
  for (const id of ['edit','send','check','new','connect','recheck']) fields[id].disabled = next;
  fields.text.disabled = next;
  fields.chooser.inert = fields.selection.inert = next;
  updateCounter();
}

function imageMetadata(value) {
  const {id,name,alt,type,size} = value ?? {};
  return typeof id === 'string' && mediaId.test(id) && typeof name === 'string' && name.length <= 255 &&
    typeof alt === 'string' && alt.trim() && alt.length <= 2000 && blueskyImageType(type) &&
    Number.isSafeInteger(size) && size > 0 && size <= BLUESKY_MAX_IMAGE_BYTES ? {id,name,alt,type,size} : null;
}

function thumbnail(photo,alt = photo.alt) {
  const image = document.createElement('img');
  image.src = '/api/planner/media/' + photo.id;
  image.alt = alt;
  image.loading = 'lazy';
  return image;
}

function renderImages(list,photos,{editable = false} = {}) {
  list.hidden = !photos.length;
  list.replaceChildren(...photos.map(photo => {
    const item = document.createElement('li');
    const figure = document.createElement('figure');
    const caption = document.createElement('figcaption');
    caption.textContent = editable ? photo.name || 'Bild' : photo.alt;
    figure.append(thumbnail(photo),caption);
    item.append(figure);
    if (editable) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'icon-button';
      remove.setAttribute('aria-label',(photo.name || 'Bild') + ' entfernen');
      remove.append(createActionIcon('x'));
      remove.addEventListener('click',() => {
        setSelection(selection.filter(item => item.id !== photo.id));
        fields.chooser.querySelector('summary').focus();
      });
      item.append(remove);
    }
    return item;
  }));
}

function setSelection(images) {
  selection = images;
  renderImages(fields.selection,images,{editable:true});
  if (catalog) {
    for (const button of fields.catalog.querySelectorAll('button')) {
      const chosen = images.some(image => image.id === button.dataset.image);
      button.setAttribute('aria-pressed',String(chosen));
      button.disabled = !chosen && images.length >= BLUESKY_MAX_IMAGES;
    }
    fields['image-status'].textContent = catalog.length
      ? `${images.length} / ${BLUESKY_MAX_IMAGES} ausgewählt · je bis 2 MB`
      : 'Keine Bilder bis 2 MB mit Alternativtext in der Bibliothek.';
  }
  updateCounter();
}

async function loadImages() {
  if (catalog || loadingImages) return;
  loadingImages = true;
  fields['image-status'].textContent = 'Bilder werden geladen …';
  try {
    const {media} = await planner.load();
    if (!Array.isArray(media) || media.length > 100) throw Error();
    catalog = media.map(asset => imageMetadata({id:asset?.id,name:asset?.filename,alt:asset?.altText,
      type:asset?.mimeType,size:asset?.size})).filter(Boolean);
    fields.catalog.replaceChildren(...catalog.map(photo => {
      const button = document.createElement('button');
      const name = document.createElement('span');
      button.type = 'button';
      button.className = 'button subtle';
      button.dataset.image = photo.id;
      name.textContent = photo.name || 'Bild';
      button.append(thumbnail(photo,''),name);
      button.addEventListener('click',() => {
        if (busy) return;
        const chosen = selection.some(image => image.id === photo.id);
        if (chosen) setSelection(selection.filter(image => image.id !== photo.id));
        else if (selection.length < BLUESKY_MAX_IMAGES) setSelection([...selection,photo]);
      });
      return button;
    }));
    setSelection(selection);
  } catch { fields['image-status'].textContent = 'Medienbibliothek gerade nicht verfügbar.'; }
  finally { loadingImages = false; }
}

async function request(action,body) {
  try {
    const response = await fetch(prefix+action,{
      method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(35000),
      headers:body?{'Content-Type':'application/json','X-Planner-Request':'1'}:{},body:body?JSON.stringify(body):undefined
    });
    const value = await response.json();
    if (!response.ok) throw Error(labels[value?.error?.code] ?? labels.BLUESKY_UNAVAILABLE);
    return value;
  } catch (error) {
    if (typeof error?.message === 'string' && Object.values(labels).includes(error.message)) throw error;
    throw Error(labels.BLUESKY_UNAVAILABLE);
  }
}

async function openReview(input) {
  const candidate = await request('preview',input);
  showReview(candidate);
  if (input.source) savedInput = JSON.stringify([candidate.text,selection.map(image => image.id)]);
}

function showReview(candidate) {
  const images = Array.isArray(candidate.images) ? candidate.images.map(imageMetadata) : null;
  if (candidate.state !== 'review' || !idPattern.test(candidate.id ?? '') || typeof candidate.text !== 'string' ||
      typeof candidate.targetLabel !== 'string' || !Number.isFinite(candidate.expiresAtMs) || !images ||
      images.length > BLUESKY_MAX_IMAGES || images.some(image => !image) || new Set(images.map(image => image.id)).size !== images.length) {
    throw Error(labels.BLUESKY_UNAVAILABLE);
  }
  review = candidate;
  fields.text.value = candidate.text;
  fields['review-text'].textContent = candidate.text;
  fields['review-text'].hidden = !candidate.text.trim();
  fields.chooser.open = false;
  setSelection(images);
  renderImages(fields['review-images'],images);
  fields.target.textContent = candidate.targetLabel + ' · Öffentlich';
  message('');
  display('review');
  fields['review-heading'].focus();
}

function rememberReceipt(id) {
  fields.connect.hidden = fields.setup.hidden = fields.recheck.hidden = true;
  activeReceipt = id;
  history.replaceState(null,'','#receipt=' + id);
}

function showReceipt(value) {
  if (value.id !== activeReceipt || !['published','unconfirmed','review'].includes(value.state)) throw Error(labels.BLUESKY_UNAVAILABLE);
  if (value.state === 'review' && canSend) {
    showReview(value);
    return;
  }
  if (value.state === 'review') throw Error(labels.BLUESKY_DISABLED);
  const url = value.state === 'published' && linkPattern.test(value.remoteUrl ?? '') ? value.remoteUrl : null;
  if (url) fields.remote.href = url;
  else fields.remote.removeAttribute('href');
  fields.remote.hidden = !url;
  fields.check.hidden = !canSend || value.state === 'published';
  fields.new.hidden = !canSend;
  message(value.state === 'published' ? 'Beitrag veröffentlicht.' : 'Bluesky hat den Versand noch nicht bestätigt. Prüfe den Status.');
  display('outcome');
  fields['outcome-heading'].focus();
}

async function loadHistory() {
  try {
    const value = await request('history');
    const rows = Array.isArray(value.receipts) ? value.receipts : [];
    fields['history-list'].replaceChildren(...rows.filter(row => idPattern.test(row.id ?? '')).map(row => {
      const item = document.createElement('li');
      const link = document.createElement('a');
      const when = new Date(row.recordedAt);
      link.href = '#receipt=' + row.id;
      link.textContent = row.state === 'published' ? 'Veröffentlicht' : 'Versand offen';
      link.addEventListener('click',event => {
        event.preventDefault();
        if (busy) return;
        rememberReceipt(row.id);
        void refreshReceipt();
      });
      const date = document.createElement('span');
      if (Number.isFinite(when.getTime())) date.textContent = new Intl.DateTimeFormat('de-DE',{dateStyle:'short',timeStyle:'short'}).format(when);
      item.append(link,date);
      return item;
    }));
    fields['history-status'].textContent = rows.length ? '' : 'Noch kein Versand.';
  } catch (error) { fields['history-status'].textContent = error.message; }
}

async function refreshReceipt() {
  if (!activeReceipt || busy) return;
  setBusy(true);
  try { showReceipt(await request('status?id='+encodeURIComponent(activeReceipt))); }
  catch (error) { message(error.message); }
  finally { setBusy(false); }
}

fields.history.addEventListener('toggle',() => { if (fields.history.open) void loadHistory(); });
fields.chooser.addEventListener('toggle',() => { if (fields.chooser.open) void loadImages(); });
fields.text.addEventListener('input',updateCounter);
fields.editor.addEventListener('submit',async event => {
  event.preventDefault();
  if (!canSend || busy || fields.editor.hidden || fields.preview.disabled) return;
  setBusy(true);
  try {
    const text = fields.text.value;
    const mediaIds = selection.map(item => item.id);
    await openReview(source && savedInput === JSON.stringify([text,mediaIds]) ? {source} : {text,...(mediaIds.length ? {mediaIds} : {})});
  } catch (error) { message(error.message); }
  finally { setBusy(false); }
});
fields.edit.addEventListener('click',() => {
  if (busy) return;
  review = null;
  message('');
  display('editor');
  fields.text.focus();
});
fields.send.addEventListener('click',async () => {
  if (!canSend || busy || !review || fields.review.hidden) return;
  setBusy(true);
  const id = review.id;
  try {
    const value = await request('publish',{id,confirm:true});
    rememberReceipt(id);
    showReceipt(value);
    review = null;
    if (fields.history.open) void loadHistory();
  } catch (error) {
    message(error.message);
    if (error.message === labels.BLUESKY_UNAVAILABLE) {
      rememberReceipt(id);
      display('outcome');
      fields['outcome-heading'].focus();
      fields.check.hidden = false;
      fields.new.hidden = false;
    }
  } finally { setBusy(false); }
});
fields.check.addEventListener('click',() => void refreshReceipt());
fields.new.addEventListener('click',() => {
  if (busy) return;
  review = source = savedInput = activeReceipt = null;
  history.replaceState(null,'',location.pathname);
  fields.text.value = '';
  fields.chooser.open = false;
  setSelection([]);
  fields.remote.hidden = true;
  message('');
  display('editor');
  updateCounter();
  fields.text.focus();
});

fields.connect.addEventListener('click',async () => {
  if (busy || canSend || activeReceipt || fields.connect.hidden || document.hidden) return;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const visibility = () => { if (document.hidden) cancel(); };
  window.addEventListener('pagehide',cancel,{once:true});
  document.addEventListener('visibilitychange',visibility);
  setBusy(true);
  fields.connect.querySelector('span').textContent = 'Weiter zu Bluesky …';
  try { await startBlueskyPublisherLogin(window,{signal:controller.signal}); }
  catch {
    fields.connect.hidden = true;
    fields.recheck.hidden = false;
    message('Anmeldung nicht gestartet. Prüfe den Kontostatus.');
    setBusy(false);
    if (!document.hidden) fields.recheck.focus();
  } finally {
    window.removeEventListener('pagehide',cancel);
    document.removeEventListener('visibilitychange',visibility);
  }
});
fields.recheck.addEventListener('click',() => {
  if (!busy && !canSend && !fields.recheck.hidden) location.reload();
});
window.addEventListener('hashchange',() => location.reload());
window.addEventListener('pageshow',event => {
  if (event.persisted && !canSend) location.reload();
});

async function openPublisher() {
  if (!route) return message('Ungültiger Link. Öffne den Beitrag erneut in Takt.');
  const ready = await loadBlueskyPublisher({siteOrigin:location.origin,receipt:activeReceipt});
  canSend = ready.stage === 'linked';
  fields.history.hidden = false;
  if (activeReceipt) {
    fields.check.hidden = fields.new.hidden = !canSend;
    display('outcome');
    return refreshReceipt();
  }
  if (ready.stage === 'ready' || ready.stage === 'expired') {
    const expired = ready.stage === 'expired';
    message(expired ? 'Freigabe abgelaufen.' : '');
    if (expired) fields.connect.querySelector('span').textContent = 'Erneut verbinden';
    fields.connect.hidden = false;
    return;
  }
  if (!canSend) {
    fields.setup.hidden = false;
    return message(ready.stage === 'profile' ? 'Für Beiträge fehlt die Versandfreigabe.' : labels.BLUESKY_DISABLED);
  }
  display('editor');
  updateCounter();
  message('@'+ready.handle);
  if (source) {
    setBusy(true);
    try { await openReview({source}); }
    catch (error) { message(error.message); }
    finally { setBusy(false); }
  }
}

try { await openPublisher(); }
catch {
  message('Kontostatus nicht verfügbar.');
  fields.recheck.hidden = false;
}
