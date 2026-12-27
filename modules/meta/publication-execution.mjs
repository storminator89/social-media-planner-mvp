import {cloudMinutes} from '../automation/cloud-config.mjs';
import {getMetaConnection} from './oauth-store.mjs';
import {createInstagramPublisher, InstagramPublishError} from './instagram-publish.mjs';
import {publishFacebookPagePost, FacebookPublishError} from './facebook-publish.mjs';
import {
  facebookReelMode,
  nativeFacebookMode,
  finishScheduleJob,
  reserveSchedulePoll,
  scheduleClaimGuard
} from './schedule-store.mjs';
import {META_MEDIA_PREFIX, loadAsset, assetBytes, metaAutomationMediaOrigin} from './publication-media.mjs';
import {randomKey, hash, schedulingEnabled, targetInfo} from './publication-contract.mjs';
import {reviewRow, knownScheduleConflict, transition} from './publication-records.mjs';
import {reconcileFacebook} from './facebook-posts.mjs';

const mediaWindow = 30 * 60 * 1000;
const instagramProcessingWindow = 5 * 60 * 1000;
const reelProcessingWindow = 25 * 60 * 1000;

export async function executePublication(env, row, connection, {action, transport, clock, job = null}) {
  const owner = row.owner_id;
  if (row.provider === 'facebook') {
    if (action === 'advance') return {claimFailed: true};
    const native = !!job && nativeFacebookMode(row);
    const asset = row.media_id ? await loadAsset(env, owner, row.media_id, row.provider, row.media_name) : null;
    if ((asset?.mime_type === 'video/mp4') !== facebookReelMode(row))
      return {status: 400, code: 'META_MEDIA_UNAVAILABLE'};
    const bytes = asset && (await assetBytes(env, asset));
    if (row.media_id && (!bytes || (await hash(bytes)) !== row.media_hash))
      return {status: 400, code: 'META_MEDIA_UNAVAILABLE'};
    if (!(await transition(env, row, 'review', 'sending', {now: clock(), connection, job})))
      return {claimFailed: true};
    try {
      const result = await publishFacebookPagePost({
        env: {
          TAKT_FACEBOOK_ENABLED: 'true',
          TAKT_FACEBOOK_OWNER_ID: owner,
          TAKT_FACEBOOK_PAGE_ID: row.target_id,
          TAKT_FACEBOOK_PAGE_ACCESS_TOKEN: connection.pageAccessToken
        },
        scheduledAt: native ? Math.floor(job.scheduled_at_ms / 1000) : null,
        owner,
        text: row.post_text,
        transport,
        timeoutMs: asset?.mime_type === 'video/mp4' ? 30000 : 15000,
        apiVersion: connection.apiVersion,
        appSecret: env.TAKT_META_APP_SECRET,
        image: asset ? {bytes, mimeType: asset.mime_type, filename: asset.filename, altText: asset.alt_text} : null
      });
      if (result.videoId)
        await transition(env, row, 'sending', 'processing', {
          containerId: result.videoId,
          warning: native ? 'FACEBOOK_NATIVE_REEL' : 'FACEBOOK_REEL',
          now: clock()
        });
      else if (native)
        await transition(env, row, 'sending', 'processing', {
          containerId: result.externalPostId,
          warning: 'FACEBOOK_NATIVE',
          now: clock()
        });
      else await transition(env, row, 'sending', 'published', {externalId: result.externalPostId, now: clock()});
    } catch (error) {
      await transition(
        env,
        row,
        'sending',
        error instanceof FacebookPublishError && error.outcome === 'rejected' ? 'rejected' : 'unconfirmed',
        {now: clock()}
      );
    }
    return {};
  }

  const reel = row.media_kind === 'reel';
  const relayOwner = env.TAKT_AUTOMATION_OWNER_ID;
  const relayOrigin = !relayOwner || relayOwner === owner ? metaAutomationMediaOrigin(env) : null;
  const mediaOrigin = relayOrigin ?? connection.siteOrigin;
  const direct = connection.instagramLogin === true;
  const instagram = createInstagramPublisher({
    enabled: true,
    mediaOrigin,
    fetchImpl: transport,
    instagramLogin: direct,
    apiVersion: connection.apiVersion,
    appSecret: direct ? env.TAKT_INSTAGRAM_CLIENT_SECRET : env.TAKT_META_APP_SECRET
  });
  const instagramToken = direct ? connection.userAccessToken : connection.pageAccessToken;
  if (action === 'submit') {
    const asset = await loadAsset(env, owner, row.media_id, 'instagram', row.media_name, reel ? 'reel' : 'image');
    const bytes = asset && (await assetBytes(env, asset));
    if (!bytes || (await hash(bytes)) !== row.media_hash) return {status: 400, code: 'META_MEDIA_UNAVAILABLE'};
    const ticket = randomKey();
    const ticketHash = await hash(ticket);
    const now = clock();
    if (
      !(await transition(env, row, 'review', 'preparing', {
        ticketHash,
        ticketExpiry: now + mediaWindow,
        now,
        connection,
        job
      }))
    )
      return {claimFailed: true};
    try {
      const {containerId} = await instagram.createContainer({
        accountId: row.target_id,
        pageAccessToken: instagramToken,
        caption: row.post_text,
        [reel ? 'videoPath' : 'imagePath']: META_MEDIA_PREFIX + ticket
      });
      await transition(env, row, 'preparing', 'processing', {containerId, now: clock()});
    } catch (error) {
      await transition(
        env,
        row,
        'preparing',
        error instanceof InstagramPublishError && !error.outcomeUnknown ? 'rejected' : 'unconfirmed',
        {now: clock()}
      );
    }
    return {};
  }
  const result = await instagram.getContainerStatus({
    containerId: row.container_id,
    pageAccessToken: instagramToken
  });
  if (result.status === 'IN_PROGRESS') return {};
  if (result.status !== 'FINISHED') {
    await transition(env, row, 'processing', result.status === 'PUBLISHED' ? 'unconfirmed' : 'rejected', {
      now: clock(),
      connection,
      job
    });
    return {};
  }
  if (!(await transition(env, row, 'processing', 'sending', {now: clock(), connection, job})))
    return {claimFailed: true};
  try {
    const published = await instagram.publishContainer({
      accountId: row.target_id,
      containerId: row.container_id,
      pageAccessToken: instagramToken
    });
    await transition(env, row, 'sending', 'published', {
      externalId: published.remoteId,
      warning: published.warning,
      now: clock()
    });
  } catch (error) {
    await transition(
      env,
      row,
      'sending',
      error instanceof InstagramPublishError && !error.outcomeUnknown ? 'rejected' : 'unconfirmed',
      {now: clock()}
    );
  }
  return {};
}

