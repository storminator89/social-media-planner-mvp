import {PlannerRepository} from '../data/repository.mjs';
import {dateKeyAt} from '../workflows/workflows.mjs';
import {dimensions,trialMetrics,onlineMetrics,trialDay,compareTrial,webCounts} from '../workflows/trial-results.mjs';
import {editorialRecord,exactFields,validLine} from './editorial.mjs';
import {knowledge} from './knowledge.mjs';

const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(id);
const validDay=s=>typeof s==='string'&&/^(?:20|21)\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&trialDay(s)===s;
const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000;
const validCounts=rows=>Array.isArray(rows)&&rows.length===2&&rows.every(r=>exactFields(r,['events','observations'])&&
  count(r.observations)&&count(r.events)&&r.events<=r.observations);
function valid(data){
  return exactFields(data,['name','brandId','channel','axis','metric','days','pair','source'])&&validLine(data.name,60)&&
    data.name.trim()&&!/[\r\n]/.test(data.name)&&validId(data.channel)&&(data.brandId===null||validId(data.brandId))&&
    validId(data.axis)&&Object.hasOwn(dimensions,data.axis)&&validId(data.metric)&&Object.hasOwn(trialMetrics,data.metric)&&
    (data.source==='manual'||data.source==='links'&&onlineMetrics.includes(data.metric))&&[1,3,7,14,30].includes(data.days)&&
    Array.isArray(data.pair)&&data.pair.length===2&&data.pair.every(v=>exactFields(v,['post','start'])&&validId(v.post)&&validDay(v.start))&&
    data.pair[0].post!==data.pair[1].post;
}

