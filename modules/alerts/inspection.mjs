import {directInstagramEnabled} from '../instagram/direct-config.mjs';
import {scheduledMetaPreflight} from '../meta/schedule-store.mjs';
import {heartbeatTable, publicationTable, reviewTTL, scheduledSourceGuard} from '../social/publication-store.mjs';
import {socialSite} from '../social/site.mjs';

// Compare the live planner and the approved copy inside SQL. Never materialize
// post bodies, target names, credentials, connection IDs or media in the monitor.
const fields = `r.id,r.provider,r.source_post_id,r.source_variant_id,r.source_channel_id,r.media_id,
  r.scheduled_at,r.due_at_ms AS due,r.recorded_at_ms AS changed,h.last_seen_at_ms AS seen`;
const manual = `EXISTS (SELECT 1 FROM planner_manual_publications AS m WHERE m.owner_id=r.owner_id
  AND m.post_id=r.source_post_id AND m.channel_id=r.source_channel_id)`;

function metaSite(env, origin) {
  try {
    const config = JSON.parse(env.TAKT_META_CONFIGURATION);
    return config.siteOrigin === origin ? config.siteId : null;
  } catch {
    return null;
  }
}

export async function inspectMeta(env, {owner, origin, now, since}) {
  const grant = `SELECT g.expires_at_ms FROM planner_meta_credentials AS g WHERE g.site_id=?
    AND g.owner_id=r.owner_id AND g.connection_id=r.connection_id AND g.revision=r.connection_revision
    AND (CASE WHEN r.provider='facebook' THEN g.page_id ELSE g.instagram_account_id END)=r.target_id`;
  const direct = `SELECT g.expires_at_ms FROM planner_instagram_login_credentials AS g WHERE g.site_id=?
    AND g.owner_id=r.owner_id AND g.connection_id=r.connection_id AND g.revision=r.connection_revision
    AND g.instagram_account_id=r.target_id`;
  const rows = await env.DB.prepare(
    `SELECT r.id,r.provider,r.source_post_id,r.source_variant_id,r.source_channel_id,
      r.media_id,r.warning,r.automation_review,j.scheduled_at,j.scheduled_at_ms AS due,h.last_seen_at_ms AS seen,
      MAX(j.updated_at_ms,COALESCE(r.recorded_at_ms,0)) AS changed,
      CASE WHEN j.state<>'active' THEN j.state WHEN r.status='review' THEN 'scheduled' ELSE r.status END AS state,
      CASE WHEN r.provider='instagram' AND ?=1 THEN (${direct}) ELSE (${grant}) END AS accessUntil,
      ${scheduledMetaPreflight()} AS matches
    FROM meta_scheduled_publications AS j JOIN meta_publications AS r
      ON r.owner_id=j.owner_id AND r.site_origin=j.site_origin AND r.id=j.id
    LEFT JOIN meta_schedule_heartbeats AS h ON h.site_origin=j.site_origin
    WHERE j.owner_id=? AND j.site_origin=? AND j.state<>'cancelled' AND r.status<>'published'
      AND (j.state='active' AND r.status IN ('review','preparing','processing','sending')
        OR MAX(j.updated_at_ms,COALESCE(r.recorded_at_ms,0))>=?)
      AND NOT (r.warning IS NOT NULL AND r.warning IN ('FACEBOOK_NATIVE','FACEBOOK_NATIVE_REEL')
        AND r.status='processing' AND j.state='active')
      AND (j.state='active' AND r.status NOT IN ('rejected','unconfirmed') OR
        (NOT ${manual} AND NOT EXISTS (SELECT 1 FROM meta_publications AS newer
          WHERE newer.owner_id=r.owner_id AND newer.site_origin=r.site_origin
            AND newer.source_variant_id=r.source_variant_id AND newer.provider=r.provider AND newer.id<>r.id
            AND newer.recorded_at_ms>=COALESCE(r.recorded_at_ms,0) AND (newer.status='published'
              OR EXISTS (SELECT 1 FROM meta_scheduled_publications AS n WHERE n.id=newer.id AND n.state='active'
                AND n.created_at_ms>j.created_at_ms)))))
    ORDER BY j.scheduled_at_ms,j.id LIMIT 501`
  )
    .bind(
      directInstagramEnabled(env) ? 1 : 0,
      env.TAKT_SITE_ID ?? null,
      metaSite(env, origin) ?? null,
      owner,
      origin,
      since
    )
    .all();
  return rows.results;
}

function grantFor(provider) {
  const standard = `g.site_id=r.site_id AND g.subject=r.target_subject`;
  const linkedin = provider === 'linkedin';
  const page = `r.target_subject LIKE 'urn:li:organization:%'`;
  const table = linkedin ? 'planner_provider_credentials' : 'planner_social_credentials';
  // A page grant also needs its active member grant. Only the earliest
  // expiration is relevant to delivery. A missing grant yields NULL.
  const expiry = linkedin
    ? `CASE WHEN ${page} THEN MIN(g.expires_at_ms,
    (SELECT member.expires_at_ms FROM planner_provider_credentials AS member
     WHERE member.site_id=r.site_id AND member.owner_id=r.owner_id AND member.provider=r.provider
       AND member.lifecycle='active')) ELSE g.expires_at_ms END`
    : 'g.expires_at_ms';
  const identity = linkedin
    ? `g.lifecycle='active' AND CASE WHEN ${page} THEN
    g.site_id LIKE 'linkedin-pages-v2.%' OR g.site_id LIKE 'linkedin-pages.%' ELSE ${standard} END`
    : standard;
  return `(SELECT ${expiry} FROM ${table} AS g WHERE g.owner_id=r.owner_id AND g.provider=r.provider
      AND g.connection_id=r.connection_id AND g.revision=r.connection_revision AND ${identity})`;
}

