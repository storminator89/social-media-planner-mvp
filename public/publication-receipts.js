import {socialPublishPaths, validSocialURL} from './social-text.js';
import {redditName} from './data-client/reddit-rules.mjs';
import {isTimeZone} from './model.js';
import {mastodonVisibility, readMastodonReceipt} from './mastodon-receipt.js';

const metaStates = ['processing', 'published', 'rejected', 'unconfirmed'];
const scheduleStates = ['scheduled', ...metaStates, 'cancelled', 'expired', 'blocked'];
const idPattern = /^[A-Za-z0-9_-]{1,100}$/;
const receiptPattern = /^[a-f0-9]{64}$/;
const datePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const isId = value => typeof value === 'string' && idPattern.test(value);
const isInstant = value =>
  typeof value === 'string' &&
  datePattern.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString() === value;
const isRemoteId = (provider, value, warning) =>
  typeof value === 'string' &&
  (provider === 'facebook' && warning !== 'FACEBOOK_REEL' ? /^\d{1,40}_\d{1,40}$/ : /^\d{1,40}$/).test(value);
const isCode = value => value == null || (typeof value === 'string' && /^[A-Z][A-Z_0-9]{0,79}$/.test(value));
const opaqueReceiptId = /^[A-Za-z0-9_-]{43}$/;
const youtubePrivacy = Object.freeze({private: 'Privat', unlisted: 'Nicht gelistet', public: 'Öffentlich'});
const blueskyURL = /^https:\/\/bsky\.app\/profile\/did:plc:[2-7a-z]{24}\/post\/[234567a-z]{13}$/;
export const socialProviders = Object.freeze(Object.keys(socialPublishPaths));
export const renewalProviders = Object.freeze(['pinterest', 'reddit', 'tiktok']);
const isBoardName = value =>
  typeof value === 'string' &&
  value.trim() &&
  value === value.trim() &&
  Array.from(value).length <= 200 &&
  !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(value);
const socialStates = ['scheduled', 'published', 'rejected', 'blocked', 'unconfirmed', 'cancelled', 'expired'];
const tiktokStates = ['processing', 'inbox', 'published', 'rejected', 'unconfirmed', 'cancelled'];
const isSocialOriginal = row => row.state === 'published' && validSocialURL(row.provider, row.remoteUrl);
function validRedditReceipt({community, state, scheduledAt, timezone, remoteUrl}) {
  return (
    !!community &&
    redditName(community) === community &&
    scheduledAt === null &&
    timezone === null &&
    ['published', 'rejected', 'unconfirmed'].includes(state) &&
    (state === 'published' ? validSocialURL('reddit', remoteUrl) : remoteUrl === null)
  );
}
function validTikTokReceipt({state, scheduledAt, timezone, remoteUrl, targetLabel}) {
  return (
    tiktokStates.includes(state) &&
    scheduledAt === null &&
    timezone === null &&
    remoteUrl === null &&
    targetLabel === targetLabel.trim() &&
    Array.from(targetLabel).length <= 120 &&
    targetLabel.isWellFormed()
  );
}
export function publicationDestination(row) {
  if (row.provider === 'mastodon' && Object.hasOwn(mastodonVisibility, row.visibility)) {
    return '@' + row.account + ' · ' + mastodonVisibility[row.visibility];
  }
  if (row.provider === 'youtube' && Object.hasOwn(youtubePrivacy, row.privacyStatus))
    return 'Gewählt · ' + youtubePrivacy[row.privacyStatus];
  if (row.provider === 'tiktok') return row.targetLabel;
  if (row.provider === 'reddit' && row.community) return 'r/' + row.community;
  if (row.provider === 'pinterest') return row.boardName;
  return null;
}
export function readMetaHistory(input) {
  if (!Array.isArray(input?.receipts) || input.receipts.length > 200 || typeof input.hasMore !== 'boolean')
    throw Error('Ungültiger Meta-Verlauf.');
  const ids = new Set();
  const receipts = input.receipts.map(row => {
    if (
      !row ||
      typeof row.id !== 'string' ||
      !receiptPattern.test(row.id) ||
      ids.has(row.id) ||
      !['facebook', 'instagram'].includes(row.provider) ||
      !metaStates.includes(row.state) ||
      (row.recordedAt !== null && !isInstant(row.recordedAt)) ||
      typeof row.targetLabel !== 'string' ||
      !row.targetLabel.trim() ||
      row.targetLabel.length > 255
    )
      throw Error('Ungültiger Meta-Beleg.');
    const {id, provider, state, postId, variantId, channelId, recordedAt, remoteId, targetLabel, sourceMatches} =
      row;
    if (
      postId === null
        ? variantId !== null || channelId !== null || sourceMatches !== null
        : !isId(postId) || !isId(variantId) || !isId(channelId) || typeof sourceMatches !== 'boolean'
    )
      throw Error('Ungültiger Bezug zum Planer.');
    if (state === 'published' ? !isRemoteId(provider, remoteId, row.warning) : remoteId !== null)
      throw Error('Ungültige Meta-Beitrags-ID.');
    ids.add(id);
    return {
      id,
      provider,
      state,
      postId,
      variantId,
      channelId,
      recordedAt,
      remoteId,
      targetLabel,
      sourceMatches,
      ...(row.warning === 'FACEBOOK_REEL' && provider === 'facebook' ? {warning: row.warning} : {})
    };
  });
  return {receipts, hasMore: input.hasMore};
}

