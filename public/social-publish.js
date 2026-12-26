import {linkBackToPost} from './queue-return.js';
import {createSocialSchedule,readScheduleIssue,showSocialTime} from './social-schedule.js';
import {boundedMastodonRequest as boundedRequest} from './mastodon-request.js';
import {createActionIcon} from './takt-icons.js';
import {socialTextLength,socialTextLimits,validSocialText,validSocialURL} from './social-text.js';

const names = {linkedin:'LinkedIn',threads:'Threads'};
const messages = {
  LINKEDIN_PAGE_UNAVAILABLE:'Seitenzugriff nicht bestätigt. Prüfe deine Rolle und die LinkedIn-Freigabe unter Verbindungen.',
  LINKEDIN_IMAGE_INVALID:'JPG oder PNG bis 10 MB oder für Unternehmensseiten ein MP4 bis 8 MiB wählen.',
  SOCIAL_DISABLED:'Verbinde dein Konto mit Versandfreigabe.',
  SOCIAL_SOURCE_CHANGED:'Der Beitrag hat sich geändert. Öffne ihn erneut in der Queue.',
  SOCIAL_TEXT_INVALID:'Prüfe Text und Zeichenlimit.',
  SOCIAL_REVIEW_EXPIRED:'Die Vorschau ist abgelaufen. Prüfe den Beitrag erneut.',
  SOCIAL_DUPLICATE:'Bereits freigegeben. Prüfe den Versandverlauf in der Queue.',
  SOCIAL_SCHEDULE_UNAVAILABLE:'Dieser Termin ist nicht mehr verfügbar.',
  SOCIAL_REVIEW_MISSING:'Der Beleg ist nicht verfügbar.',
  SOCIAL_REVIEW_LIMIT:'Zu viele offene Vorschauen. Versuche es in fünf Minuten erneut.',
  SOCIAL_UNAVAILABLE:'Der Versandstatus ist gerade nicht verfügbar.'
};
const outcomes = {
  scheduled:['Versand geplant','calendar','normal'],
  published:['Veröffentlicht','circle-check','success'],
  rejected:['Versand abgelehnt','alert','error'],
  blocked:['Versand blockiert','lock','error'],
  cancelled:['Termin gestoppt','stop','normal'],
  expired:['Termin abgelaufen','clock','error'],
  unconfirmed:['Ausgang offen','clock','pending']
};
const matches = (value,pattern) => typeof value === 'string' && pattern.test(value);
const idPattern = /^[A-Za-z0-9_-]{1,100}$/;
const receiptPattern = /^[A-Za-z0-9_-]{43}$/;
const validLabel = value => typeof value === 'string' && value.trim() && value.length <= 255 &&
  !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(value);
