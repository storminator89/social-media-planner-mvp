import {facebookTextKey} from '../data/planner-targets.mjs';
import {isMetaPostId} from './confirmed-posts.mjs';
import {META_GRAPH_ORIGIN, metaAppSecretProof} from './oauth-contract.mjs';
import {createDeadline} from '../oauth/deadline.mjs';
import {createHTTP} from '../oauth/provider-http.mjs';
import {facebookReelMode, nativeFacebookMode} from './schedule-store.mjs';
import {json, fail, hash} from './publication-contract.mjs';
import {reviewRow, transition} from './publication-records.mjs';

// A scheduled Graph ID does not prove publication. Never retry the POST on a read.
export async function reconcileFacebook(env, scope, id, loadConnection, transport) {
  const row = await reviewRow(env, scope.siteOrigin, scope.owner, id);
  const reel = facebookReelMode(row);
  if (row?.provider !== 'facebook' || row.status !== 'processing') return;
  if (
    reel
      ? !/^[1-9]\d{0,30}$/.test(row.container_id)
      : row.warning !== 'FACEBOOK_NATIVE' ||
        !/^\d{1,40}_\d{1,40}$/.test(row.container_id) ||
        !row.container_id.startsWith(row.target_id + '_')
  )
    return;
  const deadline = createDeadline(6000);
  try {
    const connection = await loadConnection(env, {...scope, provider: 'facebook'});
    if (connection?.pageId !== row.target_id || !/^v(?:25|26|27)\.0$/.test(connection.apiVersion)) return;
    const send = createHTTP(transport, {requestCache: false, requestRedirect: 'manual'});
    const proof = await metaAppSecretProof(env.TAKT_META_APP_SECRET, connection.pageAccessToken);
    const query = new URLSearchParams({fields: reel ? 'id,status' : 'id,is_published', appsecret_proof: proof});
    const {status, body} = await send(
      META_GRAPH_ORIGIN + '/' + connection.apiVersion + '/' + row.container_id + '?' + query,
      {
        method: 'GET',
        headers: {
          Authorization: 'Bearer ' + connection.pageAccessToken,
          Accept: 'application/json',
          'Cache-Control': 'no-store'
        }
      },
      deadline
    );
    if (reel) {
      if (status !== 200 || body.error || body.id !== row.container_id) return;
      const video = body.status;
      const phase = video?.publishing_phase;
      const published =
        phase?.publish_status === 'published' || (!nativeFacebookMode(row) && phase?.publish_status === undefined);
      if (published && ['complete', 'completed'].includes(phase?.status) && video.video_status === 'ready')
        await transition(env, row, 'processing', 'published', {
          externalId: body.id,
          warning: 'FACEBOOK_REEL',
          now: scope.clock()
        });
      else if (video?.video_status === 'error' || phase?.status === 'error' || phase?.publish_status === 'error')
        await transition(env, row, 'processing', 'rejected', {now: scope.clock()});
      return;
    }
    if (status === 200 && !body.error && body.id === row.container_id && body.is_published === true)
      await transition(env, row, 'processing', 'published', {externalId: body.id, now: scope.clock()});
  } catch {
    /* Keep the last confirmed state while Graph is unavailable. */
  } finally {
    deadline.close();
  }
}

// Published snapshots remain immutable. Read and edit the Page post by its
// confirmed Graph ID, never by a client-supplied destination or draft ID.
export async function facebookMessage(env, {scope, id, body, loadConnection, transport}) {
  const row = await reviewRow(env, scope.siteOrigin, scope.owner, id);
  if (
    row?.status !== 'published' ||
    row.provider !== 'facebook' ||
    !isMetaPostId('facebook', row.target_id, row.remote_id)
  )
    return fail(404, 'REVIEW_NOT_FOUND');
  const connection = await loadConnection(env, scope);
  if (!connection || connection.pageId !== row.target_id || !/^v(?:25|26|27)\.0$/.test(connection.apiVersion))
    return fail(409, 'META_CONNECTION_REQUIRED');
  const deadline = createDeadline(12000);
  let attempted = false;
  try {
    const send = createHTTP(transport, {requestCache: false, requestRedirect: 'manual'});
    const proof = await metaAppSecretProof(env.TAKT_META_APP_SECRET, connection.pageAccessToken);
    const endpoint = META_GRAPH_ORIGIN + '/' + connection.apiVersion + '/' + row.remote_id;
    const headers = {
      Accept: 'application/json',
      Authorization: 'Bearer ' + connection.pageAccessToken,
      'Cache-Control': 'no-store'
    };
    async function read() {
      const query = new URLSearchParams({fields: 'id,message', appsecret_proof: proof});
      const {status, body: data} = await send(endpoint + '?' + query, {method: 'GET', headers}, deadline);
      if (
        status !== 200 ||
        data.error ||
        data.id !== row.remote_id ||
        (data.message !== undefined && typeof data.message !== 'string')
      )
        throw Error('Read failed');
      const text = data.message ?? '';
      if (!text && !row.media_id) throw Error('No message');
      const version = await hash(
        JSON.stringify([id, row.remote_id, connection.connectionId, connection.revision, facebookTextKey(text)])
      );
      return {id, remoteId: row.remote_id, text, version};
    }
    const current = await read();
    if (!body) return json(current);
    const requested = facebookTextKey(body.text);
    if (facebookTextKey(current.text) === requested) return json(current);
    if (current.version !== body.version) return fail(409, 'FACEBOOK_EDIT_CONFLICT');
    const active = await loadConnection(env, scope);
    if (
      active?.connectionId !== connection.connectionId ||
      active.revision !== connection.revision ||
      active.pageId !== row.target_id
    )
      return fail(409, 'META_CONNECTION_CHANGED');
    attempted = true;
    // A lost response must never replay a write. Re-read the same post.
    const result = await send(
      endpoint,
      {method: 'POST', headers, body: new URLSearchParams({message: body.text, appsecret_proof: proof})},
      deadline
    ).catch(() => null);
    if ([400, 401, 403].includes(result?.status) && result.body.error) return fail(403, 'FACEBOOK_EDIT_DENIED');
    // A successful Graph write may still be followed by the old cached
    // message. Retry reads only. Never replay a mutation on an uncertain reply.
    for (const delay of [0, 500, 1500, 3000]) {
      if (delay) await deadline.run(new Promise(resolve => setTimeout(resolve, delay)));
      const latest = await read();
      if (facebookTextKey(latest.text) === requested) return json(latest);
      if (latest.version !== current.version) break;
    }
    return fail(502, 'FACEBOOK_EDIT_UNCONFIRMED');
  } catch {
    return fail(503, attempted ? 'FACEBOOK_EDIT_UNCONFIRMED' : 'FACEBOOK_READ_FAILED');
  } finally {
    deadline.close();
  }
}
