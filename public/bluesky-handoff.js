import {blueskyCaptionOptionalMedia} from './data-client/planner-targets.mjs';
import {isSavedImage} from './saved-images.js';

const idPattern = /^[A-Za-z0-9_-]{1,100}$/;

export function canSendBluesky(post,text,items) {
  return !post.cover && (items.length ? items.every(isSavedImage) && blueskyCaptionOptionalMedia(items) : !!text.trim());
}

export function blueskyHandoffReference(postId,channelId,revision) {
  if (typeof postId !== 'string' || typeof channelId !== 'string' || !idPattern.test(postId) || !idPattern.test(channelId) ||
      !Number.isSafeInteger(revision) || revision < 0) return null;
  return '/bluesky-publish.html#' + new URLSearchParams({planner:postId,channel:channelId,revision:String(revision)});
}

export function readBlueskyHandoff(hash) {
  const query = new URLSearchParams(hash.slice(1));
  const postId = query.get('planner');
  const channelId = query.get('channel');
  const rawRevision = query.get('revision');
  const revision = Number(rawRevision);
  if ([...query.keys()].sort().join(',') !== 'channel,planner,revision' || !/^\d+$/.test(rawRevision ?? '') ||
      !blueskyHandoffReference(postId,channelId,revision)) return null;
  return {postId,channelId,revision};
}