export function readBlueskyHistory(input) {
  if (!Array.isArray(input?.receipts) || input.receipts.length > 200 || typeof input.hasMore !== 'boolean') {
    throw Error('Ungültiger Bluesky-Verlauf.');
  }
  const ids = new Set();
  const receipts = input.receipts.map(row => {
    const {id, provider, state, postId, channelId, targetLabel, recordedAt, remoteUrl, sourceMatches} = row ?? {};
    if (
      typeof id !== 'string' ||
      !opaqueReceiptId.test(id) ||
      ids.has(id) ||
      provider !== 'bluesky' ||
      !['published', 'unconfirmed'].includes(state) ||
      !isInstant(recordedAt) ||
      typeof targetLabel !== 'string' ||
      !targetLabel.startsWith('@') ||
      targetLabel.length > 254 ||
      (postId === null
        ? channelId !== null || sourceMatches !== null
        : !isId(postId) || !isId(channelId) || typeof sourceMatches !== 'boolean') ||
      (state === 'published' ? typeof remoteUrl !== 'string' || !blueskyURL.test(remoteUrl) : remoteUrl !== null)
    ) {
      throw Error('Ungültiger Bluesky-Beleg.');
    }
    ids.add(id);
    return {id, provider, state, postId, channelId, targetLabel, recordedAt, remoteUrl, sourceMatches};
  });
  return {receipts, hasMore: input.hasMore};
}

function exactRecord(value, fields) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Reflect.ownKeys(value).length === fields.length &&
    fields.every(field => {
      const property = Object.getOwnPropertyDescriptor(value, field);
      return property?.enumerable && Object.hasOwn(property, 'value');
    })
  );
}

export function readMastodonHistory(input) {
  if (
    !exactRecord(input, ['receipts', 'hasMore']) ||
    typeof input.hasMore !== 'boolean' ||
    !Array.isArray(input.receipts) ||
    input.receipts.length > 100 ||
    Reflect.ownKeys(input.receipts).length !== input.receipts.length + 1
  ) {
    throw Error('Ungültiger Mastodon-Verlauf.');
  }
  const ids = new Set();
  const receipts = Array.from({length: input.receipts.length}, (_, index) => {
    const row = readMastodonReceipt(Object.getOwnPropertyDescriptor(input.receipts, index)?.value);
    if (ids.has(row.id)) throw Error('Doppelter Mastodon-Beleg.');
    ids.add(row.id);
    return row;
  });
  return {receipts, hasMore: input.hasMore};
}

export function readYouTubeHistory(input) {
  if (
    !exactRecord(input, ['schemaVersion', 'receipts', 'hasMore']) ||
    input.schemaVersion !== 1 ||
    typeof input.hasMore !== 'boolean' ||
    !Array.isArray(input.receipts) ||
    input.receipts.length > 100 ||
    Reflect.ownKeys(input.receipts).length !== input.receipts.length + 1
  )
    throw Error('Ungültiger YouTube-Verlauf.');
  const fields = [
    'id',
    'provider',
    'postId',
    'channelId',
    'state',
    'privacyStatus',
    'sourceMatches',
    'recordedAt'
  ];
  const ids = new Set();
  const receipts = Array.from({length: input.receipts.length}, (_, index) => {
    const row = Object.getOwnPropertyDescriptor(input.receipts, index)?.value;
    if (
      !exactRecord(row, fields) ||
      typeof row.id !== 'string' ||
      !opaqueReceiptId.test(row.id) ||
      ids.has(row.id) ||
      row.provider !== 'youtube' ||
      !isId(row.postId) ||
      !isId(row.channelId) ||
      !['uploaded', 'unconfirmed', 'processing', 'blocked'].includes(row.state) ||
      typeof row.privacyStatus !== 'string' ||
      !Object.hasOwn(youtubePrivacy, row.privacyStatus) ||
      typeof row.sourceMatches !== 'boolean' ||
      !isInstant(row.recordedAt)
    )
      throw Error('Ungültiger YouTube-Beleg.');
    ids.add(row.id);
    return {...row};
  });
  return {receipts, hasMore: input.hasMore};
}

