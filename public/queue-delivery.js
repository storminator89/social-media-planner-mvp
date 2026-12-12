import {isInstagramUpgrade} from './queue-login-meta.js';
import {postHandoff,nativePublicationHandoff,openXComposer} from './editorial-handoff.js';
import {canCheckDue,publicationDestination,publicationRecords,publicationRecordHref,publicationVariantKey,renewalProviders,socialProviders} from './publication-journal.js';
import {inspectScheduleBinding,scheduleLocalTime} from './workflows/posting-schedules.mjs';
import {BLUESKY_MAX_IMAGE_BYTES,CHANNELS,metaMediaLimit} from './data-client/planner-targets.mjs';
import {displayTitle} from './model.js';
import {planningStatus} from './calendar-model.js';
import {actionIcon,channelIconName} from './takt-icons.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const states = {
  scheduled:{label:'Versand geplant',icon:'calendar',rank:4},
  processing:{label:'In Verarbeitung',icon:'clock',rank:4},
  inbox:{label:'Im TikTok-Postfach',icon:'inbox',rank:4},
  unconfirmed:{label:'Ausgang offen',icon:'eye',rank:4},
  uploaded:{label:'Hochgeladen',icon:'video',rank:3},
  published:{label:'Veröffentlicht',icon:'circle-check',rank:3},
  blocked:{label:'Versand blockiert',icon:'alert',rank:2},
  rejected:{label:'Versand abgelehnt',icon:'alert',rank:2},
  expired:{label:'Versand abgelaufen',icon:'clock',rank:2},
  cancelled:{label:'Versand storniert',icon:'x',rank:2},
};

function earlierDelivery(row) {
  return ['published','uploaded'].includes(row.state) && row.sourceMatches === false;
}

function deliveryRank(row) {
  return earlierDelivery(row) ? 1 : states[row.state].rank;
}

export function latestDeliveries(journal) {
  const records = new Map();
  for (const row of publicationRecords(journal??{})) {
    if (!row.postId || !row.channelId || !Object.hasOwn(states,row.state)) continue;
    const key = publicationVariantKey(row.postId,row.channelId);
    const previous = records.get(key);
    const rank = deliveryRank(row);
    const time = row.recordedAt ?? row.scheduledAt ?? '';
    if (!previous || rank > previous.rank || rank === previous.rank && time > previous.time) {
      records.set(key,{row,rank,time});
    }
  }
  return records;
}

// Use the very same receipt as the visible button, never a superseded destination.
export function queueDestinationMatch(journal,channel,query) {
  const needle = query.trim().toLocaleLowerCase('de');
  if (!needle || !journal?.social?.length && !journal?.youtube?.length && !journal?.mastodon?.length) return null;
  const matches = new Set();
  for (const [key,{row}] of latestDeliveries(journal)) {
    if (channel !== 'all' && channel !== row.channelId) continue;
    const destination=publicationDestination(row);
    if (['youtube','mastodon'].includes(row.provider) && earlierDelivery(row)) continue;
    const terms=['tiktok','youtube','mastodon'].includes(row.provider)?[states[row.state].label,destination].join(' '):destination;
    if (terms?.toLocaleLowerCase('de').includes(needle)) matches.add(key);
  }
  return post => post.channels.some(id => matches.has(publicationVariantKey(post.id,id)));
}

// Re-read the selected variant on activation. A stale button can't transfer a newer draft.
export function openQueuedX(state,button) {
  const {queueX,queueDeliveryChannel,revision} = button?.dataset ?? {};
  if (!queueX || !queueDeliveryChannel || String(state.revision) !== revision) return false;
  const post = state.posts.find(item => item.id === queueX);
  const [choice] = postHandoff(post,state.channels,state.revision,{channelId:queueDeliveryChannel});
  if (!choice?.xQuick || choice.id !== queueDeliveryChannel) return false;
  return openXComposer(button.ownerDocument,choice);
}

