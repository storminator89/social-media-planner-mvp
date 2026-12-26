import {marketReport,matchingTopics} from './market-radar.mjs';
import {strategyReport,validObjective} from './strategy.mjs';
import {nextMonday} from '../workflows/ai-week.mjs';
import {releaseStatus,releaseAction,changedSetup} from './release-pilot.mjs';
import {knowledge} from './knowledge.mjs';
import {editorialRecord,exactFields,validLine} from './editorial.mjs';
import {readFeed} from './feeds.mjs';
import {publicSource,fetchSource} from './web-source.mjs';

const hour=3600000;
const saveFields=['goal','audience','topics','sources','auto','brandId'];
const sourceKinds=['own','industry','competitor','release'];
const bounded=(value,max)=>value.replace(/\s+/gu,' ').trim().slice(0,max).toWellFormed();
const terms=value=>[...new Set(value.split(/[,\n]+/).map(x=>x.trim()).filter(Boolean))].slice(0,12);
function settings(data,origin){
  const withObjective=Object.hasOwn(data??{},'objective');
  if(!exactFields(data,withObjective?[...saveFields,'objective']:saveFields)||
     !validLine(data.goal,600)||withObjective&&(!validObjective(data.objective)||!data.goal.trim())||!validLine(data.audience,300)||!validLine(data.topics,240)||
     typeof data.auto!=='boolean'||!(data.brandId===null||validLine(data.brandId,64)&&data.brandId.trim())||
     !Array.isArray(data.sources)||data.sources.length>8||!data.goal.trim()&&!data.sources.length||
     data.auto&&!data.sources.length)return null;
  const sources=[];
  for(const entry of data.sources){
    if(!exactFields(entry,['kind','url'])||!sourceKinds.includes(entry.kind))return null;
    let item=publicSource(entry.url);
    if(!item||new URL(item.link).hostname.replace(/^www\./,'')===new URL(origin).hostname.replace(/^www\./,''))return null;
    if(entry.kind==='release'){
      if(!item.repo||item.file)return null;
      if(!item.release)item=publicSource(item.link+'/releases/latest');
    }
    if(!item||sources.some(s=>s.url===item.link))return null;
    sources.push({kind:item.release?'release':entry.kind,url:item.link});
  }
  return {...data,goal:data.goal.trim(),audience:data.audience.trim(),topics:data.topics.trim(),sources};
}

export function rankedStories(state,now){
  const words=terms(state.config?.topics??'');
  return state.items.map(item=>{
    const matches=matchingTopics(item,words);
    const score=Math.min(4,matches.length)*3+(item.kind==='release'?3:item.kind==='own'?1:0)-
      Math.max(0,now-(item.date??item.found))/(24*hour);
    return {...item,matches,score};
  }).sort((a,b)=>b.score-a.score||b.found-a.found);
}

export async function radarState(env,owner,origin){
  const store=await editorialRecord(env,owner,origin,'radar');
  if(!store)return null;
  const data=store.profile??{config:null,edition:null,items:[],history:[],checks:[],last:null};
  return {store,data};
}
export async function radarBrief(env,owner,origin,edition,brandId,now,used=[]){
  const {data}=await radarState(env,owner,origin);
  if(!data.config||!edition||edition!==data.edition||data.config.brandId!==brandId)return null;
  const {goal,audience,topics}=data.config;
  const stories=rankedStories(data,now).filter(s=>!s.hidden&&!s.restored&&!used.includes(s.id)&&
    (s.kind!=='release'||data.checks.some(c=>c.source===s.source&&c.ok&&!c.waitingFor))&&
    (s.date??s.found)<=now+hour&&now-(s.date??s.found)<30*24*hour);
  const strategy=await strategyReport(env,owner,origin,data,now,terms(topics));
  return {goal,audience,topics:terms(topics),stories,...(strategy?{plan:strategy.plan}:{})};
}
async function storyId(page){
  const data=new TextEncoder().encode(JSON.stringify([page.url,page.title,page.body]));
  const hash=await crypto.subtle.digest('SHA-256',data);
  return Array.from(new Uint8Array(hash).slice(0,16),x=>x.toString(16).padStart(2,'0')).join('');
}
async function readStories(config,state,origin,transport,now){
  const checks=[],fresh=[];
  const results=await Promise.allSettled(config.sources.map(async source=>{
    const page=await fetchSource(publicSource(source.url),origin,transport,readFeed);
    const pages=page.pages??[page];
    const items=await Promise.all(pages.map(async p=>({
      id:await storyId(p),source:source.url,kind:source.kind,url:p.url,found:now,
      ...(source.kind==='release'&&p.tagUrl?{tagUrl:p.tagUrl}:{}),
      title:bounded(p.title,120),body:bounded(p.body,3200),
      date:p.date??null,hidden:false
    })));
    return {items,waitingFor:source.kind==='release'?page.waitingFor:null};
  }));
  const known=new Set(state.history.map(h=>h.id));
  const currentReleases=new Map();
  const history=[];
  for(const [i,result] of results.entries()){
    const source=config.sources[i].url;
    const waitingFor=result.status==='fulfilled'&&result.value.waitingFor;
    checks.push({source,ok:result.status==='fulfilled',at:now,...(waitingFor?{waitingFor}:{})});
    if(result.status!=='fulfilled')continue;
    if(config.sources[i].kind==='release')currentReleases.set(source,result.value.items[0]?.id);
    for(const entry of result.value.items){
      history.push({id:entry.id,source});
      if(known.has(entry.id)){
        // A release can be withdrawn or GitHub may revert "latest".
        // Show the restored version for manual review only.
        if(entry.kind==='release'&&!state.items.some(old=>old.id===entry.id))
          fresh.push({...entry,restored:true});
        continue;
      }
      known.add(entry.id);
      fresh.push(entry);
    }
  }
  const byId=new Map(),urls=new Set();
  for(const item of [...fresh,...state.items]){
    if(currentReleases.has(item.source)&&currentReleases.get(item.source)!==item.id)continue;
    if(byId.has(item.id)||urls.has(item.url))continue;
    byId.set(item.id,item);urls.add(item.url);
  }
  const items=[...byId.values()].slice(0,40);
  const recent=new Map();
  for(const entry of [...history,...state.history])if(!recent.has(entry.id))recent.set(entry.id,entry);
  return {...state,items,checks,last:now,history:[...recent.values()].slice(0,256),running:null};
}

