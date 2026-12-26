import {facebookPostUrl} from './data-client/planner-targets.mjs';
import {socialPublishPaths,validSocialURL} from './social-text.js';
import {redditName} from './data-client/reddit-rules.mjs';
import {calendarTime} from './calendar-model.js';
import {CHANNELS,displayTitle,isTimeZone} from './model.js';
import {effectiveText} from './variants.js';
import {boundedMastodonRequest as boundedRequest} from './mastodon-request.js';
import {mastodonOriginal,mastodonVisibility,readMastodonReceipt} from './mastodon-receipt.js';
import {manualPublicationURL} from './manual-publication.js';
import {inspectScheduleBinding} from './workflows/posting-schedules.mjs';
import {actionIcon,channelIconName} from './takt-icons.js';

export const JOURNAL_FILTERS = Object.freeze({all:'Alle',scheduled:'Geplant',waiting:'Zur Übergabe',processing:'In Verarbeitung',uploaded:'Hochgeladen',published:'Veröffentlicht',attention:'Zu prüfen'});
const metaStates = ['processing','published','rejected','unconfirmed'];
const scheduleStates = ['scheduled',...metaStates,'cancelled','expired','blocked'];
const attentionStates = ['rejected','unconfirmed','expired','blocked'];
const awaitingUser = row => row.state === 'waiting' || row.state === 'inbox';
const journalPriority = row => awaitingUser(row) ? 0 : attentionStates.includes(row.state) ? 1 : 2;
const idPattern = /^[A-Za-z0-9_-]{1,100}$/;
const receiptPattern = /^[a-f0-9]{64}$/;
const datePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
export const publicationVariantKey = (postId,channelId) => `${postId}/${channelId}`;
const isId = value => typeof value === 'string' && idPattern.test(value);
const isInstant = value => typeof value === 'string' && datePattern.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const isRemoteId = (provider,value,warning) => typeof value === 'string' && (provider === 'facebook' && warning!=='FACEBOOK_REEL' ? /^\d{1,40}_\d{1,40}$/ : /^\d{1,40}$/).test(value);
const isCode = value => value == null || typeof value === 'string' && /^[A-Z][A-Z_0-9]{0,79}$/.test(value);
const metaPath = '/api/providers/meta/publishing/';
const blueskyPath = '/api/providers/bluesky/publishing/';
const opaqueReceiptId = /^[A-Za-z0-9_-]{43}$/;
const youtubePrivacy = Object.freeze({private:'Privat',unlisted:'Nicht gelistet',public:'Öffentlich'});
const blueskyURL = /^https:\/\/bsky\.app\/profile\/did:plc:[2-7a-z]{24}\/post\/[234567a-z]{13}$/;
export const socialProviders = Object.freeze(Object.keys(socialPublishPaths));
export const renewalProviders = Object.freeze(['pinterest','reddit','tiktok']);
const isBoardName = value => typeof value === 'string' && value.trim() && value === value.trim() &&
  Array.from(value).length <= 200 && !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(value);