export async function runScheduledPublicationAttempt(
  env,
  job,
  {transport, clock = Date.now, loadConnection = getMetaConnection} = {}
) {
  if (!schedulingEnabled(env) || typeof transport !== 'function') return;
  const now = clock();
  const block = (reason, state = 'blocked') => finishScheduleJob(env.DB, job, {state, reason, now: clock()});
  const row = await reviewRow(env, job.site_origin, job.owner_id, job.id);
  // A submitted Facebook Reel needs only a status read. Never resubmit or
  // report a cancellable job while Graph is already processing the upload.
  if (job.state === 'active' && job.scheduled_at_ms <= now) {
    if (row?.provider === 'facebook' && row.status === 'processing' && facebookReelMode(row)) {
      await reconcileFacebook(
        env,
        {owner: job.owner_id, siteOrigin: job.site_origin, clock},
        job.id,
        loadConnection,
        transport
      );
      return;
    }
  }
  if (job.deadline_at_ms <= now) {
    await block('META_SCHEDULE_MISSED', 'expired');
    return;
  }
  if (job.scheduled_at_ms > now || job.state !== 'active') return;
  if (!row || nativeFacebookMode(row) || !['review', 'processing'].includes(row.status)) return;
  if (row.provider === 'instagram' && env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED !== 'true') {
    await block('META_INSTAGRAM_MEDIA_DISABLED');
    return;
  }
  const processingWindow = Math.max(
    row.media_kind === 'reel' ? reelProcessingWindow : instagramProcessingWindow,
    cloudMinutes(env) * 120000
  );
  if (row.status === 'processing' && row.recorded_at_ms + processingWindow <= now) {
    await block('META_INSTAGRAM_PROCESSING_TIMEOUT');
    return;
  }
  const connection = await loadConnection(env, {
    owner: job.owner_id,
    siteOrigin: job.site_origin,
    clock,
    provider: row.provider
  });
  if (
    !connection ||
    connection.connectionId !== row.connection_id ||
    connection.revision !== row.connection_revision ||
    targetInfo(connection, row.provider).id !== row.target_id
  ) {
    await block('META_CONNECTION_CHANGED');
    return;
  }
  const eligible = async () => {
    const {sql, values} = scheduleClaimGuard(job, clock());
    return env.DB.prepare('SELECT id FROM meta_publications WHERE id=? AND site_origin=? AND owner_id=?' + sql)
      .bind(row.id, row.site_origin, row.owner_id, ...values)
      .first();
  };
  const reason = async () => (await knownScheduleConflict(env.DB, row)) ?? 'META_SCHEDULE_SOURCE_CHANGED';
  // Avoid reading media or polling a container when the job has already been cancelled or changed.
  if (!(await eligible())) {
    await block(await reason());
    return;
  }
  if (row.status === 'processing' && !(await reserveSchedulePoll(env.DB, job, clock()))) return;
  const effect = await executePublication(env, row, connection, {
    action: row.status === 'review' ? 'submit' : 'advance',
    transport,
    clock,
    job
  });
  if (effect.code) await block(effect.code);
  if (!effect.claimFailed) return;
  const latest = await reviewRow(env, job.site_origin, job.owner_id, job.id);
  if (latest?.status !== row.status) return;
  if (job.deadline_at_ms <= clock()) {
    await block('META_SCHEDULE_MISSED', 'expired');
    return;
  }
  const live = await loadConnection(env, {
    owner: job.owner_id,
    siteOrigin: job.site_origin,
    clock,
    provider: row.provider
  });
  if (!live || live.connectionId !== row.connection_id || live.revision !== row.connection_revision) {
    await block('META_CONNECTION_CHANGED');
    return;
  }
  if (!(await eligible())) {
    await block(await reason());
    return;
  }
  if (row.status === 'review') await block('META_DUPLICATE');
}
