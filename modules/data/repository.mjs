import {validateScheduleChanges,scheduleRestoreDigest} from '../workflows/posting-schedules.mjs';
import {PlannerError,LIMITS,DATA_SCHEMA_VERSION,validateState,planningBytes} from './domain.mjs';
const now=()=>new Date().toISOString();
const capabilities=hasBucket=>({durableStorage:'d1',mediaStorage:hasBucket?'r2':null,uploads:hasBucket,automaticPublishing:false,externalAccountsConnected:false,limits:LIMITS});
function mediaDTO(m){return{id:m.id,filename:m.filename,mimeType:m.mime_type,size:m.byte_size,altText:m.alt_text,createdAt:m.created_at,url:`/api/planner/media/${encodeURIComponent(m.id)}`};}
function resultRows(result){return result.results??[];}
// Compare canonical persisted fields only. An unrelated change must not reorder the archive.
const postValues=p=>[p.id,p.title,p.body,p.stage,JSON.stringify(p.tags),p.cover,p.scheduledAt,p.timezone,p.createdAt,
  p.scheduleBinding===null?null:JSON.stringify(p.scheduleBinding)];
const variantValues=(v,postId)=>[v.id,postId,v.channelId,v.body,v.inheritsBody?1:0,v.format,v.status,v.scheduledAt,
  v.timezone,v.publishedAt,v.publishedUrl,v.statusNote,JSON.stringify(v.mediaIds)];
function changedPosts(previous,next){
  const before=new Map(previous.map(p=>[p.id,p]));
  const modified=[];
  for(const p of next){
    const old=before.get(p.id);
    if(!old){modified.push(p);continue;}
    const variants=new Map(old.variants.map(v=>[v.id,v]));
    if(JSON.stringify(postValues(p))!==JSON.stringify(postValues(old)) ||
       variants.size!==p.variants.length || p.variants.some(v=>{
         const other=variants.get(v.id);
         return !other||JSON.stringify(variantValues(v,p.id))!==JSON.stringify(variantValues(other,p.id));
       })) modified.push(p);
  }
  return modified;
}

// D1 has a per-statement parameter limit. Pack a bounded group of rows into
// one JSON binding. The outer batch still commits or rolls back as a unit.
function insertRows(repo,statements,table,columns,rows,owner,token,guard){
  const fields=columns.map((_,i)=>"json_extract(item.value,'$["+i+"]')").join(',');
  const sql='INSERT INTO '+table+' (owner_id,'+columns.join(',')+') SELECT ?,'+fields+
    ' FROM json_each(?) AS item WHERE '+guard;
  let packed=[],bytes=0;
  const encoder=new TextEncoder();
  const flush=()=>{if(packed.length)statements.push(repo.stmt(sql,owner,'['+packed.join(',')+']',owner,token));packed=[];bytes=0;};
  for(const row of rows){
    const value=JSON.stringify(row);
    const size=encoder.encode(value).length+1;
    if(bytes+size>512*1024)flush();
    packed.push(value);bytes+=size;
  }
  flush();
}

