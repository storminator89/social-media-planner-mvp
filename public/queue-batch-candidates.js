import {metaMediaLimit} from './data-client/planner-targets.mjs';
import {postHandoff} from './editorial-handoff.js';
import {validPinField} from './pinterest-publish.js';
import {composerLoginSelection,composerReviewHistoryReady,latestDeliveries,matchingComposerSelection} from './queue-delivery.js';
import {canCheckDue,publicationVariantKey} from './publication-records.js';
import {inspectScheduleBinding,scheduleLocalTime} from './workflows/posting-schedules.mjs';

const social=['linkedin','threads','pinterest'];
const meta=['facebook','instagram'];
const joint=new Set([...social,...meta]);
const validId=value=>typeof value==='string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);

function eligibleTime(post,state,now) {
  const instant=post.scheduledInstant;
  if (post.status!=='scheduled' || post.planningStatus && post.planningStatus.kind!=='planned' ||
      typeof instant!=='string' || post.calendarTime && post.calendarTime.instant!==instant ||
      !Number.isSafeInteger(now) || now<0) return false;
  const due=Date.parse(instant);
  if (!Number.isFinite(due) || new Date(due).toISOString()!==instant ||
      due<now+60000 || due>now+30*86400000 || scheduleLocalTime(instant,post.timeZone)!==post.scheduledAt) return false;
  return post.scheduleBinding==null || post.scheduleBinding.sourceRevision<=state.revision &&
    inspectScheduleBinding(post,state.channels).state==='current';
}

function draftEligible(post) {
  // Time zone preferences also exist on drafts. No saved appointment or
  // leftover calendar slot may ever enter the immediate publishing flow.
  return post.status==='draft' && (!post.planningStatus || post.planningStatus.kind==='draft') &&
    post.scheduledAt==null && post.scheduledInstant==null && post.scheduleBinding==null &&
    post.calendarTime==null && post.slot==null &&
    (post.attachments==null || Array.isArray(post.attachments) && !post.attachments.length);
}

function supportsMetaSchedule(schedule,provider) {
  return provider==='facebook' && schedule?.nativeFacebook===true ||
    schedule?.enabled===true && schedule.runnerReady===true;
}

function connected(journal,provider,immediate=false) {
  if (journal.accountIssues?.[provider] || journal.renewableProviders?.some(item=>item.provider===provider) ||
      canCheckDue(provider,journal.historyCoverage)!==true) return false;
  if (meta.includes(provider)) {
    const {schedule}=journal;
    return journal.loginRoutes?.[provider]==='linked' && Array.isArray(journal.meta) &&
      (immediate || supportsMetaSchedule(schedule,provider)) &&
      schedule?.hasMore===false && Array.isArray(schedule.jobs);
  }
  return social.includes(provider) && Array.isArray(journal.social) && Array.isArray(journal.readyProviders) &&
    journal.readyProviders.includes(provider) && (!journal.loginRoutes?.[provider] || journal.loginRoutes[provider]==='linked');
}

function closed(row) {
  return ['cancelled','expired'].includes(row.state) && !row.remoteId && !row.remoteUrl;
}

// A cancelled job can outrank a confirmed earlier version in the single-send
// UI. Keep any such history on the individual review path.
function clearHistory(journal,latest,postId,channelId,provider) {
  const current=latest.get(publicationVariantKey(postId,channelId))?.row;
  if (!current) return true;
  if (current.provider!==provider || !closed(current)) return false;
  const previous=meta.includes(provider)?[...journal.meta,...journal.schedule.jobs]:journal.social;
  return !previous.some(row=>row.postId===postId && row.channelId===channelId && !closed(row));
}

// Index the current snapshot once per Queue render, not once per visible post.
// The click handler and the final check always create a fresh reader.
function createReader(state,journal,{now=Date.now(),channel='all',getStoredMediaSize},mode) {
  const unavailable=()=>[];
  if (journal?.weekPosts && mode!=='week') return unavailable;
  if (channel!=='all' || !Number.isSafeInteger(state?.revision) || state.revision<0 ||
      journal?.phase!=='ready' || journal.plannerState!==state ||
      journal.historyCoverage?.manual!==true || !Array.isArray(journal.manual)) return unavailable;
  try {
    if (mode!=='schedule' && journal.batchLoaded===false) return unavailable;
    if (new Set(state.channels.map(item=>item.id)).size!==state.channels.length) return unavailable;
    const posts=new Map();
    for (const post of state.posts) posts.set(post.id,posts.has(post.id)?null:post);
    const latest=latestDeliveries(journal);
    return postId=>journal.weekPosts&&!journal.weekPosts.includes(postId)?[]:
      readCandidates(state,journal,posts.get(postId),latest,now,getStoredMediaSize,mode);
  } catch {
    return unavailable;
  }
}

export function createBatchCandidateReader(state,journal,options={}) {
  return createReader(state,journal,options,'schedule');
}

// A week may include single-channel posts and the remaining unsent variants
// of a partially approved appointment. Keep the Queue's joint minimum intact.
export function createWeekCandidateReader(state,journal,options={}) {
  return createReader(state,journal,options,'week');
}

export function batchCandidates(state,journal,postId,options) {
  return createBatchCandidateReader(state,journal,options)(postId);
}

export function createBatchConnectionsReader(state,journal,options={}) {
  return createReader(state,journal,options,'connections');
}

export function batchConnections(state,journal,postId,options) {
  return createBatchConnectionsReader(state,journal,options)(postId);
}

