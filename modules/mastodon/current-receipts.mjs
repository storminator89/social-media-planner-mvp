import {activeMastodonKeys} from './planner-source.mjs';

// A global history page can miss an older publication on an active post.
// Rank IDs first, so the sort never has to carry the encrypted envelopes.
export async function currentMastodonReceipts(db,{siteId,ownerId},revision) {
  const keys=await activeMastodonKeys(db,{siteId,ownerId},revision);
  if (!keys.length) return [];
  const result=await db.prepare(`WITH wanted(post_key,variant) AS (
      SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?)
    ), ranked AS (
      SELECT m.review_id,ROW_NUMBER() OVER (PARTITION BY m.planner_key ORDER BY
        CASE WHEN m.state='outcome_unknown' THEN 0
             WHEN (m.planner_key,m.planner_variant) IN (SELECT post_key,variant FROM wanted) THEN 1 ELSE 2 END,
        m.planner_recorded_at DESC,m.review_id) AS priority
      FROM mastodon_publications m
      WHERE m.site_id=? AND m.owner_id=? AND m.planner_source IS NOT NULL
        AND m.planner_key IN (SELECT post_key FROM wanted)
    )
    SELECT m.review_id,m.provider_id,m.state,m.planner_source,m.planner_recorded_at,m.planner_variant,m.planner_key
    FROM planner_profiles a LEFT JOIN mastodon_publications m ON m.owner_id=a.owner_id AND m.site_id=?
      AND m.review_id IN (SELECT review_id FROM ranked WHERE priority=1)
    WHERE a.owner_id=? AND a.revision=?
    ORDER BY m.planner_recorded_at DESC,m.review_id`)
    .bind(JSON.stringify(keys),siteId,ownerId,siteId,ownerId,revision).all();
  const rows=result?.results;
  if (result?.success===false || !Array.isArray(rows) || rows.length>keys.length) throw Error('LEDGER_READ_UNAVAILABLE');
  // The left join produces one null row for a current plan with no matches.
  // No rows means the plan changed while its keys were being calculated.
  if (!rows.length) throw Error('MASTODON_SOURCE_CHANGED');
  return rows[0].review_id===null?[]:rows;
}
