import {isMetaId} from './oauth-contract.mjs';

export function isMetaPostId(provider,targetId,id) {
  if (provider === 'instagram') return isMetaId(id);
  if (typeof id !== 'string') return false;
  const [page,post,extra] = id.split('_');
  return page === targetId && isMetaId(post) && extra === undefined;
}

export function confirmedMetaPosts(db,{siteOrigin,owner,provider,targetId,earliest,latest,limit}) {
  return db.prepare(`SELECT remote_id,post_text,recorded_at_ms
    FROM meta_publications WHERE site_origin=? AND owner_id=? AND provider=? AND target_id=?
    AND status='published' AND remote_id IS NOT NULL AND recorded_at_ms BETWEEN ? AND ?
    ORDER BY recorded_at_ms DESC,id DESC LIMIT ?`).bind(siteOrigin,owner,provider,targetId,earliest,latest,limit).all();
}

export function metaPostTitle(text) {
  const title = text.replace(/\s+/g,' ').trim();
  return title.length > 96 ? title.slice(0,95).toWellFormed() + '…' : title;
}