export async function radar(context){
  const {env,owner,origin,now,body,transport,json,error}=context;
  const saved=await radarState(env,owner,origin);
  if(!saved)return error(503,'RADAR_UNAVAILABLE','Für den Autopiloten muss der verschlüsselte Speicher eingerichtet sein.');
  const {store,data}=saved;
  const conflict=()=>error(409,'RADAR_CHANGED','Radar wurde geändert. Bitte neu laden.');
  const invalid=()=>error(400,'RADAR_INPUT','Bitte Ziel und eindeutige öffentliche HTTPS-Adressen ohne URL-Parameter prüfen.');
  async function view(state,version){
    const {config,last,edition,checks}=state;
    const running=!!state.running&&now-state.running<60000;
    const due=!context.managed?.sources&&!!config?.auto&&!running&&(!last||now-last>=24*hour);
    const items=rankedStories(state,now).map(({score,...item})=>item);
    const release=releaseStatus(state,now);
    if(release&&context.managed?.releases)release.due=false;
    const strategy=config?.objective?await strategyReport(env,owner,origin,state,now,terms(config.topics)):null;
    return json({config,edition,items,last,version,checks,running,due,web:!!transport,
      ...(config?.sources.some(s=>s.kind==='competitor'||s.kind==='industry')?{market:marketReport(state,now)}:{}),
      ...(context.managed?.available?{morningReady:true}:{}),
      ...(context.managed?.sources?{morning:context.managed.sources}:{}),
      ...(release?{release}:{}),...(strategy?{strategy}:{})});
  }
  async function save(next,target=store){
    const version=await target.save(next);
    return version?view(next??{items:[],checks:[],config:null,edition:null,last:null},version):conflict();
  }
  if(body===undefined)return view(data,store.version);
  const action=body?.action;
  if(['arm','stop','prepare','resolve'].includes(action))return releaseAction(context,data,store,save,conflict);
  if(!exactFields(body,['action','version',...(action==='save'?['config']:action==='hide'||action==='restore'?['id']:[])]))return invalid();
  if(body.version!==store.version)return conflict();
  if(action==='clear')return save(null);
  if(action==='save'){
    const config=settings(body.config,origin);
    if(!config)return invalid();
    if(config.brandId)(await knowledge(env,owner,origin)).notes(config.brandId);
    const sameBrand=data.config?.brandId===config.brandId;
    const keep=item=>sameBrand&&config.sources.some(s=>s.url===item.source);
    const changed=!sameBrand||JSON.stringify(data.config.sources)!==JSON.stringify(config.sources);
    const edition=Object.keys(config).length===Object.keys(data.config??{}).length&&Object.keys(config).every(key=>JSON.stringify(config[key])===JSON.stringify(data.config?.[key]))?data.edition:crypto.randomUUID();
    const sameCycle=sameBrand&&config.objective?.metric===data.config.objective?.metric&&config.goal===data.config.goal;
    let cycleStart=null;
    if(config.objective){
      if(sameCycle&&data.cycleStart)cycleStart=data.cycleStart;
      else{
        const profile=await env.DB.prepare('SELECT timezone FROM planner_profiles WHERE owner_id=?').bind(owner).first();
        cycleStart=nextMonday(now,profile?.timezone||'UTC');
      }
    }
    return save({...(edition===data.edition?data:changedSetup(data,config)),config,cycleStart,edition,last:changed?null:data.last,
      checks:data.checks.filter(keep),history:data.history.filter(keep),
      items:data.items.filter(keep).map(item=>({...item,kind:config.sources.find(s=>s.url===item.source).kind}))});
  }
  if(action==='hide'||action==='restore'){
    if(!data.items.some(item=>item.id===body.id))return invalid();
    const items=data.items.map(item=>item.id===body.id?{...item,hidden:action==='hide'}:item);
    return save({...data,items});
  }
  if(action!=='refresh'||!data.config?.sources.length)return invalid();
  if(!transport)return error(503,'SOURCE_DISABLED','Quellen sind nur auf der gehosteten Takt-Seite verfügbar.');
  if(data.running&&now-data.running<60000)return conflict();
  if(data.last&&now-data.last<30000)
    return error(429,'RADAR_RECENT','Gerade aktualisiert. Bitte 30 Sekunden warten.');
  const token=await store.save({...data,running:now});
  if(!token)return conflict();
  const next=await readStories(data.config,data,origin,transport,now);
  const current=await editorialRecord(env,owner,origin,'radar');
  if(current.version!==token)return conflict();
  return save(next,current);
}
