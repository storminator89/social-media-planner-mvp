import {CHANNELS} from '../data/planner-targets.mjs';
import {validIdentity,identityReference} from '../workflows/brand-identity.mjs';
import {publicSource} from './web-source.mjs';
import {encryptedRecord} from './openai-account.mjs';

const limits={company:4000,personal:3000,style:2000,terms:600};
const empty={company:'',personal:'',style:'',terms:'',history:false};
function validDocuments(docs=[]){
  const clean=(s,max)=>typeof s==='string'&&s.length<=max&&s.isWellFormed()&&!s.includes('\0');
  return Array.isArray(docs)&&docs.length<=12&&docs.every(doc=>doc&&
    Object.keys(doc).every(key=>['title','body','active','url'].includes(key))&&
    (!Object.hasOwn(doc,'url')||publicSource(doc.url)?.link===doc.url)&&
    clean(doc.title,80)&&doc.title.trim()&&clean(doc.body,12000)&&
    typeof doc.active==='boolean')&&docs.reduce((sum,d)=>sum+d.body.length,0)<=48000;
}
export function validNotes(notes){
  return notes&&typeof notes.history==='boolean'&&validDocuments(notes.documents)&&
    (notes.identity===undefined||validIdentity(notes.identity))&&
    Object.keys(notes).every(k=>k==='identity'||k==='documents'||Object.hasOwn(empty,k))&&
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

const stop=new Set('der die das den dem des ein eine und oder ist sind mit für von wie zum zur bei auf aus wir ich du sie ihr sich die bitte erstelle einen schreibe eine beitrag über posts the for and this that'.split(' '));
function words(text){
  return new Set((text.toLowerCase().normalize('NFC').match(/[\p{L}\p{N}]{2,}/gu)||[]).filter(w=>!stop.has(w)));
}

// Keep short libraries intact. Score longer ones locally so unselected
// passages and URLs never need to be sent to a ranking service.
export function relevantDocuments(docs=[],query=''){
  const active=docs.filter(d=>d.active&&d.body.trim());
  if(active.reduce((sum,d)=>sum+d.body.length,0)<=6000)
    return active.map(({title,body})=>({title,body}));
  const terms=words(query),matches=text=>{
    let score=0;
    for(const word of words(text))if(terms.has(word))score++;
    return score;
  };
  const chunks=[];
  for(const [id,doc] of active.entries()){
    const titleScore=matches(doc.title);
    let offset=0,heading='';
    while(offset<doc.body.length){
      let end=Math.min(offset+900,doc.body.length);
      if(end<doc.body.length){
        const split=doc.body.lastIndexOf('\n',end);
        if(split>offset+400)end=split+1;
        if(/[\uD800-\uDBFF]/.test(doc.body[end-1]))end--;
      }
      const text=doc.body.slice(offset,end).trim();
      heading=text.match(/^#{1,4} (.+)$/m)?.[1]||heading;
      if(text)chunks.push({id,offset,text,score:titleScore*2+matches(heading)+matches(text)*3});
      offset=end;
    }
  }
  let remaining=6000;
  const picked=new Map();
  for(const chunk of chunks.sort((a,b)=>b.score-a.score||a.offset-b.offset)){
    if(remaining<80)break;
    const list=picked.get(chunk.id)??[];
    const text=chunk.text.slice(0,remaining-2).toWellFormed();
    remaining-=text.length+2;
    list.push({...chunk,text});picked.set(chunk.id,list);
  }
  return [...picked].map(([id,list])=>({title:active[id].title,
    body:list.sort((a,b)=>a.offset-b.offset).map(c=>c.text).join('\n\n')}));
}

// An authenticated, versioned envelope keeps profiles and bindings together. A
// single compare-and-swap updates the whole library, so a stale tab cannot
// silently move a post between brands. The old flat record is never an AI source.
const format='takt/brand-library/v1';
const postKey=/^[A-Za-z0-9_-]{1,100}$/;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const fail=message=>{throw new BrandError(message)};
export class BrandError extends Error {}
function requireBrand(brands,id){
  const found=brands.filter(item=>item.id===id);
  if(found.length!==1||!uuid.test(id)||!validNotes(found[0].notes))fail('Marke nicht verfügbar. Bitte erneut auswählen.');
  return found[0];
}
function label(value,brands,except=null){
  const name=typeof value==='string'?value.trim().normalize('NFC'):'';
  if(!name||name.length>60||!name.isWellFormed()||/[\u0000-\u001f\u007f]/.test(name))
    fail('Bitte einen Markennamen mit bis zu 60 Zeichen eingeben.');
  const lower=name.toLocaleLowerCase('de');
  if(['ohne markenwissen','nicht zugeordnet'].includes(lower)||
    brands.some(b=>b.id!==except&&b.name.toLocaleLowerCase('de')===lower))fail('Dieser Name ist bereits vergeben.');
  return name;
}

// Old publication tables have no durable brand identity. Only manually confirmed
// or published planner variants made AFTER this exact assignment can be examples.
// Filter in SQL, before grouping, ranking or limiting. Never backfill from a user’s
// other networks, or infer a brand from its mutable name or connected channels.
async function scopedExamples(env,owner,bindings){
  if(!bindings.length)return {examples:[],partial:false};
  const query="SELECT c.platform AS channel,substr(trim(CASE WHEN v.inherits_body THEN p.body ELSE v.body END),1,650) AS excerpt, "+
    "max(julianday(coalesce(m.confirmed_at,v.published_at))) AS stamp "+
    "FROM json_each(?) b JOIN planner_posts p ON p.owner_id=? AND p.id=json_extract(b.value,'$.id') AND p.created_at=json_extract(b.value,'$.createdAt') "+
    "JOIN planner_variants v ON p.owner_id=v.owner_id AND p.id=v.post_id "+
    "JOIN planner_channels c ON c.owner_id=v.owner_id AND c.id=v.channel_id "+
    "LEFT JOIN planner_manual_publications m ON m.owner_id=v.owner_id AND m.variant_id=v.id AND m.post_id=p.id AND m.channel_id=v.channel_id "+
    "WHERE (v.status='published' OR m.id IS NOT NULL) AND length(trim(CASE WHEN v.inherits_body THEN p.body ELSE v.body END))>0 "+
    "AND julianday(coalesce(m.confirmed_at,v.published_at))>=julianday(p.updated_at) "+
    "AND julianday(coalesce(m.confirmed_at,v.published_at))>julianday(json_extract(b.value,'$.assignedAt')) "+
    "GROUP BY excerpt ORDER BY stamp DESC,excerpt LIMIT 5";
  const {results}=await env.DB.prepare(query).bind(JSON.stringify(bindings),owner).all();
  if(!Array.isArray(results))throw Error('History unavailable');
  return {examples:results.map(({channel,excerpt})=>({channel,excerpt})),partial:false};
}

export async function knowledge(env,owner,origin){
  if(env.TAKT_SITE_ORIGIN&&env.TAKT_SITE_ORIGIN!==origin)fail('Bitte die ursprüngliche Takt-Seite öffnen.');
  const record=await encryptedRecord(env,owner,true);
  if(!record)return null;
  const siteKey=JSON.stringify([env.TAKT_SITE_ID??'',origin]);
  const stored=record.profile;
  const legacy=stored&&stored.format!==format;
  if(legacy&&!validNotes(stored))throw Error('Invalid legacy knowledge');
  const library=legacy||!stored?{format,sites:[]}:stored;
  if(!Array.isArray(library.sites)||library.sites.filter(s=>s.key===siteKey).length>1)
    throw Error('Invalid library');
  let site=library.sites.find(s=>s.key===siteKey);
  if(!site){
    site={key:siteKey,legacy:legacy?stored:null,brands:[],bindings:[]};
    library.sites.push(site);
  }
  const {brands,bindings}=site;
  const summary=()=>({version:record.version,brands:brands.map(({id,name})=>({id,name})),legacy:!!site.legacy});
  const get=id=>requireBrand(brands,id);
  const postRows=async ids=>{
    // Four weeks of up to five posts per network in one assignment.
    if(!Array.isArray(ids)||!ids.length||ids.length>20*CHANNELS.length||new Set(ids).size!==ids.length||
      !ids.every(id=>typeof id==='string'&&postKey.test(id)))fail('Bitte den Beitrag erneut öffnen.');
    const {results}=await env.DB.prepare('SELECT id,created_at AS createdAt FROM planner_posts WHERE owner_id=? AND id IN (SELECT value FROM json_each(?))').bind(owner,JSON.stringify(ids)).all();
    if(!Array.isArray(results)||results.length!==ids.length)fail('Beitrag nicht verfügbar. Bitte erneut öffnen.');
    return results;
  };
  function binding(post){
    const matches=bindings.filter(b=>b.id===post.id&&b.createdAt===post.createdAt);
    if(matches.length>1)fail('Bitte die Markenzuordnung prüfen.');
    if(!matches.length)return null;
    return {brandId:get(matches[0].brandId).id,assignedAt:matches[0].assignedAt};
  }
  async function assigned(id){
    const [post]=await postRows([id]);
    return binding(post)?.brandId??null;
  }
  async function commit(){
    // Stay below D1's row ceiling after encryption and base64 encoding.
    if(new TextEncoder().encode(JSON.stringify(library)).byteLength>1300000)
      fail('Wissensspeicher voll. Bitte Dokumente kürzen.');
    return record.save(library);
  }
  async function change(body){
    if(!body||body.version!==record.version)return null;
    const {action}=body;
    let id=body.brandId;
    if(action==='create'){
      if(brands.length>=24)fail('Bis zu 24 Marken möglich.');
      if(id!==undefined||body.copyLegacy&&!site.legacy)fail('Bitte das Wissen erneut öffnen.');
      id=crypto.randomUUID();
      const notes=body.copyLegacy===true?{...site.legacy,history:false}:{...empty};
      brands.push({id,name:label(body.name,brands),notes});
    }else if(action==='rename'){
      get(id).name=label(body.name,brands,id);
    }else if(action==='assign'){
      if(id!==null)get(id);
      const posts=await postRows(body.postIds);
      const assignedAt=new Date().toISOString();
      // Prune superseded/deleted bindings while saving, never on a read.
      const current=await env.DB.prepare('SELECT id,created_at AS createdAt FROM planner_posts WHERE owner_id=?').bind(owner).all();
      if(!Array.isArray(current.results))throw Error('Posts unavailable');
      const live=new Map(current.results.map(p=>[p.id,p.createdAt]));
      if(posts.some(p=>live.get(p.id)!==p.createdAt))fail('Beitrag geändert. Bitte erneut öffnen.');
      site.bindings=bindings.filter(b=>live.get(b.id)===b.createdAt&&!body.postIds.includes(b.id));
      if(id)for(const post of posts)site.bindings.push({...post,brandId:id,assignedAt});
    }else fail('Unbekannte Markenaktion.');
    const version=await commit();
    return version?{...summary(),version,brandId:id}:null;
  }
  async function save(notes,id){
    if(id===null)site.legacy=notes;
    else get(id).notes=notes;
    return commit();
  }
  function history(id){
    if(id===null)return examples(env,owner,origin);
    const brand=get(id);
    return scopedExamples(env,owner,bindings.filter(b=>b.brandId===brand.id));
  }
  return {summary,change,assigned,binding,save,version:record.version,
    notes:id=>id===null?site.legacy??empty:get(id).notes,
    examples:history,
    async context(id,postId,mode,query){
      const {notes}=get(id);
      if(postId!==null&&await assigned(postId)!==id)fail('Die Marke hat sich geändert. Bitte den Beitrag erneut öffnen.');
      if(mode==='describe')return null;
      if(mode==='audio')return notes.terms.trim();
      const data=Object.fromEntries(Object.keys(limits).filter(k=>notes[k].trim()).map(k=>[k,notes[k].trim()]));
      const identity=identityReference(notes.identity,mode==='visual');
      if(identity)data.identity=identity;
      const documents=relevantDocuments(notes.documents,query);
      if(documents.length)data.documents=documents;
      if(mode==='text'&&notes.history){
        const {examples:posts}=await history(id);
        if(posts.length)data.styleExamples=posts;
      }
      return Object.keys(data).length?data:null;
    }};
}
