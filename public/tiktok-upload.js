import {linkBackToPost} from './queue-return.js';
import {boundedMastodonRequest as boundedRequest} from './mastodon-request.js';
import {createActionIcon} from './takt-icons.js';
import {createPlannerClient} from './data-client/client.mjs';

const messages = {
  SOCIAL_DISABLED:'Verbinde TikTok mit Upload-Freigabe.',
  SOCIAL_SOURCE_CHANGED:'Der Beitrag hat sich geändert. Öffne die aktuelle Fassung in der Queue.',
  SOCIAL_REVIEW_EXPIRED:'Die Vorschau ist abgelaufen. Prüfe das Video erneut.',
  SOCIAL_REVIEW_MISSING:'Dieser Beleg ist nicht verfügbar.',
  SOCIAL_DUPLICATE:'Bereits übertragen oder in Bearbeitung. Prüfe den Versandverlauf in der Queue.',
  SOCIAL_REVIEW_LIMIT:'Zu viele offene Vorschauen. Versuche es in fünf Minuten erneut.',
  SOCIAL_UNAVAILABLE:'Die Anfrage konnte nicht bestätigt werden.',
  TIKTOK_ACCOUNT_CHANGED:'Prüfe, ob das richtige TikTok-Konto verbunden ist.',
  TIKTOK_MEDIA_INVALID:'Wähle ein gespeichertes Video als MP4 oder WebM bis 8 MiB.',
  TIKTOK_PREVIEW_FAILED:'Das Video lässt sich hier nicht abspielen. Prüfe das Dateiformat.',
  TIKTOK_VIDEO_LIMITS:'TikTok erlaubt bis zu zehn Minuten und 360 bis 4096 Pixel pro Seite.',
  TIKTOK_RATE_LIMIT:'TikTok begrenzt die Anfragen. Versuche es später erneut.',
  TIKTOK_CHECK_FAILED:'Der Status ist gerade nicht verfügbar. Prüfe ihn später erneut.',
  TIKTOK_CANCEL_FAILED:'Stopp nicht bestätigt. Prüfe den aktuellen Status.'
};
const finishInApp = 'Öffne die Benachrichtigung im TikTok-Postfach. Dort bearbeitest und veröffentlichst du das Video.';
const outcomes = {
  processing:['Übertragung läuft','clock','pending','TikTok ruft das Video ab. Das kann einige Minuten dauern.'],
  inbox:['Im TikTok-Postfach','inbox','success',finishInApp],
  published:['Auf TikTok veröffentlicht','circle-check','success','Bis zur Anzeige auf deinem Profil kann es noch etwas dauern.'],
  rejected:['Übertragung abgelehnt','alert','error','Prüfe dein Konto und das Video vor einem neuen Versuch.'],
  cancelled:['Übertragung gestoppt','stop','normal',''],
  unconfirmed:['Ausgang offen','clock','pending','Prüfe dein TikTok-Postfach, bevor du das Video erneut überträgst.']
};
const invalid = () => Error('SOCIAL_UNAVAILABLE');
const matches = (value,pattern) => typeof value === 'string' && pattern.test(value);
const idOK = id => matches(id,/^[A-Za-z0-9_-]{1,100}$/);
const receiptOK = id => matches(id,/^[A-Za-z0-9_-]{43}$/);
const label = name => typeof name === 'string' && !!name.trim() && name.length <= 255 &&
  !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(name);
const exact = (obj,keys) => !!obj && typeof obj === 'object' && !Array.isArray(obj) && Object.keys(obj).sort().join(',') === keys;
const instant = date => matches(date,/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/) &&
  Number.isFinite(Date.parse(date)) && new Date(date).toISOString() === date;
const validSource = source => exact(source,'channelId,postId,revision') && idOK(source.postId) &&
  idOK(source.channelId) && Number.isSafeInteger(source.revision) && source.revision >= 0;