export async function inspectSocial(env, provider, {owner, origin, now, since}) {
  const {siteId, siteOrigin} = socialSite(env, provider);
  if (!siteId || siteOrigin !== origin) return [];
  const table = publicationTable(provider);
  const rows = await env.DB.prepare(
    `SELECT ${fields},r.media_type,r.target_subject,r.state,
      ${grantFor(provider)} AS accessUntil,${scheduledSourceGuard(provider)} AS matches
    FROM ${table} AS r LEFT JOIN ${heartbeatTable(provider)} AS h
      ON h.site_origin=r.site_origin AND h.site_id=r.site_id AND h.provider=r.provider
    WHERE r.owner_id=? AND r.site_origin=? AND r.site_id=? AND r.provider=? AND r.due_at_ms IS NOT NULL
      AND (r.state IN ('scheduled','sending') OR (r.state IN ('expired','blocked','rejected','unconfirmed')
        AND r.recorded_at_ms>=? AND NOT ${manual}
        AND NOT EXISTS (SELECT 1 FROM ${table} AS newer WHERE newer.owner_id=r.owner_id
          AND newer.site_origin=r.site_origin AND newer.site_id=r.site_id AND newer.provider=r.provider
          AND newer.source_variant_id=r.source_variant_id AND newer.id<>r.id
          AND newer.recorded_at_ms>=r.recorded_at_ms AND newer.state IN ('published','scheduled','sending'))))
    ORDER BY r.due_at_ms,r.id LIMIT 501`
  )
    .bind(now, reviewTTL, owner, origin, siteId, provider, since)
    .all();
  return rows.results;
}

// Optional heads-up for tomorrow's *planned* slots. Never assume that a draft,
// a manually handed-off channel or a native provider schedule needs approval.
export async function inspectApprovals(env, {owner, origin, now}, until) {
  const missingSocial = (table, site = '?') => `NOT EXISTS (SELECT 1 FROM ${table} AS r WHERE r.owner_id=v.owner_id
    AND r.site_origin=? AND r.site_id=${site} AND r.provider=c.platform AND r.source_variant_id=v.id
    AND (r.state IN ('published','scheduled','sending','unconfirmed')
      OR r.state IN ('blocked','expired','rejected') AND r.scheduled_at=v.scheduled_at))`;
  const {siteOrigin, siteId} = socialSite(env, 'linkedin');
  const rows = await env.DB.prepare(
    `SELECT v.id AS source_variant_id,v.post_id AS source_post_id,v.channel_id AS source_channel_id,
      c.platform AS provider,v.scheduled_at
    FROM planner_variants AS v JOIN planner_posts AS p ON p.owner_id=v.owner_id AND p.id=v.post_id
    JOIN planner_channels AS c ON c.owner_id=v.owner_id AND c.id=v.channel_id
    WHERE v.owner_id=? AND v.scheduled_at>? AND v.scheduled_at<=?
      AND p.stage='planned' AND v.status='planned' AND c.enabled=1 AND v.published_at IS NULL AND v.published_url IS NULL
      AND c.platform IN ('facebook','instagram','linkedin','threads','pinterest')
      AND NOT EXISTS (SELECT 1 FROM planner_manual_publications AS m
        WHERE m.owner_id=v.owner_id AND m.post_id=v.post_id AND m.channel_id=v.channel_id)
      AND NOT EXISTS (SELECT 1 FROM meta_publications AS r LEFT JOIN meta_scheduled_publications AS j
        ON j.id=r.id AND j.site_origin=r.site_origin AND j.owner_id=r.owner_id
        WHERE r.owner_id=v.owner_id AND r.site_origin=? AND r.provider=c.platform AND r.source_variant_id=v.id
          AND (r.status IN ('published','sending','unconfirmed','preparing','processing')
            OR j.state='active' OR j.state IN ('expired','blocked') AND j.scheduled_at=v.scheduled_at))
      AND ${missingSocial('social_publications', "CASE WHEN c.platform='linkedin' THEN ? ELSE ? END")}
      AND ${missingSocial('pinterest_publications')}
    ORDER BY v.scheduled_at,v.id LIMIT 501`
  )
    .bind(
      owner,
      new Date(now).toISOString(),
      new Date(until).toISOString(),
      origin,
      origin,
      siteOrigin === origin ? (siteId ?? null) : null,
      env.TAKT_SITE_ID ?? null,
      origin,
      env.TAKT_SITE_ID ?? null
    )
    .all();
  return rows.results.map(r => ({
    ...r,
    id: null,
    changed: now,
    due: Date.parse(r.scheduled_at),
    state: 'approval'
  }));
}
