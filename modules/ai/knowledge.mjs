import {encryptedRecord} from './openai-account.mjs';

const limits={company:4000,personal:3000,style:2000,terms:600};
const empty={company:'',personal:'',style:'',terms:'',history:false};
export function validNotes(notes){
  return notes&&typeof notes.history==='boolean'&&Object.keys(notes).every(k=>Object.hasOwn(empty,k))&&
    Object.entries(limits).every(([k,n])=>typeof notes[k]==='string'&&notes[k].length<=n&&
      notes[k].isWellFormed()&&!notes[k].includes('\0'));
}

// Prefer actual published snapshots. A planner variant alone is only evidence
// when explicitly marked published or manually confirmed by this owner.
async function examples(env,owner,origin){
  const sources=['social','reddit','pinterest','tiktok'].map(name=>
    "SELECT provider,post_text,recorded_at_ms FROM "+name+"_publications WHERE owner_id=(SELECT uid FROM scope) AND site_origin=(SELECT origin FROM scope) AND site_id=(SELECT site FROM scope) AND state='published'");
  const sql=`WITH scope(uid,origin,site) AS (VALUES(?,?,?)), history(channel,body,stamp) AS (
    SELECT c.platform,CASE WHEN v.inherits_body THEN p.body ELSE v.body END,
      unixepoch(coalesce(m.confirmed_at,v.published_at,p.updated_at))*1000
    FROM planner_variants v JOIN planner_posts p ON p.owner_id=v.owner_id AND p.id=v.post_id
    JOIN planner_channels c ON c.owner_id=v.owner_id AND c.id=v.channel_id
    LEFT JOIN planner_manual_publications m ON m.owner_id=v.owner_id AND m.variant_id=v.id AND m.post_id=p.id AND m.channel_id=v.channel_id
    WHERE v.owner_id=(SELECT uid FROM scope) AND (v.status='published' OR (m.id IS NOT NULL AND julianday(m.confirmed_at)>=julianday(p.updated_at)))
    UNION ALL SELECT provider,post_text,recorded_at_ms FROM meta_publications
      WHERE owner_id=(SELECT uid FROM scope) AND site_origin=(SELECT origin FROM scope) AND status='published'
    UNION ALL SELECT 'bluesky',post_text,sent_at_ms FROM bluesky_publications
      WHERE owner_id=(SELECT uid FROM scope) AND site_origin=(SELECT origin FROM scope) AND status='published'
    UNION ALL ${sources.join(' UNION ALL ')}
  ) SELECT channel,substr(trim(body),1,650) AS excerpt,max(stamp) AS stamp
    FROM history WHERE length(trim(body))>0 GROUP BY trim(body) ORDER BY stamp DESC,excerpt LIMIT 5`;
  const result=await env.DB.prepare(sql).bind(owner,origin,env.TAKT_SITE_ID??'').all();
  return result.results.map(({channel,excerpt})=>({channel,excerpt}));
}

export async function knowledge(env,owner,origin){
  const record=await encryptedRecord(env,owner,true);
  if(!record)return null;
  const notes=record.profile??empty;
  return {notes,version:record.version,save:record.save,
    examples:()=>examples(env,owner,origin),
    async context(mode){
      if(mode==='audio')return notes.terms.trim();
      const data=Object.fromEntries(Object.keys(limits).filter(k=>notes[k].trim()).map(k=>[k,notes[k].trim()]));
      if(mode==='text'&&notes.history){
        const posts=await examples(env,owner,origin);
        if(posts.length)data.styleExamples=posts;
      }
      return Object.keys(data).length?data:null;
    }};
}
