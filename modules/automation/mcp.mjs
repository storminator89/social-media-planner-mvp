import {cloudTick} from './cloud-queue.mjs';
import {cloudMinutes} from './cloud-config.mjs';
import {siteDispatch} from './site-dispatch.mjs';
import {wakeupFor} from './site-wakeups.mjs';
import {PlannerError,LIMITS,validId} from '../data/domain.mjs';
import {PlannerRepository} from '../data/repository.mjs';
import {handlePlannerRequest} from '../data/api.mjs';
import {boundedJSON} from '../oauth/http-primitives.mjs';
import {createAutomationPost,getAutomationPost,listAutomationChannels,normalizeAutomationPostInput} from './post-service.mjs';

const versions=['2026-07-28','2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
const serverInfo={name:'takt',version:'1.0.0'};
const capabilities={tools:{}};
const identifier={type:'string',pattern:'^[a-zA-Z0-9_-]{1,100}$'};
const text={type:'string',maxLength:LIMITS.body};
const ids={type:'array',items:identifier,uniqueItems:true,maxItems:LIMITS.mediaPerVariant};
const object=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false});
const common={
  channels:{type:'array',items:identifier,uniqueItems:true,minItems:1,maxItems:11},
  title:{type:'string',maxLength:200},
  tags:{type:'array',items:{type:'string',minLength:1,maxLength:60},maxItems:20},
  channelTexts:{type:'object',additionalProperties:text,description:'Optional text overrides by selected channel ID.'},
  scheduledAt:{type:'string',format:'date-time',description:'Optional future calendar slot, ISO 8601 with offset on a full minute. No automatic sending.'},
  timezone:{type:'string',description:'IANA timezone, e.g. Europe/Berlin. Defaults to workspace timezone.'},
  importId:{type:'string',pattern:'^[a-zA-Z0-9._:-]{1,100}$',description:'Reuse for retries. Omit for automatic content deduplication.'}
};
const post=object({...common,text,mediaIds:ids,channelMediaIds:{type:'object',additionalProperties:ids,
  description:'Override ordered media IDs per channel. An empty array selects text only.'}},['text','channels']);
const short=object({...common,caption:text,videoId:identifier},['caption','videoId','channels']);
const tool=(name,description,inputSchema,readOnlyHint=true)=>({name,description,inputSchema,
  annotations:{readOnlyHint,destructiveHint:false,openWorldHint:false,idempotentHint:name!=='upload_media'}});
const queueTool={
  name:'run_due_queue',
  description:'Check the private Takt queue and send only due, previously approved scheduled posts to their saved accounts. LinkedIn organizations only. Also prepares explicitly enabled morning reviews when due. Does not grant approval or take content, IDs or time as input.',
  inputSchema:object({}),
  annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:true,idempotentHint:true}
};
const wakeTool={
  name:'run_due_post',
  description:'Process an already approved, registered Takt company video at its saved time. Before the due time only returns status. Never grants approval or changes the slot. Use the same arguments to check processing.',
  inputSchema:object({postId:identifier,scheduledAt:{type:'string',format:'date-time'},channel:{type:'string',enum:['facebook','linkedin']}},['postId','scheduledAt','channel']),
  annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:true,idempotentHint:true}
};
export const mcpTools=[
  tool('list_channels','List Takt channel IDs for drafts and calendar planning. Enabled does not imply a connected publishing account.',object({})),
  tool('list_media','Find saved images and videos by filename. Use their IDs for posts or Shorts.',object({query:{type:'string',maxLength:255}})),
  tool('upload_media','Store a small binary asset (up to 1 MiB) as raw Base64. For large clips use the Takt media uploader and list_media. Never invent file contents.',object({
    filename:{type:'string',maxLength:255},alt:{type:'string',maxLength:2000},
    mimeType:{type:'string',enum:['image/jpeg','image/png','image/webp','video/mp4','video/webm']},
    base64:{type:'string',maxLength:1398104}
  },['filename','alt','mimeType','base64']),false),
  tool('create_post','Import one text, image, carousel or video post to one or more channels. Draft by default, scheduledAt reserves a calendar slot only. Never publishes.',post,false),
  tool('deliver_short','Import a rendered Short using one videoId from list_media. Draft or calendar slot only. Never publishes.',short,false),
  tool('import_posts','Import up to ten posts, including videos. Independent results in input order. Check each result before retrying. Never publishes.',object({
    posts:{type:'array',minItems:1,maxItems:10,items:post}
  },['posts']),false),
  tool('get_post_status','Check a previously imported Takt post by its returned id.',object({id:identifier},['id']))
];