/** D1 binding only. All identifiers are static SQL; all user input is bound. */
export class PlannerRepository {
  constructor(db,{hasBucket=false,activeOnly=false}={}){if(!db?.prepare||!db?.batch)throw new PlannerError(503,'STORAGE_UNAVAILABLE','Dauerhafter Speicher ist noch nicht verfügbar.');this.db=db;this.hasBucket=hasBucket;this.activeOnly=activeOnly;}
  stmt(sql,...values){return this.db.prepare(sql).bind(...values);}
  readStatements(owner,acknowledge=[]){
    // The active editor never round-trips the archive. A write receipt includes
    // just the posts moved in this transaction so the client can verify them.
    const extra=this.activeOnly&&acknowledge.length?[JSON.stringify(acknowledge)]:[];
    const filter=this.activeOnly?" AND (stage<>'archived'"+(extra.length?' OR id IN (SELECT value FROM json_each(?))':'')+')':'';
    const variantFilter=this.activeOnly?' AND post_id IN (SELECT id FROM planner_posts WHERE owner_id=?'+filter+')':'';
    const count=this.activeOnly?",(SELECT count(*) FROM planner_posts WHERE owner_id=planner_profiles.owner_id AND stage='archived') AS archive_count":'';
    return [
      this.stmt('SELECT revision,timezone,locale,updated_at'+count+' FROM planner_profiles WHERE owner_id = ?',owner),
      this.stmt('SELECT * FROM planner_channels WHERE owner_id = ? ORDER BY name,id',owner),
      this.stmt('SELECT * FROM planner_posts WHERE owner_id = ?'+filter+' ORDER BY created_at DESC,id',owner,...extra),
      this.stmt('SELECT *, inherits_body AS inheritance_verified FROM planner_variants WHERE owner_id = ?'+variantFilter+' ORDER BY id',owner,...(this.activeOnly?[owner,...extra]:[])),
      this.stmt('SELECT * FROM planner_media WHERE owner_id = ? ORDER BY created_at DESC,id',owner),
      this.stmt("SELECT post_id,payload_digest,expires_at FROM planner_schedule_undo WHERE owner_id=? AND expires_at>CAST(strftime('%s','now') AS INTEGER) ORDER BY post_id",owner)
    ];}
  async load(owner){return this.decodeSnapshot(await this.db.batch(this.readStatements(owner)));}
  async archivePage(owner,input){
    const {revision,offset=0,channel='all',tag='',query=''}=input??{};
    if(!Number.isSafeInteger(revision)||revision<0||!Number.isSafeInteger(offset)||offset<0||
       typeof channel!=='string'||channel.length>100||typeof tag!=='string'||tag.length>60||
       typeof query!=='string'||query.length>256)throw new PlannerError(400,'INVALID_ARCHIVE_FILTER','Ungültiger Archivfilter.');
    const limit=12;
    const filters=["p.owner_id=?","p.stage='archived'"],args=[owner];
    if(channel!=='all'){
      filters.push('EXISTS (SELECT 1 FROM planner_variants v WHERE v.owner_id=p.owner_id AND v.post_id=p.id AND v.channel_id=?)');args.push(channel);
    }
    if(tag){filters.push('EXISTS (SELECT 1 FROM json_each(p.tags_json) WHERE value=?)');args.push(tag);}
    if(query.trim()){
      const fold=field=>"lower(replace(replace(replace(replace("+field+",'Ä','ä'),'Ö','ö'),'Ü','ü'),'ẞ','ß'))";
      const needle=query.trim().toLocaleLowerCase('de');
      filters.push("(instr("+fold("p.title||char(10)||p.body||char(10)||p.tags_json")+",?)>0 OR EXISTS (SELECT 1 FROM planner_variants v WHERE v.owner_id=p.owner_id AND v.post_id=p.id AND instr("+fold('v.body')+",?)>0))");
      args.push(needle,needle);
    }
    const from=' FROM planner_posts p WHERE '+filters.join(' AND ');
    const page=from+' ORDER BY p.updated_at DESC,p.id LIMIT ? OFFSET ?';
    const [profile,count,posts,variants,labels]=await this.db.batch([
      this.stmt('SELECT revision FROM planner_profiles WHERE owner_id=?',owner),
      this.stmt('SELECT count(*) AS total'+from,...args),
      this.stmt('SELECT p.*'+page,...args,limit,offset),
      this.stmt('SELECT * FROM planner_variants WHERE owner_id=? AND post_id IN (SELECT p.id'+page+') ORDER BY id',owner,...args,limit,offset),
      this.stmt("SELECT DISTINCT item.value AS tag FROM planner_posts p, json_each(p.tags_json) item WHERE p.owner_id=? AND p.stage='archived' ORDER BY tag LIMIT 500",owner)
    ]);
    if((profile.results[0]?.revision??0)!==revision)throw new PlannerError(409,'REVISION_CONFLICT','Planung geändert. Bitte neu laden.');
    const empty={results:[]};
    return {revision,total:count.results[0].total,offset,limit,tags:labels.results.map(row=>row.tag),
      posts:this.decodeSnapshot([profile,empty,posts,variants,empty,empty]).posts};
  }
  async loadRevision(owner){
    const row=await this.stmt('SELECT revision FROM planner_profiles WHERE owner_id=?',owner).first();
    // Only an absent profile is the empty planner. An invalid read must not confirm a revision.
    if(row===null)return 0;
    if(!Number.isSafeInteger(row?.revision)||row.revision<0)throw new PlannerError(503,'REVISION_UNAVAILABLE','Die Planerversion ist nicht verfügbar.');
    return row.revision;
  }
  async loadPost(owner,id){
    const [profile,posts,variants]=await this.db.batch([
      this.stmt('SELECT revision,timezone,locale,updated_at FROM planner_profiles WHERE owner_id=?',owner),
      this.stmt('SELECT * FROM planner_posts WHERE owner_id=? AND id=?',owner,id),
      this.stmt('SELECT * FROM planner_variants WHERE owner_id=? AND post_id=? ORDER BY id',owner,id)
    ]);
    const empty={results:[]};
    const snapshot=this.decodeSnapshot([profile,empty,posts,variants,empty,empty]);
    return {revision:snapshot.revision,post:snapshot.posts[0]??null};
  }
  decodeSnapshot(results){
    const [profiles,cs,ps,vs,ms,proofs]=results.map(resultRows);const profile=profiles[0];
    const byPost=new Map();const postBodies=new Map(ps.map(p=>[p.id,p.body]));
    for(const v of vs){const list=byPost.get(v.post_id)??[];list.push({id:v.id,channelId:v.channel_id,body:v.inherits_body?postBodies.get(v.post_id):v.body,inheritsBody:!!v.inherits_body,format:v.format,status:v.status,scheduledAt:v.scheduled_at,timezone:v.timezone,publishedAt:v.published_at,publishedUrl:v.published_url,statusNote:v.status_note,mediaIds:JSON.parse(v.media_ids_json)});byPost.set(v.post_id,list);}
    return {schemaVersion:DATA_SCHEMA_VERSION,revision:profile?.revision??0,settings:{timezone:profile?.timezone??'UTC',locale:profile?.locale??'de-DE'},channels:cs.map(c=>({id:c.id,platform:c.platform,name:c.name,handle:c.handle,color:c.color,enabled:!!c.enabled,connectionStatus:c.connection_status,postingSchedule:c.posting_schedule_json===null?null:JSON.parse(c.posting_schedule_json)})),posts:ps.map(p=>({id:p.id,scheduleBinding:p.schedule_binding_json===null?null:JSON.parse(p.schedule_binding_json),title:p.title,body:p.body,stage:p.stage,tags:JSON.parse(p.tags_json),cover:p.cover,scheduledAt:p.scheduled_at,timezone:p.timezone,createdAt:p.created_at,updatedAt:p.updated_at,variants:byPost.get(p.id)??[]})),media:ms.map(mediaDTO),restoreProofs:proofs.map(proof=>({postId:proof.post_id,payloadDigest:proof.payload_digest,expiresAt:proof.expires_at})),capabilities:{...capabilities(this.hasBucket),...(this.activeOnly?{archiveCount:profile?.archive_count??0}:{})},updatedAt:profile?.updated_at??null};
  }
  async save(owner,input){
    const updatedAt=now();const state=validateState(input,updatedAt);
    if(planningBytes(state,this.activeOnly)>LIMITS.planBytes)
      throw new PlannerError(413,'PAYLOAD_TOO_LARGE','Die aktive Planung ist zu groß. Bitte Beiträge archivieren.');
    const previous=await this.load(owner);
    if(previous.revision!==state.revision)throw new PlannerError(409,'REVISION_CONFLICT','Der Planer wurde inzwischen geändert. Bitte neu laden.');
    const seconds=Math.floor(Date.parse(updatedAt)/1000);
    const proofs=resultRows(await this.stmt('SELECT post_id,payload_digest,expires_at FROM planner_schedule_undo WHERE owner_id=? AND expires_at>?',owner,seconds).all());
    const verifiedRestores=[];
    for(const post of state.posts){if(!post.scheduleBinding||previous.posts.some(old=>old.id===post.id))continue;const proof=proofs.find(item=>item.post_id===post.id);if(proof&&proof.payload_digest===await scheduleRestoreDigest(post))verifiedRestores.push(proof);}
    try{validateScheduleChanges(state,previous,updatedAt,{verifiedRestoreIds:verifiedRestores.map(proof=>proof.post_id)});}catch(error){throw new PlannerError(error.code==='REVISION_CONFLICT'?409:400,error.code??'INVALID_SCHEDULE',error.message,error.detail);}
    const mediaIds=new Set(previous.media.map(m=>m.id));
    for(const p of state.posts)for(const v of p.variants)for(const id of v.mediaIds)if(!mediaIds.has(id))throw new PlannerError(400,'UNKNOWN_MEDIA','Mindestens ein Medium gehört nicht zu deinem Planer.');
    const token=crypto.randomUUID();
    const guard='EXISTS (SELECT 1 FROM planner_profiles WHERE owner_id=? AND write_token=?)';
    // One JSON argument keeps bulk Undo below D1's per-statement binding limit.
    const restoreGuards=verifiedRestores.length?" AND NOT EXISTS (SELECT 1 FROM json_each(?) AS restore WHERE NOT EXISTS (SELECT 1 FROM planner_schedule_undo AS proof WHERE proof.owner_id=? AND proof.post_id=json_extract(restore.value,'$.postId') AND proof.payload_digest=json_extract(restore.value,'$.digest') AND proof.expires_at>CAST(strftime('%s','now') AS INTEGER)))":'';
    const restoreArgs=verifiedRestores.length?[JSON.stringify(verifiedRestores.map(proof=>({postId:proof.post_id,digest:proof.payload_digest}))),owner]:[];
    const statements=[
      this.stmt("INSERT INTO planner_profiles (owner_id,revision,timezone,locale,updated_at) VALUES (?,0,'UTC','de-DE',?) ON CONFLICT(owner_id) DO NOTHING",owner,updatedAt),
      this.stmt('UPDATE planner_profiles SET revision=revision+1,timezone=?,locale=?,write_token=?,updated_at=? WHERE owner_id=? AND revision=?'+restoreGuards,state.settings.timezone,state.settings.locale,token,updatedAt,owner,state.revision,...restoreArgs),
      this.stmt('DELETE FROM planner_schedule_undo WHERE owner_id=? AND expires_at<=? AND '+guard,owner,seconds,owner,token)
    ];
    const presentIds=new Set(state.posts.map(post=>post.id));
    const previousIds=new Set(previous.posts.map(post=>post.id));
    const archived=state.posts.filter(p=>p.stage==='archived').map(p=>p.id);
    if(this.activeOnly&&archived.some(id=>!previousIds.has(id)))throw new PlannerError(409,'ARCHIVE_CHANGED','Nur vorhandene Beiträge können archiviert werden.');
    const changed=changedPosts(previous.posts,state.posts);
    const removed=previous.posts.filter(p=>!presentIds.has(p.id));
    if(!this.activeOnly&&removed.some(p=>p.stage==='archived'))
      throw new PlannerError(409,'ARCHIVE_CHANGED','Archiv unvollständig. Bitte neu laden.');
    if(this.activeOnly){
      const added=changed.filter(p=>!previousIds.has(p.id)).map(p=>p.id);
      if(added.length&&await this.stmt("SELECT 1 FROM planner_posts WHERE owner_id=? AND stage='archived' AND id IN (SELECT value FROM json_each(?)) LIMIT 1",owner,JSON.stringify(added)).first())
        throw new PlannerError(409,'ARCHIVE_CHANGED','Beitrag bereits archiviert. Bitte neu laden.');
    }
    const deletedIds=removed.map(p=>p.id).concat(changed.filter(p=>previousIds.has(p.id)).map(p=>p.id));
    const undo=[];
    for(const old of removed)if(old.scheduleBinding)undo.push([old.id,await scheduleRestoreDigest(old),seconds,seconds+60]);
    if(undo.length)statements.push(this.stmt(`INSERT INTO planner_schedule_undo (owner_id,post_id,payload_digest,deleted_at,expires_at)
      SELECT ?,json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]') FROM json_each(?) WHERE ${guard}
      ON CONFLICT(owner_id,post_id) DO UPDATE SET payload_digest=excluded.payload_digest,deleted_at=excluded.deleted_at,expires_at=excluded.expires_at`,owner,JSON.stringify(undo),owner,token));
    statements.push(this.stmt('DELETE FROM planner_schedule_undo WHERE owner_id=? AND post_id IN (SELECT value FROM json_each(?)) AND '+guard,owner,JSON.stringify([...presentIds]),owner,token));
    statements.push(this.stmt('DELETE FROM planner_schedule_undo WHERE owner_id=? AND post_id IN (SELECT post_id FROM planner_schedule_undo WHERE owner_id=? ORDER BY deleted_at DESC,post_id DESC LIMIT -1 OFFSET 100) AND '+guard,owner,owner,owner,token));
    // Delete changed groups before reinserting, including both sides of any
    // moved variant. Never delete an unseen archived row or a different owner.
    if(deletedIds.length)statements.push(this.stmt('DELETE FROM planner_posts WHERE owner_id=? AND id IN (SELECT value FROM json_each(?)) AND '+guard,owner,JSON.stringify(deletedIds),owner,token));
    const ids=JSON.stringify(state.channels.map(c=>c.id));
    statements.push(this.stmt('DELETE FROM planner_channels WHERE owner_id=? AND id NOT IN (SELECT value FROM json_each(?)) AND '+guard,owner,ids,owner,token));
    for(const c of state.channels){
      if(previous.channels.some(old=>old.id===c.id&&JSON.stringify(old)===JSON.stringify(c)))continue;
      statements.push(this.stmt(`INSERT INTO planner_channels(owner_id,id,platform,name,handle,color,enabled,connection_status,posting_schedule_json)
        SELECT ?,?,?,?,?,?,?,'manual',? WHERE ${guard}
        ON CONFLICT(owner_id,id) DO UPDATE SET platform=excluded.platform,name=excluded.name,handle=excluded.handle,
          color=excluded.color,enabled=excluded.enabled,posting_schedule_json=excluded.posting_schedule_json`,
        owner,c.id,c.platform,c.name,c.handle,c.color,c.enabled?1:0,c.postingSchedule===null?null:JSON.stringify(c.postingSchedule),owner,token));
    }
    insertRows(this,statements,'planner_posts',['id','title','body','stage','tags_json','cover','scheduled_at','timezone','created_at','schedule_binding_json','updated_at'],
      changed.map(p=>[...postValues(p),p.updatedAt]),owner,token,guard);
    insertRows(this,statements,'planner_variants',['id','post_id','channel_id','body','inherits_body','format','status','scheduled_at','timezone','published_at','published_url','status_note','media_ids_json'],
      changed.flatMap(p=>p.variants.map(v=>variantValues(v,p.id))),owner,token,guard);
    // D1 batch is transactional. A random write token guards EVERY later statement;
    // a stale revision can never erase/insert data, even with concurrent writers.
    const readOffset=statements.length;statements.push(...this.readStatements(owner,archived));
    const result=await this.db.batch(statements);
    if(Number(result[1]?.meta?.changes)!==1){const revision=resultRows(result[readOffset])[0]?.revision;if(verifiedRestores.length&&revision===state.revision)throw new PlannerError(409,'RESTORE_EXPIRED','Das kurze Rückgängig-Fenster ist abgelaufen.');throw new PlannerError(409,'REVISION_CONFLICT','Der Planer wurde inzwischen geändert. Bitte neu laden, bevor du erneut speicherst.');}
    return this.decodeSnapshot(result.slice(readOffset));
  }
  async addMedia(owner,file){
    const {id,key,filename,mimeType,size,altText}=file;
    const result=await this.stmt('INSERT INTO planner_media (owner_id,id,object_key,filename,mime_type,byte_size,alt_text,created_at) SELECT ?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM planner_media WHERE owner_id=?) < ? AND (SELECT COALESCE(SUM(byte_size),0) FROM planner_media WHERE owner_id=?) + ? <= ?',owner,id,key,filename,mimeType,size,altText,now(),owner,LIMITS.mediaCount,owner,size,LIMITS.mediaTotalBytes).run();
    // Only an explicit successful zero-row result proves quota rejection.
    // Missing/failed/malformed receipts may have committed and must stay uncertain.
    if(result?.success===false||!Number.isSafeInteger(result?.meta?.changes)||![0,1].includes(result.meta.changes))throw new PlannerError(503,'MEDIA_STORAGE_UNCERTAIN','Der Ausgang der Bildspeicherung ist unklar. Bitte neu laden und prüfen.');
    if(result.meta.changes===0)throw new PlannerError(413,'MEDIA_LIMIT','Das Medienlimit dieses Planers ist erreicht.');
    return mediaDTO(await this.getMedia(owner,id));
  }
  async describeGalleryImage(owner,id,previous,alt){
    // Published and draft references keep immutable metadata, including across tabs.
    const row=await this.stmt(`UPDATE planner_media SET alt_text=?
      WHERE owner_id=? AND id=? AND alt_text=? AND mime_type='image/png'
        AND filename GLOB 'Takt-KI-*.png'
        AND NOT EXISTS (SELECT 1 FROM planner_variants v, json_each(v.media_ids_json) item
          WHERE v.owner_id=planner_media.owner_id AND item.value=planner_media.id)
      RETURNING *`,alt,owner,id,previous).first();
    if(!row)throw new PlannerError(409,'MEDIA_CHANGED','Das Bild wurde inzwischen geändert oder verwendet. Bitte die Mediathek neu laden.');
    return mediaDTO(row);
  }
  async getMedia(owner,id){return this.stmt('SELECT * FROM planner_media WHERE owner_id=? AND id=?',owner,id).first();}
}
