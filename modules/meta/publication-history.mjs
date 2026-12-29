const idPattern = /^[A-Za-z0-9_-]{1,100}$/;
const historyLimit = 200;

export function validMetaPublicationSource(source) {
  return source !== null && typeof source === 'object' && !Array.isArray(source) &&
    Object.keys(source).sort().join(',') === 'channelId,postId,revision' &&
    typeof source.postId === 'string' && idPattern.test(source.postId) &&
    typeof source.channelId === 'string' && idPattern.test(source.channelId) &&
    Number.isSafeInteger(source.revision) && source.revision >= 0;
}

export async function resolveMetaPublicationSource(db, owner, {provider, text, mediaId, source}) {
  const variant = await db.prepare(`SELECT v.id FROM planner_variants AS v
    JOIN planner_profiles AS profile ON profile.owner_id=v.owner_id
    JOIN planner_posts AS p ON p.owner_id=v.owner_id AND p.id=v.post_id
    JOIN planner_channels AS c ON c.owner_id=v.owner_id AND c.id=v.channel_id
    WHERE v.owner_id=? AND p.id=? AND c.id=? AND profile.revision=? AND c.platform=?
      AND p.stage IN ('draft','planned') AND v.format='post'
      AND CASE WHEN v.inherits_body=1 THEN p.body ELSE v.body END=? AND v.media_ids_json=?`)
    .bind(owner,source.postId,source.channelId,source.revision,provider,text,JSON.stringify(mediaId === null ? [] : [mediaId])).first();
  return variant ? {...source, variantId:variant.id} : null;
}

export function metaPublicationState(status) {
  return ['preparing','sending'].includes(status) ? 'unconfirmed' : status;
}

export async function readMetaPublicationHistory(db, siteOrigin, owner, scope = null) {
  const rows = await db.prepare(`SELECT r.id,r.provider,r.status,r.source_post_id,r.source_variant_id,r.source_channel_id,
      r.recorded_at_ms,r.remote_id,r.target_label,r.warning,
      CASE WHEN r.source_variant_id IS NULL THEN NULL
        WHEN r.status='rejected' AND r.warning='META_SOURCE_CHANGED' THEN 0
        WHEN p.id IS NOT NULL AND c.platform=r.provider AND v.format='post'
          AND CASE WHEN v.inherits_body=1 THEN p.body ELSE v.body END=r.post_text
          AND v.media_ids_json=CASE WHEN r.media_id IS NULL THEN '[]' ELSE json_array(r.media_id) END THEN 1
        ELSE 0 END AS source_matches
    FROM meta_publications AS r
    LEFT JOIN planner_variants AS v ON v.owner_id=r.owner_id AND v.id=r.source_variant_id
      AND v.post_id=r.source_post_id AND v.channel_id=r.source_channel_id
    LEFT JOIN planner_posts AS p ON p.owner_id=v.owner_id AND p.id=v.post_id
    LEFT JOIN planner_channels AS c ON c.owner_id=v.owner_id AND c.id=v.channel_id
    WHERE r.site_origin=? AND r.owner_id=? AND r.status<>'review'
      ${scope ? 'AND r.source_post_id IN (SELECT value FROM json_each(?))' : ''}
    ORDER BY r.recorded_at_ms DESC,r.id DESC LIMIT ?`).bind(siteOrigin,owner,
      ...(scope ? [JSON.stringify(scope.posts)] : []),historyLimit+1).all();
  const receipts = rows.results.slice(0,historyLimit).map(row => ({
    id:row.id,
    provider:row.provider,
    state:metaPublicationState(row.status),
    postId:row.source_post_id,
    variantId:row.source_variant_id,
    channelId:row.source_channel_id,
    recordedAt:Number.isSafeInteger(row.recorded_at_ms) ? new Date(row.recorded_at_ms).toJSON() : null,
    remoteId:row.status === 'published' ? row.remote_id : null,
    ...(row.provider==='facebook' && row.warning==='FACEBOOK_REEL' ? {warning:'FACEBOOK_REEL'} : {}),
    targetLabel:row.target_label,
    sourceMatches:row.source_matches === null ? null : row.source_matches === 1
  }));
  return {receipts,hasMore:rows.results.length>historyLimit};
}