export function readTikTokRoute(search,hash) {
  if (search || typeof hash !== 'string') return null;
  if (!hash) return {};
  const receipt = /^#receipt=([A-Za-z0-9_-]{43})$/.exec(hash)?.[1];
  if (receipt) return {receipt};
  const fields = new URLSearchParams(hash.slice(1));
  const revision = fields.get('revision');
  const source = {postId:fields.get('planner'),channelId:fields.get('channel'),revision:Number(revision)};
  return hash[0] === '#' && fields.size === 3 && matches(revision,/^(0|[1-9]\d*)$/) && validSource(source) ? {source} : null;
}

function readVideo({id,name,type,size} = {}) {
  if (!idOK(id) || !label(name) || !['video/mp4','video/webm'].includes(type) ||
      !Number.isSafeInteger(size) || size < 1 || size > 8388608) return null;
  return {id,name,type,size};
}

export function readTikTokLibrary(media) {
  if (!Array.isArray(media) || media.length > 100) throw invalid();
  const videos = new Map();
  for (const asset of media) {
    const item = readVideo({id:asset?.id,name:asset?.filename,type:asset?.mimeType,size:asset?.size});
    if (item) {
      if (videos.has(item.id)) throw invalid();
      videos.set(item.id,item);
    }
  }
  return videos;
}

export function readTikTokResult(data,{expectedId,target,selected,now = Date.now()} = {}) {
  const {provider,id,state,targetLabel,text} = data ?? {};
  if (provider !== 'tiktok' || !receiptOK(id) || expectedId !== undefined && id !== expectedId ||
      !label(targetLabel) || typeof text !== 'string' || text.length > 4400 || Array.from(text).length > 2200 ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]/u.test(text)) throw invalid();
  if (target !== undefined && target !== targetLabel) throw Error('TIKTOK_ACCOUNT_CHANGED');
  const base = {provider,id,state,targetLabel,text};
  if (state === 'review') {
    const {expiresAtMs,video} = data;
    const asset = readVideo(video ?? {});
    if (!asset || !matches(video.digest,/^[0-9a-f]{64}$/) || !Number.isSafeInteger(expiresAtMs)) throw invalid();
    if (selected && Object.keys(asset).some(key => selected[key] !== asset[key])) throw Error('SOCIAL_SOURCE_CHANGED');
    if (expiresAtMs <= now) throw Error('SOCIAL_REVIEW_EXPIRED');
    return {...base,expiresAtMs,video:{...asset,digest:video.digest}};
  }
  const {postId,channelId,recordedAt,remoteUrl,scheduledAt,timezone,canCheck,canCancel} = data;
  if (typeof state !== 'string' || !Object.hasOwn(outcomes,state) || !instant(recordedAt) ||
      (postId === null ? channelId !== null : !idOK(postId) || !idOK(channelId)) ||
      remoteUrl !== null || scheduledAt !== null || timezone !== null ||
      typeof canCheck !== 'boolean' || canCheck && !['processing','inbox'].includes(state) ||
      typeof canCancel !== 'boolean' || canCancel && (!canCheck || state !== 'processing')) throw invalid();
  return {...base,postId,channelId,recordedAt,remoteUrl,scheduledAt,timezone,canCheck,canCancel};
}

