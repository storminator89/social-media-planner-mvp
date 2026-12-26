import {cloudMinutes,heartbeatAge} from '../automation/cloud-config.mjs';
import {timezone} from '../data/domain.mjs';
import {clockTime,morningWindow} from '../workflows/morning-time.mjs';
import {normalizeAIInput} from './contracts.mjs';
import {editorialRecord,exactFields,validLine} from './editorial.mjs';
import {accountVault,encryptedRecord} from './openai-account.mjs';

export const reviewLimit=5;
export const runningFor=6*60000;
export const tasks=['sources','daily','weekly','releases'];
export function allowed({env,owner,origin}){
  return !!(cloudMinutes(env)&&owner&&owner===env.TAKT_LINKEDIN_SETUP_OWNER&&origin===env.TAKT_SITE_ORIGIN&&
    origin?.startsWith('https://')&&env.DB?.prepare&&env.TAKT_AI_VAULT_KEY);
}
export const morningRecord=({env,owner,origin},key='morning')=>editorialRecord(env,owner,origin,key);
export function weekRecord({env,owner,origin}){
  return encryptedRecord(env,JSON.stringify([env.TAKT_SITE_ID??'',origin,owner]),'weekly');
}

// Fingerprints cover consent, not evolving results (last check, seen stories,
// used topics, drafts). Raw API account versions never leave the worker.
async function fingerprint(...parts){
  const bytes=new TextEncoder().encode(JSON.stringify(parts));
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
export async function dependencies(ctx){
  const {env,owner}=ctx;
  const [vault,radar,weekly,plan]=await Promise.all([
    accountVault(env,owner),morningRecord(ctx,'radar'),weekRecord(ctx),
    env.DB.prepare('SELECT timezone FROM planner_profiles WHERE owner_id=?').bind(owner).first()
  ]);
  const data=radar?.profile,config=data?.config,edition=data?.edition??null;
  const week=weekly?.profile,pilot=data?.pilot;
  const models=vault?.profile?.choices.text??[];
  const valid=(version,model)=>version===vault?.version&&models.includes(model);
  const zone=plan?.timezone??null;
  const hasWeek=!!(week?.settings&&valid(week.accountVersion,week.settings.model)&&
    (!zone||week.settings.zone===zone)&&(!week.settings.radar||week.settings.radar===edition));
  const hasPilot=!!(pilot&&config?.auto&&!data.paused&&valid(pilot.account,pilot.model));
  const options={
    zone,models,model:vault?.profile?.selected.text??null,goal:config?.goal??'',
    sources:config?.sources.length??0,weekly:hasWeek?{model:week.settings.model,targets:week.settings.targets}:null,
    releases:hasPilot?{model:pilot.model,count:pilot.projects.length}:null
  };
  const keys={
    sources:options.sources?edition:null,
    daily:models.length?await fingerprint(vault.version,edition):null,
    weekly:hasWeek?await fingerprint(week.grant,week.accountVersion,week.settings):null,
    releases:hasPilot?await fingerprint(pilot.grant,pilot.account,pilot.from,pilot.projects,pilot.model,edition):null
  };
  return {options,keys,stamp:await fingerprint(keys,zone),data,week,vault};
}

export function validSettings(s,options){
  if(!exactFields(s,['days','time','zone',...tasks])||!clockTime(s.time)||typeof s.zone!=='string'||
    !Array.isArray(s.days)||!s.days.length||s.days.length>7||new Set(s.days).size!==s.days.length||
    !s.days.every(d=>Number.isInteger(d)&&d>=0&&d<=6)||
    !tasks.some(k=>s[k])||!['sources','weekly','releases'].every(k=>typeof s[k]==='boolean'&&(!s[k]||options[k]))||
    s.releases&&!s.sources)return false;
  try{timezone(s.zone)}catch{return false}
  const job=s.daily;
  return job===null||!!(exactFields(job,['prompt','targets','time','model'])&&clockTime(job.time)&&
    options.models.includes(job.model)&&(!options.zone||options.zone===s.zone)&&
    validLine(job.prompt,900)&&(job.prompt.trim()||options.goal)&&
    normalizeAIInput({kind:'plan',channels:job.targets,prompt:job.prompt.trim()||options.goal,count:1}));
}

export function changed(state,keys,zone){
  return tasks.filter(k=>state.settings?.[k]&&(!keys[k]||keys[k]!==state.keys?.[k]||
    k==='daily'&&zone&&state.settings.zone!==zone));
}

export function statusOf(state,now){
  const running=state.running;
  return !running?null:now-running.at<runningFor?'running':'interrupted';
}

export async function describe(ctx,store){
  const {now,env,json}=ctx;
  const state=store.profile??{};
  const [pulse,{options,keys,stamp,data,week}]=await Promise.all([morningRecord(ctx,'morning-pulse'),dependencies(ctx)]);
  const interval=cloudMinutes(env),lastTick=pulse?.profile?.at??null;
  const since=lastTick??state.enabledAt;
  const health=since!=null&&now-since>heartbeatAge(env)?'late':lastTick===null?'waiting':'ok';
  const next=morningWindow(state,now,interval);
  return json({available:true,version:store.version,stamp,options,interval,health,lastTick,
    active:!!state.settings,settings:state.settings??state.paused??null,changed:changed(state,keys,options.zone),
    running:statusOf(state,now),next,history:state.history??[],pending:state.pending??[],limit:reviewLimit,
    waiting:{weekly:week?.rows?.length??0,releases:data?.reviews?.length??0}});
}

// Do not race a scheduled job from a visible browser. Pausing an integrated
// job keeps its on-open trigger quiet until it is explicitly set up again.
export async function controlled(ctx){
  if(!allowed(ctx))return {};
  const state=(await morningRecord(ctx))?.profile;
  const prefs=state?.settings??state?.paused;
  if(!prefs)return {available:true};
  const mode=state.settings?'active':'paused';
  return {available:true,...Object.fromEntries(tasks.filter(k=>prefs[k]).map(k=>[k,mode]))};
}

// Use the same scoped store as the timer. A deployment probe must not make
// the clock appear healthy, consume a reservation or contact an AI provider.
export async function checkMorningStorage(ctx){
  if(!allowed(ctx))throw Error('MORNING_DISABLED');
  const [record,probe]=await Promise.all([morningRecord(ctx),morningRecord(ctx,'morning-check'),dependencies(ctx)]);
  const interval=cloudMinutes(ctx.env);
  if(record.profile?.settings)morningWindow(record.profile,ctx.now,interval);
  const version=await probe.save({at:ctx.now});
  const saved=await morningRecord(ctx,'morning-check');
  if(!version||version!==saved.version||saved.profile?.at!==ctx.now)throw Error('CHECK_FAILED');
  return {checkedAt:new Date(saved.profile.at).toISOString(),interval,storage:'ok'};
}