function check(condition,message='Ungültige Werkzeugparameter.'){
  if(!condition)throw new PlannerError(400,'INVALID_ARGUMENTS',message);
}
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
function validate(args,schema){
  check(record(args)&&Object.keys(args).every(key=>Object.hasOwn(schema.properties,key))&&
    schema.required.every(key=>Object.hasOwn(args,key)));
}
function failure(error){
  return error instanceof PlannerError?{code:error.code,message:error.message}:
    {code:'UNCONFIRMED',message:'Speicherung nicht bestätigt. Prüfe den Bestand vor einem erneuten Upload.'};
}
function receipt(op){
  return {id:op.postId,mode:op.mode,stage:op.post?.stage??'deleted',scheduledAt:op.post?.scheduledAt??null,
    channels:op.targets.map(t=>t.channelId),sourceMatches:op.sourceMatches};
}
async function importOne(args,ctx,isShort=false){
  validate(args,isShort?short:post);
  const {channels,channelTexts={},channelMediaIds={},importId}=args;
  check(Array.isArray(channels)&&channels.length>0&&channels.length<=11&&channels.every(id=>typeof id==='string'));
  for(const map of [channelTexts,channelMediaIds]){
    check(record(map)&&Object.keys(map).every(k=>channels.includes(k)),'Varianten müssen zu einem gewählten Kanal gehören.');
  }
  check(importId===undefined||typeof importId==='string'&&/^[a-zA-Z0-9._:-]{1,100}$/.test(importId));
  if(isShort)validId(args.videoId,'Video-ID');
  const mediaIds=isShort?[args.videoId]:args.mediaIds===undefined?[]:args.mediaIds;
  check(Array.isArray(mediaIds));
  const input=normalizeAutomationPostInput({
    mode:args.scheduledAt===undefined?'draft':'plan',text:isShort?args.caption:args.text,title:args.title,tags:args.tags,
    ...(args.scheduledAt===undefined?{}:{scheduledAt:args.scheduledAt}),
    ...(args.timezone===undefined?{}:{timezone:args.timezone}),
    channels:channels.map(id=>({id,...(Object.hasOwn(channelTexts,id)?{text:channelTexts[id]}:{}),
      mediaIds:Object.hasOwn(channelMediaIds,id)?channelMediaIds[id]:mediaIds}))
  });
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(input)));
  const idempotencyKey=(isShort?'short:':'')+(importId?'mcp-id:'+importId:'mcp-hash:'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join(''));
  const op=await createAutomationPost(ctx.env,{owner:ctx.owner,idempotencyKey,input,clock:ctx.clock,
    beforeCreate:({media})=>{
      if(isShort)check(media.length===1&&['video/mp4','video/webm'].includes(media[0].mimeType),'Ein Short benötigt ein MP4- oder WebM-Video.');
    }});
  return {...receipt(op),replayed:op.replayed};
}

async function upload(args,{owner,env,origin}){
  const {filename,alt,mimeType,base64}=args;
  check([filename,alt].every(v=>typeof v==='string'&&v.trim()&&v.isWellFormed()&&!/[\x00-\x1f\x7f]/.test(v))&&
    filename.length<=255&&alt.length<=2000&&mcpTools.find(t=>t.name==='upload_media').inputSchema.properties.mimeType.enum.includes(mimeType));
  check(typeof base64==='string'&&base64.length<=1398104&&/^[a-zA-Z0-9+/]+={0,2}$/.test(base64)&&base64.length%4===0);
  const binary=atob(base64);
  check(binary.length<=1048576,'Nutze für größere Dateien den Takt-Upload.');
  const request=new Request(origin+'/api/planner/media',{method:'POST',headers:{
    'oai-authenticated-user-id':owner,'X-Planner-Request':'1','Content-Type':mimeType,
    'X-Planner-File-Name':encodeURIComponent(filename),'X-Planner-Alt-Text':encodeURIComponent(alt)
  },body:Uint8Array.from(binary,c=>c.charCodeAt(0))});
  const response=await handlePlannerRequest(request,env);
  const data=await response.json();
  if(!response.ok)throw new PlannerError(response.status,data.error.code,data.error.message);
  return {id:data.id,filename,mimeType,size:binary.length};
}

