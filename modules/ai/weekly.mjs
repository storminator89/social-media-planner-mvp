import {radarBrief} from './radar.mjs';
import {editorialAngles} from '../workflows/editorial-angles.mjs';
import {applyLearning} from './post-learning.mjs';
import {encryptedRecord,accountVault} from './openai-account.mjs';
import {knowledge} from './knowledge.mjs';
import {normalizeAIInput} from './contracts.mjs';
import {CHANNELS} from '../data/planner-targets.mjs';
import {PlannerRepository} from '../data/repository.mjs';
import {LIMITS,timezone} from '../data/domain.mjs';
import {freePlanSlots,weekDates,nextMonday} from '../workflows/ai-week.mjs';

const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
function validSettings(s,profile){
  const versions=s?.channelVersions===true;
  const radar=Object.hasOwn(s??{},'radar');
  if(!exact(s,['prompt','targets','zone','time','days','brandId','model',...(radar?['radar']:[]),...(versions?['channelVersions']:[])])||
     radar&&(typeof s.radar!=='string'||s.radar.length!==36)||
     !profile?.choices.text.includes(s.model)||!Array.isArray(s.targets)||
     !s.targets.every(id=>CHANNELS.some(c=>c.id===id))||
     !Array.isArray(s.days)||s.days.length<1||s.days.length>5||
     !s.days.every(d=>Number.isInteger(d)&&d>=0&&d<=6)||new Set(s.days).size!==s.days.length||
     typeof s.prompt!=='string'||s.prompt.length>1800||
     !(s.brandId===null||typeof s.brandId==='string'&&s.brandId.length>0&&s.brandId.length<=64)||
     typeof s.time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(s.time))return false;
  try{return !!timezone(s.zone)&&!!normalizeAIInput({kind:'plan',channels:s.targets,prompt:s.prompt,count:1,...(versions?{channelVersions:true}:{})})}
  catch{return false}
}

