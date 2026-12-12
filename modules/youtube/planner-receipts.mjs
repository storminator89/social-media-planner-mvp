import {fail,sha256,snapshot} from '../providers/youtube-cipher.mjs';
import {verifiedVideoBytes} from './media.mjs';

export const YOUTUBE_RECEIPTS_PATH='/api/providers/youtube/planner/receipts';
const id=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(value);
const changed=()=>fail('YOUTUBE_SOURCE_CHANGED',409);
const corrupt=()=>fail('UPLOAD_RECORD_INVALID',503);
const limit=100;

// Match the effective channel variant, not the global planner revision. Editing
// another network or moving the post in the calendar does not revoke a receipt.
const columns=`p.created_at AS original_date,p.title,p.stage,v.id AS variant,
 CASE WHEN v.inherits_body=1 THEN p.body ELSE v.body END AS body,
 m.id AS file_id,m.filename,m.mime_type,m.byte_size,m.object_key,
 CASE WHEN p.stage IN ('planned','draft') AND p.cover IS NULL AND v.status=p.stage
  AND v.format='post' AND c.platform='youtube' AND c.enabled=1 AND m.id IS NOT NULL
  AND m.mime_type IN ('video/mp4','video/webm') THEN 1 ELSE 0 END AS eligible`;
const join=`LEFT JOIN planner_posts p ON p.owner_id=v.owner_id AND p.id=v.post_id
 LEFT JOIN planner_channels c ON c.owner_id=v.owner_id AND c.id=v.channel_id
 LEFT JOIN planner_media m ON m.owner_id=v.owner_id AND json_array_length(v.media_ids_json)=1
   AND m.id=json_extract(v.media_ids_json,'$[0]')`;
const fingerprint=(row,postId,channelId)=>sha256(JSON.stringify([
  postId,channelId,row.original_date,row.variant,row.title,row.body,row.file_id,
  row.filename,row.mime_type,row.byte_size,row.object_key
]));
const readVariant=(db,owner,postId,channelId)=>db.prepare(`SELECT a.revision,${columns}
 FROM planner_variants v JOIN planner_profiles a ON a.owner_id=v.owner_id ${join}
 WHERE v.owner_id=? AND v.post_id=? AND v.channel_id=?
 AND NOT EXISTS (SELECT 1 FROM planner_manual_publications b
  WHERE b.owner_id=v.owner_id AND b.post_id=v.post_id AND b.channel_id=v.channel_id)`)
 .bind(owner,postId,channelId).first();

// The caller supplies only an opaque reference. Both R2 object keys and the
// uploaded media digest come from the authenticated owner's database records.
export async function bindPlannerVideo(db,owner,media,{source,bucket,budget}){
 const {postId,channelId,revision}=snapshot(source,['postId','channelId','revision'],'INVALID_SOURCE');
 if(!id(postId)||!id(channelId)||!Number.isSafeInteger(revision)||revision<0)fail('INVALID_SOURCE');
 const row=await readVariant(db,owner,postId,channelId);
 if(!row?.eligible||row.revision!==revision||row.mime_type!==media.mimeType||row.byte_size!==media.byteSize)changed();
 try{
   await verifiedVideoBytes(bucket,{...media,objectKey:row.object_key},budget);
 }catch(error){
   if(['MEDIA_SIZE_MISMATCH','MEDIA_BYTES_CHANGED','MEDIA_NOT_FOUND'].includes(error?.code))changed();
   throw error;
 }
 const sourceHash=await fingerprint(row,postId,channelId);
 return {postId,channelId,revision,json:JSON.stringify({postId,channelId,sourceHash})};
}

function reference(value){
 let ref;
 try{ref=JSON.parse(value);}catch{corrupt();}
 if(!id(ref?.postId)||!id(ref?.channelId)||typeof ref?.sourceHash!=='string'||
   !/^[a-f0-9]{64}$/.test(ref.sourceHash)||Object.keys(ref).length!==3)corrupt();
 return ref;
}

export async function plannerSourceCurrent(db,owner,value){
 if(value==null)return true;
 const {postId,channelId,sourceHash}=reference(value);
 const row=await readVariant(db,owner,postId,channelId);
 return !!row?.eligible&&await fingerprint(row,postId,channelId)===sourceHash;
}

function status(row,time){
 if(row.manual_reconciliation||row.outcome_code==='VIDEO_IDENTITY_NOT_VERIFIED'||
   row.outcome_code==='UNEXPECTED_PROVIDER_VISIBILITY')return 'unconfirmed';
 if(row.state==='upload_accepted'||row.state==='cancelled'&&row.video_id){
   if(typeof row.video_id!=='string'||!/^[A-Za-z0-9_-]{11}$/.test(row.video_id)||
      row.next_offset!==row.total_bytes||row.outcome_code)return 'unconfirmed';
   return 'uploaded';
 }
 if(row.state==='session_ready'||row.state==='in_flight'&&row.lease_until_ms>time)return 'processing';
 if(['blocked','auth_required','rate_limited','quota_exceeded'].includes(row.state))return 'blocked';
 return 'unconfirmed';
}

// Project the upload ledger itself. Losing an HTTP response or restarting the
// Worker cannot lose a second receipt write. Never expose session or video URLs.
export async function listPlannerReceipts(db,{owner,config,meta,now}){
 const result=await db.prepare(`SELECT u.operation_id,u.planner_source,u.state,u.updated_at_ms,u.lease_until_ms,
  u.manual_reconciliation,u.outcome_code,u.video_id,u.next_offset,u.total_bytes,
  json_extract(u.operation_json,'$.metadata.status.privacyStatus') AS visibility,${columns}
 FROM planner_youtube_uploads u
 LEFT JOIN planner_variants v ON v.owner_id=u.owner_id
   AND v.post_id=json_extract(u.planner_source,'$.postId')
   AND v.channel_id=json_extract(u.planner_source,'$.channelId')
 ${join}
 WHERE u.site_id=? AND u.owner_id=? AND u.connection_id=? AND u.channel_id=?
   AND u.config_fingerprint=? AND u.context_fingerprint=? AND u.planner_source IS NOT NULL
   AND u.state NOT IN ('prepared','approved')
   AND (u.state!='cancelled' OR u.video_id IS NOT NULL OR u.outcome_code IS NOT NULL
        OR u.manual_reconciliation=1 OR u.session_ciphertext IS NOT NULL)
 ORDER BY u.updated_at_ms DESC,u.operation_id LIMIT ?`)
 .bind(config.siteId,owner,meta.connectionId,config.expectedChannelId,config.configFingerprint,
   config.contextFingerprint,limit+1).all();
 if(!Array.isArray(result?.results)||result.success===false)corrupt();
 const receipts=await Promise.all(result.results.slice(0,limit).map(async row=>{
   const {postId,channelId,sourceHash}=reference(row.planner_source);
   if(typeof row.operation_id!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(row.operation_id)||
     !Number.isSafeInteger(row.updated_at_ms)||row.updated_at_ms<0||
     !['private','unlisted','public'].includes(row.visibility))corrupt();
   return {id:row.operation_id,provider:'youtube',postId,channelId,state:status(row,now),
     privacyStatus:row.visibility,sourceMatches:!!row.eligible&&await fingerprint(row,postId,channelId)===sourceHash,
     recordedAt:new Date(row.updated_at_ms).toISOString()};
 }));
 return {schemaVersion:1,receipts,hasMore:result.results.length>limit};
}
