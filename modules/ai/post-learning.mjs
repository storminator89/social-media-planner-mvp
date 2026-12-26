import {channelReport,validTarget} from '../performance/http.mjs';
import {channels,activeAccount} from '../performance/accounts.mjs';
import {createDeadline} from '../oauth/x/http.mjs';
import {encryptedRecord} from './openai-account.mjs';
import {getMetaConnection} from '../meta/oauth-store.mjs';
import {isMetaId} from '../meta/oauth-contract.mjs';
import {metaReport} from '../meta/performance-http.mjs';
import {learningGoals} from '../meta/post-patterns.mjs';

const networks=['facebook','instagram',...channels];
const day=86400000;
function store(env,owner,origin,brand){
  return encryptedRecord(env,JSON.stringify([env.TAKT_SITE_ID??'',origin,owner,brand]),'learning');
}
function publicSettings({profile,version}){
  const rules={};
  for(const key of networks){
    if(!profile?.[key])continue;
    const {goal,days,targetId,updated,count}=profile[key];
    rules[key]={goal,days,targetId,updated,count,ready:!!profile[key].signal};
  }
  return {version,rules};
}

async function measure(env,scope,provider,{targetId,days,goal}){
  const reportFor=channels.includes(provider)?channelReport:metaReport;
  const response=await reportFor(env,{...scope,provider,days,expectedTarget:targetId,timeoutMs:6500});
  if(!response.ok)return null;
  const report=await response.json();
  const {count,median,patterns,leader}=report.learning[goal];
  // Don't cache a failed read as zero. A valid but small sample stays pending.
  if(report.posts.length&&report.posts.every(post=>Object.values(post.metrics).every(n=>n===null)))return null;
  const signal=count>=3&&(patterns.length||leader?.tied===1&&leader.traits.length)?
    {goal,days,count,median,patterns,
      ...(leader?.tied===1?{best:{score:leader.value,traits:leader.traits}}:{})}:null;
  return {goal,days,targetId,updated:scope.clock(),count,signal};
}

// Caller resolves the brand in this owner's encrypted library first. All counts
// are obtained from the server's read-only transport, never from browser input.
export async function learningSettings(env,scope,brand,body,{json,error}){
  const record=await store(env,scope.owner,scope.siteOrigin,brand);
  if(body===undefined)return json(publicSettings(record));
  const invalid=()=>error(400,'LEARNING_INPUT','Bitte Kanal, Konto und Ziel prüfen.');
  const stale=()=>error(409,'LEARNING_CHANGED','Einstellungen geändert. Bitte neu laden.');
  const provider=body?.provider;
  if(!networks.includes(provider))return invalid();
  if(body.version!==record.version)return stale();
  const next={...record.profile};
  if(body.action==='remove'&&Object.keys(body).length===3){
    delete next[provider];
  }else if(body.action==='enable'&&Object.keys(body).length===6){
    if(!learningGoals(provider).includes(body.goal)||![7,30,90].includes(body.days)||!(channels.includes(provider)?validTarget:isMetaId)(body.targetId))return invalid();
    const result=await measure(env,scope,provider,body);
    if(!result)return error(409,'LEARNING_UNAVAILABLE','Konto oder Kennzahlen nicht verfügbar. Bitte die Beitragsleistung neu laden.');
    next[provider]=result;
  }else return invalid();
  const version=await record.save(Object.keys(next).length?next:null);
  return version?json(publicSettings({profile:next,version})):stale();
}

export async function applyLearning(input,env,scope,brand){
  if(!brand||!['caption','improve','short','adapt','plan'].includes(input.kind))return;
  const selected=networks.filter(channel=>input.channels.includes(channel));
  if(!selected.length)return;
  // A disabled, disconnected or slow provider must not block drafting. Scope
  // checks are repeated on cache hits, and after slow reads we fence revocation.
  try{
    const record=await store(env,scope.owner,scope.siteOrigin,brand);
    if(!record?.profile)return;
    const next={...record.profile};
    const signals={};
    let changed=false;
    await Promise.allSettled(selected.map(async provider=>{
      let rule=record.profile[provider];
      if(!rule)return;
      const age=scope.clock()-rule.updated;
      if(age<0||age>=day){
        rule=await measure(env,scope,provider,rule);
        if(!rule)return;
        next[provider]=rule;
        changed=true;
      }else if(channels.includes(provider)){
        const deadline=createDeadline(4500);
        try{
          if(!await deadline.run(activeAccount(env,{...scope,provider,expectedTarget:rule.targetId})))return;
        }finally{deadline.close()}
      }else{
        if(env.TAKT_META_ENABLED!=='true')return;
        const load=scope.loadConnection??getMetaConnection;
        const connection=await load(env,{owner:scope.owner,siteOrigin:scope.siteOrigin,clock:scope.clock,provider});
        const target=provider==='facebook'?connection?.pageId:connection?.instagramAccountId;
        if(!target||target!==rule.targetId)return;
      }
      if(rule.signal)signals[provider]=rule.signal;
    }));
    if(changed){
      if(!await record.save(next))return;
    }else if(!Object.keys(signals).length||(await store(env,scope.owner,scope.siteOrigin,brand)).version!==record.version)return;
    if(Object.keys(signals).length)input.reference={...input.reference,performance:signals};
  }catch{ /* Continue with the user's other references. */ }
}