// Recalculate the local destination from the saved variant. Never trust a URL or
// credential reference from the DOM or treat an expired account as ready to post.
export function queuedRenewal(state,journal,button,getStoredMediaSize) {
  const {queueRenew,queueDeliveryChannel:channelId,revision}=button?.dataset??{};
  if (!queueRenew || !channelId || revision!==String(state.revision)) return null;
  const post=state.posts.find(item=>item.id===queueRenew);
  if (!post || post.planningStatus?.kind==='review') return null;
  const [choice]=postHandoff(post,state.channels,state.revision,{channelId,readyProviders:renewalProviders,getStoredMediaSize});
  if (!choice || choice.id!==channelId || !renewalProviders.includes(choice.provider)) return null;
  const grant=journal?.renewableProviders?.find(item=>item.provider===choice.provider);
  if (!grant || accountIssue(journal,choice.provider) || journal.readyProviders?.includes(choice.provider)) return null;
  const row=latestDeliveries(journal).get(publicationVariantKey(queueRenew,channelId))?.row;
  if (row && !allowsReview(row)) {
    // Renewal may resume an upload status check, never start a second transfer.
    const href=renewableReceipt(row,choice);
    return href?{grant,href}:null;
  }
  if (!choice.socialHref) return null;
  return {grant,href:choice.socialHref};
}

function renewableReceipt(row,choice) {
  return row?.source==='social' && row.provider==='tiktok' && row.provider===choice.provider &&
    ['processing','inbox'].includes(row.state) && publicationRecordHref(row);
}

function allowsReview(row) {
  if (earlierDelivery(row)) return true;
  if (!['cancelled','expired','rejected','blocked'].includes(row.state)) return false;
  return row.source==='social' || row.sourceMatches===false && ['meta','schedule','bluesky'].includes(row.source);
}

const issueLabels={setup:'Konto einrichten',profile:'Nur Profil',storage:'Speicher fehlt'};
const accountProviders=new Set([...socialProviders,'facebook','instagram','bluesky','youtube']);
function accountIssue(journal,provider) {
  const issues=journal?.accountIssues;
  if (!issues || !accountProviders.has(provider) || !Object.hasOwn(issues,provider)) return null;
  const issue=issues[provider];
  return typeof issue==='string' && Object.hasOwn(issueLabels,issue) ? issue : null;
}

function savedReviewProvider(state,journal,post,channelId,current) {
  if (!post || !['scheduled','draft'].includes(post.status) || !post.channels.includes(channelId) ||
      post.planningStatus?.kind==='review' || current && !allowsReview(current) ||
      journal?.phase && journal.phase!=='ready' || journal?.plannerState && journal.plannerState!==state ||
      post.scheduleBinding && inspectScheduleBinding(post,state.channels).state==='needs_review') return null;
  const channel=state.channels.find(item=>item.id===channelId);
  if (!channel || channel.enabled===false) return null;
  return channel.platform??channelId;
}

function reviewProvider(state,journal,post,channelId,current) {
  const provider=savedReviewProvider(state,journal,post,channelId,current);
  return accountProviders.has(provider) ? provider : null;
}

// A declined login can lead back to a saved post, never into its publishing flow.
// Check the revision and channel mapping again on click, even after a re-render.
export function queuedReturnProvider(state,ref) {
  if (!ref || !Number.isSafeInteger(ref.revision) || ref.revision<0 || state?.revision!==ref.revision) return null;
  const post=state.posts.find(item=>item.id===ref.postId);
  const provider=reviewProvider(state,null,post,ref.channelId);
  return provider===ref.provider?provider:null;
}

// Account navigation is local only. Resolve its destination from the saved
// channel again so a stale control cannot obscure a newly arrived receipt.
export function queuedAccount(state,journal,button) {
  const {queueAccount:postId,queueDeliveryChannel:channelId,revision}=button?.dataset??{};
  if (!postId || !channelId || !Number.isSafeInteger(state.revision) || state.revision<0 ||
      revision!==String(state.revision)) return null;
  const post=state.posts.find(item=>item.id===postId);
  const current=latestDeliveries(journal).get(publicationVariantKey(postId,channelId))?.row;
  const provider=reviewProvider(state,journal,post,channelId,current);
  return accountIssue(journal,provider) ? provider : null;
}

function mastodonHistoryReady(state,journal) {
  return journal?.historyCoverage?.manual===true && journal.historyCoverage.mastodon===true &&
    Array.isArray(journal.mastodon) && (journal.phase===undefined || journal.phase==='ready') &&
    (journal.plannerState===undefined || journal.plannerState===state) &&
    state.channels.some(channel=>channel.id==='mastodon' && channel.enabled!==false && (channel.platform??channel.id)==='mastodon');
}