export function createImmediateReader(state,journal,options={}) {
  return createReader(state,journal,options,'immediate');
}

export function immediateCandidates(state,journal,postId,options) {
  return createImmediateReader(state,journal,options)(postId);
}

function jointSelection(state,journal,post) {
  const {channels:selection,id:postId}=post;
  if (selection.length>joint.size || !selection.every(id=>joint.has(id)) ||
      post.attachments!=null && (!Array.isArray(post.attachments) || post.attachments.length)) return false;
  const [provider]=selection;
  if (!matchingComposerSelection(state,post,{postId,provider,channelId:provider,revision:state.revision,selection})) return false;
  // History coverage is checked per selected service. Errors on unrelated
  // networks need not prevent an otherwise complete review.
  const {schedule,readyProviders,loginRoutes}=journal;
  if (selection.some(id=>social.includes(id)) &&
      (!Array.isArray(readyProviders) || new Set(readyProviders).size!==readyProviders.length)) return false;
  const targets=selection.filter(id=>meta.includes(id));
  if (!targets.length) return true;
  if (!targets.every(id=>supportsMetaSchedule(schedule,id)) || schedule.hasMore!==false ||
      !targets.every(id=>Object.hasOwn(loginRoutes??{},id))) return false;
  if (targets.length===2) {
    // A shared login requires an unlinked Page. An upgrade requires a linked one.
    if (loginRoutes.instagram==='start') return loginRoutes.facebook==='start';
    if (typeof loginRoutes.instagram==='object') return loginRoutes.facebook==='linked';
  }
  return true;
}

function connectionRoute(state,journal,post,ref,now,size) {
  const {provider}=ref;
  if (connected(journal,provider)) return composerReviewHistoryReady(state,journal,ref)?'linked':null;
  const route=journal.loginRoutes?.[provider];
  if (!route || typeof route==='object' && route.expiresAtMs<=now) return null;
  const selected=composerLoginSelection(state,journal,{...ref,selection:post.channels},route,size);
  return selected?.provider===provider?selected.route:null;
}

// Each server preview still verifies the saved variant, grant and appointment.
function readCandidates(state,journal,post,latest,now,getStoredMediaSize,mode) {
  const immediate=mode==='immediate',connections=mode==='connections';
  const week=mode==='week',minimum=week?1:2;
  try {
    const postId=post?.id;
    if (!validId(postId) || post.cover || Object.hasOwn(post,'media') || post.publishedAt || post.publishedUrl ||
        !Array.isArray(post.channels) || post.channels.length<minimum || !post.channels.every(validId) ||
        new Set(post.channels).size!==post.channels.length ||
        (immediate ? !draftEligible(post) : !eligibleTime(post,state,now))) return [];
    if (connections && !jointSelection(state,journal,post)) return [];
    // Keep the exact size checked by postHandoff for the Pin review.
    const sizes=new Map();
    const size=id=>{
      if (!sizes.has(id)) sizes.set(id,getStoredMediaSize?.(id));
      return sizes.get(id);
    };
    const choices=postHandoff(post,state.channels,state.revision,{metaEnabled:true,readyProviders:social,getStoredMediaSize:size});
    const candidates=[];
    for (const {id:channelId,provider,text,files,metaHref,socialHref} of choices) {
      // Never pick an account by order if multiple channels map to one provider.
      if (!(metaHref || socialHref) || choices.filter(item=>item.provider===provider).length!==1 ||
          (!connections && !connected(journal,provider,immediate)) || !clearHistory(journal,latest,postId,channelId,provider)) continue;
      if (immediate && (!joint.has(provider) || !composerReviewHistoryReady(state,journal,
          {postId,provider,channelId,revision:state.revision}))) continue;
      const media=files[0]??null;
      // Only the weekly flow has an explicit LinkedIn Page picker and a
      // dedicated, schedule-only Facebook Reel preview.
      if(!week && media?.type==='video/mp4' && ['facebook','linkedin'].includes(provider)) continue;
      if(week && media && (!Number.isSafeInteger(size(media.id)) || size(media.id)<1)) continue;
      if (media && (!media.name.trim() || !media.name.isWellFormed() || !media.alt.isWellFormed() ||
          /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(media.name))) continue;
      if (metaHref && media && (getStoredMediaSize || connections || immediate)) {
        const bytes=size(media.id);
        if (!Number.isSafeInteger(bytes) || bytes<1 || bytes>metaMediaLimit(media.type)) continue;
      }
      // The manual handoff suggests a shortened title. Only the original
      // saved title (including an empty string) belongs in a joint approval.
      const pin=provider==='pinterest';
      if (pin && (!media || !validPinField(post.title,100) || !validPinField(text,800) || !validPinField(media.alt,500))) continue;
      if (connections) {
        const ref={provider,channelId,postId,revision:state.revision};
        const route=connectionRoute(state,journal,post,ref,now,size);
        if (!route) return [];
        candidates.push({...ref,scheduledAt:post.scheduledInstant,timezone:post.timeZone,route});
        continue;
      }
      candidates.push({provider,postId,channelId,revision:state.revision,text,media,
        ...(pin?{title:post.title,imageSize:size(media.id)}:{}),
        ...(immediate?{mode:'immediate',scheduledAt:null,timezone:null}:{scheduledAt:post.scheduledInstant,timezone:post.timeZone})});
    }
    if (connections && candidates.length!==post.channels.length) return [];
    return candidates.length>=minimum?candidates:[];
  } catch {
    // Invalid local times, bindings and ambiguous saved media require review.
    return [];
  }
}