async function signature(value){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
async function capture(data,plan){
  const posts=data.pair.map(e=>plan.posts.find(p=>p.id===e.post&&p.stage!=='idea'));
  const versions=posts.map(p=>p?.variants.find(v=>v.channelId===data.channel));
  if(!versions.every(v=>v?.body.trim())||versions[0].body.trim()===versions[1].body.trim())return null;
  return signature(versions.map((v,i)=>[posts[i].createdAt,v.id,v.channelId,v.body,v.mediaIds]));
}
async function observed(data,plan,report,now){
  const current=await capture(data,plan);
  const counts=data.source==='links'?webCounts(data,report):data.manual;
  const results=compareTrial(counts);
  const today=dateKeyAt(now,data.zone);
  const end=data.pair.map(p=>trialDay(p.start,data.days-1)).sort().at(-1);
  const blocked=!current?'missingPost':data.baseline!==current?'changed':end>=today?'running':
    data.source==='links'&&counts.some(r=>!r.complete)?'incomplete':null;
  const winner=blocked?null:results.winner;
  const proof=await signature([data.id,current,counts,winner]);
  return {counts,end,proof,...results,state:blocked??results.state,winner,adopted:winner!==null&&data.approved===proof};
}
async function inputs(env,owner,origin,items){
  const plan=await new PlannerRepository(env.DB,{activeOnly:true}).load(owner);
  const report=items.some(i=>i.source==='links')?(await editorialRecord(env,owner,origin,'outcomes'))?.profile:null;
  return {plan,report:report??{links:[],days:[]}};
}

export async function experiments({env,owner,origin,now,body,json,error}){
  const record=await editorialRecord(env,owner,origin,'trials');
  if(!record)return error(503,'TRIALS_STORAGE','Verschlüsselter Speicher nicht verfügbar.');
  const items=record.profile??[];
  const invalid=()=>error(400,'TRIALS_INPUT','Kanal, Beiträge, Ziele und Zeiträume prüfen.');
  const stale=()=>error(409,'TRIALS_CHANGED','Test oder Messwerte geändert. Bitte neu öffnen.');
  const {plan,report}=await inputs(env,owner,origin,[...items,...(body?.data?.source==='links'?[{source:'links'}]:[])]);
  const show=async(list,version)=>json({items:await Promise.all(list.map(async item=>({
    ...item,results:await observed(item,plan,report,now)
  }))),version});
  if(body===undefined)return show(items,record.version);
  const action=body?.action;
  const fields={create:['data'],remove:[],restart:['pair'],measure:['rows'],adopt:['proof'],forget:[]};
  if(!validId(action)||!Object.hasOwn(fields,action)||!exactFields(body,['action','id','version',...fields[action]])||!validId(body.id))return invalid();
  if(body.version!==record.version)return stale();
  const old=items.find(i=>i.id===body.id);
  if(action==='create'?!!old:!old)return stale();
  const next=items.filter(i=>i.id!==body.id);
  let experiment;
  if(action==='create'||action==='restart'){
    if(action==='create'&&items.length>=40)return error(409,'TRIALS_LIMIT','Bis zu 40 Tests. Entferne zuerst einen älteren Test.');
    const data=action==='create'?body.data:{...Object.fromEntries(['name','brandId','channel','axis','metric','days','source'].map(k=>[k,old[k]])),pair:body.pair};
    if(!valid(data))return invalid();
    const baseline=await capture(data,plan);
    if(!baseline)return invalid();
    if(data.brandId){
      const directory=await knowledge(env,owner,origin);
      directory.notes(data.brandId);
      for(const row of data.pair)if(await directory.assigned(row.post)!==data.brandId)
        return error(409,'TRIALS_BRAND','Beide Beiträge müssen dieser Marke zugeordnet sein.');
    }
    experiment={...data,id:body.id,baseline,zone:plan.settings.timezone,name:data.name.trim(),created:now,
      manual:[{events:0,observations:0},{events:0,observations:0}],approved:null};
  }else if(action==='measure'){
    if(old.source!=='manual'||!validCounts(body.rows)||old.baseline!==await capture(old,plan))return invalid();
    experiment={...old,manual:body.rows,approved:null};
  }else if(action==='adopt'){
    const result=await observed(old,plan,report,now);
    if(result.winner===null||!old.brandId||result.proof!==body.proof)return stale();
    const directory=await knowledge(env,owner,origin);
    for(const row of old.pair)if(await directory.assigned(row.post)!==old.brandId)return stale();
    experiment={...old,approved:result.proof};
  }else if(action==='forget')experiment={...old,approved:null};
  if(experiment)next.unshift(experiment);
  const version=await record.save(next.length?next:null);
  return version?show(next,version):stale();
}

// Only approved, unchanged evidence for the selected brand and channel may
// influence new writing. No post text, URLs, test names or raw counts leave Takt.
export async function applyExperiments(input,env,{owner,siteOrigin,clock},brand){
  if(!brand||!['caption','improve','short','adapt','plan','release'].includes(input.kind)||!input.channels.length)return;
  try{
    const record=await editorialRecord(env,owner,siteOrigin,'trials');
    const chosen=record?.profile?.filter(e=>e.approved&&e.brandId===brand&&input.channels.includes(e.channel)).slice(0,4);
    if(!chosen?.length)return;
    const directory=await knowledge(env,owner,siteOrigin);
    const {plan,report}=await inputs(env,owner,siteOrigin,chosen);
    const hints=[];
    for(const item of chosen){
      const result=await observed(item,plan,report,clock());
      if(!result.adopted||hints.some(h=>h.channel===item.channel&&h.axis===item.axis))continue;
      if(!(await Promise.all(item.pair.map(e=>directory.assigned(e.post)))).every(id=>id===brand))continue;
      hints.push({channel:item.channel,axis:item.axis,suggestion:dimensions[item.axis][result.winner+1]});
    }
    if(hints.length&&(await editorialRecord(env,owner,siteOrigin,'trials')).version===record.version)
      input.reference={...input.reference,experiments:hints};
  }catch{ /* Skip missing or stale evidence. */ }
}