const socialStates = ['scheduled','published','rejected','blocked','unconfirmed','cancelled','expired'];
const tiktokStates = ['processing','inbox','published','rejected','unconfirmed','cancelled'];
const isSocialOriginal = row => row.state === 'published' && validSocialURL(row.provider,row.remoteUrl);
function validRedditReceipt({community,state,scheduledAt,timezone,remoteUrl}) {
  return !!community && redditName(community) === community &&
    scheduledAt === null && timezone === null && ['published','rejected','unconfirmed'].includes(state) &&
    (state === 'published' ? validSocialURL('reddit',remoteUrl) : remoteUrl === null);
}
function validTikTokReceipt({state,scheduledAt,timezone,remoteUrl,targetLabel}) {
  return tiktokStates.includes(state) && scheduledAt === null && timezone === null && remoteUrl === null &&
    targetLabel === targetLabel.trim() && Array.from(targetLabel).length <= 120 && targetLabel.isWellFormed();
}
export function publicationDestination(row) {
  if (row.provider === 'mastodon' && Object.hasOwn(mastodonVisibility,row.visibility)) {
    return '@' + row.account + ' · ' + mastodonVisibility[row.visibility];
  }
  if (row.provider === 'youtube' && Object.hasOwn(youtubePrivacy,row.privacyStatus)) return 'Gewählt · ' + youtubePrivacy[row.privacyStatus];
  if (row.provider === 'tiktok') return row.targetLabel;
  if (row.provider === 'reddit' && row.community) return 'r/' + row.community;
  if (row.provider === 'pinterest') return row.boardName;
  return null;
}
const requestOptions = {credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','X-Planner-Request':'1'}};

export function readMetaHistory(input) {
  if (!Array.isArray(input?.receipts) || input.receipts.length > 200 || typeof input.hasMore !== 'boolean') throw Error('Ungültiger Meta-Verlauf.');
  const ids = new Set();
  const receipts = input.receipts.map(row => {
    if (!row || typeof row.id !== 'string' || !receiptPattern.test(row.id) || ids.has(row.id) ||
      !['facebook','instagram'].includes(row.provider) || !metaStates.includes(row.state) ||
      (row.recordedAt !== null && !isInstant(row.recordedAt)) || typeof row.targetLabel !== 'string' ||
      !row.targetLabel.trim() || row.targetLabel.length > 255) throw Error('Ungültiger Meta-Beleg.');
    const {id,provider,state,postId,variantId,channelId,recordedAt,remoteId,targetLabel,sourceMatches} = row;
    if (postId === null ? variantId !== null || channelId !== null || sourceMatches !== null :
      !isId(postId) || !isId(variantId) || !isId(channelId) || typeof sourceMatches !== 'boolean') throw Error('Ungültiger Bezug zum Planer.');
    if (state === 'published' ? !isRemoteId(provider,remoteId,row.warning) : remoteId !== null) throw Error('Ungültige Meta-Beitrags-ID.');
    ids.add(id);
    return {id,provider,state,postId,variantId,channelId,recordedAt,remoteId,targetLabel,sourceMatches,
      ...(row.warning==='FACEBOOK_REEL' && provider==='facebook'?{warning:row.warning}:{})};
  });
  return {receipts,hasMore:input.hasMore};
}

export async function loadMetaHistory() {
  const {response,value} = await boundedRequest(metaPath + 'history',requestOptions);
  if (!response.ok) throw Error('Der Meta-Verlauf konnte nicht geladen werden.');
  return readMetaHistory(value);
}

export function readBlueskyHistory(input) {
  if (!Array.isArray(input?.receipts) || input.receipts.length > 200 || typeof input.hasMore !== 'boolean') {
    throw Error('Ungültiger Bluesky-Verlauf.');
  }
  const ids = new Set();
  const receipts = input.receipts.map(row => {
    const {id,provider,state,postId,channelId,targetLabel,recordedAt,remoteUrl,sourceMatches} = row ?? {};
    if (typeof id !== 'string' || !opaqueReceiptId.test(id) || ids.has(id) || provider !== 'bluesky' ||
      !['published','unconfirmed'].includes(state) || !isInstant(recordedAt) || typeof targetLabel !== 'string' ||
      !targetLabel.startsWith('@') || targetLabel.length > 254 ||
      (postId === null ? channelId !== null || sourceMatches !== null : !isId(postId) || !isId(channelId) || typeof sourceMatches !== 'boolean') ||
      (state === 'published' ? typeof remoteUrl !== 'string' || !blueskyURL.test(remoteUrl) : remoteUrl !== null)) {
      throw Error('Ungültiger Bluesky-Beleg.');
    }
    ids.add(id);
    return {id,provider,state,postId,channelId,targetLabel,recordedAt,remoteUrl,sourceMatches};
  });
  return {receipts,hasMore:input.hasMore};
}

export async function loadBlueskyHistory() {
  const {response,value} = await boundedRequest(blueskyPath + 'history',requestOptions);
  if (!response.ok) throw Error('Der Bluesky-Verlauf konnte nicht geladen werden.');
  return readBlueskyHistory(value);
}

function exactRecord(value,fields) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Reflect.ownKeys(value).length === fields.length && fields.every(field => {
      const property = Object.getOwnPropertyDescriptor(value,field);
      return property?.enumerable && Object.hasOwn(property,'value');
    });
}

export function readMastodonHistory(input) {
  if (!exactRecord(input,['receipts','hasMore']) || typeof input.hasMore !== 'boolean' || !Array.isArray(input.receipts) ||
      input.receipts.length > 100 || Reflect.ownKeys(input.receipts).length !== input.receipts.length + 1) {
    throw Error('Ungültiger Mastodon-Verlauf.');
  }
  const ids = new Set();
  const receipts = Array.from({length:input.receipts.length},(_,index) => {
    const row = readMastodonReceipt(Object.getOwnPropertyDescriptor(input.receipts,index)?.value);
    if (ids.has(row.id)) throw Error('Doppelter Mastodon-Beleg.');
    ids.add(row.id);
    return row;
  });
  return {receipts,hasMore:input.hasMore};
}