// One encrypted, versioned review per owner and site. No provider
// posting permission, or credentials in this record. A GET never incurs cost.
export async function weeklyPlan({env,owner,origin,now,body,performanceScope,generate,json,error,managed,canPrepare,reviewHolds=[]}){
  if(!origin.startsWith('https://')||env.TAKT_SITE_ORIGIN&&env.TAKT_SITE_ORIGIN!==origin)
    return error(403,'WEEKLY_ORIGIN','Bitte die ursprüngliche Takt-Seite öffnen.');
  const scope=JSON.stringify([env.TAKT_SITE_ID??'',origin,owner]);
  const record=await encryptedRecord(env,scope,'weekly');
  if(!record)return error(503,'WEEKLY_UNAVAILABLE','Der verschlüsselte Speicher ist nicht verfügbar.');
  const state=record.profile??{settings:null,week:null,status:'off',rows:[]};
  const conflict=()=>error(409,'WEEKLY_CHANGED','Wochenplan geändert. Bitte erneut öffnen.');
  const changed=()=>error(409,'RADAR_SETUP','Ziel oder Quellen geändert. Bitte den Autopiloten neu bestätigen.');
  const invalid=()=>error(400,'WEEKLY_INPUT','Bitte Thema, Modell, Kanäle und Wochentage prüfen.');
  function view(profile,version){
    const {settings,week,status,rows}=profile;
    const next=settings?nextMonday(now,settings.zone):null;
    const waiting=status==='preparing'&&now-profile.startedAt<120000;
    const due=!managed?.weekly&&!!settings&&!waiting&&!rows.length&&(!week||week<next);
    return json({version,settings,week,rows,due,next,...(managed?.weekly?{morning:managed.weekly}:{}),status:status==='preparing'&&!waiting?'failed':status});
  }
  async function save(next,store=record){
    const version=await store.save(next);
    return version?view(next,version):conflict();
  }
  if(body===undefined)return view(state,record.version);
  if(!exact(body,['action','version',...(body?.action==='enable'?['settings']:body?.action==='resolve'?['indices']:[])]))return invalid();
  if(body.version!==record.version)return conflict();
  if(body.action==='resolve'){
    const {indices}=body;
    if(!Array.isArray(indices)||!indices.length||new Set(indices).size!==indices.length||
      !indices.every(i=>Number.isSafeInteger(i)&&i>=0&&i<state.rows.length))return invalid();
    const rows=state.rows.filter((_,i)=>!indices.includes(i));
    return save({...state,status:rows.length?'ready':'reviewed',rows});
  }
  if(body.action==='stop')return save({settings:null,week:state.week,status:'off',rows:[]});
  if(body.action==='dismiss'&&state.rows.length)
    return save({...state,status:'reviewed',rows:[]});
  if(!['enable','prepare'].includes(body.action))return invalid();
  const vault=await accountVault(env,owner);
  if(body.action==='enable'){
    if(state.rows.length||state.status==='preparing'&&now-state.startedAt<120000)return conflict();
    if(!validSettings(body.settings,vault?.profile))return invalid();
    const settings=body.settings;
    if(settings.radar&&!await radarBrief(env,owner,origin,settings.radar,settings.brandId,now))return changed();
    if(settings.brandId)(await knowledge(env,owner,origin)).notes(settings.brandId);
    const used=settings.radar&&state.settings?.radar===settings.radar?state.used:[];
    return save({settings,grant:crypto.randomUUID(),accountVersion:vault.version,week:state.week,status:'enabled',rows:[],used});
  }
  const {settings}=state;
  if(!settings||state.rows.length)return conflict();
  const {targets,zone,time,days,prompt,model,brandId}=settings;
  const week=nextMonday(now,zone);
  if(state.week&&state.week>=week||state.status==='preparing'&&now-state.startedAt<120000)return conflict();
  if(!validSettings(settings,vault?.profile)||vault.version!==state.accountVersion)
    return error(409,'WEEKLY_ACCOUNT','OpenAI-Zugang geändert. Wochenplan erneut aktivieren.');
  const plan=await new PlannerRepository(env.DB,{activeOnly:true}).load(owner);
  if(plan.revision&&plan.settings.timezone!==zone)
    return error(409,'WEEKLY_ZONE','Zeitzone geändert. Wochenplan erneut aktivieren.');
  const candidates=freePlanSlots({...plan,posts:[...plan.posts,...reviewHolds],targets,zone,now,dates:weekDates(week,days,time)});
  const slots=candidates.filter(r=>!r.reason).map(r=>r.local);
  if(!slots.length)return save({...state,week,status:'full',rows:[]});
  if(plan.posts.length+slots.length>LIMITS.posts||plan.posts.reduce((n,p)=>n+p.variants.length,0)+slots.length*targets.length>LIMITS.variants)
    return error(409,'WEEKLY_CAPACITY','Bitte vor der Wochenplanung Beiträge archivieren.');
  const brief=settings.radar?await radarBrief(env,owner,origin,settings.radar,brandId,now,state.used):null;
  if(settings.radar&&!brief)return changed();
  const {context,evidence}=editorialAngles(brief,slots,0,{targets,next:week});
  const input=normalizeAIInput({kind:'plan',prompt,channels:targets,count:slots.length,...(settings.channelVersions?{channelVersions:true}:{}),
    source:JSON.stringify({slots,zone,previousTopics:state.topics??[],...context})});
  if(!input)return invalid();
  if(brandId)input.reference=await (await knowledge(env,owner,origin)).context(brandId,null,'text',prompt);
  if(brandId)await applyLearning(input,env,performanceScope,brandId);
  // Claim the week before the one paid call. A timeout, reload or second tab
  // cannot cause a second charge. Stopping invalidates a late result.
  if(canPrepare&&!await canPrepare(state))return conflict();
  const claim={...state,week,status:'preparing',startedAt:now,rows:[]};
  const token=await record.save(claim);
  if(!token)return conflict();
  let rows=[];
  try{
    const response=await generate(vault.profile,model,input);
    if(response.ok){
      const {result}=await response.json();
      if(result?.posts?.length===slots.length)rows=result.posts.map((post,i)=>({...post,local:slots[i],...(evidence[i]?{evidence:evidence[i]}:{})}));
    }
  }catch{/* Retain the claim on an uncertain response. */}
  const current=await encryptedRecord(env,scope,'weekly');
  if(current.version!==token)return conflict();
  if(canPrepare&&!await canPrepare(state))rows=[];
  const used=[...(state.used??[]),...rows.map(r=>r.evidence?.id).filter(Boolean)].slice(-128);
  return save({...claim,status:rows.length?'ready':'failed',rows,used,topics:rows.map(r=>r.title)},current);
}
