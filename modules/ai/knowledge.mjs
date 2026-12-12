import {encryptedRecord} from './openai-account.mjs';

const limits={company:4000,personal:3000,style:2000,terms:600};
const empty={company:'',personal:'',style:'',terms:'',history:false};
function validDocuments(docs=[]){
  const clean=(s,max)=>typeof s==='string'&&s.length<=max&&s.isWellFormed()&&!s.includes('\0');
  return Array.isArray(docs)&&docs.length<=12&&docs.every(doc=>doc&&
    Object.keys(doc).length===3&&clean(doc.title,80)&&doc.title.trim()&&clean(doc.body,4000)&&
    typeof doc.active==='boolean')&&docs.reduce((sum,d)=>sum+(d.active?d.body.length:0),0)<=6000;
}
export function validNotes(notes){
  return notes&&typeof notes.history==='boolean'&&validDocuments(notes.documents)&&
    Object.keys(notes).every(k=>k==='documents'||Object.hasOwn(empty,k))&&
    Object.entries(limits).every(([k,n])=>typeof notes[k]==='string'&&notes[k].length<=n&&
      notes[k].isWellFormed()&&!notes[k].includes('\0'));
}

// Prefer actual published snapshots. A planner variant alone is only evidence
// when explicitly marked published or manually confirmed by this owner.
async function examples(env,owner,origin){
  const sources=[
    [`SELECT c.platform AS channel,CASE WHEN v.inherits_body THEN p.body ELSE v.body END AS body,
      unixepoch(coalesce(m.confirmed_at,v.published_at,p.updated_at))*1000 AS stamp
    FROM planner_variants v JOIN planner_posts p ON p.owner_id=v.owner_id AND p.id=v.post_id
    JOIN planner_channels c ON c.owner_id=v.owner_id AND c.id=v.channel_id
    LEFT JOIN planner_manual_publications m ON m.owner_id=v.owner_id AND m.variant_id=v.id AND m.post_id=p.id AND m.channel_id=v.channel_id
    WHERE v.owner_id=? AND (v.status='published' OR (m.id IS NOT NULL AND julianday(m.confirmed_at)>=julianday(p.updated_at)))`,owner],
    [`SELECT provider AS channel,post_text AS body,recorded_at_ms AS stamp FROM meta_publications
      WHERE owner_id=? AND site_origin=? AND status='published'`,owner,origin],
    [`SELECT 'bluesky' AS channel,post_text AS body,sent_at_ms AS stamp FROM bluesky_publications
      WHERE owner_id=? AND site_origin=? AND status='published'`,owner,origin],
    ...['social','reddit','pinterest','tiktok'].map(name=>[
      `SELECT provider AS channel,post_text AS body,recorded_at_ms AS stamp FROM ${name}_publications
       WHERE owner_id=? AND site_origin=? AND site_id=? AND state='published'`,owner,origin,env.TAKT_SITE_ID??''])
  ];
  // Keep each source independent. A missing provider must not block other
  // channels, saved knowledge, or generation. Bound each result before merging.
  const results=await Promise.allSettled(sources.map(async ([query,...args])=>{
    const sql=`SELECT channel,substr(trim(body),1,650) AS excerpt,max(stamp) AS stamp
      FROM (${query}) WHERE length(trim(body))>0 GROUP BY excerpt ORDER BY stamp DESC,excerpt LIMIT 5`;
    const rows=await env.DB.prepare(sql).bind(...args).all();
    if(!Array.isArray(rows.results))throw Error('History unavailable');
    return rows.results;
  }));
  const sorted=results.flatMap(r=>r.status==='fulfilled'?r.value:[]).sort((a,b)=>b.stamp-a.stamp);
  const seen=new Set(),posts=[];
  for(const {channel,excerpt} of sorted){
    if(seen.has(excerpt))continue;
    seen.add(excerpt);
    posts.push({channel,excerpt});
    if(posts.length===5)break;
  }
  return {examples:posts,partial:results.some(r=>r.status==='rejected')};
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
      const documents=(notes.documents??[]).filter(d=>d.active&&d.body.trim()).map(({title,body})=>({title,body}));
      if(documents.length)data.documents=documents;
      if(mode==='text'&&notes.history){
        const {examples:posts}=await examples(env,owner,origin);
        if(posts.length)data.styleExamples=posts;
      }
      return Object.keys(data).length?data:null;
    }};
}