// The manual handoff dialog can open outside the Queue. Apply the same coverage
// and receipt rules before exposing its optional native Mastodon action.
export function canHandoffMastodon(state,journal,postId) {
  if (!mastodonHistoryReady(state,journal)) return false;
  const post=state.posts.find(item=>item.id===postId);
  if (!post || post.planningStatus?.kind==='review' ||
      post.scheduleBinding && inspectScheduleBinding(post,state.channels).state==='needs_review') return false;
  const current=latestDeliveries(journal).get(publicationVariantKey(postId,'mastodon'))?.row;
  if (current && !allowsReview(current)) return false;
  return !!postHandoff(post,state.channels,state.revision,{channelId:'mastodon',mastodonEnabled:true})[0]?.mastodonHref;
}

// A configured login is a path to review, never a publishing grant. Derive the
// destination from the saved variant again on click and after the OAuth return.
function loginSelection(state,journal,post,channelId,current,getStoredMediaSize,{afterLogin=false,fromComposer=false}={}) {
  if (!journal?.loginRoutes) return null;
  const provider=reviewProvider(state,journal,post,channelId,current);
  if (!provider || accountIssue(journal,provider) ||
      !Object.hasOwn(journal.loginRoutes,provider) || journal.renewableProviders?.some(item=>item.provider===provider)) return null;
  const social=socialProviders.includes(provider);
  const route=journal.loginRoutes[provider];
  if (afterLogin) {
    if (route!=='linked' || social && !journal.readyProviders?.includes(provider)) return null;
  } else if (journal.readyProviders?.includes(provider) || route!=='start' && !(provider==='instagram' && (route==='instagram'||isInstagramUpgrade(route)))) return null;
  if (journal.historyCoverage ? !canCheckDue(provider,journal.historyCoverage,journal.youtube) : journal.historyPartial || journal.errors?.length) return null;
  const [choice]=postHandoff(post,state.channels,state.revision,{
    channelId,metaEnabled:true,blueskyEnabled:true,youtubeEnabled:true,readyProviders:[provider],getStoredMediaSize
  });
  if (choice?.id!==channelId || choice.provider!==provider) return null;
  const href=fromComposer ? composerHandoffHref(post,choice,getStoredMediaSize) : nativePublicationHandoff(choice)?.href;
  return href?{provider,route,href}:null;
}

export function queuedLogin(state,journal,button,getStoredMediaSize) {
  const {queueConnect:postId,queueDeliveryChannel:channelId,revision}=button?.dataset??{};
  if (!postId || !channelId || revision!==String(state.revision)) return null;
  const post=state.posts.find(item=>item.id===postId);
  const current=latestDeliveries(journal).get(publicationVariantKey(postId,channelId))?.row;
  return loginSelection(state,journal,post,channelId,current,getStoredMediaSize);
}

export function queuedLoginReview(state,journal,reference,getStoredMediaSize) {
  const {postId,channelId,provider,revision}=reference??{};
  if (!postId || !channelId || !provider || revision!==state.revision) return null;
  const post=state.posts.find(item=>item.id===postId);
  const current=latestDeliveries(journal).get(publicationVariantKey(postId,channelId))?.row;
  const selected=loginSelection(state,journal,post,channelId,current,getStoredMediaSize,{afterLogin:true});
  return selected?.provider===provider?selected.href:null;
}

function activeComposerChannel(state,id) {
  const targets=state.channels.filter(channel=>channel?.id===id);
  return targets.length===1 && (targets[0].enabled===undefined || targets[0].enabled===true) &&
    (targets[0].platform===undefined || targets[0].platform===id);
}

// Every editor handoff starts from the same unambiguous saved variant.
function savedComposerPost(state,journal,reference) {
  const {postId,channelId,provider,revision}=reference??{};
  if (!Number.isSafeInteger(revision) || revision<0 || revision!==state?.revision ||
      typeof postId!=='string' || !/^[A-Za-z0-9_-]{1,100}$/.test(postId) || channelId!==provider ||
      journal?.phase!=='ready' || journal.plannerState!==state || journal.historyCoverage?.manual!==true ||
      !Array.isArray(journal.manual)) return null;
  const posts=state.posts.filter(post=>post.id===postId);
  const [post]=posts;
  if (posts.length!==1 || !Array.isArray(post.channels) || new Set(post.channels).size!==post.channels.length ||
      !activeComposerChannel(state,channelId) || savedReviewProvider(state,journal,post,channelId)!==provider ||
      post.scheduleBinding?.sourceRevision>revision || post.publishedAt || post.publishedUrl) return null;
  return post;
}