async function call(tool,args,ctx){
  validate(args,tool.inputSchema);
  const {owner,env}=ctx;
  switch(tool.name){
    case 'run_due_queue':return cloudTick(env,ctx);
    case 'run_due_post':
      return siteDispatch(env,ctx,args,true);
    case 'list_channels':return {channels:await listAutomationChannels(env,{owner}),automaticPublishing:false};
    case 'list_media':{
      const query=args.query===undefined?'':args.query;
      check(typeof query==='string'&&query.length<=255);
      const {media}=await new PlannerRepository(env.DB,{activeOnly:true}).load(owner);
      return {uploadPage:ctx.origin+'/automation.html#mcp',media:media.filter(m=>m.filename.toLowerCase().includes(query.toLowerCase()))
        .map(({id,filename,mimeType,size,createdAt})=>({id,filename,mimeType,size,createdAt}))};
    }
    case 'upload_media':return upload(args,ctx);
    case 'create_post':return importOne(args,ctx);
    case 'deliver_short':return importOne(args,ctx,true);
    case 'import_posts':{
      check(Array.isArray(args.posts)&&args.posts.length>=1&&args.posts.length<=10);
      const results=[];
      for(const row of args.posts){
        try{results.push({ok:true,...await importOne(row,ctx)});}
        catch(error){results.push({ok:false,error:failure(error)});}
      }
      return {results,failed:results.filter(r=>!r.ok).length};
    }
    case 'get_post_status':{
      const op=await getAutomationPost(env,{owner,id:args.id});
      check(op,'Beitrag nicht gefunden.');
      const status=receipt(op);
      if(ctx.hosted && wakeupFor(env,status.id,status.scheduledAt)){
        status.delivery={};
        for(const channel of ['facebook','linkedin'])if(status.channels.includes(channel))
          status.delivery[channel]=await siteDispatch(env,ctx,{channel,postId:status.id,scheduledAt:status.scheduledAt});
      }
      return status;
    }
  }
}

export async function handleMcp(request,env,{owner,clock=Date.now,hosted=false,transport,pushTransport,prepareMorning}){
  const url=new URL(request.url);
  const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
  if(!owner)return new Response(null,{status:401,headers});
  if(request.method!=='POST')return new Response(null,{status:405,headers:{...headers,Allow:'POST'}});
  if(url.search||request.headers.get('Sec-Fetch-Site')==='cross-site'||
    request.headers.has('Origin')&&request.headers.get('Origin')!==url.origin)return new Response(null,{status:403,headers});
  if(request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json')return new Response(null,{status:415,headers});
  let id=null;
  const send=(payload,status=200)=>Response.json({jsonrpc:'2.0',id,...payload},{status,headers});
  const fail=(code,message,status)=>send({error:{code,message}},status);
  let rpc;
  try{rpc=await boundedJSON(request,2*1024*1024,15000);}
  catch(error){return fail(-32700,'Invalid JSON or body size.',error.status??400);}
  if(rpc.jsonrpc!=='2.0'||typeof rpc.method!=='string')return fail(-32600,'Invalid request.',400);
  if(!Object.hasOwn(rpc,'id'))return new Response(null,{status:202,headers});
  if(!Number.isSafeInteger(rpc.id)&&typeof rpc.id!=='string')return fail(-32600,'Invalid request ID.',400);
  id=rpc.id;
  const reply=result=>send({result});
  const {method,params}=rpc;
  if(method==='ping')return reply({});
  if(method==='server/discover')return reply({supportedVersions:versions,capabilities,serverInfo});
  if(method==='initialize')return reply({protocolVersion:versions.includes(params?.protocolVersion)?params.protocolVersion:'2025-11-25',serverInfo,capabilities});
  const available=[...mcpTools];
  if(hosted && url.origin===env.TAKT_SITE_ORIGIN) {
    if(!cloudMinutes(env) && env.TAKT_SITE_WAKEUPS)available.push(wakeTool);
    if(cloudMinutes(env) && owner===env.TAKT_LINKEDIN_SETUP_OWNER)available.push(queueTool);
  }
  if(method==='tools/list')return reply({tools:available});
  if(method!=='tools/call')return fail(-32601,'Method not found.');
  const tool=available.find(t=>t.name===params?.name);
  if(!tool)return fail(-32602,'Unknown tool.');
  try{
    const result=await call(tool,params.arguments===undefined?{}:params.arguments,{owner,env,clock,origin:url.origin,hosted,transport,pushTransport,prepareMorning});
    return reply({content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result,...(result.failed?{isError:true}:{})});
  }catch(error){
    if(tool===wakeTool||tool===queueTool)return reply({isError:true,content:[{type:'text',text:'Versandstatus unklar. In Takt prüfen. Keinen weiteren Beitrag erstellen.'}]});
    return reply({isError:true,content:[{type:'text',text:JSON.stringify(failure(error))}]});
  }
}