export async function tikTokRequest(action,input = null) {
  const post = ['preview','upload','check','cancel'].includes(action);
  let query = '';
  if (action === 'status' && receiptOK(input)) query = '?id='+input;
  else if (!post && (action !== 'readiness' || input !== null)) throw invalid();
  if (action === 'preview' && !(exact(input,'mediaId') && idOK(input.mediaId) ||
      exact(input,'source') && validSource(input.source))) throw invalid();
  if (action === 'check' && (!exact(input,'id') || !receiptOK(input.id))) throw invalid();
  if (['upload','cancel'].includes(action) &&
      (!exact(input,'confirm,id') || !receiptOK(input.id) || input.confirm !== true)) throw invalid();
  const headers = {Accept:'application/json','X-Planner-Request':'1'};
  if (post) headers['Content-Type'] = 'application/json';
  const {response,value} = await boundedRequest('/api/providers/tiktok/publishing/'+action+query,{
    method:post?'POST':'GET',headers,body:post?JSON.stringify(input):undefined,
    credentials:'same-origin',cache:'no-store',redirect:'error'
  },{timeoutMs:post?35000:10000});
  if (response.redirected || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')) throw invalid();
  if (!response.ok) {
    const code = value?.error?.code;
    if (typeof code === 'string' && Object.hasOwn(messages,code)) throw Error(code);
    throw invalid();
  }
  return value;
}

// Only the owner's authenticated media endpoint supplies preview bytes. The browser
// never receives the public transfer URL, provider token or remote publish ID.
export async function verifiedTikTokVideo(video) {
  if (!readVideo(video ?? {}) || !matches(video.digest,/^[0-9a-f]{64}$/)) throw invalid();
  const {id,digest,size,type} = video;
  const response = await fetch('/api/planner/media/'+id,{
    credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'X-Planner-Request':'1'},
    signal:AbortSignal.timeout(20000)
  });
  const changed = () => Error('SOCIAL_SOURCE_CHANGED');
  const length = response.headers.get('Content-Length');
  if (response.status !== 200 || response.redirected || response.headers.get('Content-Type') !== type ||
      length !== null && length !== String(size) || !response.body) {
    void response.body?.cancel().catch(()=>{});
    throw changed();
  }
  const reader = response.body.getReader();
  const bytes = new Uint8Array(size);
  let offset = 0;
  try {
    while (true) {
      const {value,done} = await reader.read();
      if (done) break;
      if (offset+value.byteLength > size) throw changed();
      bytes.set(value,offset);
      offset += value.byteLength;
    }
  } catch (error) {
    void reader.cancel().catch(()=>{});
    throw error;
  } finally { reader.releaseLock(); }
  if (offset !== size) throw changed();
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  if (Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('') !== digest) throw changed();
  return new Blob([bytes],{type});
}

// MediaRecorder WebM files can report Infinity until the final timestamp is decoded.
export function validTikTokMetadata({videoWidth,videoHeight,duration},type) {
  return [videoWidth,videoHeight].every(value=>Number.isSafeInteger(value) && value>=360 && value<=4096) &&
    (Number.isFinite(duration) && duration > 0 && duration <= 600 || type==='video/webm' && duration===Infinity);
}

const get = id => document.getElementById(id);
const fileInfo = video => video.type.slice(6).toUpperCase()+' · '+
  new Intl.NumberFormat('de-DE',{maximumFractionDigits:1}).format(video.size < 1048576 ?
    video.size/1024 : video.size/1048576)+(video.size < 1048576?' KiB':' MiB');

function showMetadata(video,url,type) {
  return new Promise((resolve,reject)=>{
    const done = () => {
      clearTimeout(timer);
      video.removeEventListener('loadedmetadata',loaded);
      video.removeEventListener('error',failed);
    };
    const loaded = () => {
      done();
      if (!validTikTokMetadata(video,type)) reject(Error('TIKTOK_VIDEO_LIMITS'));
      else resolve();
    };
    const failed = () => { done(); reject(Error('TIKTOK_PREVIEW_FAILED')); };
    const timer = setTimeout(failed,12000);
    video.addEventListener('loadedmetadata',loaded);
    video.addEventListener('error',failed);
    video.src = url;
  });
}