export function readSocialHistory(input) {
  const {readyProviders, renewableProviders = [], receipts, hasMore} = input ?? {};
  if (
    !Array.isArray(readyProviders) ||
    readyProviders.length > socialProviders.length ||
    readyProviders.some(provider => !socialProviders.includes(provider)) ||
    new Set(readyProviders).size !== readyProviders.length ||
    !Array.isArray(receipts) ||
    receipts.length > 200 ||
    typeof hasMore !== 'boolean'
  )
    throw Error('Ungültiger Versandverlauf.');
  const known = new Set(readyProviders);
  if (!Array.isArray(renewableProviders) || renewableProviders.length > renewalProviders.length)
    throw Error('Ungültiger Kontostatus.');
  const renewals = renewableProviders.map(item => {
    const {provider, connectionId, revision} = item ?? {};
    if (
      !renewalProviders.includes(provider) ||
      known.has(provider) ||
      typeof connectionId !== 'string' ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(connectionId) ||
      !Number.isSafeInteger(revision) ||
      revision < 1
    )
      throw Error('Ungültiger Kontostatus.');
    known.add(provider);
    return {provider, connectionId, revision};
  });
  const ids = new Set();
  const history = receipts.map(row => {
    const {
      id,
      provider,
      state,
      postId,
      channelId,
      sourceMatches,
      recordedAt,
      targetLabel,
      remoteUrl,
      scheduledAt,
      timezone,
      boardName
    } = row ?? {};
    if (
      typeof id !== 'string' ||
      !opaqueReceiptId.test(id) ||
      ids.has(id) ||
      !socialProviders.includes(provider) ||
      !isInstant(recordedAt) ||
      typeof targetLabel !== 'string' ||
      !targetLabel.trim() ||
      targetLabel.length > 255 ||
      /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(targetLabel) ||
      (provider === 'tiktok' ? !validTikTokReceipt(row) : !socialStates.includes(state)) ||
      (provider === 'pinterest' && !isBoardName(boardName)) ||
      (provider === 'reddit' ? !validRedditReceipt(row) : remoteUrl !== null && !isSocialOriginal(row)) ||
      (postId === null
        ? channelId !== null || sourceMatches !== null
        : !isId(postId) || !isId(channelId) || typeof sourceMatches !== 'boolean') ||
      (scheduledAt === null
        ? timezone !== null || (provider !== 'tiktok' && ['scheduled', 'cancelled', 'expired'].includes(state))
        : !isInstant(scheduledAt) || !isTimeZone(timezone) || postId === null)
    )
      throw Error('Ungültiger Versandbeleg.');
    ids.add(id);
    return {
      id,
      provider,
      state,
      postId,
      channelId,
      sourceMatches,
      recordedAt,
      targetLabel,
      remoteUrl,
      scheduledAt,
      timezone,
      ...(provider === 'pinterest' ? {boardName} : {}),
      ...(provider === 'reddit' ? {community: row.community} : {})
    };
  });
  return {
    readyProviders: [...readyProviders],
    receipts: history,
    hasMore,
    ...(renewals.length ? {renewableProviders: renewals} : {})
  };
}

export function readMetaSchedule(input) {
  if (
    !Array.isArray(input?.jobs) ||
    input.jobs.length > 200 ||
    ['enabled', 'runnerReady', 'hasMore'].some(key => typeof input[key] !== 'boolean')
  )
    throw Error('Ungültige Meta-Versandtermine.');
  const ids = new Set();
  const jobs = input.jobs.map(row => {
    const {
      id,
      provider,
      state,
      scheduled,
      scheduledAt,
      timezone,
      reason,
      remoteId,
      warning,
      postId,
      channelId,
      targetLabel,
      recordedAt,
      variantId
    } = row ?? {};
    if (
      typeof id !== 'string' ||
      !receiptPattern.test(id) ||
      ids.has(id) ||
      !['facebook', 'instagram'].includes(provider) ||
      !scheduleStates.includes(state) ||
      scheduled !== true ||
      !isInstant(scheduledAt) ||
      !isTimeZone(timezone) ||
      !isId(postId) ||
      !isId(channelId) ||
      (variantId != null && !isId(variantId)) ||
      (recordedAt !== null && !isInstant(recordedAt)) ||
      typeof targetLabel !== 'string' ||
      !targetLabel.trim() ||
      targetLabel.length > 255 ||
      !isCode(reason) ||
      !isCode(warning) ||
      (state === 'published' ? !isRemoteId(provider, remoteId, warning) : remoteId != null)
    )
      throw Error('Ungültiger Meta-Versandtermin.');
    ids.add(id);
    return {
      id,
      provider,
      state,
      scheduled,
      scheduledAt,
      timezone,
      reason,
      remoteId,
      warning,
      postId,
      channelId,
      targetLabel,
      recordedAt,
      variantId
    };
  });
  return {
    ...([1, 5, 10, 15, 30, 60].includes(input.cloudMinutes) ? {cloudMinutes: input.cloudMinutes} : {}),
    ...(input.siteWakeups === true ? {siteWakeups: true} : {}),
    ...(input.nativeFacebook === true ? {nativeFacebook: true} : {}),
    enabled: input.enabled,
    runnerReady: input.runnerReady,
    hasMore: input.hasMore,
    jobs
  };
}

export {isInstant, isSocialOriginal, receiptPattern, opaqueReceiptId, blueskyURL};