// X only opens a text draft for manual editing. It has no OAuth or publisher
// prerequisites, and a previous manual receipt must not be bypassed.
export function composerXChoice(state,journal,reference) {
  if (reference?.provider!=='x') return null;
  try {
    const post=savedComposerPost(state,journal,reference);
    if (post?.status!=='draft' || !composerPostAllowed(state,post,reference) || post.calendarTime!=null || post.slot!=null ||
        post.planningStatus && post.planningStatus.kind!=='draft' ||
        journal.manual.some(row=>row.postId===post.id && row.channelId==='x')) return null;
    const [choice]=postHandoff(post,state.channels,state.revision,{channelId:'x'});
    return choice?.id==='x' && choice.provider==='x' && choice.xQuick===true ? choice : null;
  } catch { return null; }
}

function composerHistoryReady(state,journal,reference) {
  const {postId,channelId,provider}=reference??{};
  if (!accountProviders.has(provider) && provider!=='mastodon') return false;
  try {
    if (!savedComposerPost(state,journal,reference) || Object.hasOwn(journal.accountIssues??{},provider) ||
        journal.renewableProviders?.some(item=>item.provider===provider)) return false;
    const social=socialProviders.includes(provider);
    if (social && !Array.isArray(journal.readyProviders)) return false;
    const meta=provider==='facebook' || provider==='instagram';
    const groups=meta?['meta','schedule']:[social?'social':provider];
    if (!groups.every(key=>journal.historyCoverage?.[key]===true &&
        Array.isArray(key==='schedule'?journal.schedule?.jobs:journal[key])) || meta && journal.schedule.hasMore) return false;
    // Check every attempt, including the original receipt behind a scheduled
    // job. A closed attempt must not hide an earlier upload or uncertain send.
    const clear=row=>row.postId!==postId || row.channelId!==channelId ||
      row.provider===provider && !row.remoteId && !row.remoteUrl && !earlierDelivery(row) && allowsReview(row);
    return publicationRecords(journal).every(clear) &&
      (!meta || journal.meta.every(row=>clear({...row,source:'meta'})));
  } catch { return false; }
}

// Account readiness is freshly checked by the editor. A Queue login route can
// contradict that check, but its absence is never a reason to start a login.
export function composerReviewHistoryReady(state,journal,reference) {
  if (!composerHistoryReady(state,journal,reference)) return false;
  const {provider}=reference;
  return (!Object.hasOwn(journal.loginRoutes??{},provider) || journal.loginRoutes[provider]==='linked') &&
    (!socialProviders.includes(provider) || journal.readyProviders.includes(provider));
}

const upgradeFields=['target','connectionId','revision','expiresAtMs'];
export function sameComposerRoute(a,b) {
  if (a==='start' || a==='instagram') return a===b;
  return isInstagramUpgrade(a) && isInstagramUpgrade(b) &&
    Reflect.ownKeys(a).length===upgradeFields.length && Reflect.ownKeys(b).length===upgradeFields.length &&
    upgradeFields.every(key=>Object.hasOwn(a,key) && Object.hasOwn(b,key) && a[key]===b[key]);
}

function selectedChannels(ids) {
  if (!Array.isArray(ids) || ids.length<2 || ids.length>CHANNELS.length || Reflect.ownKeys(ids).length!==ids.length+1) return null;
  const selected=new Set();
  for (let index=0;index<ids.length;index++) {
    const item=Object.getOwnPropertyDescriptor(ids,index);
    if (!item?.enumerable || !CHANNELS.some(channel=>channel.id===item.value) || selected.has(item.value)) return null;
    selected.add(item.value);
  }
  return selected;
}

// A tab selects one variant, but the save must preserve the whole selection.
// The planner may return channels in a different order than the editor.
export function matchingComposerSelection(state,post,reference) {
  const {postId,channelId,provider,revision,selection}=reference??{};
  if (!Number.isSafeInteger(revision) || revision<0 || revision!==state?.revision ||
      typeof postId!=='string' || !/^[A-Za-z0-9_-]{1,100}$/.test(postId) || postId!==post?.id || channelId!==provider ||
      !accountProviders.has(provider) && provider!=='mastodon' || !Array.isArray(state.channels)) return false;
  const selected=selectedChannels(selection),saved=selectedChannels(post.channels);
  if (!selected?.has(provider) || selected.size!==saved?.size) return false;
  return [...selected].every(id=>saved.has(id) && activeComposerChannel(state,id));
}