function mount() {
  const route = readTikTokRoute(location.search,location.hash);
  if (route?.source) linkBackToPost(route.source.postId);
  for (const element of document.querySelectorAll('[data-icon]')) element.prepend(createActionIcon(element.dataset.icon));
  if (!route || location.protocol !== 'https:' && !['localhost','127.0.0.1','[::1]'].includes(location.hostname)) {
    get('progress').textContent = 'Dieser Link ist ungültig. Öffne das Video erneut in Takt.';
    return;
  }
  const player=get('video'), consent=get('consent'), check=get('check');
  const search=get('search'), list=get('videos');
  let current,library,selected,target,url,expiry,cooldown,waiting=false,localCheck=false,busy=false;
  let receipt=route.receipt;

  function clearVideo() {
    clearTimeout(expiry);
    consent.checked = false;
    get('review').hidden = get('approval').hidden = true;
    if (url) {
      player.pause();
      player.removeAttribute('src');
      player.load();
      URL.revokeObjectURL(url);
      url = null;
    }
  }

  function controls() {
    const allowed = !busy && current?.state==='review' && current.expiresAtMs>Date.now() &&
      !get('approval').hidden && !!url && player.currentSrc===url && !player.error && validTikTokMetadata(player,current.video.type);
    consent.disabled = !allowed;
    get('upload').disabled = !allowed || !consent.checked;
    for (const button of document.querySelectorAll('#videos button,#change,#retry,#cancel,#confirm-cancel,#keep')) {
      button.disabled = busy;
    }
    get('cancel').disabled = get('confirm-cancel').disabled = busy || waiting;
    check.disabled = busy || !localCheck && waiting;
    check.querySelector('span').textContent = !localCheck && waiting ? 'Gleich erneut prüfen' : 'Status prüfen';
  }

  function progress(message) {
    busy = !!message;
    get('progress').textContent = message;
    if (busy) {
      get('error').hidden = get('recovery').hidden = true;
      get('confirmation').hidden = true;
    }
    controls();
  }

  function showError(code,retry=false) {
    const connect = ['SOCIAL_DISABLED','TIKTOK_ACCOUNT_CHANGED'].includes(code);
    get('error').textContent = Object.hasOwn(messages,code) ? messages[code] : messages.SOCIAL_UNAVAILABLE;
    get('error').hidden = false;
    get('connect').hidden = !connect;
    get('retry').hidden = connect || !retry;
    get('recovery').hidden = !connect && !retry;
  }

  function account(name) {
    target = name;
    get('target').textContent = name;
    get('avatar').textContent = Array.from(name.trim())[0].toLocaleUpperCase('de');
    get('account').hidden = false;
  }

  function explain(instruction,text) {
    get('next').hidden = !instruction;
    get('instruction').textContent = instruction;
    get('copy-area').hidden = !text?.trim();
    get('caption').textContent = text ?? '';
    get('copy-feedback').textContent = '';
  }

  function renderList() {
    list.replaceChildren();
    const filter = search.value.toLocaleLowerCase('de').trim();
    for (const item of library.values()) {
      if (!item.name.toLocaleLowerCase('de').includes(filter)) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button';
      button.dataset.mediaId = item.id;
      const title = document.createElement('span'), name = document.createElement('bdi'), info = document.createElement('small');
      name.textContent = item.name;
      info.textContent = fileInfo(item);
      title.append(name,info);
      button.append(createActionIcon('video'),title,createActionIcon('chevron-right'));
      list.append(button);
    }
    get('empty').hidden = !!list.childElementCount;
    get('empty').textContent = library.size?'Keine Treffer.':'Noch kein passendes Video. Wähle MP4 oder WebM bis 8 MiB.';
    search.hidden = !library.size;
    controls();
  }

  function choose() {
    current = selected = null;
    clearVideo();
    explain('');
    get('picker').hidden = false;
    get('recovery').hidden = get('error').hidden = true;
    renderList();
  }

  function expire() {
    if (busy || current?.state!=='review' || current.expiresAtMs>Date.now()) return false;
    clearVideo();
    current = null;
    explain('');
    showError('SOCIAL_REVIEW_EXPIRED',!receipt);
    controls();
    return true;
  }

  async function review(item) {
    const video = item.video;
    const blob = await verifiedTikTokVideo(video);
    clearVideo();
    url = URL.createObjectURL(blob);
    await showMetadata(player,url,video.type);
    if (player.error) throw Error('TIKTOK_PREVIEW_FAILED');
    if (item.expiresAtMs <= Date.now()) throw Error('SOCIAL_REVIEW_EXPIRED');
    current = item;
    account(item.targetLabel);
    get('filename').textContent = video.name;
    get('details').textContent = fileInfo(video)+' · '+player.videoWidth+' × '+player.videoHeight;
    get('picker').hidden = get('outcome').hidden = get('controls').hidden = true;
    get('change').hidden = !library || !!receipt;
    get('review').hidden = get('approval').hidden = false;
    explain(finishInApp,item.text);
    expiry = setTimeout(expire,Math.min(item.expiresAtMs-Date.now(),2147483647));
  }

  function outcome(item,lost=false) {
    current = item;
    localCheck = lost || item.state==='unconfirmed';
    clearVideo();
    account(item.targetLabel);
    const [title,icon,tone,instruction] = outcomes[item.state];
    const result = get('result');
    result.dataset.tone = tone;
    result.replaceChildren(createActionIcon(icon),title);
    get('when').hidden = !item.recordedAt;
    if (item.recordedAt) {
      const time = get('when').querySelector('time');
      time.dateTime = item.recordedAt;
      time.textContent = new Date(item.recordedAt).toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'});
    }
    explain(instruction,item.text);
    get('picker').hidden = true;
    get('outcome').hidden = get('controls').hidden = false;
    check.hidden = !localCheck && !item.canCheck;
    get('cancel').hidden = !item.canCancel;
    get('new').hidden = !['published','rejected','cancelled'].includes(item.state);
    result.focus();
  }

  async function readReceipt() {
    const data = await tikTokRequest('status',receipt);
    const item = readTikTokResult(data,{expectedId:receipt,target});
    if (item.state === 'review') await review(item);
    else outcome(item);
  }

  async function start() {
    if (busy) return;
    progress(receipt?'Beleg wird geladen …':'Video wird geprüft …');
    try {
      if (receipt) return await readReceipt();
      if (!target) {
        const info = await tikTokRequest('readiness');
        if (info?.ready === false) throw Error('SOCIAL_DISABLED');
        if (info?.ready !== true || !label(info.targetLabel)) throw invalid();
        account(info.targetLabel);
      }
      if (!route.source && !selected) {
        const client = createPlannerClient({fetcher:(path,options)=>fetch(path,{...options,redirect:'error',signal:AbortSignal.timeout(10000)})});
        library = readTikTokLibrary((await client.load()).media);
        return choose();
      }
      const data = await tikTokRequest('preview',route.source?{source:route.source}:{mediaId:selected.id});
      const item = readTikTokResult(data,{target,selected});
      if (item.state !== 'review') throw invalid();
      await review(item);
      if (selected) player.focus();
    } catch (error) {
      clearVideo();
      if (library && !receipt) choose();
      showError(error.message,!library && !['SOCIAL_SOURCE_CHANGED','SOCIAL_REVIEW_MISSING','TIKTOK_VIDEO_LIMITS'].includes(error.message) &&
        !(receipt && error.message === 'SOCIAL_REVIEW_EXPIRED'));
    } finally { progress(''); }
  }

  async function upload() {
    controls();
    if (busy || expire() || get('upload').disabled) return;
    const {id,text} = current;
    progress('Übertragung wird angefordert …');
    try {
      // Preserve the receipt before the only mutating upload call. No automatic retries.
      history.replaceState(null,'','#receipt='+id);
      receipt = id;
      player.pause();
      const data = await tikTokRequest('upload',{id,confirm:true});
      const result = readTikTokResult(data,{expectedId:id,target});
      if (result.state === 'review') throw invalid();
      outcome(result);
    } catch (error) {
      if (receipt === id && (!Object.hasOwn(messages,error.message) || error.message === 'SOCIAL_UNAVAILABLE')) {
        outcome({id,state:'unconfirmed',targetLabel:target,text},true);
      } else {
        clearVideo();
        current = null;
        explain('');
        showError(error.message);
      }
    } finally { progress(''); }
  }

  async function update(action) {
    if (busy || !receipt || !current || current.state === 'review') return;
    const cancel = action === 'cancel';
    if (cancel ? waiting || !current.canCancel || get('confirmation').hidden : check.hidden || check.disabled || get('controls').hidden) return;
    progress(cancel?'Stopp wird angefragt …':'Status wird geprüft …');
    get('controls').hidden = false;
    try {
      if (!cancel && localCheck) return await readReceipt();
      waiting = true;
      clearTimeout(cooldown);
      cooldown = setTimeout(()=>{ waiting = false; controls(); },3100);
      const data = await tikTokRequest(action,cancel?{id:receipt,confirm:true}:{id:receipt});
      const item = readTikTokResult(data,{expectedId:receipt,target});
      if (item.state==='review') throw invalid();
      outcome(item);
      if (cancel && item.state==='processing') explain('Stopp angefragt. Prüfe, ob die Übertragung gestoppt wurde.',item.text);
    } catch (error) {
      if (cancel) {
        localCheck = true;
        get('cancel').hidden = true;
        check.hidden = false;
      }
      showError(Object.hasOwn(messages,error.message)?error.message:cancel?'TIKTOK_CANCEL_FAILED':'TIKTOK_CHECK_FAILED');
    } finally { progress(''); }
  }

  search.addEventListener('input',renderList);
  list.addEventListener('click',event=>{
    if (busy || get('picker').hidden) return;
    const item = library.get(event.target.closest('button')?.dataset.mediaId);
    if (item) { selected = item; void start(); }
  });
  get('change').addEventListener('click',()=>{
    if (busy || !library || receipt) return;
    choose();
    search.focus();
  });
  get('copy').addEventListener('click',async()=>{
    const caption = get('caption'), text = caption.textContent;
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      if (caption.textContent===text) get('copy-feedback').textContent = 'Text kopiert.';
    } catch {
      if (caption.textContent!==text) return;
      caption.focus();
      const range = document.createRange();
      range.selectNodeContents(caption);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      get('copy-feedback').textContent = 'Kopiere den markierten Text.';
    }
  });
  player.addEventListener('durationchange',()=>{
    if (current?.state==='review' && !get('review').hidden && !validTikTokMetadata(player,current.video.type)) {
      controls();
      showError('TIKTOK_VIDEO_LIMITS');
    }
  });
  player.addEventListener('error',()=>{
    if (current?.state==='review' && !get('review').hidden) {
      controls();
      showError('TIKTOK_PREVIEW_FAILED',true);
    }
  });
  get('retry').addEventListener('click',start);
  consent.addEventListener('change',controls);
  get('upload').addEventListener('click',upload);
  check.addEventListener('click',()=>update('check'));
  get('cancel').addEventListener('click',()=>{
    if (busy || !current?.canCancel || get('cancel').hidden) return;
    get('controls').hidden = true;
    get('confirmation').hidden = false;
    get('keep').focus();
  });
  get('keep').addEventListener('click',()=>{
    get('controls').hidden = false;
    get('confirmation').hidden = true;
    get('cancel').focus();
  });
  get('confirm-cancel').addEventListener('click',()=>update('cancel'));
  window.addEventListener('hashchange',()=>location.reload());
  window.addEventListener('focus',expire);
  window.addEventListener('pagehide',()=>{ clearVideo(); clearTimeout(cooldown); });
  window.addEventListener('pageshow',event=>{ if (event.persisted) location.reload(); });
  void start();
}

if (typeof document !== 'undefined') mount();