async function loadMastodonPage(path) {
  const {response,value} = await boundedRequest('/api/providers/mastodon/publishing/'+path,{...requestOptions,method:'GET'});
  if (response.status !== 200 || response.redirected || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')) {
    throw Error('Der Mastodon-Verlauf konnte nicht geladen werden.');
  }
  return readMastodonHistory(value);
}

export async function loadMastodonHistory(revision) {
  const history = await loadMastodonPage('history');
  if (!history.hasMore || !Number.isSafeInteger(revision) || revision < 0) return history;
  // Only a complete, revision-bound selection can restore coverage for current
  // drafts. Keep the recent history readable even if that check fails.
  try {
    const current = await loadMastodonPage('current/'+revision);
    if (current.hasMore) return history;
    const posts = new Set();
    const recent = new Map(history.receipts.map(row => [row.id,row]));
    for (const row of current.receipts) {
      if (posts.has(row.postId) || recent.has(row.id) && recent.get(row.id).postId !== row.postId) return history;
      posts.add(row.postId);
      recent.delete(row.id);
    }
    return {receipts:[...current.receipts,...recent.values()],hasMore:true,activeComplete:true};
  } catch {
    return history;
  }
}

export function readYouTubeHistory(input) {
  if (!exactRecord(input,['schemaVersion','receipts','hasMore']) || input.schemaVersion !== 1 ||
      typeof input.hasMore !== 'boolean' || !Array.isArray(input.receipts) || input.receipts.length > 100 ||
      Reflect.ownKeys(input.receipts).length !== input.receipts.length + 1) throw Error('Ungültiger YouTube-Verlauf.');
  const fields = ['id','provider','postId','channelId','state','privacyStatus','sourceMatches','recordedAt'];
  const ids = new Set();
  const receipts = Array.from({length:input.receipts.length},(_,index) => {
    const row = Object.getOwnPropertyDescriptor(input.receipts,index)?.value;
    if (!exactRecord(row,fields) || typeof row.id !== 'string' || !opaqueReceiptId.test(row.id) || ids.has(row.id) ||
        row.provider !== 'youtube' || !isId(row.postId) || !isId(row.channelId) ||
        !['uploaded','unconfirmed','processing','blocked'].includes(row.state) ||
        typeof row.privacyStatus !== 'string' || !Object.hasOwn(youtubePrivacy,row.privacyStatus) ||
        typeof row.sourceMatches !== 'boolean' || !isInstant(row.recordedAt)) throw Error('Ungültiger YouTube-Beleg.');
    ids.add(row.id);
    return {...row};
  });
  return {receipts,hasMore:input.hasMore};
}

export async function loadYouTubeHistory() {
  const {response,value} = await boundedRequest('/api/providers/youtube/planner/receipts',{...requestOptions,method:'GET'});
  if (response.status !== 200 || response.redirected || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')) {
    throw Error('Der YouTube-Verlauf konnte nicht geladen werden.');
  }
  return readYouTubeHistory(value);
}

export function readSocialHistory(input) {
  const {readyProviders,renewableProviders = [],receipts,hasMore} = input ?? {};
  if (!Array.isArray(readyProviders) || readyProviders.length > socialProviders.length ||
      readyProviders.some(provider => !socialProviders.includes(provider)) || new Set(readyProviders).size !== readyProviders.length ||
      !Array.isArray(receipts) || receipts.length > 200 || typeof hasMore !== 'boolean') throw Error('Ungültiger Versandverlauf.');
  const known=new Set(readyProviders);
  if (!Array.isArray(renewableProviders) || renewableProviders.length>renewalProviders.length) throw Error('Ungültiger Kontostatus.');
  const renewals=renewableProviders.map(item=>{
    const {provider,connectionId,revision}=item??{};
    if (!renewalProviders.includes(provider) || known.has(provider) || typeof connectionId!=='string' ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(connectionId) ||
        !Number.isSafeInteger(revision) || revision<1) throw Error('Ungültiger Kontostatus.');
    known.add(provider);
    return {provider,connectionId,revision};
  });
  const ids = new Set();
  const history = receipts.map(row => {
    const {id,provider,state,postId,channelId,sourceMatches,recordedAt,targetLabel,remoteUrl,scheduledAt,timezone,boardName} = row ?? {};
    if (typeof id !== 'string' || !opaqueReceiptId.test(id) || ids.has(id) || !socialProviders.includes(provider) ||
        !isInstant(recordedAt) || typeof targetLabel !== 'string' ||
        !targetLabel.trim() || targetLabel.length > 255 || /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(targetLabel) ||
        (provider === 'tiktok' ? !validTikTokReceipt(row) : !socialStates.includes(state)) ||
        (provider === 'pinterest' && !isBoardName(boardName)) ||
        (provider === 'reddit' ? !validRedditReceipt(row) : remoteUrl !== null && !isSocialOriginal(row)) ||
        (postId === null ? channelId !== null || sourceMatches !== null : !isId(postId) || !isId(channelId) || typeof sourceMatches !== 'boolean') ||
        (scheduledAt === null ? timezone !== null || provider !== 'tiktok' && ['scheduled','cancelled','expired'].includes(state) :
          !isInstant(scheduledAt) || !isTimeZone(timezone) || postId === null)) throw Error('Ungültiger Versandbeleg.');
    ids.add(id);
    return {id,provider,state,postId,channelId,sourceMatches,recordedAt,targetLabel,remoteUrl,scheduledAt,timezone,
      ...(provider === 'pinterest' ? {boardName} : {}),
      ...(provider === 'reddit' ? {community:row.community} : {})};
  });
  return {readyProviders:[...readyProviders],receipts:history,hasMore,...(renewals.length?{renewableProviders:renewals}:{})};
}