// Only an explicit connect action can enter this branch. Compare its original
// route to the Queue snapshot, including the precise Facebook grant for an upgrade.
export function composerLoginSelection(state,journal,reference,route,getStoredMediaSize) {
  if (!composerHistoryReady(state,journal,reference)) return null;
  const {postId,channelId,provider}=reference;
  try {
    if (!accountProviders.has(provider) || !sameComposerRoute(route,journal.loginRoutes?.[provider])) return null;
    const post=state.posts.find(item=>item.id===postId);
    if (!composerPostAllowed(state,post,reference,true)) return null;
    return loginSelection(state,journal,post,channelId,null,getStoredMediaSize,{fromComposer:true});
  } catch { return null; }
}

export function composerReviewHref(state,journal,reference,getStoredMediaSize) {
  if (!composerReviewHistoryReady(state,journal,reference)) return null;
  const {postId,channelId,provider,revision}=reference;
  const post=state.posts.find(item=>item.id===postId);
  try {
    if (!composerPostAllowed(state,post,reference)) return null;
    const [choice]=postHandoff(post,state.channels,revision,{
      channelId,metaEnabled:true,blueskyEnabled:true,mastodonEnabled:true,youtubeEnabled:true,
      readyProviders:journal.readyProviders,getStoredMediaSize
    });
    if (choice?.id!==channelId || choice.provider!==provider) return null;
    return composerHandoffHref(post,choice,getStoredMediaSize);
  } catch { return null; }
}

function composerPostAllowed(state,post,reference,login=false) {
  if (reference.selection===undefined) {
    if (post.channels.length!==1) return false;
  } else if (!(login || reference.provider==='mastodon') || !matchingComposerSelection(state,post,reference)) return false;
  if (post.cover || Object.hasOwn(post,'media') ||
      post.attachments!=null && (!Array.isArray(post.attachments) || post.attachments.length)) return false;
  if (post.status==='draft') return post.scheduledAt==null && post.scheduledInstant==null && post.scheduleBinding==null;
  return post.status==='scheduled' && (!post.planningStatus || post.planningStatus.kind==='planned') &&
    typeof post.scheduledInstant==='string' && new Date(post.scheduledInstant).toISOString()===post.scheduledInstant &&
    scheduleLocalTime(post.scheduledInstant,post.timeZone)===post.scheduledAt &&
    (!post.calendarTime || post.calendarTime.instant===post.scheduledInstant);
}

function composerHandoffHref(post,choice,getStoredMediaSize) {
  if (!choice.text.isWellFormed() || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(choice.text) ||
      Array.from(choice.text).length>CHANNELS.find(channel=>channel.id===choice.provider).limit) return null;
  const href=nativePublicationHandoff(choice)?.href;
  if (!href) return null;
  for (const file of choice.files) {
    if (!file.name.trim() || !file.name.isWellFormed() || !file.alt.trim() || !file.alt.isWellFormed() ||
        /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(file.name)) return null;
    if (choice.metaHref || choice.blueskyHref) {
      const bytes=getStoredMediaSize?.(file.id);
      const limit=choice.metaHref?metaMediaLimit(file.type):BLUESKY_MAX_IMAGE_BYTES;
      if (!Number.isSafeInteger(bytes) || bytes<1 || bytes>limit) return null;
    }
  }
  return href;
}

function loginLabel({provider,route}) {
  if (provider==='instagram' && isInstagramUpgrade(route)) return 'Instagram hinzufügen';
  if (provider==='instagram') return route==='instagram'?'Mit Instagram verbinden':'Über Facebook verbinden';
  return 'Verbinden & prüfen';
}

// A calendar date on its own is never a scheduled publication. Only the
// provider's review can confirm a live grant and the scheduler's availability.
const timedProviders=new Set(['facebook','instagram','linkedin','threads','pinterest']);
function futurePlan(post) {
  if(post.status!=='scheduled'||!post.scheduledAt&&!post.scheduledInstant)return false;
  return (post.planningStatus??planningStatus(post)).kind==='planned';
}

