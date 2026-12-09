import {readBlueskyHandoff} from './bluesky-handoff.js';

const prefix = '/api/providers/bluesky/publishing/';
const idPattern = /^[A-Za-z0-9_-]{43}$/;
const linkPattern = /^https:\/\/bsky\.app\/profile\/did:plc:[2-7a-z]{24}\/post\/[234567a-z]{13}$/;
const segmenter = new Intl.Segmenter('und',{granularity:'grapheme'});
const labels = {
  BLUESKY_DISABLED:'Bluesky-Versand ist für diesen Arbeitsbereich noch nicht eingerichtet.',
  BLUESKY_SOURCE_CHANGED:'Der gespeicherte Beitrag hat sich geändert oder enthält Medien. Öffne ihn erneut im Planer.',
  BLUESKY_TEXT_INVALID:'Ein Bluesky-Text braucht 1 bis 300 Zeichen und darf maximal 3.000 UTF-8-Bytes belegen.',
  BLUESKY_REVIEW_EXPIRED:'Die Vorschau ist abgelaufen. Öffne eine neue Vorschau.',
  BLUESKY_DUPLICATE:'Derselbe Text wurde bereits freigegeben. Prüfe den Versandverlauf.',
  BLUESKY_LOGIN_FAILED:'Bluesky konnte das konfigurierte Konto nicht bestätigen.',
  BLUESKY_REVIEW_LIMIT:'Zu viele offene Vorschauen. Versuche es in fünf Minuten erneut.',
  BLUESKY_REVIEW_MISSING:'Der Versandbeleg ist nicht verfügbar.',
  BLUESKY_UNAVAILABLE:'Bluesky ist gerade nicht erreichbar.'
};
const element = id => document.getElementById('bluesky-' + id);
const fields = Object.fromEntries(['message','editor','text','limit','preview','review','review-heading','target','review-text',
  'edit','send','outcome','outcome-heading','remote','check','new','history','history-list','history-status','setup'].map(id => [id,element(id)]));
let review = null;
let source = readBlueskyHandoff(location.hash);
let sourceText = null;
let busy = false;
let canSend = false;
let activeReceipt = /^#receipt=([A-Za-z0-9_-]{43})$/.exec(location.hash)?.[1] ?? null;

function display(section) {
  for (const id of ['editor','review','outcome']) fields[id].hidden = id !== section;
}

function message(value) { fields.message.textContent = value; }

function updateCounter() {
  const length = [...segmenter.segment(fields.text.value)].length;
  fields.limit.textContent = `${length} / 300 Zeichen`;
  fields.preview.disabled = busy || length > 300 || !fields.text.value.trim();
}

function setBusy(next) {
  busy = next;
  for (const id of ['edit','send','check','new']) fields[id].disabled = next;
  updateCounter();
}

async function request(action,body) {
  try {
    const response = await fetch(prefix+action,{
      method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(21000),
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
  if (input.source) sourceText = candidate.text;
}

function showReview(candidate) {
  if (candidate.state !== 'review' || !idPattern.test(candidate.id ?? '') || typeof candidate.text !== 'string' ||
      typeof candidate.targetLabel !== 'string' || !Number.isFinite(candidate.expiresAtMs)) throw Error(labels.BLUESKY_UNAVAILABLE);
  review = candidate;
  fields.text.value = candidate.text;
  fields['review-text'].textContent = candidate.text;
  fields.target.textContent = candidate.targetLabel + ' · Öffentlich';
  message('');
  display('review');
  fields['review-heading'].focus();
}

function rememberReceipt(id) {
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
fields.text.addEventListener('input',updateCounter);
fields.editor.addEventListener('submit',async event => {
  event.preventDefault();
  if (busy || fields.preview.disabled) return;
  setBusy(true);
  try {
    const text = fields.text.value;
    await openReview(source && sourceText === text ? {source}:{text});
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
  if (busy || !review) return;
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
  review = source = sourceText = activeReceipt = null;
  history.replaceState(null,'',location.pathname);
  fields.text.value = '';
  fields.remote.hidden = true;
  message('');
  display('editor');
  updateCounter();
  fields.text.focus();
});

try {
  const ready = await request('readiness');
  canSend = ready.ready === true;
  fields.history.hidden = false;
  if (!canSend) {
    fields.setup.hidden = false;
    message(labels.BLUESKY_DISABLED);
    if (activeReceipt) {
      fields.check.hidden = fields.new.hidden = true;
      await refreshReceipt();
    }
  }
  else {
    display('editor');
    updateCounter();
    message(`@${ready.handle}`);
    if (activeReceipt) {
      display('outcome');
      await refreshReceipt();
    } else if (source) {
      setBusy(true);
      try { await openReview({source}); }
      catch (error) { message(error.message); }
      finally { setBusy(false); }
    }
  }
} catch (error) { message(error.message); }