export async function loadSocialHistory() {
  const {response,value} = await boundedRequest('/api/providers/social/publishing/history',requestOptions);
  if (!response.ok || response.redirected || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')) {
    throw Error('Der Verlauf für LinkedIn, Threads, Pinterest, Reddit und TikTok konnte nicht geladen werden.');
  }
  return readSocialHistory(value);
}

export function readMetaSchedule(input) {
  if (!Array.isArray(input?.jobs) || input.jobs.length > 200 ||
    ['enabled','runnerReady','hasMore'].some(key => typeof input[key] !== 'boolean')) throw Error('Ungültige Meta-Versandtermine.');
  const ids = new Set();
  const jobs = input.jobs.map(row => {
    const {id,provider,state,scheduled,scheduledAt,timezone,reason,remoteId,warning,postId,channelId,targetLabel,recordedAt,variantId} = row ?? {};
    if (typeof id !== 'string' || !receiptPattern.test(id) || ids.has(id) || !['facebook','instagram'].includes(provider) ||
      !scheduleStates.includes(state) || scheduled !== true || !isInstant(scheduledAt) || !isTimeZone(timezone) ||
      !isId(postId) || !isId(channelId) || variantId != null && !isId(variantId) ||
      recordedAt !== null && !isInstant(recordedAt) || typeof targetLabel !== 'string' || !targetLabel.trim() || targetLabel.length > 255 ||
      !isCode(reason) || !isCode(warning) || (state === 'published' ? !isRemoteId(provider,remoteId,warning) : remoteId != null)) throw Error('Ungültiger Meta-Versandtermin.');
    ids.add(id);
    return {id,provider,state,scheduled,scheduledAt,timezone,reason,remoteId,warning,postId,channelId,targetLabel,recordedAt,variantId};
  });
  return {...([1,5,10,15,30,60].includes(input.cloudMinutes)?{cloudMinutes:input.cloudMinutes}:{}),...(input.siteWakeups===true ? {siteWakeups:true} : {}),...(input.nativeFacebook===true ? {nativeFacebook:true} : {}),enabled:input.enabled,runnerReady:input.runnerReady,hasMore:input.hasMore,jobs};
}

export async function loadMetaSchedule() {
  const {response,value} = await boundedRequest(metaPath + 'schedule',requestOptions);
  if (!response.ok) throw Error('Die Meta-Versandtermine konnten nicht geladen werden.');
  return readMetaSchedule(value);
}

export function publicationRecords({manual = [],meta = [],bluesky = [],mastodon = [],social = [],youtube = [],schedule = null} = {}) {
  const jobs = schedule?.jobs ?? [];
  const jobIds = new Set(jobs.map(job => job.id));
  const receiptsById = new Map(meta.map(receipt => [receipt.id,receipt]));
  return [
    ...manual.map(receipt => ({...receipt,source:'manual',state:'published',recordedAt:receipt.confirmedAt})),
    ...bluesky.map(receipt => ({...receipt,source:'bluesky'})),
    ...mastodon.map(receipt => ({...receipt,source:'mastodon'})),
    ...social.map(receipt => ({...receipt,source:'social'})),
    ...youtube.map(receipt => ({...receipt,source:'youtube'})),
    ...meta.filter(receipt => !jobIds.has(receipt.id)).map(receipt => ({...receipt,source:'meta'})),
    ...jobs.map(job => {
      const receipt = receiptsById.get(job.id);
      const result = receipt?.state === 'published' && job.state !== 'published' ? {
        state:receipt.state,remoteId:receipt.remoteId,recordedAt:receipt.recordedAt
      } : {};
      return {...job,...result,source:'schedule',sourceMatches:receipt?.sourceMatches};
    })
  ];
}