const instant = value => matches(value,/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const invalid = () => Error('SOCIAL_UNAVAILABLE');

// A handoff carries the reference only. The server loads the saved text, account and time.
export function readSocialRoute(search,hash) {
  const provider = /^\?provider=(threads|linkedin)$/.exec(search)?.[1];
  if (!provider) return null;
  if (!hash) return {provider};
  const receipt = /^#receipt=([A-Za-z0-9_-]{43})$/.exec(hash)?.[1];
  if (receipt) return {provider,receipt};
  const fields = new URLSearchParams(hash.slice(1));
  const postId = fields.get('planner'), channelId = fields.get('channel'), version = fields.get('revision');
  if (fields.size !== 3 || !matches(postId,idPattern) || !matches(channelId,idPattern) ||
      !matches(version,/^(?:0|[1-9]\d*)$/) || !Number.isSafeInteger(Number(version))) return null;
  return {provider,source:{postId,channelId,revision:Number(version)}};
}

export function checkSocialSlot(scheduledAt,timezone) {
  if (scheduledAt === null && timezone === null) return;
  if (!instant(scheduledAt) || !validLabel(timezone) || /^[+-]/.test(timezone)) throw invalid();
  try { new Intl.DateTimeFormat('de-DE',{timeZone:timezone}); } catch { throw invalid(); }
}

export function readSocialResult(data,provider,expectedId = null,now = Date.now()) {
  const {id,provider:actual,state,targetLabel,scheduledAt,timezone} = data ?? {};
  if (!Object.hasOwn(names,provider) || actual !== provider || !matches(id,receiptPattern) ||
      expectedId !== null && expectedId !== id || !validLabel(targetLabel)) throw invalid();
  checkSocialSlot(scheduledAt,timezone);
  const base = {id,provider,state,targetLabel,scheduledAt,timezone,...readScheduleIssue(data)};
  if (state === 'review') {
    const {text,expiresAtMs,canSchedule} = data;
    if (!validSocialText(provider,text) || !Number.isSafeInteger(expiresAtMs) ||
        typeof canSchedule !== 'boolean' || canSchedule && !scheduledAt) throw invalid();
    if (expiresAtMs <= now) throw Error('SOCIAL_REVIEW_EXPIRED');
    const image=data.image;
    if(image!==undefined&&(provider!=='linkedin'||!matches(image?.id,idPattern)||!['image/jpeg','image/png','video/mp4'].includes(image.type)||image.type==='video/mp4'&&!matches(data.organizationId,/^[1-9]\d{0,18}$/)||
       typeof image.alt!=='string'||image.alt.length>2000))throw invalid();
    return {...base,text,expiresAtMs,canSchedule,...(image?{image}:{})};
  }
  const {postId,channelId,recordedAt,remoteUrl} = data;
  if (!Object.hasOwn(outcomes,state) || !instant(recordedAt) ||
      (postId === null ? channelId !== null : !matches(postId,idPattern) || !matches(channelId,idPattern)) ||
      state === 'scheduled' && (!scheduledAt || postId === null) ||
      remoteUrl !== null && (state !== 'published' || !validSocialURL(provider,remoteUrl))) throw invalid();
  if(data.failureReason!==undefined&&(provider!=='linkedin'||state!=='rejected'||typeof data.failureReason!=='string'||
     !/^(?:(?:registration|upload|post|ranges|path|part|finalize|processing)(?:[45]\d{2})?|destination|grant|duplicate)$/.test(data.failureReason)))throw invalid();
  return {...base,postId,channelId,recordedAt,remoteUrl,...(data.failureReason?{failureReason:data.failureReason}:{})};
}

export function linkedInFailure(reason){
  const [,step,status]=/^([a-z]+)([45]\d{2})?$/.exec(reason??'')??[];
  const messages={
    registration:'Die Medienregistrierung bei LinkedIn ist fehlgeschlagen.',
    destination:'Takt konnte die LinkedIn-Uploadadresse nicht bestätigen.',
    upload:'Das Medium konnte nicht hochgeladen oder verarbeitet werden.',
    ranges:'Die von LinkedIn angegebenen Dateibereiche passen nicht zum Video.',
    path:'Der LinkedIn-Videopfad passt nicht zum registrierten Upload.',
    part:'LinkedIn hat keinen gültigen Beleg für einen Videoteil geliefert.',
    finalize:'LinkedIn konnte den Video-Upload nicht abschließen.',
    processing:'LinkedIn hat die Videoverarbeitung noch nicht bestätigt. Kein Beitrag erstellt.',
    grant:'Die Kontofreigabe konnte nach dem Upload nicht bestätigt werden.',
    duplicate:'LinkedIn meldet einen doppelten Beitrag. Bitte im Profil prüfen.',
    post:'LinkedIn hat den Beitrag nach dem Medienupload abgelehnt.'
  };
  if(!Object.hasOwn(messages,step))return '';
  const hint={401:'Bitte LinkedIn erneut verbinden.',403:'LinkedIn verweigert den Zugriff.',429:'Bitte später erneut versuchen.'};
  return messages[step]+(status?' (HTTP '+status+')':'')+(hint[status]?' '+hint[status]:'');
}

export function socialErrorMessage(code) {
  return typeof code === 'string' && Object.hasOwn(messages,code) ? messages[code] : messages.SOCIAL_UNAVAILABLE;
}

export async function socialRequest(provider,action,body) {
  if (!Object.hasOwn(names,provider)) throw invalid();
  const post = ['preview','publish','schedule','cancel'].includes(action);
  if (!post && !(provider==='linkedin'&&action==='pages') && action !== 'readiness' && !matches(action,/^status\?id=[A-Za-z0-9_-]{43}$/)) throw invalid();
  const headers = {Accept:'application/json','X-Planner-Request':'1'};
  if (post) headers['Content-Type'] = 'application/json';
  const {response,value} = await boundedRequest('/api/providers/'+provider+'/publishing/'+action,{
    method:post?'POST':'GET',headers,body:post?JSON.stringify(body):undefined,
    credentials:'same-origin',cache:'no-store',redirect:'error'
  },{timeoutMs:post?48000:action==='pages'?16000:10000});
  if (response.redirected || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')) throw invalid();
  if (!response.ok) {
    const code = value?.error?.code;
    if (typeof code === 'string' && Object.hasOwn(messages,code)) throw Error(code);
    throw invalid();
  }
  return value;
}

function mount() {
  const get = id => document.getElementById(id);
  const route = readSocialRoute(location.search,location.hash);
  if (route?.source) linkBackToPost(route.source.postId);
  for (const item of document.querySelectorAll('[data-icon]')) item.prepend(createActionIcon(item.dataset.icon));
  if (!route) {
    get('progress').textContent = 'Dieser Link ist ungültig. Öffne den Beitrag erneut in Takt.';
    return;
  }
  const {provider,source} = route;
  const originalHash = location.hash;
  const schedule = createSocialSchedule(get,source?.postId);
  const name = names[provider];
  const author=get('author');
  const text = get('text');
  let choose=false;
  author.addEventListener('change',updateCounter);
  const request = (action,body) => socialRequest(provider,action,body);
  let busy = false, current = null, expiryTimer;
  let receipt = route.receipt;
  document.title = 'Takt · '+name;
  document.body.dataset.provider = provider;
  get('heading').replaceChildren(createActionIcon(provider),name);
  get('new').href = '/social-publish.html?provider='+provider;

  function display(section) {
    for (const id of ['editor','review','outcome']) get(id).hidden = id !== section;
    get('confirmation').hidden = true;
    get('controls').hidden = false;
  }
  function account(label) {
    get('account').hidden = !label;
    get('target').textContent = label;
    get('avatar').textContent = label ? Array.from(label.replace(/^@/,''))[0]?.toUpperCase() ?? '' : '';
  }
  function updateCounter() {
    const length = socialTextLength(provider,text.value);
    const valid = validSocialText(provider,text.value);
    get('preview').disabled = busy || (!source && !valid) || (choose&&!author.value);
    get('counter').textContent = length+' / '+socialTextLimits[provider];
    get('counter').dataset.invalid = String(!!text.value.trim() && !valid);
  }
  function setBusy(label) {
    busy = !!label;
    get('progress').textContent = label;
    for (const item of document.querySelectorAll('button,textarea,select')) item.disabled = busy;
    schedule.setDisabled(busy);
    updateCounter();
  }
  function showError(code,canRetry = false) {
    get('error').textContent = socialErrorMessage(code);
    get('error').hidden = false;
    get('connect').hidden = code !== 'SOCIAL_DISABLED';
    get('retry').hidden = !canRetry;
    get('recovery').hidden = get('connect').hidden && get('retry').hidden;
  }
  function reset() {
    clearTimeout(expiryTimer);
    schedule.clear();
    get('error').hidden = get('recovery').hidden = true;
  }
  function restoreRoute() {
    if (route.receipt) return;
    receipt = null;
    history.replaceState(null,'',location.pathname+location.search+originalHash);
  }
  function expire() {
    if (busy || current?.state !== 'review' || current.expiresAtMs > Date.now()) return false;
    schedule.clear();
    if (receipt) restoreRoute();
    current = null;
    display(null);
    showError('SOCIAL_REVIEW_EXPIRED',!route.receipt);
    return true;
  }
  async function review(data,focus = true) {
    current = data;
    display('review');
    account(data.targetLabel);
    get('body').textContent = data.text;
    const photo=get('review-image');
    const clip=get('review-video'),video=data.image?.type==='video/mp4';
    if(clip){
      clip.hidden=!video;
      if(video){
        clip.src='/api/planner/media/'+data.image.id;
        clip.setAttribute('aria-label',data.image.alt||'LinkedIn-Video');
      }else clip.removeAttribute('src');
    }
    photo.hidden=!data.image||video;
    if(data.image&&!video){
      photo.alt=data.image.alt||'LinkedIn-Bild';
      photo.src='/api/planner/media/'+data.image.id;
      try{await photo.decode();}
      catch{current=null;display(null);throw Error('LINKEDIN_IMAGE_INVALID');}
    }else photo.removeAttribute('src');
    get('edit').hidden = (!!source&&!choose) || !!route.receipt;
    if(source&&choose)get('edit').textContent='Absender ändern';
    schedule.review(data);
    expiryTimer = setTimeout(expire,Math.max(1,data.expiresAtMs-Date.now()));
    if (focus) get('body').focus();
  }
  function outcome(data,focus = true) {
    current = data;
    display('outcome');
    const {state,targetLabel,remoteUrl} = data;
    const [label,icon,tone] = outcomes[state];
    account(targetLabel);
    get('result').replaceChildren(createActionIcon(icon),label);
    get('result').dataset.tone = tone;
    const detail=get('failure-detail');
    detail.textContent=linkedInFailure(data.failureReason);
    detail.hidden=!detail.textContent;
    const scheduled = state === 'scheduled';
    showSocialTime(get('when'),scheduled ? data.scheduledAt : data.recordedAt,scheduled ? data.timezone : undefined);
    get('warning').hidden = state !== 'unconfirmed';
    get('check').hidden = !scheduled && state !== 'unconfirmed';
    get('cancel').hidden = !scheduled;
    get('new').hidden = state === 'unconfirmed';
    get('remote').hidden = !remoteUrl;
    if (remoteUrl) get('remote').href = remoteUrl;
    else get('remote').removeAttribute('href');
    if (focus) get('result').focus();
  }
  async function checkReceipt(focus = true) {
    if (!receipt || busy) return;
    current = null;
    reset();
    setBusy('Status wird geprüft …');
    try {
      const result = readSocialResult(await request('status?id='+receipt),provider,receipt);
      if (result.state === 'review') await review(result,focus);
      else outcome(result,focus);
    } catch (error) {
      display(null);
      showError(error.message,error.message !== 'SOCIAL_REVIEW_EXPIRED');
    } finally { setBusy(''); }
  }
  async function preview(focus = true) {
    const payload=source?{source}:{text:text.value};
    if(choose&&author.value!=='member'){
      if(!/^[1-9]\d{0,18}$/.test(author.value))throw invalid();
      payload.organizationId=author.value;
    }
    const result=await request('preview',payload);
    if(result?.organizationId!==payload.organizationId)throw invalid();
    const data=readSocialResult(result,provider);
    if (data.state !== 'review' || !source && (data.text !== text.value || data.scheduledAt)) throw invalid();
    await review(data,focus);
  }
  async function start(focus = false) {
    if (busy) return;
    reset();
    if (receipt) return checkReceipt(focus);
    setBusy('Konto wird geprüft …');
    try {
      const info = await request('readiness');
      if (info?.ready === false) throw Error('SOCIAL_DISABLED');
      if (info?.ready !== true || !validLabel(info.targetLabel)) throw invalid();
      account(info.targetLabel);
      if(provider==='linkedin'){
        choose=true;
        let pages=[];
        try{({pages}=await request('pages'));}
        catch{showError('LINKEDIN_PAGE_UNAVAILABLE',true);}
        author.replaceChildren(new Option('Absender wählen …',''));
        for(const page of pages)author.add(new Option('Unternehmensseite · '+page.name,page.id));
        author.add(new Option('Persönliches Profil · '+info.targetLabel,'member'));
        get('sender').hidden=false;
        for(const el of [text,get('counter'),document.querySelector('label[for=text]')])el.hidden=!!source;
        account(null);
        display('editor');
      }else if (source) await preview(focus);
      else display('editor');
    } catch (error) {
      showError(error.message,!['SOCIAL_DISABLED','SOCIAL_SOURCE_CHANGED','SOCIAL_TEXT_INVALID'].includes(error.message));
    } finally { setBusy(''); }
  }
  async function commit(action,confirmed = false) {
    if (busy || !current || expire()) return;
    const cancelling = action === 'cancel';
    if (cancelling ? current.state !== 'scheduled' || get('confirmation').hidden :
        current.state !== 'review' || !schedule.approve(action,confirmed)) return;
    reset();
    setBusy(cancelling ? 'Termin wird gestoppt …' : action === 'schedule' ? 'Wird geplant …' : 'Wird veröffentlicht …');
    const {id,targetLabel} = current;
    // Keep an address for checking the exact attempt even if its response never arrives.
    receipt = id;
    try {
      history.replaceState(null,'','#receipt='+id);
      const data = readSocialResult(await request(action,{id,confirm:true}),provider,id);
      if (data.state === 'review') throw invalid();
      outcome(data);
    } catch (error) {
      if (Object.hasOwn(messages,error.message) && error.message !== 'SOCIAL_UNAVAILABLE') {
        current = null;
        display(null);
        if (!cancelling) restoreRoute();
        showError(error.message,cancelling || !receipt && ['SOCIAL_REVIEW_EXPIRED','SOCIAL_SCHEDULE_UNAVAILABLE'].includes(error.message));
        if (action === 'schedule' && error.message === 'SOCIAL_SCHEDULE_UNAVAILABLE') schedule.refused();
      } else {
        // An interrupted write is never permission to dispatch it again.
        outcome({state:'unconfirmed',targetLabel});
      }
    } finally { setBusy(''); }
  }

  get('editor').addEventListener('submit',async event => {
    event.preventDefault();
    if (busy || get('editor').hidden || get('preview').disabled) return;
    reset();
    setBusy('Vorschau wird geladen …');
    try { await preview(); }
    catch (error) { showError(error.message); }
    finally { setBusy(''); }
  });
  get('edit').addEventListener('click',() => {
    if (busy || current?.state !== 'review' || get('edit').hidden) return;
    reset();
    current = null;
    if (receipt) restoreRoute();
    display('editor');
    if(choose){account(null);author.focus();}
    else text.focus();
  });
  get('publish').addEventListener('click',() => commit('publish'));
  get('publish-confirm').addEventListener('click',() => commit('publish',true));
  get('schedule').addEventListener('click',() => commit('schedule'));
  get('check').addEventListener('click',() => checkReceipt());
  get('retry').addEventListener('click',() => start(true));
  function confirmCancel(open) {
    if (busy || current?.state !== 'scheduled') return;
    get('controls').hidden = open;
    get('confirmation').hidden = !open;
    get(open ? 'keep' : 'cancel').focus();
  }
  get('cancel').addEventListener('click',() => confirmCancel(true));
  get('keep').addEventListener('click',() => confirmCancel(false));
  get('stop').addEventListener('click',() => commit('cancel'));
  document.addEventListener('keydown',event => {
    if (event.key === 'Escape') schedule.back();
    if (event.key === 'Escape' && !get('confirmation').hidden) confirmCancel(false);
  });
  window.addEventListener('focus',() => { if (!expire()) schedule.recheck(); });
  text.addEventListener('input',updateCounter);
  void start();
}

// The Queue imports the validators too. Mount only the standalone text editor.
if (globalThis.document?.querySelector?.('#editor #counter')) mount();
