import {knowledge} from './knowledge.mjs';
import {PlannerRepository} from '../data/repository.mjs';
import {editorialRecord,exactFields,validLine} from './editorial.mjs';

const metrics=['visits','leads','signups','sales'];
const day=86400000;
function validTotal(row,now){
  if(!exactFields(row,['code','day',...metrics])||!validLine(row.day,10)||!/^\d{4}-\d\d-\d\d$/.test(row.day))return false;
  const time=Date.parse(row.day+'T00:00Z');
  return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===row.day&&time<=now+day&&time>=now-730*day&&
    metrics.every(key=>Number.isSafeInteger(row[key])&&row[key]>=0&&row[key]<=10000000);
}
export function trackedURL(value,channel,campaign,code){
  if(!validLine(value,1800)||!/^https:\/\/[^/@]/i.test(value)||/[\s\\]/.test(value))return null;
  try{
    const url=new URL(value);
    if(url.protocol!=='https:'||url.port||url.username||url.password||!url.hostname.includes('.')||
      [...url.searchParams.keys()].some(k=>/^(token|access_token|key|secret|signature|code|auth|password|x-amz-signature)$/i.test(k)))return null;
    const slug=campaign.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').split('-').filter(Boolean).join('-');
    for(const key of [...url.searchParams.keys()])if(/^utm_/i.test(key))url.searchParams.delete(key);
    url.searchParams.set('utm_source',channel);url.searchParams.set('utm_medium','social');
    url.searchParams.set('utm_campaign',slug||'social');url.searchParams.set('utm_content',code);
    return url.href.length<=2048?url.href:null;
  }catch{return null}
}

export async function outcomes({env,owner,origin,now,body,json,error,ingest=false}){
  const store=await editorialRecord(env,owner,origin,'outcomes');
  if(!store)return error(503,'RESULTS_STORAGE','Ergebnisspeicher nicht verfügbar.');
  const {links,days}=store.profile??{links:[],days:[]};
  const invalid=()=>error(400,'RESULTS_INPUT','Kanal, Link, Datum und Tageswerte prüfen.');
  const stale=()=>error(409,'RESULTS_CHANGED','Ergebnisse geändert. Bitte neu laden.');
  const limit=()=>error(409,'RESULTS_FULL','Bitte zuerst ältere Links und Werte entfernen.');
  const show=(data,version)=>json({...data,links:data.links.map(({scope,...link})=>link),version});
  const save=async data=>{
    const version=await store.save(data);
    if(!version)return stale();
    return ingest?json({accepted:body.rows.length}):show(data,version);
  };
  if(!ingest&&body===undefined)return show({links,days},store.version);
  if(!body||typeof body!=='object')return invalid();
  if(!ingest&&body.version!==store.version)return stale();
  if(ingest&&body.action!=='import')return invalid();
  if(body.action==='remove'&&exactFields(body,['action','version','code'])){
    if(!links.some(l=>l.code===body.code))return invalid();
    return save({links:links.filter(l=>l.code!==body.code),days:days.filter(d=>d.code!==body.code)});
  }
  if(body.action==='create'&&exactFields(body,['action','version','post','channel','campaign','url'])){
    const {post,channel,campaign}=body;
    if(!validLine(campaign,60)||!campaign.trim()||/[\r\n]/.test(campaign))return invalid();
    const planner=await new PlannerRepository(env.DB,{activeOnly:true}).load(owner);
    const target=planner.posts.find(p=>p.id===post);
    if(!target||target.stage==='idea'||!target.variants.some(v=>v.channelId===channel))return invalid();
    const code='tk_'+crypto.randomUUID().replaceAll('-','').slice(0,20);
    const url=trackedURL(body.url,channel,campaign,code);
    if(!url)return invalid();
    if(links.length>=200)return limit();
    const binding=(await knowledge(env,owner,origin)).binding(target);
    const theme=target.tags?.find(v=>v.startsWith('Thema · '))?.slice(8)??null;
    const scope={born:target.createdAt,brandId:binding?.brandId??null,assignment:binding?.assignedAt??null,theme};
    const entry={code,post,channel,campaign:campaign.trim(),created:now,url,scope};
    return save({links:[entry,...links],days});
  }
  if(body.action!=='import'||!exactFields(body,ingest?['action','rows']:['action','rows','version'])||
     !Array.isArray(body.rows)||!body.rows.length||body.rows.length>250)return invalid();
  const next=new Map(days.map(d=>[d.day+'/'+d.code,d]));
  const known=new Set(links.map(l=>l.code)),seen=new Set();
  for(const row of body.rows){
    if(!validTotal(row,now)||!known.has(row.code))return invalid();
    const id=row.day+'/'+row.code;
    if(seen.has(id))return invalid();
    seen.add(id);
    next.set(id,row);
  }
  if(next.size>4000)return limit();
  return save({links,days:[...next.values()]});
}