// A receipt covers one unchanged channel, never a later appointment for the
// same text. Direct sends have no slot and only settle an already due plan.
export function appointmentDeliveries(records){
  const confirmed=new Map();
  for(const row of records){
    if(row.state!=='published'||row.sourceMatches!==true||!row.postId||!row.channelId||!row.recordedAt)continue;
    const key=publicationVariantKey(row.postId,row.channelId);
    const group=confirmed.get(key)??{slots:new Set(),direct:-Infinity};
    if(row.scheduledAt)group.slots.add(Date.parse(row.scheduledAt));
    else group.direct=Math.max(group.direct,Date.parse(row.recordedAt));
    confirmed.set(key,group);
  }
  return (postId,channelId,instant)=>{
    const record=confirmed.get(publicationVariantKey(postId,channelId));
    return !!record&&Number.isFinite(instant)&&(record.slots.has(instant)||record.direct>=instant);
  };
}

export function publicationRecordHref(row) {
  if (row.provider === 'mastodon') {
    return row.source === 'mastodon' && row.channelId === 'mastodon' && typeof row.id === 'string' && receiptPattern.test(row.id)
      ? '/mastodon-publish.html#receipt=' + row.id : null;
  }
  if (row.source === 'youtube' && row.provider === 'youtube' && typeof row.id === 'string' && opaqueReceiptId.test(row.id)) {
    return '#youtube-upload=' + row.id;
  }
  if ((row.source === 'meta' || row.source === 'schedule') && typeof row.id === 'string' && receiptPattern.test(row.id)) {
    return `/meta.html#receipt=${row.id}`;
  }
  if (row.source === 'bluesky' && typeof row.id === 'string' && opaqueReceiptId.test(row.id)) {
    return `/bluesky-publish.html#receipt=${row.id}`;
  }
  if (row.source === 'social' && socialProviders.includes(row.provider) &&
      typeof row.id === 'string' && opaqueReceiptId.test(row.id)) {
    return socialPublishPaths[row.provider] + '#receipt=' + row.id;
  }
  return null;
}

export function canCheckDue(provider,coverage,youtube) {
  if (!coverage.manual) return false;
  // Manual-only installations have no upload history. Once present it must be complete.
  if (provider === 'youtube' && (youtube !== undefined || Object.hasOwn(coverage,'youtube'))) return coverage.youtube === true;
  if (['instagram','facebook'].includes(provider)) return coverage.meta && coverage.schedule;
  if (provider === 'bluesky') return coverage.bluesky;
  if (provider === 'mastodon') return coverage.mastodon === true;
  if (socialProviders.includes(provider)) return coverage.social;
  return true;
}

