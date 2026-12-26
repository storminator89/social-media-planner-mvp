import {accountVault} from './openai-account.mjs';
import {editorialRecord,exactFields} from './editorial.mjs';
import {knowledge} from './knowledge.mjs';
import {applyLearning} from './post-learning.mjs';
import {normalizeAIInput} from './contracts.mjs';
import {PlannerRepository} from '../data/repository.mjs';

const day=86400000;
const idOf=story=>story.tagUrl||story.title;
const channels=['linkedin','facebook','x','instagram','youtube'];
const project=(data,url)=>data.config?.sources.some(entry=>entry.kind==='release'&&entry.url===url);
const waiting=(data,now)=>!!data.preparing&&now-data.preparing.at<120000;
function next(data,now){
  if(!data.pilot||!data.config?.auto||waiting(data,now)||data.running&&now-data.running<60000||
    data.lastPaid!=null&&now-data.lastPaid<day||(data.reviews?.length??0)>=6||data.paused)return null;
  const {projects,seen,from}=data.pilot;
  return data.items.filter(story=>story.kind==='release'&&!story.hidden&&!story.restored&&story.found>=from&&
    now-story.found>=0&&now-story.found<30*day&&projects.some(p=>p.url===story.source)&&
    data.checks.some(c=>c.source===story.source&&c.ok&&!c.waitingFor)&&!seen.includes(idOf(story))&&
    !data.reviews?.some(r=>r.story.id===story.id)).sort((a,b)=>a.found-b.found)[0];
}

// Keep automation consent, the cost reservation and proposals in the same
// encrypted CAS record as the source list. Never return account revisions.
export function releaseStatus(data,now){
  const pilot=data.pilot;
  if(!pilot&&!data.reviews?.length&&!data.paused)return null;
  const busy=waiting(data,now);
  return {settings:pilot?{model:pilot.model,projects:pilot.projects}:null,
    due:!!next(data,now),waiting:busy,paused:!!data.paused,
    failed:!!data.failed||!!data.preparing&&!busy,reviews:data.reviews??[]};
}

export function changedSetup(data,config){
  const sameBrand=data.config?.brandId===config.brandId;
  return {lastPaid:data.lastPaid??null,paused:!!data.pilot||!!data.paused,
    reviews:sameBrand?(data.reviews??[]).filter(r=>config.sources.some(s=>s.kind==='release'&&s.url===r.story.source)):[]};
}

export async function releaseAction({env,owner,origin,now,body,error,performanceScope,generate,canPrepare},data,store,save,conflict){
  const invalid=()=>error(400,'RELEASE_SETTINGS','Aktualisierte GitHub-Projekte, tägliche Prüfung und Textmodell auswählen.');
  const {action}=body;
  const fields=action==='arm'?['projects','model','consent']:action==='resolve'?['id']:[];
  if(!exactFields(body,['action','version',...fields]))return invalid();
  if(body.version!==store.version)return conflict();
  if(action==='stop')return save({...data,pilot:null,preparing:null,paused:false,failed:false});
  if(action==='resolve'){
    if(!data.reviews?.some(r=>r.story.id===body.id))return conflict();
    return save({...data,reviews:data.reviews.filter(r=>r.story.id!==body.id)});
  }
  if(action==='arm'){
    const {projects,model,consent}=body;
    if(waiting(data,now)||!data.config?.auto||consent!==true||!Array.isArray(projects)||
      !projects.length||projects.length>8||!projects.every(p=>exactFields(p,['url','own'])&&
        typeof p.own==='boolean'&&project(data,p.url)&&data.checks.some(c=>c.ok&&c.source===p.url))||
      new Set(projects.map(p=>p.url)).size!==projects.length)return invalid();
    const vault=await accountVault(env,owner);
    if(!vault?.profile?.choices.text.includes(model))return invalid();
    if(data.config.brandId)(await knowledge(env,owner,origin)).notes(data.config.brandId);
    // Existing versions form the baseline. Configuration is always free.
    const seen=[...new Set([...(data.pilot?.seen??[]),...data.items.filter(s=>s.kind==='release').map(idOf)])].slice(-128);
    return save({...data,preparing:null,failed:false,paused:false,
      pilot:{projects,model,seen,grant:crypto.randomUUID(),from:now,account:vault.version}});
  }
  const story=next(data,now);
  if(action!=='prepare'||!story)return conflict();
  const {model,projects,account,seen}=data.pilot;
  const {goal,brandId,audience}=data.config;
  const pause=()=>save({...data,paused:true,preparing:null});
  const vault=await accountVault(env,owner);
  if(!vault?.profile?.choices.text.includes(model)||vault.version!==account)return pause();
  const plan=await new PlannerRepository(env.DB,{activeOnly:true}).load(owner);
  const campaignId='release-'+story.id;
  const campaign=await editorialRecord(env,owner,origin,'campaigns');
  const used={...data,pilot:{...data.pilot,seen:[...seen,idOf(story)].slice(-128)}};
  if(plan.posts.some(p=>p.id.startsWith(campaignId+'-'))||campaign?.profile?.some(c=>c.id===campaignId))return save(used);
  const targets=channels.filter(id=>!plan.channels.some(c=>c.id===id&&c.enabled===false));
  if(!targets.length)return pause();
  const own=projects.find(p=>p.url===story.source).own;
  const input=normalizeAIInput({kind:'release',channels:targets,
    prompt:['Schreibe die Kampagne auf Deutsch.',own?'Eigenes Release.':'Fremdes Release. Neutrale Einordnung.',
      goal||'Zeige den konkreten Nutzen des Releases und bitte um Feedback.',audience?'Zielgruppe '+audience:''].filter(Boolean).join('\n'),
    source:JSON.stringify({title:story.title,notes:story.body})});
  if(!input)return invalid();
  let selected;
  if(brandId){
    selected=await knowledge(env,owner,origin);
    if(!selected?.summary().brands.some(b=>b.id===brandId))return pause();
    input.reference=await selected.context(brandId,null,'text',input.prompt);
    await applyLearning(input,env,performanceScope,brandId);
  }
  async function unchanged(){
    if((await accountVault(env,owner))?.version!==account)return false;
    return !selected||selected.version===(await knowledge(env,owner,origin))?.version;
  }
  if(!await unchanged())return pause();
  // Reserve the one daily request before contacting the model. A failed
  // response, expired tab or timeout never retries the same release.
  if(canPrepare&&!await canPrepare(data.pilot))return conflict();
  const key=crypto.randomUUID();
  const claim={...used,preparing:{key,at:now,story:story.id},lastPaid:now,failed:false};
  const token=await store.save(claim);
  if(!token)return conflict();
  let copy=null;
  try{
    const response=await generate(vault.profile,model,input);
    if(response.ok)copy=(await response.json()).result;
  }catch{/* The paid reservation and seen edition remain in force. */}
  const fresh=await editorialRecord(env,owner,origin,'radar');
  const state=fresh.profile;
  if(state?.preparing?.key!==key||!state.pilot||state.edition!==data.edition)return conflict();
  const end={...state,preparing:null,failed:!copy};
  if(!await unchanged())return save({...end,paused:true},fresh);
  if(canPrepare&&!await canPrepare(data.pilot))return save(end,fresh);
  if(!copy||state.items.some(s=>s.id===story.id&&s.hidden))return save(end,fresh);
  const review={story,model,goal,brandId,audience,own,copy,at:now};
  return save({...end,reviews:[review,...(state.reviews??[])]},fresh);
}
