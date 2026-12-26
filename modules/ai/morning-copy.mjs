import {PlannerRepository} from '../data/repository.mjs';
import {LIMITS} from '../data/domain.mjs';
import {freePlanSlots,nextMonday,weekDates} from '../workflows/ai-week.mjs';
import {shiftDay} from '../workflows/morning-time.mjs';
import {editorialAngles} from '../workflows/editorial-angles.mjs';
import {knowledge} from './knowledge.mjs';
import {normalizeAIInput} from './contracts.mjs';
import {applyLearning} from './post-learning.mjs';
import {radarBrief} from './radar.mjs';
import {reviewLimit} from './morning-access.mjs';

function slotFor(plan,state,window,week,now,reviewHolds,preparingWeek){
  const {zone,daily}=state.settings;
  const {targets,time}=daily;
  // Include unsaved reviews as tentative holds. Nothing goes into the planner
  // until the owner uses the regular review dialog and saves.
  const posts=[...plan.posts,...reviewHolds];
  function hold(local,channels,timeZone){
    posts.push({channels,timeZone,status:'draft',tags:['Vorschlag '+local.replace('T',' ')]});
  }
  // Both writers can run in parallel. Give this week's selected weekdays
  // priority over a daily slot that would spill into the following week.
  if(preparingWeek&&week?.settings&&!week.rows.length){
    const prefs=week.settings,start=nextMonday(now,prefs.zone);
    if(!week.week||week.week<start){
      for(const date of weekDates(start,prefs.days,prefs.time))hold(date,prefs.targets,prefs.zone);
    }
  }
  for(const row of week?.rows??[])hold(row.local,week.settings.targets,week.settings.zone);
  const dates=Array.from({length:7},(_,i)=>shiftDay(window.day,i)+'T'+time);
  const slots=freePlanSlots({posts,channels:plan.channels,targets,zone,dates,now:Math.max(now,window.readyAt)});
  return slots.find(s=>!s.reason)?.local;
}

export async function morningCopy(ctx,state,window,deps,preparingWeek){
  if(state.pending.length>=reviewLimit)return {status:'waiting'};
  const {owner,env,origin,generate,performanceScope,now}=ctx;
  const {daily,zone,releases}=state.settings;
  const {model,prompt,targets}=daily;
  const {vault,data,week}=deps;
  const plan=await new PlannerRepository(env.DB,{activeOnly:true}).load(owner);
  if(plan.revision&&plan.settings.timezone!==zone)return {status:'changed'};
  if(plan.posts.length>=LIMITS.posts||plan.posts.reduce((n,p)=>n+p.variants.length,0)+targets.length>LIMITS.variants)
    return {status:'full'};
  const local=slotFor(plan,state,window,week,now,ctx.reviewHolds,preparingWeek);
  if(!local)return {status:'full'};
  const brandId=data?.config?.brandId??null;
  const brief=data?.edition?await radarBrief(env,owner,origin,data.edition,brandId,now,[...state.used,...(week?.used??[])]):null;
  if(data?.edition&&!brief)return {status:'changed'};
  if(brief){
    // No claim about a source that failed its latest check. The saved goal
    // remains useful even on days when no new story has been published.
    brief.stories=brief.stories.filter(story=>(!releases||story.kind!=='release')&&
      data.checks.some(c=>c.source===story.source&&c.ok&&!c.waitingFor));
  }
  const angleOffset=(new Date(window.day+'T12:00Z').getUTCDay()+6)%7;
  const {context,evidence}=editorialAngles(brief,[local],0,{targets,angleOffset});
  const input=normalizeAIInput({kind:'plan',channels:targets,count:1,...(targets.length>1?{channelVersions:true}:{}),
    prompt:prompt.trim()||brief?.goal,source:JSON.stringify({slots:[local],zone,
      previousTopics:[...state.topics,...(week?.topics??[])].slice(-20),...context})});
  if(!input)return {status:'changed'};
  let brand;
  if(brandId){
    brand=await knowledge(env,owner,origin);
    if(!brand?.summary().brands.some(b=>b.id===brandId))return {status:'changed'};
    input.reference=await brand.context(brandId,null,'text',input.prompt);
    await applyLearning(input,env,performanceScope,brandId);
  }
  async function current(){
    return (!brand||brand.version===(await knowledge(env,owner,origin))?.version)&&await ctx.current('daily');
  }
  // The civil day was atomically claimed before beginning any work. The
  // provider is contacted once. Uncertain responses are never auto-retried.
  if(!await current())return {status:'changed'};
  const response=await generate(vault.profile,model,input);
  const posts=response.ok?(await response.json()).result?.posts:null;
  if(posts?.length!==1)return {status:'failed'};
  if(!await current())return {status:'changed'};
  const copy=posts[0];
  const row={...copy,local,...(evidence[0]?{evidence:evidence[0]}:{})};
  return {status:'ready',item:{id:crypto.randomUUID(),day:window.day,targets,model,zone,brandId,row}};
}
