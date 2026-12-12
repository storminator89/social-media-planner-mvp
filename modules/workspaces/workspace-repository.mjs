const savedKind=k=>['planner_image','planner_video'].includes(k);
const kindType=(k,t)=>(k==='planner_image'?['image/png','image/jpeg','image/webp']:k==='planner_video'?['video/mp4','video/webm']:[]).includes(t);
import {WORKSPACE_SCHEMA_VERSION,WORKSPACE_PROTOCOL_VERSION,WORKSPACE_PAYLOAD_VERSIONS,WORKSPACE_LIMITS,WorkspaceError,fail,ownerId,mutationId,saveSnapshot,discardSnapshot,payloadSnapshot,text,id,freeze,hash} from './workspace-domain.mjs';
const databaseSites=new WeakMap(),repositories=new WeakSet();
// Use the same supported versions for preflight, update and discard. Keep the
// check inside each mutation in case another editor has upgraded the record.
const versionGuard=`(CASE WHEN json_valid(payload_json) THEN (
 json_type(payload_json,'$.schemaVersion') IS NULL OR (
  ? >= json_extract(payload_json,'$.schemaVersion') AND json_type(payload_json,'$.schemaVersion')='integer'
  AND json_extract(payload_json,'$.schemaVersion') IN (${WORKSPACE_PAYLOAD_VERSIONS.join(',')})
 )) ELSE 0 END)`;
