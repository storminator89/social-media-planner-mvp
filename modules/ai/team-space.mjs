import {editorialRecord,exactFields,validLine} from './editorial.mjs';
import {knowledge} from './knowledge.mjs';
import {PlannerRepository} from '../data/repository.mjs';
import {CHANNELS} from '../data/planner-targets.mjs';
import {servePlannerMedia} from '../data/api.mjs';
import {trustedRequestOwner} from '../oauth/http-primitives.mjs';

const memberRoles=['editor','reviewer','viewer'];
const leads=['owner','reviewer'];
const writers=['owner','editor'];
const maxSpaces=12,day=86400000;
const uid=()=>crypto.randomUUID();
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const validId=id=>typeof id==='string'&&uuid.test(id);
const label=(v,n)=>validLine(v,n)&&v===v.trim()&&!!v&&!/[\r\n\t\u2028\u2029]/.test(v);
const folded=s=>s.normalize('NFKC').toLocaleLowerCase('de');
const unique=(space,name)=>label(name,40)&&![...space.members,...space.invites].some(m=>folded(m.name)===folded(name));
const validText=(title,text,channel)=>{
  const limit=CHANNELS.find(c=>c.id===channel)?.limit;
  return !!limit&&label(title,100)&&validLine(text,20000)&&text.trim()&&[...text].length<=limit;
};
async function digest(value){
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
const participant=(env,owner,origin)=>digest(['team',env.TAKT_SITE_ID??'',owner,origin]);
const groupStore=(env,origin,id)=>editorialRecord(env,'team/'+id,origin,'client');
const memberFor=(space,actor)=>space?.members.find(m=>m.actor===actor);
const canReview=(member,item)=>leads.includes(member.role)&&member.actor!==item.authorActor;
const latest=item=>item.versions.at(-1);
function summary(space,me){
  return {id:space.id,name:space.name,role:me.role,total:space.items.length,
    pending:space.items.filter(i=>i.state==='open'&&canReview(me,i)).length,
    changes:space.items.filter(i=>i.state==='changes'&&writers.includes(me.role)).length,
    approved:space.items.filter(i=>i.state==='approved').length};
}
function view(space,me,version,now){
  const own=me.role==='owner';
  return {...summary(space,me),me:me.id,version,
    members:space.members.map(({id,name,role})=>({id,name,role})),
    ...(own?{brandId:space.brandId,invites:space.invites.filter(i=>i.until>now).map(({id,name,role,until})=>({id,name,role,until}))}:{}),
    items:space.items.map(item=>({
      id:item.id,channel:item.channel,state:item.state,author:item.author,versions:item.versions,events:item.events,
      assets:item.media.map(({alt,type},i)=>({alt,type,url:'/api/ai/review-asset/'+space.id+'/'+item.id+'/'+i})),
      mayReview:canReview(me,item)&&item.state==='open'
    }))};
}

// A private directory is only a discovery index. It confers no rights. Every
// read (including a video range) checks the authenticated member in the space.
async function directory(env,owner,origin,actor){
  const record=await editorialRecord(env,owner,origin,'client-directory');
  if(!record)return null;
  const rows=await Promise.all((record.profile??[]).slice(0,maxSpaces+2).map(async ({id})=>{
    const group=(await groupStore(env,origin,id))?.profile;
    const me=memberFor(group,actor);
    return me?summary(group,me):null;
  }));
  const items=rows.filter(Boolean);
  return {items,record};
}
async function remember(env,owner,origin,actor,spaceId,now){
  const {record,items}=await directory(env,owner,origin,actor);
  const previous=record.profile??[];
  // Keep short concurrent reservations. Losing an index entry must never
  // grant access or strand the creator after a competing join request.
  const alive=previous.filter(row=>items.some(item=>item.id===row.id)||now-row.added<60000);
  if(alive.some(row=>row.id===spaceId))return true;
  if(alive.length>=maxSpaces)return false;
  return !!await record.save([...alive,{id:spaceId,added:now}]);
}

export async function reviewAsset(request,env){
  const url=new URL(request.url);
  const unavailable=()=>new Response(null,{status:404,headers:{'Cache-Control':'private, no-store'}});
  const match=/^\/api\/ai\/review-asset\/([a-f0-9-]+)\/([a-f0-9-]+)\/([0-9])$/.exec(url.pathname);
  if(!match||!validId(match[1])||!validId(match[2])||url.search||url.protocol!=='https:'||
     env.TAKT_SITE_ORIGIN&&url.origin!==env.TAKT_SITE_ORIGIN||!['GET','HEAD'].includes(request.method)||
     request.headers.get('Sec-Fetch-Site')==='cross-site'||request.headers.has('Origin')&&request.headers.get('Origin')!==url.origin)
    return unavailable();
  try{
    const owner=trustedRequestOwner(request);
    const actor=await participant(env,owner,url.origin);
    const space=(await groupStore(env,url.origin,match[1]))?.profile;
    if(!memberFor(space,actor))return unavailable();
    const item=space.items.find(i=>i.id===match[2]);
    const file=item?.media[Number(match[3])];
    if(!file||!space.owner||!file.id)return unavailable();
    const response=await servePlannerMedia(request,env,new PlannerRepository(env.DB),space.owner,file.id);
    response.headers.set('Content-Disposition','inline');
    return response;
  }catch{return unavailable()}
}

export async function teams({env,owner,origin,now,body,json,error}){
  const invalid=()=>error(400,'TEAM_INPUT','Bitte Namen, Rolle und Inhalt prüfen.');
  const denied=()=>error(403,'TEAM_ACCESS','Für diesen Vorgang fehlt der Zugriff.');
  const unavailable=()=>error(503,'TEAM_STORAGE','Verschlüsselter Teamspeicher nicht verfügbar.');
  const conflict=()=>error(409,'TEAM_CHANGED','Kundenbereich geändert. Bitte neu laden.');
  const limit=()=>error(409,'TEAM_LIMIT','Bitte zuerst ältere Einträge entfernen.');
  const invalidCode=()=>error(400,'TEAM_INVITATION','Einladung ungültig, abgelaufen oder bereits verwendet.');
  const actor=await participant(env,owner,origin);
  if(body===undefined){
    const value=await directory(env,owner,origin,actor);
    return value?json({items:value.items}):unavailable();
  }
  const action=body?.action;
  if(action==='create'){
    if(!exactFields(body,['action','name','alias','brandId'])||!label(body.name,60)||!label(body.alias,40)||
      body.brandId!==null&&!validId(body.brandId))return invalid();
    if(body.brandId)(await knowledge(env,owner,origin)).notes(body.brandId);
    const me={id:uid(),actor,name:body.alias,role:'owner'};
    const space={id:uid(),name:body.name,brandId:body.brandId,owner,members:[me],invites:[],items:[]};
    const store=await groupStore(env,origin,space.id);
    if(!store)return unavailable();
    if(!await remember(env,owner,origin,actor,space.id,now))return limit();
    const version=await store.save(space);
    return version?json(view(space,me,version,now)):conflict();
  }
  if(action==='join'){
    if(!exactFields(body,['action','code'])||typeof body.code!=='string'||body.code.length!==69)return invalidCode();
    const [id,secret]=body.code.split('.');
    if(!validId(id)||typeof secret!=='string'||!/^[a-f0-9]{32}$/.test(secret))return invalidCode();
    const store=await groupStore(env,origin,id),space=store?.profile;
    const hash=await digest(['invite',origin,body.code]);
    const invitation=space?.invites.find(row=>row.hash===hash&&row.until>now);
    if(!invitation||memberFor(space,actor)||space.members.length>=24)return invalidCode();
    if(!await remember(env,owner,origin,actor,id,now))return limit();
    const me={id:uid(),actor,name:invitation.name,role:invitation.role};
    space.members.push(me);
    space.invites=space.invites.filter(row=>row.id!==invitation.id&&row.until>now);
    const version=await store.save(space);
    return version?json(view(space,me,version,now)):conflict();
  }
  if(!validId(body?.space))return invalid();
  const record=await groupStore(env,origin,body.space);
  if(!record)return unavailable();
  const space=record.profile,me=memberFor(space,actor);
  if(!me)return denied();
  if(action==='view'&&exactFields(body,['action','space']))return json(view(space,me,record.version,now));
  const fields={
    invite:['name','role'],cancel:['id'],removeMember:['id'],role:['id','role'],leave:[],rename:['name'],delete:[],
    submit:['channel','title','text'],share:['post','channel','revision','withMedia'],
    edit:['id','title','text'],remove:['id'],comment:['id','note'],approve:['id','note'],changes:['id','note'],
    copy:['id'],imported:['id']
  };
  if(typeof action!=='string'||!Object.hasOwn(fields,action)||
     !exactFields(body,['action','space','version',...fields[action]]))return invalid();
  if(record.version!==body.version)return conflict();
  const own=me.role==='owner';
  if(['invite','cancel','removeMember','role','rename','delete','remove','copy','share','imported'].includes(action)&&!own)return denied();
  if(['edit','submit'].includes(action)&&!writers.includes(me.role))return denied();
  if(action==='comment'&&me.role==='viewer')return denied();
  if(action==='delete')return await record.save(null)?json({removed:true}):conflict();
  space.invites=space.invites.filter(i=>i.until>now);
  let code,focus;
  if(action==='invite'){
    if(!unique(space,body.name)||!memberRoles.includes(body.role))return invalid();
    if(space.members.length+space.invites.length>=24)return limit();
    code=space.id+'.'+uid().replaceAll('-','');
    space.invites.push({id:uid(),name:body.name,role:body.role,until:now+2*day,hash:await digest(['invite',origin,code])});
  }else if(action==='rename'){
    if(!label(body.name,60))return invalid();
    space.name=body.name;
  }else if(action==='cancel'){
    if(!space.invites.some(i=>i.id===body.id))return invalid();
    space.invites=space.invites.filter(i=>i.id!==body.id);
  }else if(['removeMember','role','leave'].includes(action)){
    const member=action==='leave'?me:space.members.find(m=>m.id===body.id);
    if(!member||member.role==='owner')return denied();
    if(action==='role'){
      if(!memberRoles.includes(body.role))return invalid();
      member.role=body.role;
    }else space.members=space.members.filter(m=>m.id!==member.id);
    for(const entry of space.items)if(entry.approver===member.id&&(action!=='role'||!leads.includes(member.role))){
      if(entry.state==='approved'){
        entry.state='open';entry.approver=null;
        event(entry,'revoked');
      }
    }
  }else if(action==='share'||action==='submit'){
    if(space.items.length>=40)return limit();
    let media=[],title=body.title,text=body.text;
    if(action==='share'){
      if(typeof body.withMedia!=='boolean'||!Number.isSafeInteger(body.revision))return invalid();
      const plan=await new PlannerRepository(env.DB,{activeOnly:true}).load(owner);
      if(plan.revision!==body.revision)return conflict();
      const post=plan.posts.find(p=>p.id===body.post&&p.stage==='draft');
      const variant=post?.variants.find(v=>v.channelId===body.channel);
      if(!variant)return invalid();
      if(space.brandId&&await (await knowledge(env,owner,origin)).assigned(post.id)!==space.brandId)
        return error(409,'TEAM_BRAND','Wähle einen Entwurf mit der Marke des Kundenbereichs.');
      title=(post.title||'Beitrag').trim().split(/\r?\n/)[0].slice(0,100).toWellFormed();
      text=variant.body;
      if(body.withMedia){
        media=variant.mediaIds.map(id=>{
          const file=plan.media.find(m=>m.id===id);
          return file?{id,type:file.mimeType,alt:file.altText}:null;
        });
        if(media.some(m=>!m))return conflict();
      }
    }
    if(!validText(title,text,body.channel))return invalid();
    const entry={id:uid(),state:'open',channel:body.channel,media,versions:[],events:[]};
    revision(entry,title,text);space.items.unshift(entry);
  }else{
    const item=space.items.find(r=>r.id===body.id);
    if(!item)return invalid();
    focus=item.id;
    if(action==='edit'){
      if(!validText(body.title,body.text,item.channel)||body.text===latest(item).text&&body.title===latest(item).title)return invalid();
      revision(item,body.title,body.text);
    }else if(action==='remove'){
      space.items=space.items.filter(i=>i!==item);focus=null;
    }else if(action==='copy'||action==='imported'){
      if(item.state!=='approved')return conflict();
      const {title,text,number}=latest(item);
      const draft='review-'+item.id+'-'+number;
      const media=item.media.map(m=>m.id);
      if(action==='copy')return json({draft,title,text,number,media,channel:item.channel,brandId:space.brandId});
      const plan=await new PlannerRepository(env.DB,{activeOnly:true}).load(owner);
      const post=plan.posts.find(p=>p.id===draft&&p.stage==='draft');
      const variant=post?.variants[0];
      if(!post||post.title!==title||post.variants.length!==1||variant.channelId!==item.channel||variant.body!==text||
        JSON.stringify(variant.mediaIds)!==JSON.stringify(media))return conflict();
      if(space.brandId&&await (await knowledge(env,owner,origin)).assigned(draft)!==space.brandId)return conflict();
      item.state='imported';event(item,'imported');
    }else{
      if(!validLine(body.note,600)||action!=='approve'&&!body.note.trim())return invalid();
      if(action!=='comment'){
        if(!canReview(me,item)||item.state!=='open')return denied();
        item.state=action==='approve'?'approved':'changes';
        item.approver=action==='approve'?me.id:null;
      }
      event(item,action,body.note.trim());
    }
  }
  // Keep the sealed row under D1's row limit even with multi-byte text.
  if(new TextEncoder().encode(JSON.stringify(space)).length>1150000)return limit();
  const version=await record.save(space);
  if(!version)return conflict();
  return action==='leave'?json({removed:true}):json({...view(space,me,version,now),code,focus});

  function revision(item,title,text){
    focus=item.id;item.author=me.id;item.authorActor=me.actor;item.approver=null;item.state='open';
    const number=(latest(item)?.number??0)+1;
    item.versions.push({number,title,text,by:me.id,at:now});
    item.versions=item.versions.slice(-3);
    event(item,number===1?'submit':'edit');
  }
  function event(item,kind,note=''){
    item.events.push({by:me.id,at:now,kind,note,number:latest(item).number});
    item.events=item.events.slice(-40);
  }
}