export function journalRows(state,{manual = [],meta = [],bluesky = [],mastodon = [],social = [],youtube,schedule = null,dueAvailable = true,
  historyCoverage = null,channel = 'all',tag = '',query = '',now = Date.now()} = {}) {
  const posts = new Map(state.posts.map(post => [post.id,post]));
  const channels = new Map(state.channels.map(item => [item.id,item]));
  const rows = publicationRecords({manual,meta,bluesky,mastodon,social,youtube,schedule});
  const tracked = new Set(rows.filter(row => {
    if (!row.postId) return false;
    // A definitive outcome belongs to its original variant. Pending or
    // uncertain attempts still prevent duplicate handoffs after an edit.
    if (row.source === 'youtube') return row.state !== 'uploaded' || row.sourceMatches !== false;
    if (row.state === 'published' || row.state === 'rejected') return row.sourceMatches !== false;
    return ['scheduled','processing','inbox','unconfirmed'].includes(row.state);
  }).map(row => publicationVariantKey(row.postId,row.channelId)));
  if (dueAvailable && (historyCoverage || !schedule?.hasMore)) {
    for (const post of state.posts) {
      if (post.status !== 'scheduled' || post.scheduleBinding && inspectScheduleBinding(post,state.channels).state === 'needs_review') continue;
      const timing = calendarTime(post,state.settings.timezone);
      if (!timing || Date.parse(timing.instant) > now) continue;
      for (const channelId of post.channels) {
        const provider = channels.get(channelId)?.platform ?? channelId;
        if (historyCoverage && !canCheckDue(provider,historyCoverage,youtube)) continue;
        if (!tracked.has(publicationVariantKey(post.id,channelId))) rows.push({
          postId:post.id,channelId,source:'planner',state:'waiting',recordedAt:timing.instant
        });
      }
    }
  }
  const terms = query.trim().toLocaleLowerCase('de-DE').split(/\s+/).filter(Boolean);
  const visible = rows.map(row => {
    const post = posts.get(row.postId);
    const channelId = row.channelId ?? row.provider;
    const name = channels.get(channelId)?.name ?? CHANNELS.find(item => item.id === channelId)?.name ?? channelId;
    const fallbackTitle = row.postId ? 'Entfernter Planungsbeitrag' : row.targetLabel || name;
    const title = post ? post.title?.trim() || displayTitle(post) : fallbackTitle;
    return {...row,post,channelId,channelName:name,title};
  }).filter(row => {
    if (channel !== 'all' && channel !== row.channelId || tag && !row.post?.tags.includes(tag)) return false;
    const media = row.post?.channelMediaItems?.[row.channelId] ?? row.post?.mediaItems;
    const video = ['tiktok','youtube'].includes(row.provider) && Array.isArray(media) && media.find(item=>item.type.startsWith('video/'));
    const haystack = [row.title,row.channelName,row.targetLabel,publicationDestination(row),row.remoteId,statusLabels[row.state],video?.name,...(row.post?.tags ?? []),row.post && effectiveText(row.post,row.channelId)]
      .join(' ').toLocaleLowerCase('de-DE');
    return terms.every(term => haystack.includes(term));
  }).sort((a,b) => (b.recordedAt ?? '').localeCompare(a.recordedAt ?? '') || a.title.localeCompare(b.title,'de-DE'));
  const matches = (filter,row) => filter === 'all' || (filter === 'attention' ? attentionStates.includes(row.state) :
    filter === 'waiting' ? awaitingUser(row) : row.state === filter);
  const filters = Object.keys(JOURNAL_FILTERS).filter(key => key !== 'uploaded' || youtube !== undefined);
  const counts = Object.fromEntries(filters.map(key => [key,visible.filter(row => matches(key,row)).length]));
  return {visible,counts,matches};
}

export function renderQueueModes(mode) {
  return `<div class="queue-modes" role="group" aria-label="Queue-Ansicht">
    <button type="button" data-queue-mode="plan" aria-pressed="${mode === 'plan'}">${actionIcon('calendar')}Planung</button>
    <button type="button" data-queue-mode="journal" aria-pressed="${mode === 'journal'}">${actionIcon('list')}Versandverlauf</button>
  </div>`;
}

const statusLabels = {
  inbox:'Im TikTok-Postfach',uploaded:'Hochgeladen',
  waiting:'Übergabe offen',scheduled:'Versand geplant',processing:'In Verarbeitung',published:'Veröffentlicht',
  unconfirmed:'Ausgang offen',rejected:'Versand abgelehnt',cancelled:'Versand storniert',expired:'Versandfrist abgelaufen',blocked:'Versand blockiert'
};
const statusIcons = {
  inbox:'inbox',uploaded:'video',
  waiting:'send',scheduled:'calendar',processing:'clock',published:'circle-check',
  unconfirmed:'eye',rejected:'x',cancelled:'x',expired:'clock',blocked:'alert'
};
const emptyLabels = {
  all:'Keine Versandeinträge.',scheduled:'Keine geplanten Sendungen.',waiting:'Keine offenen Übergaben.',
  processing:'Keine Beiträge in Verarbeitung.',uploaded:'Keine bestätigten Uploads.',published:'Keine bestätigten Veröffentlichungen.',attention:'Keine Einträge zur Prüfung.'
};
const jobNotes = {
  META_SCHEDULE_SOURCE_CHANGED:'Beitrag oder Termin geändert.',
  META_CONNECTION_CHANGED:'Meta-Verbindung geändert oder abgelaufen.',
  META_INSTAGRAM_MEDIA_DISABLED:'Instagram-Bildabruf deaktiviert.',
  META_MEDIA_UNAVAILABLE:'Gespeichertes Bild fehlt.',
  META_DUPLICATE:'Ein Versandeintrag liegt bereits vor.',
  META_ALREADY_MANUALLY_PUBLISHED:'Für diesen Kanal manuell bestätigt.',
  META_INSTAGRAM_PROCESSING_TIMEOUT:'Zeitlimit der Bildverarbeitung erreicht.'
};
const jobWarnings = {
  CAPTION_NOT_ATTACHED:'Bildunterschrift fehlt laut Meta.',
  USER_TAGGING_FAILURE:'Kontomarkierung fehlgeschlagen.'
};