export function isWorkspaceRepository(value){return repositories.has(value);}
export const WORKSPACE_POLICY=Object.freeze({activeLimit:20,totalLimit:100,maxPayloadBytes:131072,resumeWindowMs:2592000000,automaticDeletion:false,totalLimitIsLifetime:true,retainedAfterClosure:true});
export class EditorWorkspaceRepository{
 #db;#site;#clock;
 constructor(db,{siteId,clock=Date.now}={}){if(!db?.prepare||!db?.batch||typeof clock!=='function')fail('WORKSPACE_CONFIG_INVALID',503);try{ownerId(siteId);}catch{fail('WORKSPACE_CONFIG_INVALID',503);}if(databaseSites.has(db)&&databaseSites.get(db)!==siteId)fail('WORKSPACE_DATABASE_SITE_MISMATCH',503);databaseSites.set(db,siteId);this.#db=db;this.#site=siteId;this.#clock=clock;repositories.add(this);}
 #now(){let value;try{value=this.#clock();}catch{fail('WORKSPACE_CLOCK_INVALID',503);}if(!Number.isSafeInteger(value)||value<0||value>Number.MAX_SAFE_INTEGER-WORKSPACE_LIMITS.retentionMs)fail('WORKSPACE_CLOCK_INVALID',503);return value;}
 #stmt(sql,...values){try{return this.#db.prepare(sql).bind(...values);}catch{fail('WORKSPACE_STORAGE_UNAVAILABLE',503);}}
 async #batch(statements){try{const results=await this.#db.batch(statements);if(!Array.isArray(results)||results.length!==statements.length||results.some(r=>!r||r.success===false||!Array.isArray(r.results)))throw Error();return results;}catch{fail('WORKSPACE_STORAGE_UNCERTAIN',503);}}
 #scope(owner){return[this.#site,owner];}
 #expire(owner,now){return this.#stmt("UPDATE planner_editor_workspaces SET state='expired',revision=revision+1,last_write_id=NULL,last_write_hash=NULL,last_operation='expire',updated_at_ms=? WHERE site_id=? AND owner_id=? AND state='active' AND expires_at_ms<=?",now,...this.#scope(owner),now);}
 #selection(){return"SELECT w.*,(SELECT json_group_array(json_object('index',j.key,'id',r.id,'name',r.filename,'type',r.mime_type,'alt',r.alt_text)) FROM json_each(CASE WHEN json_valid(w.payload_json) THEN json_extract(w.payload_json,'$.mediaItems') ELSE '[]' END) j LEFT JOIN planner_media r ON r.owner_id=w.owner_id AND r.id=json_extract(j.value,'$.id') WHERE json_extract(j.value,'$.kind') IN ('planner_image','planner_video')) AS resolved_media_items,m.id AS resolved_media_id,m.filename AS resolved_media_name,m.mime_type AS resolved_media_type,m.alt_text AS resolved_media_alt,(SELECT revision FROM planner_profiles p WHERE p.owner_id=w.owner_id) AS current_planner_revision,CASE WHEN w.source_post_id IS NULL THEN NULL ELSE EXISTS(SELECT 1 FROM planner_posts p WHERE p.owner_id=w.owner_id AND p.id=w.source_post_id) END AS source_exists FROM planner_editor_workspaces w LEFT JOIN planner_media m ON m.owner_id=w.owner_id AND m.id=w.media_id";}
 #selectOne(owner,id){return this.#stmt(this.#selection()+' WHERE w.site_id=? AND w.owner_id=? AND w.workspace_id=?',...this.#scope(owner),id);}
 #capacity(owner,now){return this.#stmt("SELECT count(*) AS total,coalesce(sum(CASE WHEN state='active' AND expires_at_ms>? THEN 1 ELSE 0 END),0) AS active FROM planner_editor_workspaces WHERE site_id=? AND owner_id=?",now,...this.#scope(owner));}
 #capacityDTO(row){return{active:Number(row.active),total:Number(row.total),activeRemaining:Math.max(0,WORKSPACE_LIMITS.active-Number(row.active)),totalRemaining:Math.max(0,WORKSPACE_LIMITS.total-Number(row.total))};}
 async #preflight(owner,s,media=false){
  const statements=[this.#selectOne(owner,s.workspaceId)];
  if(media)statements.push(this.#stmt("SELECT m.id,m.filename,m.mime_type,m.alt_text FROM planner_media m WHERE m.owner_id=? AND m.id IN (SELECT json_extract(value,'$.id') FROM json_each(?) WHERE json_extract(value,'$.kind') IN ('planner_image','planner_video'))",owner,JSON.stringify(s.payload.mediaItems)));
  const results=await this.#batch(statements),row=results[0].results[0];if(row)this.#checkVersion(row,s.schemaVersion);
  const metadata=[];if(media){const rows=results[1].results;for(const slot of s.payload.mediaItems){if(!savedKind(slot.kind))continue;const m=rows.find(m=>m.id===slot.id);try{if(!m||m.mime_type!==slot.type||!kindType(slot.kind,m.mime_type))throw Error();metadata.push({id:id(m.id),name:text(m.filename,255),alt:text(m.alt_text,2000),type:m.mime_type});}catch{fail('WORKSPACE_MEDIA_UNAVAILABLE',400);}}}
  return {payload:row?.payload_json??null,metadata};
 }
 #mediaGuard(s,owner,metadata=[]){
  if(s.schemaVersion===1){const media=s.payload.media?.id??null;return {sql:"(? IS NULL OR EXISTS(SELECT 1 FROM planner_media WHERE owner_id=? AND id=? AND mime_type IN ('image/png','image/jpeg','image/webp')))",values:[media,owner,media]};}
  // One bounded JSON bind guards every preflight metadata row atomically.
  // IS comparisons also reject NULL drift; no per-image parameter expansion.
  const metadataGuard="NOT EXISTS(SELECT 1 FROM json_each(?) j LEFT JOIN planner_media m ON m.owner_id=? AND m.id=json_extract(j.value,'$.id') WHERE m.id IS NULL OR m.filename IS NOT json_extract(j.value,'$.name') OR m.alt_text IS NOT json_extract(j.value,'$.alt') OR m.mime_type IS NOT json_extract(j.value,'$.type'))";
  // v5 video references are read-only snapshots. Enforce canonical metadata on
  // new writes, while an exact retry can still reconcile a previously committed
  // write if the catalog has since changed.
  const videoFields=s.schemaVersion===5?` OR (json_extract(j.value,'$.kind')='planner_video'
    AND (m.filename IS NOT json_extract(j.value,'$.name') OR m.alt_text IS NOT json_extract(j.value,'$.alt')))`:'';
  const slotGuard=`NOT EXISTS(SELECT 1 FROM json_each(?) j
   LEFT JOIN planner_media m ON m.owner_id=? AND m.id=json_extract(j.value,'$.id')
   WHERE json_extract(j.value,'$.kind') IN ('planner_image','planner_video') AND (
    m.id IS NULL OR NOT (
     (json_extract(j.value,'$.kind')='planner_image' AND m.mime_type IN ('image/png','image/jpeg','image/webp')) OR
     (json_extract(j.value,'$.kind')='planner_video' AND m.mime_type IN ('video/mp4','video/webm'))
    ) OR m.mime_type IS NOT json_extract(j.value,'$.type') OR length(m.filename)>255 OR length(m.alt_text)>2000
    ${videoFields}
   ))`;
  return {sql:metadataGuard+' AND '+slotGuard,values:[JSON.stringify(metadata),owner,JSON.stringify(s.payload.mediaItems),owner]};
 }
 #diagnostics(owner,s,now,g=this.#mediaGuard(s,owner)){return this.#stmt(`SELECT (? IS NULL OR EXISTS(SELECT 1 FROM planner_posts WHERE owner_id=? AND id=?)) AS source_ok,(${g.sql}) AS media_ok,(SELECT count(*) FROM planner_editor_workspaces WHERE site_id=? AND owner_id=?) AS total,(SELECT count(*) FROM planner_editor_workspaces WHERE site_id=? AND owner_id=? AND state='active' AND expires_at_ms>?) AS active`,s.sourcePostId,owner,s.sourcePostId,...g.values,...this.#scope(owner),...this.#scope(owner),now);}
 #checkVersion(row,version){let p;try{p=JSON.parse(row.payload_json);}catch{fail('WORKSPACE_RECORD_INVALID',503);}if(row.schema_version!==1||(p&&Object.hasOwn(p,'schemaVersion')&&(!WORKSPACE_PAYLOAD_VERSIONS.includes(p.schemaVersion)||version<p.schemaVersion)))fail('WORKSPACE_SCHEMA_CHANGED',409);try{const valid=payloadSnapshot(p);if(valid.schemaVersion>=2?row.media_id!==null:row.media_id!==(valid.media?.id??null))throw Error();}catch{fail('WORKSPACE_RECORD_INVALID',503);}}
 #details(row){return row?{workspaceId:row.workspace_id,currentRevision:row.revision,state:row.state,writeId:row.last_write_id,lastOperation:row.last_operation}:undefined;}
 #dto(row){if(row.schema_version!==WORKSPACE_SCHEMA_VERSION)fail('WORKSPACE_SCHEMA_CHANGED',409);let payload;try{payload=payloadSnapshot(JSON.parse(row.payload_json));}catch{fail('WORKSPACE_RECORD_INVALID',503);}let resolvedMedia=null,resolvedMediaItems=null,mediaMetadataConflict=false;if(payload.schemaVersion>=2){
 if(row.media_id!==null)fail('WORKSPACE_RECORD_INVALID',503);
 try{const rows=JSON.parse(row.resolved_media_items);const saved=payload.mediaItems.map((m,i)=>({m,i})).filter(x=>savedKind(x.m.kind));if(!Array.isArray(rows)||rows.length!==saved.length)throw Error();const byIndex=new Map(rows.map(m=>[m.index,m]));if(byIndex.size!==rows.length)throw Error();resolvedMediaItems=payload.mediaItems.map((m,i)=>{if(m.kind==='local_omitted')return null;const r=byIndex.get(i);if(!r||r.id!==m.id||r.type!==m.type||!kindType(m.kind,r.type))throw Error();const dto={id:id(r.id),url:'/api/planner/media/'+r.id,alt:text(r.alt,2000),name:text(r.name,255),type:r.type};if(dto.alt!==m.alt||dto.name!==m.name||dto.type!==m.type)mediaMetadataConflict=true;return dto;});}catch{fail('WORKSPACE_MEDIA_UNAVAILABLE',503);}
 }else if(payload.media){try{if(row.media_id!==payload.media.id||row.resolved_media_id!==payload.media.id||!['image/png','image/jpeg','image/webp'].includes(row.resolved_media_type))throw Error();resolvedMedia={id:id(row.resolved_media_id),url:'/api/planner/media/'+row.resolved_media_id,alt:text(row.resolved_media_alt,2000),name:text(row.resolved_media_name,255),type:row.resolved_media_type};}catch{fail('WORKSPACE_MEDIA_UNAVAILABLE',503);}}else if(row.media_id!==null)fail('WORKSPACE_RECORD_INVALID',503);return freeze({workspaceId:row.workspace_id,revision:row.revision,state:row.state,writeId:row.last_write_id,sourcePostId:row.source_post_id,basePlannerRevision:row.base_planner_revision,currentPlannerRevision:row.current_planner_revision??0,sourceExists:row.source_exists===null?null:!!row.source_exists,createdAtMs:row.created_at_ms,updatedAtMs:row.updated_at_ms,expiresAtMs:row.expires_at_ms,...(payload.schemaVersion>=2?{resolvedMediaItems,mediaMetadataConflict}:{resolvedMedia,mediaMetadataConflict:!!resolvedMedia&&resolvedMedia.alt!==payload.media.alt}),payload});}
 async list(owner){ownerId(owner);const now=this.#now();const r=await this.#batch([this.#expire(owner,now),this.#stmt(this.#selection()+" WHERE w.site_id=? AND w.owner_id=? AND w.state='active' AND w.expires_at_ms>? ORDER BY w.updated_at_ms DESC,w.workspace_id",...this.#scope(owner),now),this.#capacity(owner,now)]);const workspaces=(r[1]?.results??[]).map(row=>{const dto=this.#dto(row),{payload,resolvedMedia,resolvedMediaItems,...summary}=dto;return{...summary,title:payload.title,preview:payload.text.slice(0,160).replace(/[\uD800-\uDBFF]$/,'')};});return freeze({schemaVersion:WORKSPACE_PROTOCOL_VERSION,policy:WORKSPACE_POLICY,capacity:this.#capacityDTO(r[2].results[0]),workspaces});}
 async load(owner,id){ownerId(owner);mutationId(id);const now=this.#now(),r=await this.#batch([this.#expire(owner,now),this.#selectOne(owner,id)]),row=r[1]?.results?.[0];if(!row)fail('WORKSPACE_NOT_FOUND',404);if(row.state!=='active')fail('WORKSPACE_CLOSED',410,this.#details(row));return freeze({schemaVersion:JSON.parse(row.payload_json).schemaVersion??1,workspace:this.#dto(row)});}
 async save(owner,input){ownerId(owner);const s=saveSnapshot(input),payloadJSON=JSON.stringify(s.payload);const digest=await hash(JSON.stringify(['editor-workspace-save-v1',this.#site,owner,s]));const now=this.#now(),expiry=now+WORKSPACE_LIMITS.retentionMs,media=s.payload.media?.id??null;
  const prior=(s.expectedRevision>0||s.schemaVersion>=2)?await this.#preflight(owner,s,s.schemaVersion>=2):{payload:null,metadata:[]};
  const g=this.#mediaGuard(s,owner,prior.metadata),mediaGuard=g.sql;
  // Presence, not truthiness: even an explicit all-null context cannot be
  // downgraded by an older client. This predicate executes inside the CAS.
  const planningGuard="(?=1 OR CASE WHEN json_valid(payload_json) THEN json_type(payload_json,'$.planning') IS NULL ELSE 0 END)";
  let mutation;if(s.expectedRevision===0){mutation=this.#stmt(`INSERT INTO planner_editor_workspaces(site_id,owner_id,workspace_id,schema_version,revision,state,source_post_id,base_planner_revision,payload_json,media_id,last_write_id,last_write_hash,last_operation,created_at_ms,updated_at_ms,expires_at_ms) SELECT ?,?,?,1,1,'active',?,?,?,?,?,?,'save',?,?,? WHERE (? IS NULL OR EXISTS(SELECT 1 FROM planner_posts WHERE owner_id=? AND id=?)) AND ${mediaGuard} AND (SELECT count(*) FROM planner_editor_workspaces WHERE site_id=? AND owner_id=?)<100 AND (SELECT count(*) FROM planner_editor_workspaces WHERE site_id=? AND owner_id=? AND state='active' AND expires_at_ms>?)<20 ON CONFLICT(site_id,owner_id,workspace_id) DO NOTHING`,...this.#scope(owner),s.workspaceId,s.sourcePostId,s.basePlannerRevision,payloadJSON,media,s.writeId,digest,now,now,expiry,s.sourcePostId,owner,s.sourcePostId,...g.values,...this.#scope(owner),...this.#scope(owner),now);}
  else mutation=this.#stmt(`UPDATE planner_editor_workspaces SET revision=revision+1,payload_json=?,media_id=?,last_write_id=?,last_write_hash=?,last_operation='save',updated_at_ms=?,expires_at_ms=? WHERE site_id=? AND owner_id=? AND workspace_id=? AND schema_version=1 AND state='active' AND expires_at_ms>? AND revision=? AND source_post_id IS ? AND base_planner_revision IS ? AND (last_write_id IS NULL OR last_write_id!=?) AND ${mediaGuard} AND ${planningGuard} AND payload_json IS ? AND ${versionGuard}`,payloadJSON,media,s.writeId,digest,now,expiry,...this.#scope(owner),s.workspaceId,now,s.expectedRevision,s.sourcePostId,s.basePlannerRevision,s.writeId,...g.values,Object.hasOwn(s.payload,'planning')?1:0,prior.payload,s.schemaVersion);
  // Success and reconciliation read the row inside the SAME transaction.
  const r=await this.#batch([this.#expire(owner,now),mutation,this.#selectOne(owner,s.workspaceId),this.#diagnostics(owner,s,now,g)]),row=r[2]?.results?.[0],diag=r[3]?.results?.[0];
  if(row?.state==='active'&&row.revision===s.expectedRevision+1&&row.last_operation==='save'&&row.last_write_id===s.writeId&&row.last_write_hash===digest)return freeze({schemaVersion:JSON.parse(row.payload_json).schemaVersion??1,workspace:this.#dto(row)});
  if(row&&row.state!=='active')fail('WORKSPACE_CLOSED',410,this.#details(row));
  if(row)this.#checkVersion(row,s.schemaVersion);
  if(row&&!Object.hasOwn(s.payload,'planning')){let stored;try{stored=JSON.parse(row.payload_json);}catch{fail('WORKSPACE_RECORD_INVALID',503);}if(stored&&Object.hasOwn(stored,'planning'))fail('WORKSPACE_SCHEMA_CHANGED',409);}
  if(row?.last_write_id===s.writeId)fail('WORKSPACE_WRITE_ID_REUSED',409,this.#details(row));
  if(row&&row.revision!==s.expectedRevision)fail('WORKSPACE_CONFLICT',409,this.#details(row));
  if(row&&(row.source_post_id!==s.sourcePostId||row.base_planner_revision!==s.basePlannerRevision))fail('WORKSPACE_SOURCE_CHANGED',409,this.#details(row));
  if(!diag?.media_ok)fail('WORKSPACE_MEDIA_UNAVAILABLE',400);
  if(!row&&s.expectedRevision===0&&!diag?.source_ok)fail('WORKSPACE_SOURCE_UNAVAILABLE',404);
  if(!row&&s.expectedRevision===0&&(Number(diag?.total)>=100||Number(diag?.active)>=20))fail('WORKSPACE_CAPACITY_REACHED',409,{capacity:this.#capacityDTO(diag)});
  if(!row)fail(s.expectedRevision===0?'WORKSPACE_STORAGE_UNCERTAIN':'WORKSPACE_CONFLICT',s.expectedRevision===0?503:409);
  fail('WORKSPACE_CONFLICT',409,this.#details(row));
 }
 async discard(owner,input){ownerId(owner);const s=discardSnapshot(input),digest=await hash(JSON.stringify(['editor-workspace-discard-v1',this.#site,owner,s])),now=this.#now();const prior=await this.#preflight(owner,s);const r=await this.#batch([this.#expire(owner,now),this.#stmt(`UPDATE planner_editor_workspaces SET state='discarded',revision=revision+1,last_write_id=?,last_write_hash=?,last_operation='discard',updated_at_ms=? WHERE site_id=? AND owner_id=? AND workspace_id=? AND state='active' AND expires_at_ms>? AND revision=? AND (last_write_id IS NULL OR last_write_id!=?) AND schema_version=1 AND payload_json IS ? AND ${versionGuard}`,s.writeId,digest,now,...this.#scope(owner),s.workspaceId,now,s.expectedRevision,s.writeId,prior.payload,s.schemaVersion),this.#selectOne(owner,s.workspaceId)]),row=r[2]?.results?.[0];
  if(row?.state==='discarded'&&row.revision===s.expectedRevision+1&&row.last_operation==='discard'&&row.last_write_id===s.writeId&&row.last_write_hash===digest)return freeze({schemaVersion:s.schemaVersion,workspace:{workspaceId:row.workspace_id,revision:row.revision,state:'discarded',writeId:row.last_write_id,lastOperation:'discard',updatedAtMs:row.updated_at_ms,expiresAtMs:row.expires_at_ms}});
  if(!row)fail('WORKSPACE_NOT_FOUND',404);this.#checkVersion(row,s.schemaVersion);if(row.state!=='active')fail('WORKSPACE_CLOSED',410,this.#details(row));if(row.last_write_id===s.writeId)fail('WORKSPACE_WRITE_ID_REUSED',409,this.#details(row));fail('WORKSPACE_CONFLICT',409,this.#details(row));
 }
}
