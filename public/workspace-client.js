import {normalizeWorkspaceChannelRefs} from './workspace-channel-media.js';
const savedKind=k=>['planner_image','planner_video'].includes(k);
const kindType=(k,t)=>(k==='planner_image'?['image/png','image/jpeg','image/webp']:k==='planner_video'?['video/mp4','video/webm']:[]).includes(t);
import {normalizeScheduleBinding} from './workflows/posting-schedules.mjs';
/** Same-origin editor workspaces. No post writes, provider calls, credentials or local storage. */
export const WORKSPACE_POLICY=Object.freeze({activeLimit:20,totalLimit:100,maxPayloadBytes:131072,resumeWindowMs:2592000000,automaticDeletion:false,totalLimitIsLifetime:true,retainedAfterClosure:true});
const fail=()=>{throw new Error('Die Arbeitsfassung konnte nicht sicher gelesen werden.');};
const plain=v=>v&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
export function exact(v,keys){return plain(v)&&Reflect.ownKeys(v).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return d&&d.enumerable&&Object.hasOwn(d,'value');});}
const str=(v,max)=>typeof v==='string'&&v.isWellFormed()&&v.length<=max;
const integer=v=>Number.isSafeInteger(v)&&v>=0&&v<Number.MAX_SAFE_INTEGER;
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v);
export const mutationId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{16,100}$/.test(v);
const array=(v,max,check)=>Array.isArray(v)&&Object.getPrototypeOf(v)===Array.prototype&&v.length<=max&&Reflect.ownKeys(v).length===v.length+1&&Array.from({length:v.length},(_,i)=>i).every(i=>(()=>{const d=Object.getOwnPropertyDescriptor(v,String(i));return d&&d.enumerable&&Object.hasOwn(d,'value')&&check(d.value);})());
export function normalizeWorkspacePlanning(v){
 if(!exact(v,['schemaVersion','scheduledInstant','scheduleBinding'])||v.schemaVersion!==1)fail();
 const utc=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
 if(v.scheduledInstant!==null&&!utc(v.scheduledInstant))fail();
 let binding=null;if(v.scheduleBinding!==null){const b=v.scheduleBinding;if(!exact(b,['schemaVersion','mode','instant','selectedAt','sourceRevision','refs'])||b.schemaVersion!==1||b.mode!=='queue'||!utc(b.instant)||!utc(b.selectedAt)||!Number.isSafeInteger(b.sourceRevision)||b.sourceRevision<0)fail();
 const keys=['channelId','slotId','local','timezone','overlapChoice','minimumGapMinutes'];
 if(!array(b.refs,20,r=>exact(r,keys)&&id(r.channelId)&&id(r.slotId)&&str(r.local,16)&&str(r.timezone,100)&&!/[\u0000-\u001f\u007f-\u009f]/.test(r.local+r.timezone)&&['reject','earlier','later'].includes(r.overlapChoice)&&Number.isSafeInteger(r.minimumGapMinutes)&&r.minimumGapMinutes>=0&&r.minimumGapMinutes<=1440))fail();
 binding={schemaVersion:1,mode:'queue',instant:b.instant,selectedAt:b.selectedAt,sourceRevision:b.sourceRevision,refs:b.refs.map(r=>Object.fromEntries(keys.map(k=>[k,r[k]])))};
 try{normalizeScheduleBinding(binding);}catch{fail();}if(v.scheduledInstant!==binding.instant)fail();
 }
 return {schemaVersion:1,scheduledInstant:v.scheduledInstant,scheduleBinding:binding};
}
export function normalizeWorkspacePayload(v){
 const descriptor=Object.getOwnPropertyDescriptor(v??{},'schemaVersion');
 if(descriptor&&(!Object.hasOwn(descriptor,'value')||![2,3,4,5].includes(descriptor.value)))fail();
 const v2=!!descriptor,mapped=descriptor?.value>=4;
 if(!exact(v,['title','tags','rawTags','baselineRenderedTags','text','variantTexts','channels','date','time','timeZone',...(v2?['schemaVersion','mediaItems']:['media','localMediaOmitted']),'cover','activeTextTarget',...(Object.hasOwn(v||{},'planning')?['planning']:[]),...(mapped?['channelMediaRefs']:[])])||!str(v.title,200)||!array(v.tags,20,x=>str(x,60))||!str(v.rawTags,4096)||!str(v.baselineRenderedTags,4096)||!str(v.text,20000)||!plain(v.variantTexts)||!exact(v.variantTexts,Object.keys(v.variantTexts))||Object.keys(v.variantTexts).length>20||Object.entries(v.variantTexts).some(([k,t])=>!id(k)||!str(t,20000))||!array(v.channels,20,id)||new Set(v.channels).size!==v.channels.length||!str(v.date,32)||!str(v.time,32)||!str(v.timeZone,100)||!str(v.activeTextTarget,100)||(v.activeTextTarget!=='base'&&!v.channels.includes(v.activeTextTarget))||![null,'sunrise','forms','studio','nature'].includes(v.cover)||(!v2&&(typeof v.localMediaOmitted!=='boolean'||v.localMediaOmitted&&v.media!==null)))fail();
 let media=null,mediaItems=null;
 if(v2){
  const kinds=['planner_image','local_omitted'];
  if(v.schemaVersion===3||v.schemaVersion===5)kinds.push('planner_video');
  if(!array(v.mediaItems,mapped?200:10,m=>{
   const stored=savedKind(Object.getOwnPropertyDescriptor(m??{},'kind')?.value);
   return exact(m,stored?['kind','id','alt','name','type']:['kind','alt','name','type'])&&
    kinds.includes(m.kind)&&str(m.alt,2000)&&str(m.name,255)&&str(m.type,100)&&
    (stored?id(m.id)&&kindType(m.kind,m.type):!mapped||kindType('planner_image',m.type));
  }))fail();
  mediaItems=v.mediaItems.map(m=>({kind:m.kind,alt:m.alt,name:m.name,type:m.type,...(savedKind(m.kind)?{id:m.id}:{})}));
  const ids=mediaItems.filter(m=>savedKind(m.kind)).map(m=>m.id);
  if(new Set(ids).size!==ids.length)fail();
  if(v.schemaVersion===3&&mediaItems.some(m=>m.type.startsWith('video/'))&&
     (mediaItems.length!==1||!kindType('planner_video',mediaItems[0].type)))fail();
 }else if(v.media!==null){
  if(!exact(v.media,['kind','id','alt'])||v.media.kind!=='planner_image'||!id(v.media.id)||!str(v.media.alt,2000))fail();
  media={kind:v.media.kind,id:v.media.id,alt:v.media.alt};
 }
 const p={title:v.title,tags:[...v.tags],rawTags:v.rawTags,baselineRenderedTags:v.baselineRenderedTags,text:v.text,variantTexts:Object.fromEntries(Object.entries(v.variantTexts).sort(([a],[b])=>a.localeCompare(b))),channels:[...v.channels],date:v.date,time:v.time,timeZone:v.timeZone,...(v2?{schemaVersion:v.schemaVersion,mediaItems}:{media,localMediaOmitted:v.localMediaOmitted}),cover:v.cover,activeTextTarget:v.activeTextTarget};if(mapped)p.channelMediaRefs=normalizeWorkspaceChannelRefs(v.channelMediaRefs,p.channels,mediaItems);if(Object.hasOwn(v,'planning'))p.planning=normalizeWorkspacePlanning(v.planning);if(new TextEncoder().encode(JSON.stringify(p)).length>131072)fail();return p;
}
const BASE=['workspaceId','revision','state','writeId','sourcePostId','basePlannerRevision','currentPlannerRevision','sourceExists','createdAtMs','updatedAtMs','expiresAtMs'];
function base(v){if(!mutationId(v.workspaceId)||!integer(v.revision)||v.revision<1||!['active','discarded','expired'].includes(v.state)||(v.writeId!==null&&!mutationId(v.writeId))||(v.state==='active'&&v.writeId===null)||(v.sourcePostId!==null&&!id(v.sourcePostId))||(v.basePlannerRevision!==null&&!integer(v.basePlannerRevision))||!integer(v.currentPlannerRevision)||(v.sourcePostId===null?v.sourceExists!==null:typeof v.sourceExists!=='boolean')||!integer(v.createdAtMs)||!integer(v.updatedAtMs)||!integer(v.expiresAtMs)||v.updatedAtMs<v.createdAtMs||v.expiresAtMs<=v.createdAtMs)fail();return Object.fromEntries(BASE.map(k=>[k,v[k]]));}
export function normalizeWorkspace(v){
 const raw=Object.getOwnPropertyDescriptor(v??{},'payload')?.value;
 const v2=Object.getOwnPropertyDescriptor(raw??{},'schemaVersion')?.value>=2;
 if(!exact(v,[...BASE,'payload',v2?'resolvedMediaItems':'resolvedMedia','mediaMetadataConflict']))fail();if(v.state!=='active'||typeof v.mediaMetadataConflict!=='boolean')fail();const b=base(v),payload=normalizeWorkspacePayload(v.payload);let resolvedMedia=null;
 if(v2){if(!array(v.resolvedMediaItems,payload.schemaVersion>=4?200:10,()=>true)||v.resolvedMediaItems.length!==payload.mediaItems.length)fail();let conflict=false;const resolvedMediaItems=payload.mediaItems.map((slot,i)=>{const m=v.resolvedMediaItems[i];if(slot.kind==='local_omitted'){if(m!==null)fail();return null;}if(!exact(m,['id','url','alt','name','type'])||!id(m.id)||m.id!==slot.id||m.url!==`/api/planner/media/${m.id}`||!str(m.alt,2000)||!str(m.name,255)||!kindType(slot.kind,m.type)||m.type!==slot.type)fail();if(m.alt!==slot.alt||m.name!==slot.name||m.type!==slot.type)conflict=true;return {...m};});if(v.mediaMetadataConflict!==conflict)fail();return {...b,payload,resolvedMediaItems,mediaMetadataConflict:conflict};}
 if(v.resolvedMedia!==null){const m=v.resolvedMedia;if(!exact(m,['id','url','alt','name','type'])||!id(m.id)||m.url!==`/api/planner/media/${m.id}`||!str(m.alt,2000)||!str(m.name,255)||!['image/png','image/jpeg','image/webp'].includes(m.type)||!payload.media||payload.media.id!==m.id)fail();resolvedMedia={...m};}
 if(!!payload.media!==!!resolvedMedia||v.mediaMetadataConflict!==!!(payload.media&&payload.media.alt!==resolvedMedia.alt))fail();return {...b,payload,resolvedMedia,mediaMetadataConflict:v.mediaMetadataConflict};
}
export function normalizeWorkspaceList(v){
 if(!exact(v,['schemaVersion','policy','capacity','workspaces'])||![1,2,3,4].includes(v.schemaVersion)||!exact(v.policy,Object.keys(WORKSPACE_POLICY))||Object.entries(WORKSPACE_POLICY).some(([k,x])=>v.policy[k]!==x)||!exact(v.capacity,['active','total','activeRemaining','totalRemaining'])||Object.values(v.capacity).some(n=>!integer(n))||v.capacity.active>20||v.capacity.total>100||v.capacity.active>v.capacity.total||v.capacity.activeRemaining!==20-v.capacity.active||v.capacity.totalRemaining!==100-v.capacity.total||!Array.isArray(v.workspaces)||v.workspaces.length!==v.capacity.active)fail();
 const workspaces=v.workspaces.map(w=>{if(!exact(w,[...BASE,'title','preview','mediaMetadataConflict'])||!str(w.title,200)||!str(w.preview,160)||w.state!=='active'||typeof w.mediaMetadataConflict!=='boolean')fail();return {...base(w),title:w.title,preview:w.preview,mediaMetadataConflict:w.mediaMetadataConflict};});if(new Set(workspaces.map(w=>w.workspaceId)).size!==workspaces.length)fail();return {schemaVersion:v.schemaVersion,policy:{...WORKSPACE_POLICY},capacity:{...v.capacity},workspaces};
}
export function workspacePayloadEqual(a,b){try{return JSON.stringify(normalizeWorkspacePayload(a))===JSON.stringify(normalizeWorkspacePayload(b));}catch{return false;}}
export function workspaceReceiptMatches(w,request,kind='save'){return w.workspaceId===request.workspaceId&&w.revision===request.expectedRevision+1&&w.writeId===request.writeId&&(kind==='discard'?w.state==='discarded'&&w.lastOperation==='discard':w.state==='active'&&w.sourcePostId===request.sourcePostId&&w.basePlannerRevision===request.basePlannerRevision&&workspacePayloadEqual(w.payload,request.payload));}
export function normalizeDiscardReceipt(v){if(!exact(v,['workspaceId','revision','state','writeId','lastOperation','updatedAtMs','expiresAtMs'])||!mutationId(v.workspaceId)||!integer(v.revision)||v.revision<1||v.state!=='discarded'||!mutationId(v.writeId)||v.lastOperation!=='discard'||!integer(v.updatedAtMs)||!integer(v.expiresAtMs))fail();return {...v};}
export function normalizeClosedWorkspace(v){if(!exact(v,['workspaceId','currentRevision','state','writeId','lastOperation'])||!mutationId(v.workspaceId)||!integer(v.currentRevision)||v.currentRevision<1||!['discarded','expired'].includes(v.state)||(v.writeId!==null&&!mutationId(v.writeId))||!['save','discard','expire'].includes(v.lastOperation))fail();return {...v};}
export function closedDiscardMatches(v,r){return v?.workspaceId===r.workspaceId&&v.currentRevision===r.expectedRevision+1&&v.state==='discarded'&&v.writeId===r.writeId&&v.lastOperation==='discard';}
export function createWorkspaceClient({fetcher=globalThis.fetch.bind(globalThis),timeoutMs=20000}={}){
 async function request(path,{body,method='GET',signal}={}){const ac=new AbortController(),abort=()=>ac.abort();if(signal?.aborted)fail();signal?.addEventListener('abort',abort,{once:true});const timer=setTimeout(abort,timeoutMs);try{const r=await fetcher(path,{method,credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','X-Planner-Request':'1',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:ac.signal});if(ac.signal.aborted||r.redirected)fail();if(!r.ok){let code='WORKSPACE_UNAVAILABLE',closed=null;try{const error=await r.json();if(typeof error?.error?.code==='string'&&/^WORKSPACE_[A-Z_]+$/.test(error.error.code))code=error.error.code;if(r.status===410&&code==='WORKSPACE_CLOSED')closed=normalizeClosedWorkspace(error.error.details);}catch{}const e=new Error('Arbeitsfassung konnte nicht bestätigt werden.');e.status=r.status;e.code=code;if(closed)e.closed=closed;throw e;}if(!/^application\/json(?:;|$)/i.test(r.headers.get('Content-Type')||''))fail();const result=await r.json();if(ac.signal.aborted)fail();return result;}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}}
 const path=wid=>{if(!mutationId(wid))fail();return `/api/planner/workspaces/${wid}`;};
 const one=v=>{if(!exact(v,['schemaVersion','workspace'])||![1,2,3,4,5].includes(v.schemaVersion))fail();const w=normalizeWorkspace(v.workspace);if((w.payload.schemaVersion??1)!==v.schemaVersion)fail();return w;};
 return {
  async list({signal}={}){return normalizeWorkspaceList(await request('/api/planner/workspaces',{signal}));},
  async read(wid,{signal}={}){return one(await request(path(wid),{signal}));},
  async save(v,{signal}={}){if(!exact(v,['workspaceId','expectedRevision','writeId','sourcePostId','basePlannerRevision','payload'])||!integer(v.expectedRevision)||!mutationId(v.writeId)||(v.sourcePostId!==null&&!id(v.sourcePostId))||(v.basePlannerRevision!==null&&!integer(v.basePlannerRevision)))fail();const payload=normalizeWorkspacePayload(v.payload);return one(await request(path(v.workspaceId),{method:'PUT',body:{schemaVersion:payload.schemaVersion??1,expectedRevision:v.expectedRevision,writeId:v.writeId,sourcePostId:v.sourcePostId,basePlannerRevision:v.basePlannerRevision,payload},signal}));},
  async discard(v,{signal}={}){if(!exact(v,['workspaceId','expectedRevision','writeId'])||!integer(v.expectedRevision)||v.expectedRevision<1||!mutationId(v.writeId))fail();const result=await request(path(v.workspaceId)+'/discard',{method:'POST',body:{schemaVersion:5,expectedRevision:v.expectedRevision,writeId:v.writeId},signal});if(!exact(result,['schemaVersion','workspace'])||![1,2,3,4,5].includes(result.schemaVersion))fail();return normalizeDiscardReceipt(result.workspace);}
 };
}
