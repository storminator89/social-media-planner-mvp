import {proposalTag} from '../workflows/ai-week.mjs';
import {cloudMinutes} from '../automation/cloud-config.mjs';
import {morningWindow} from '../workflows/morning-time.mjs';
import {allowed,morningRecord,dependencies,validSettings,changed,statusOf,describe} from './morning-access.mjs';
import {exactFields} from './editorial.mjs';
import {morningCopy} from './morning-copy.mjs';
import {radar} from './radar.mjs';
import {accountVault} from './openai-account.mjs';
import {weeklyPlan} from './weekly.mjs';

export async function morning(ctx){
  const {body,error,json,now}=ctx;
  if(!allowed(ctx))return body===undefined?json({available:false}):
    error(403,'MORNING_DISABLED','Nur auf der privaten Takt-Site mit Cloud-Timer verfügbar.');
  const store=await morningRecord(ctx);
  if(body===undefined)return describe(ctx,store);
  const fields={enable:['settings','stamp','consent'],pause:[],resolve:['id']};
  const invalid=()=>error(400,'MORNING_INPUT','Bitte Uhrzeit, Tage und Aufgaben prüfen.');
  const conflict=()=>error(409,'MORNING_CHANGED','Dein Morgenbriefing hat sich geändert. Bitte neu laden.');
  if(typeof body?.action!=='string'||!Object.hasOwn(fields,body.action)||
    !exactFields(body,['action','version',...fields[body.action]]))return invalid();
  if(body.version!==store.version)return conflict();
  const state=store.profile??{pending:[],used:[],topics:[],history:[]};
  let next;
  if(body.action==='resolve'){
    if(!state.pending.some(p=>p.id===body.id))return conflict();
    next={...state,pending:state.pending.filter(p=>p.id!==body.id)};
  }else if(body.action==='pause'){
    if(!state.settings)return conflict();
    next={...state,settings:null,paused:state.settings,running:null};
  }else{
    const {settings,consent,stamp}=body;
    const deps=await dependencies(ctx);
    if(stamp!==deps.stamp||statusOf(state,now)==='running')return conflict();
    if(consent!==true||!validSettings(settings,deps.options))return invalid();
    const same=deps.data?.edition===state.edition;
    next={...state,settings,keys:deps.keys,edition:deps.data?.edition,paused:null,enabledAt:now,running:null,
      used:same?state.used:[],topics:same?state.topics:[]};
  }
  const version=await store.save(next);
  return version?describe(ctx,{version,profile:next}):conflict();
}

async function sources(ctx,deps){
  const {data}=deps;
  const store=await morningRecord(ctx,'radar');
  if(store.profile?.edition!==data?.edition||!await ctx.current('sources'))return 'changed';
  let checks=store.profile.checks;
  if(!store.profile.last||ctx.now-store.profile.last>=30000){
    const res=await radar({...ctx,body:{action:'refresh',version:store.version}});
    if(!res.ok)return 'failed';
    checks=(await res.json()).checks;
    deps.data={...data,checks};
  }
  return !checks.some(c=>c.ok)?'failed':checks.some(c=>!c.ok)?'partial':'checked';
}

async function proposals(ctx,task){
  const weekly=task==='weekly',request=weekly?weeklyPlan:radar;
  const read=await request(ctx);
  if(!read.ok)return 'failed';
  const view=await read.json();
  if(weekly?view.rows.length:!view.release?.due&&view.release?.reviews?.length)return 'waiting';
  if(!(weekly?view.due:view.release?.due))return 'idle';
  const canPrepare=grant=>ctx.current(task,grant);
  if(!await canPrepare())return 'changed';
  const result=await request({...ctx,canPrepare,body:{action:'prepare',version:view.version}});
  if(!result.ok)return 'failed';
  const after=await result.json();
  if(weekly)return after.rows.length?'ready':after.status==='full'?'full':'failed';
  if(after.release?.paused)return 'changed';
  return after.release?.failed?'failed':after.release?.reviews.length>view.release.reviews.length?'ready':'idle';
}

async function finish(ctx,key,record,item){
  // Resolving an older review is safe while a new one is in progress. Never
  // resurrect a discarded review or write through a concurrent pause.
  for(let turn=0;turn<3;turn++){
    const store=await morningRecord(ctx),state=store.profile;
    if(state?.running?.key!==key)return;
    const next={...state,running:null,history:[record,...state.history].slice(0,7)};
    if(item){
      next.pending=[item,...state.pending];
      next.topics=[...state.topics,item.row.title].slice(-14);
      if(item.row.evidence?.id)next.used=[...state.used,item.row.evidence.id].slice(-128);
    }
    if(await store.save(next))return;
  }
}

// The only entry is the trusted host timer. No planner writer, publishing
// grant or user-selected principal is passed into this job.
export async function prepareMorning(ctx){
  if(!allowed(ctx))return;
  const {now,env}=ctx;
  const [store,pulse]=await Promise.all([morningRecord(ctx),morningRecord(ctx,'morning-pulse')]);
  if(!pulse.profile||pulse.profile.at<now)await pulse.save({at:now});
  const state=store.profile;
  if(!state?.settings||statusOf(state,now)==='running')return;
  const window=morningWindow(state,now,cloudMinutes(env));
  if(!window?.due)return;
  // Atomic per-owner reservation survives retries, timeouts, DST and changes
  // of settings. Never repeat a day after a possibly billable interruption.
  const key=crypto.randomUUID();
  const record={at:now,day:window.day,readyAt:window.readyAt,results:{}};
  const deps=await dependencies(ctx);
  const claim={...state,lastDay:window.day,running:{key,at:now}};
  if(!await store.save(claim))return;
  const {settings}=state;
  const stale=changed(state,deps.keys,deps.options.zone);
  // Recheck the claim and the dependencies of this specific task just
  // before spending. A refresh changes the radar revision, not its edition.
  async function current(task,grant){
    if(stale.includes(task))return false;
    const active=(await morningRecord(ctx)).profile;
    if(active?.running?.key!==key)return false;
    if(task==='sources')return true;
    if(task==='releases')return !grant||grant.grant===deps.data.pilot.grant&&grant.from===deps.data.pilot.from;
    if(task==='weekly'&&grant&&(grant.grant!==deps.week.grant||
        JSON.stringify(grant.settings)!==JSON.stringify(deps.week.settings)))return false;
    const vault=await accountVault(env,ctx.owner);
    if(vault?.version!==deps.vault.version)return false;
    if(task==='weekly'&&!deps.week.settings.radar)return true;
    return (await morningRecord(ctx,'radar')).profile?.edition===deps.data?.edition;
  }
  const reviewHolds=state.pending.map(({zone,targets,row})=>({status:'draft',channels:targets,timeZone:zone,
    tags:[proposalTag(row.local)]}));
  const job={...ctx,current,reviewHolds};
  let item=null;
  const run=async(task,fn)=>{
    if(!settings[task])return;
    try{record.results[task]=stale.includes(task)?'changed':await fn(deps)}
    catch{record.results[task]='failed'}
  };
  // Refresh once before the copywriters read the latest material. Their own
  // existing weekly/release reservations still guard manual concurrent runs.
  await run('sources',deps=>sources(job,deps));
  await Promise.all([
    run('daily',async deps=>{
      const result=await morningCopy(job,state,window,deps,settings.weekly&&!stale.includes('weekly'));
      item=result.item;
      return result.status;
    }),
    run('weekly',()=>proposals(job,'weekly')),
    run('releases',()=>record.results.sources==='failed'?'failed':proposals(job,'releases'))
  ]);
  await finish(ctx,key,record,item);
}