export function queueDeliveryRenderer(state,{channel = 'all',hosted = false,youtubeEnabled = hosted,journal,getStoredMediaSize} = {}) {
  const records = latestDeliveries(journal);
  const renewable=hosted?(journal?.renewableProviders??[]).map(item=>item.provider):[];
  const options = {channelId:channel,metaEnabled:hosted,blueskyEnabled:hosted,mastodonEnabled:hosted && mastodonHistoryReady(state,journal),
    youtubeEnabled:hosted && youtubeEnabled && (!journal?.historyCoverage || canCheckDue('youtube',journal.historyCoverage,journal.youtube)),
    readyProviders:hosted ? [...(journal?.readyProviders??[]),...renewable] : [],getStoredMediaSize};
  return post => {
    if (post.planningStatus?.kind === 'review') return '';
    const title = post.title?.trim() || displayTitle(post);
    const planned = futurePlan(post);
    return postHandoff(post,state.channels,state.revision,options).map(choice => {
      const current = records.get(publicationVariantKey(post.id,choice.id))?.row;
      const earlier = current && earlierDelivery(current);
      // Closed attempts remain in the journal. Keep the variant available for a new explicit review.
      const closed = current && !earlier && allowsReview(current);
      const result = current && !allowsReview(current) ? states[current.state] : null;
      const issue = hosted && accountIssue(journal,choice.provider);
      const account = issue && reviewProvider(state,journal,post,choice.id,current);
      const native = issue ? null : nativePublicationHandoff(choice);
      const login = hosted && !issue && (choice.provider!=='youtube' || youtubeEnabled) &&
        loginSelection(state,journal,post,choice.id,current,getStoredMediaSize);
      const href = result ? publicationRecordHref(current) : login?.href ?? native?.href;
      const xQuick = !result && choice.xQuick;
      const renew = !issue && renewable.includes(choice.provider) && (result ? renewableReceipt(current,choice) : choice.socialHref);
      const upload = !issue && (choice.youtubeHref || choice.provider==='tiktok' && choice.socialHref);
      const timed = hosted && timedProviders.has(choice.provider) && !!(native || login);
      const manualTime = planned && !result && !timed && !account ? 'Kein Terminversand' : '';
      const prepare = xQuick ? 'Text in X öffnen' : upload ? 'Upload prüfen' :
        native ? planned && timed ? 'Terminversand prüfen' : 'Versand prüfen' : 'Übergabe';
      const label = account ? issueLabels[issue] : login ? loginLabel(login) : renew ? [result?.label,'Erneuern & prüfen'].filter(Boolean).join(' · ') :
        current?.source === 'manual' ? 'Manuell bestätigt' : result?.label ?? prepare;
      const reason = closed ? states[current.state].label : null;
      const destination = current && !(earlier && ['youtube','mastodon'].includes(current.source)) && publicationDestination(current);
      const previous = earlier ? (current.state==='uploaded' ? 'Frühere Fassung hochgeladen' : 'Frühere Fassung veröffentlicht') :
        current?.sourceMatches===false && (closed || ['youtube','mastodon'].includes(current.source)) && 'Frühere Fassung';
      const accessibleLabel = [title,choice.name,label,account && issue!=='setup' && 'Konto prüfen',manualTime,destination,previous || reason].filter(Boolean).join(' · ');
      const style = result ? ` queue-delivery-${current.state}` : '';
      const attributes = `class="queue-delivery-action${style}" data-queue-delivery-channel="${esc(choice.id)}" aria-label="${esc(accessibleLabel)}"`;
      const note = [previous ? 'Frühere Fassung' : reason,label,destination].filter(Boolean).join(' · ');
      const icon = account ? 'settings' : renew ? 'refresh' : result?.icon ?? (login || xQuick ? 'link' : native ? 'send' : 'chevron-right');
      const timing = manualTime ? '<small class="queue-manual-time">'+manualTime+'</small>' : '';
      const content = `${actionIcon(channelIconName(choice.provider))}<span><strong>${esc(choice.name)}</strong><small>${esc(note)}</small>${timing}</span>${actionIcon(icon)}`;
      if(!href && !xQuick && !account)return `<button type="button" ${attributes} data-queue-handoff="${esc(post.id)}">${content}</button>`;
      const action = account ? 'data-queue-account' : login ? 'data-queue-connect' : renew ? 'data-queue-renew' : xQuick ? 'data-queue-x' : null;
      const link = action
        ? `<button type="button" ${attributes} ${action}="${esc(post.id)}" data-revision="${state.revision}">${content}</button>`
        : `<a ${attributes} href="${esc(href)}"${!result && choice.youtubeHref ? ' data-youtube-planner' : ''}>${content}</a>`;
      if(result)return link;
      const manualLabel = `${title} · ${choice.name} · Manuelle Übergabe`;
      return `<span class="queue-delivery-pair">${link}<button type="button" class="queue-delivery-manual" data-queue-handoff="${esc(post.id)}" data-queue-delivery-channel="${esc(choice.id)}" data-queue-manual aria-label="${esc(manualLabel)}" title="Manuelle Übergabe">${actionIcon('copy')}</button></span>`;
    }).join('');
  };
}