export function renderPublicationJournal(state,{filter = 'all',phase = 'idle',manual = [],meta = [],schedule = null,
  errors = [],historyPartial = false,historyCoverage = null,now = Date.now(),modeControls = '',...options} = {}) {
  const loading = phase === 'loading' || phase === 'idle';
  const partial = historyPartial || schedule?.hasMore;
  const dueAvailable = phase === 'ready' && (historyCoverage !== null || !errors.length && !partial);
  const {visible,counts,matches} = journalRows(state,{...options,manual,meta,schedule,dueAvailable,historyCoverage,now});
  const rows = visible.filter(row => (!loading || row.state === 'published' || row.state === 'uploaded') && matches(filter,row));
  if (filter === 'all') rows.sort((a,b) => journalPriority(a) - journalPriority(b));
  if (filter === 'scheduled') rows.sort((a,b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const formats = new Map();
  const formatted = (timestamp,timeZone) => {
    if (!formats.has(timeZone)) formats.set(timeZone,new Intl.DateTimeFormat('de-DE',{timeZone,dateStyle:'medium',timeStyle:'short'}));
    return formats.get(timeZone).format(Date.parse(timestamp));
  };
  const rowMarkup = row => {
    const waiting = row.source === 'planner';
    const editable = !loading && ['draft','scheduled'].includes(row.post?.status);
    const handoff = waiting || row.source === 'manual' && editable && row.post.channels.includes(row.channelId);
    let original = null;
    if (['meta','schedule'].includes(row.source) && row.provider === 'facebook' && row.state === 'published') {
      original = row.warning==='FACEBOOK_REEL' && /^\d{1,40}$/.test(row.remoteId)
        ? 'https://www.facebook.com/reel/'+row.remoteId+'/' : facebookPostUrl(row.remoteId);
    }
    if (row.source === 'manual' && row.url) {
      try { original = manualPublicationURL(row.url); } catch { /* The raw value is never rendered. */ }
    }
    if (row.source === 'bluesky' && typeof row.remoteUrl === 'string' && blueskyURL.test(row.remoteUrl)) original = row.remoteUrl;
    if (row.source === 'mastodon') original = mastodonOriginal(row);
    if (row.source === 'social' && isSocialOriginal(row)) original = row.remoteUrl;
    const previous = row.sourceMatches === false;
    const scheduled = row.source === 'schedule' || row.source === 'social' && row.scheduledAt !== null;
    const timestamp = scheduled ? row.scheduledAt : row.recordedAt;
    const timeZone = scheduled ? row.timezone : state.settings.timezone;
    const label = row.state === 'published' && previous ? 'Frühere Fassung veröffentlicht' : statusLabels[row.state];
    const target = row.targetLabel && row.targetLabel !== row.title && row.targetLabel !== row.channelName ? row.targetLabel : null;
    const destination = row.provider === 'tiktok' ? null : publicationDestination(row);
    const detail = row.source === 'youtube' && row.state === 'unconfirmed' ? 'Prüfe den Upload zuerst in YouTube Studio.' : jobNotes[row.reason] || jobWarnings[row.warning] ||
      (row.state === 'unconfirmed' ? 'Prüfe den Beitrag auf der Plattform, bevor du erneut sendest.' :
        scheduled && row.state === 'scheduled' && Date.parse(timestamp) <= now ? 'Fällig, Ausführung ausstehend.' : '');
    const title = editable
      ? `<button type="button" class="queue-post-title" data-post-id="${esc(row.post.id)}" aria-label="${esc(`${row.title} bearbeiten`)}"><span>${esc(row.title)}</span>${actionIcon('edit')}</button>`
      : esc(row.title);
    const receiptHref = publicationRecordHref(row);
    const platform = row.provider ?? state.channels.find(channel=>channel.id===row.channelId)?.platform ?? row.channelId;
    const channelIcon = CHANNELS.some(channel=>channel.id===platform) ? actionIcon(channelIconName(platform))+' ' : '';
    const publishedMeta = ['meta','schedule'].includes(row.source) && row.state === 'published';
    const receiptLabel = publishedMeta ? 'Beitrag ansehen' : scheduled ? 'Versandtermin' : ['tiktok','youtube'].includes(row.provider) ? 'Upload-Status' : row.source === 'social' ? 'Versandbeleg' :
      row.source === 'bluesky' ? 'Bluesky-Beleg' : row.source === 'mastodon' ? 'Mastodon-Beleg' : 'Meta-Beleg';
    const actions = loading ? '' : [
      handoff ? `<button type="button" class="button ${waiting ? 'primary' : 'quiet'}" data-journal-handoff="${esc(row.postId)}" data-journal-channel="${esc(row.channelId)}">${actionIcon(waiting ? 'send' : 'circle-check')}${waiting ? 'Übergabe öffnen' : 'Bestätigung'}</button>` : '',
      receiptHref ? `<a class="button subtle" href="${esc(receiptHref)}">${actionIcon(publishedMeta ? 'eye' : scheduled ? 'calendar' : 'file')}${receiptLabel}</a>` : '',
      original ? `<a class="button subtle" href="${esc(original)}" target="_blank" rel="noopener noreferrer">${actionIcon('link')}Original</a>` : ''
    ].join('');
    return `<li class="journal-row">
      <div class="journal-copy">
        <div class="journal-row-head"><h2>${title}</h2><span class="journal-state journal-state-${row.state}">${actionIcon(statusIcons[row.state])}${esc(label)}</span></div>
        <div class="journal-details"><span>${channelIcon}${esc(row.channelName)}</span>${target ? `<span>${esc(target)}</span>` : ''}
          ${destination ? `<span>${esc(destination)}</span>` : ''}
          ${isInstant(timestamp) ? `<time datetime="${esc(timestamp)}">${esc(formatted(timestamp,timeZone))}${scheduled ? ` · ${esc(timeZone)}` : ''}</time>` : ''}
          ${row.source === 'manual' ? '<span>Manuell bestätigt</span>' : ''}${previous && row.state !== 'published' ? '<span>Frühere Fassung</span>' : ''}
        </div>${detail ? `<p>${esc(detail)}</p>` : ''}
      </div>
      ${actions ? `<div class="journal-actions">${actions}</div>` : ''}
    </li>`;
  };
  const timerNote = schedule?.cloudMinutes && schedule.runnerReady ?
    schedule.cloudMinutes===1 ? 'Cloud-Versand aktiv. Takt prüft jede Minute, welche Beiträge fällig sind.' :
    schedule.cloudMinutes===60 ? 'Cloud-Versand aktiv. Takt prüft zur vollen Stunde, welche freigegebenen Beiträge fällig sind.' :
    `Cloud-Versand aktiv. Takt prüft alle ${schedule.cloudMinutes} Minuten, welche freigegebenen Beiträge fällig sind.` :
    schedule?.siteWakeups && !schedule.runnerReady ? 'Cloud-Versand für einzeln freigegebene Videotermine.' :
    schedule?.enabled && !schedule.runnerReady ? 'Keine aktuelle Rückmeldung vom Meta-Zeitdienst.' :
    schedule && !schedule.enabled && !schedule.nativeFacebook && schedule.jobs.length ? 'Zeitgesteuerter Meta-Versand deaktiviert.' : '';
  const plural = errors.length > 1 || ['Manuelle Veröffentlichungen','YouTube-Uploads'].includes(errors[0]);
  const feedback = loading ? [rows.length ? 'Wird aktualisiert …' : 'Wird geladen …'] : [
    errors.length ? `${errors.join(' · ')} ${plural ? 'konnten' : 'konnte'} nicht geladen werden.` : '',
    partial ? (historyCoverage ? 'Verlauf für einzelne Kanäle gekürzt.' : 'Verlauf gekürzt. Fällige Übergaben sind ausgeblendet.') : '', timerNote
  ].filter(Boolean);
  const countsAvailable = !loading && !partial && !errors.length;
  return `<section class="publication-journal" aria-label="Versandverlauf" aria-busy="${loading}">
    <header class="queue-toolbar journal-controls">
      ${modeControls}
      <div class="queue-toolbar-actions">
        <select class="queue-filter-select" name="journal-filter" id="journal-filter" data-journal-filter="${esc(filter)}" aria-label="Versandstatus">
          ${Object.keys(counts).map(key => `<option value="${key}"${key === filter ? ' selected' : ''}>${JOURNAL_FILTERS[key]}${countsAvailable ? ` · ${counts[key]}` : ''}</option>`).join('')}
        </select>
        <button type="button" class="icon-button" data-journal-refresh aria-label="Versandverlauf aktualisieren" title="Aktualisieren" aria-disabled="${loading}">${actionIcon('refresh')}</button>
      </div>
    </header>
    <div class="journal-feedback" role="status">${feedback.map(note => `<p>${actionIcon(loading ? 'clock' : 'alert')}${esc(note)}</p>`).join('')}</div>
    ${rows.length ? `<ul class="journal-list" role="list">${rows.map(rowMarkup).join('')}</ul>` : !loading && !errors.length && !partial ? `<div class="journal-empty">${actionIcon('inbox')}<p>${emptyLabels[filter] ?? emptyLabels.all}</p></div>` : ''}
  </section>`;
}
