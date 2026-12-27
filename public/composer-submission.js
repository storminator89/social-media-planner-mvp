import {proposalLabel} from './workflows/ai-week.mjs';
import {calendarTime} from './calendar-model.js';
import {editedPostLabels} from './post-labels.js';
import {commitIdeaDraft} from './workflows/ideas.mjs';
import {selectedVariantTexts} from './variants.js';
import {CHANNELS} from './model.js';

// Read form fields once in the controller. Never derive a second channel
// selection while assembling media, timing and per-channel copy.
export function prepareComposerPost(
  {
    id,
    previous,
    status,
    initialEditor,
    labels,
    rawTags,
    channels,
    clock,
    date,
    time,
    zone,
    text,
    variants,
    items,
    channelMedia,
    cover
  },
  {now, createId}
) {
  let baseline;
  try {
    baseline = JSON.parse(initialEditor)?.tags;
  } catch {
    /* A fresh composer has no snapshot. */
  }
  let tags;
  try {
    tags = editedPostLabels(labels?.tags ?? previous?.tags, rawTags, labels?.baseline ?? baseline);
  } catch (error) {
    return {error: error.message, field: 'tags'};
  }
  const local = date + 'T' + time;
  let timing;
  try {
    timing = clock.forSave({status, local, zone, channels});
  } catch (error) {
    return {error: error.message, field: 'time'};
  }
  if (status === 'scheduled' && previous?.status === 'draft') tags = tags.filter(tag => !proposalLabel(tag));
  const post = {
    ...timing,
    id: id || createId(),
    title: labels?.title ?? previous?.title ?? '',
    tags,
    text,
    variantTexts: selectedVariantTexts(variants, channels),
    channels,
    status,
    scheduledAt: status === 'scheduled' && date && time ? local : null,
    timeZone: zone,
    mediaItems: channelMedia ? structuredClone(channelMedia[channels[0]] || []) : items,
    ...(channelMedia ? {channelMediaItems: structuredClone(channelMedia)} : {}),
    cover,
    createdAt: previous?.createdAt || now,
    updatedAt: now
  };
  return {post};
}

export function planWithSubmission(state, post, ideaFingerprint) {
  const posts = ideaFingerprint
    ? commitIdeaDraft(state.posts, post, {
        sourceFingerprint: ideaFingerprint,
        now: post.updatedAt,
        allowedChannels: CHANNELS.map(c => c.id)
      })
    : [...state.posts.filter(item => item.id !== post.id), post];
  return {...state, posts};
}

// A brand assignment follows the planner write. Its failure must not make
// the controller retry that write or continue to publication.
export async function persistSubmission({state, post, ideaFingerprint, brand, requireReceipt}, persist) {
  const saved = await persist(planWithSubmission(state, post, ideaFingerprint), {requireReceipt});
  if (!saved) return 'failed';
  if (brand?.id && !brand.postId) {
    try {
      await brand.bind([post.id]);
    } catch {
      return 'brand-pending';
    }
  }
  return 'saved';
}

export {savedPostMatches} from './post-receipt.js';

export function afterSubmission(post, previous, view, zone) {
  const scheduled = post.status === 'scheduled';
  const fromAccount = view === 'connections' && !previous && post.channels.length > 0;
  const reset = fromAccount || previous?.status === 'idea' || (!scheduled && !post.channels.length);
  const day = scheduled ? calendarTime(post, zone).local.slice(0, 10) : null;
  const destination = scheduled ? (['drafts', 'ideas'].includes(view) ? 'calendar' : view) : 'drafts';
  const message =
    previous?.status === 'idea'
      ? scheduled
        ? 'Deine Idee ist jetzt im Kalender eingeplant.'
        : 'Deine Idee ist jetzt ein Entwurf.'
      : scheduled
        ? 'Beitrag eingeplant. Es wird nichts automatisch veröffentlicht.'
        : 'Beitrag als Entwurf gespeichert.';
  return {
    view: fromAccount ? 'queue' : destination,
    resetChannel: reset ? (fromAccount && post.channels.length === 1 ? post.channels[0] : 'all') : null,
    queueStatus: fromAccount ? (scheduled ? 'planned' : 'draft') : null,
    day,
    message
  };
}
