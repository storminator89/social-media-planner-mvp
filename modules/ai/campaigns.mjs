import {CHANNELS} from '../data/planner-targets.mjs';
import {PlannerRepository} from '../data/repository.mjs';
import {editorialRecord,exactFields,validLine} from './editorial.mjs';
import {knowledge} from './knowledge.mjs';

const metrics=['planned','visits','leads','sales','signups'];
const line=(s,max)=>validLine(s,max)&&s.trim()&&!/[\r\n]/.test(s);
const positive=n=>Number.isSafeInteger(n)&&n>=1&&n<=1000000;
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(id);
function validate(data){
  return exactFields(data,['name','goal','metric','target','count','entries','brandId'])&&line(data.name,46)&&
    validLine(data.goal,600)&&data.goal.trim()&&metrics.includes(data.metric)&&positive(data.target)&&
    (data.count===0||positive(data.count))&&(data.metric!=='planned'||data.count===0)&&
    (data.brandId===null||validId(data.brandId))&&Array.isArray(data.entries)&&data.entries.length>=1&&
    data.entries.length<=10*CHANNELS.length&&data.entries.every(e=>exactFields(e,['id','format'])&&validId(e.id)&&line(e.format,48))&&
    new Set(data.entries.map(e=>e.id)).size===data.entries.length;
}

// The campaign points to owner-bound planner records. It never keeps copies of
// the source text or posts and changing a campaign never changes delivery.
export async function campaigns({env,owner,origin,now,body,json,error}){
  const record=await editorialRecord(env,owner,origin,'campaigns');
  if(!record)return error(503,'CAMPAIGNS_UNAVAILABLE','Verschlüsselter Kampagnenspeicher nicht eingerichtet.');
  const list=record.profile??[];
  const result=(items,version)=>json({items,version});
  const conflict=()=>error(409,'CAMPAIGNS_CHANGED','Kampagnen geändert. Bitte neu öffnen.');
  const invalid=()=>error(400,'CAMPAIGN_INPUT','Name, Ziel und zugehörige Beiträge prüfen.');
  if(body===undefined)return result(list,record.version);
  const action=body?.action;
  if(!['save','remove'].includes(action)||!exactFields(body,action==='save'?['action','id','version','data']:['action','id','version'])||!validId(body.id))return invalid();
  if(body.version!==record.version)return conflict();
  const previous=list.find(c=>c.id===body.id);
  const next=list.filter(c=>c.id!==body.id);
  if(action==='remove'){
    if(!previous)return conflict();
  }else{
    const c=body.data;
    if(!validate(c))return invalid();
    if(next.length>=80)return error(409,'CAMPAIGN_LIMIT','Bitte zuerst eine Kampagne entfernen.');
    if(c.brandId)(await knowledge(env,owner,origin)).notes(c.brandId);
    const plan=await new PlannerRepository(env.DB,{activeOnly:true}).load(owner);
    const ids=new Set(plan.posts.filter(p=>p.stage!=='idea').map(p=>p.id));
    if(c.entries.some(e=>!ids.has(e.id)&&!previous?.entries.some(old=>old.id===e.id)))return invalid();
    next.unshift({...c,id:body.id,name:c.name.trim(),goal:c.goal.trim(),createdAt:previous?.createdAt??now,updatedAt:now});
  }
  if(new TextEncoder().encode(JSON.stringify(next)).byteLength>1300000)
    return error(409,'CAMPAIGN_LIMIT','Kampagnenspeicher voll. Bitte ältere Kampagnen entfernen.');
  const version=await record.save(next.length?next:null);
  return version?result(next,version):conflict();
}
