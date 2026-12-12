import {postHandoff} from './editorial-handoff.js';
import {latestDeliveries} from './queue-delivery.js';
import {canCheckDue,publicationVariantKey} from './publication-journal.js';
import {inspectScheduleBinding,scheduleLocalTime} from './workflows/posting-schedules.mjs';

const social=['linkedin','threads'];
const meta=['facebook','instagram'];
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

function connected(journal,provider) {
  if (journal.accountIssues?.[provider] || journal.renewableProviders?.some(item=>item.provider===provider) ||
      canCheckDue(provider,journal.historyCoverage)!==true) return false;
  if (meta.includes(provider)) {
    const {schedule}=journal;
    return journal.loginRoutes?.[provider]==='linked' && Array.isArray(journal.meta) &&
      schedule?.enabled===true && schedule.runnerReady===true && !schedule.hasMore && Array.isArray(schedule.jobs);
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

// This is only a shortlist. Each server preview still verifies the saved
// variant, grant, scheduler and exact appointment before it can be approved.
export function batchCandidates(state,journal,postId,{now=Date.now(),channel='all'}={}) {
  if (channel!=='all' || !validId(postId) || !Number.isSafeInteger(state?.revision) || state.revision<0 ||
      journal?.phase!=='ready' || journal.plannerState!==state ||
      journal.historyCoverage?.manual!==true || !Array.isArray(journal.manual)) return [];
  try {
    const matches=state.posts.filter(item=>item.id===postId);
    const [post]=matches;
    if (matches.length!==1 || post.cover || Object.hasOwn(post,'media') || post.publishedAt || post.publishedUrl ||
        !Array.isArray(post.channels) || post.channels.length<2 || !post.channels.every(validId) ||
        new Set(post.channels).size!==post.channels.length || !eligibleTime(post,state,now)) return [];
    if (new Set(state.channels.map(item=>item.id)).size!==state.channels.length) return [];
    const choices=postHandoff(post,state.channels,state.revision,{metaEnabled:true,readyProviders:social});
    const latest=latestDeliveries(journal);
    const candidates=[];
    for (const {id:channelId,provider,text,files,metaHref,socialHref} of choices) {
      // Never pick an account by order if multiple channels map to one provider.
      if (!(metaHref || socialHref) || choices.filter(item=>item.provider===provider).length!==1 ||
          !connected(journal,provider) || !clearHistory(journal,latest,postId,channelId,provider)) continue;
      const media=files[0]??null;
      if (media && (!media.name.trim() || !media.name.isWellFormed() || /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(media.name))) continue;
      candidates.push({provider,postId,channelId,revision:state.revision,text,media,
        scheduledAt:post.scheduledInstant,timezone:post.timeZone});
    }
    return candidates.length>=2?candidates:[];
  } catch {
    // Invalid local times, bindings and ambiguous saved media require review.
    return [];
  }
}
