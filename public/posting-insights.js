import {readAI, requestAI} from './ai-request.js';
import {findNextPostingSlots} from './workflows/posting-schedules.mjs';
import {metricLabels,needsAccess} from './report-channels.js';
import {recommendTimes,timingSamples} from './workflows/posting-insights.mjs';

const days=['Sonntag','Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag'];
const format=n=>n.toLocaleString('de-DE');
export function reportTimes(report,goal,zone){
  const samples=timingSamples(report.posts,goal,report.measuredAt??Date.now(),report.days);
  return recommendTimes(samples.values(),zone);
}
export function timeLabel(slot){
  return slot.byDay?days[slot.weekday]+' · '+slot.time+' Uhr':slot.time+' Uhr · mehrere Wochentage';
}
export function timeEvidence(slot,label){
  return label+' im Median · '+format(slot.typical)+' statt '+format(slot.baseline)+
    ' ('+slot.count+' gegenüber '+slot.others+' Beiträgen)';
}
export function timingStatus({suggestions,count}){
  if(count<6)return count+' von 6 Beiträgen ab 24 Stunden mit Messwerten.';
  if(!suggestions.length)return count+' Beiträge · noch kein wiederkehrender Zeitvorteil.';
  return count+' Beiträge · '+(suggestions[0].byDay?'Stärkste Wochenzeiten':'Stärkste Uhrzeiten · Wochentag zum Testen');
}

export async function fetchReport(provider,days,target,signal){
  const query=new URLSearchParams({provider,days});
  if(provider==='linkedin'&&target)query.set('target',target);
  const endpoint=['facebook','instagram'].includes(provider)?'/api/providers/meta/performance':'/api/providers/performance';
  return fetch(endpoint+'?'+query,{signal,cache:'no-store',redirect:'error',
    headers:{Accept:'application/json','X-Planner-Request':'1',...(provider==='x'?{'X-Takt-X-Read':'1'}:{})}});
}

function node(tag,text){
  const el=document.createElement(tag);
  el.textContent=text;
  return el;
}

export function nextOccurrence(state,provider,schedule,{weekday,time},after){
  const postingSchedule={...schedule,slots:[{id:'preview',weekday,time}]};
  const channels=state.channels.map(c=>c.id===provider?{...c,postingSchedule}:c);
  let postId='preview';
  const ids=new Set(state.posts.map(post=>post.id));
  for(let i=1;ids.has(postId);i++)postId='preview'+i;
  const {suggestions}=findNextPostingSlots({...state,channels},{
    postId,channelIds:[provider],displayTimezone:schedule.timezone,limit:1,horizonDays:29,after
  });
  return suggestions[0]?.instant;
}

function availability(state,provider,schedule,slot){
  if(schedule.paused)return 'Vorschläge pausiert';
  try{
    const date=nextOccurrence(state,provider,schedule,slot);
    return date?'Nächster freier Termin · '+new Date(date).toLocaleDateString('de-DE',{
      weekday:'short',day:'numeric',month:'short',timeZone:schedule.timezone
    }):'In den nächsten vier Wochen belegt';
  }catch{return 'Verfügbarkeit bitte in der Planung prüfen.'}
}

// One instance per open channel. Keep the report through local slot edits only.
export function createTimingPanel(provider,add,initial,initialGoal){
  const root=node('section','');
  root.className='times-insights';
  const labels=metricLabels(provider);
  const live=node('button',provider==='x'?'X einmal abrufen · ggf. kostenpflichtig':'Beste Zeiten ermitteln');
  live.type='button';
  live.className='button subtle';
  const link=node('a','Beitragsleistung');
  link.href='/performance.html?provider='+provider+'&days=90';
  link.target='_blank';
  link.rel='noopener';
  const source=node('select',''),goal=node('select',''),account=node('select','');
  source.setAttribute('aria-label','Quelle der Posting-Zeiten');
  goal.setAttribute('aria-label','Ziel der Posting-Zeiten');
  account.setAttribute('aria-label','LinkedIn-Unternehmensseite');
  source.add(new Option('Aktuelle Beiträge · 90 Tage',''));
  source.hidden=account.hidden=goal.hidden=true;
  const actions=node('div',''),status=node('div',''),results=node('div','');
  actions.className='times-insight-actions';
  status.setAttribute('role','status');
  actions.append(live,source,account,goal,link);
  root.append(actions,status,results);
  let zone,schedule,state,report,history,pending;
  function paint(){
    results.replaceChildren();
    const data=history||report;
    if(!data)return;
    const insight=history||reportTimes(report,goal.value,zone);
    const label=labels[history?.goal||goal.value];
    const stamp=history?new Date(history.updated).toLocaleDateString('de-DE',{timeZone:zone}):'';
    status.textContent=[data.account,history&&label,data.days+' Tage',history&&'Stand '+stamp,
      data.partial&&'Unvollständige Daten',timingStatus(insight)].filter(Boolean).join(' · ');
    for(const slot of insight.suggestions){
      const row=node('div',''),info=node('div','');
      row.className='times-insight';
      info.append(node('strong',timeLabel(slot)),node('small',timeEvidence(slot,label)));
      info.append(node('small',availability(state,provider,schedule,slot)));
      const exists=schedule.slots.some(s=>s.time===slot.time&&s.weekday===slot.weekday);
      row.append(info);
      if(exists||schedule.slots.length>=56)row.append(node('span',exists?'Eingetragen':'56 Zeiten erreicht'));
      else{
        const button=node('button',(slot.byDay?'':days[slot.weekday]+' · ')+'Übernehmen');
        button.type='button';
        button.className='button primary';
        button.setAttribute('aria-label',days[slot.weekday]+' '+slot.time+' Uhr übernehmen');
        button.onclick=()=>add(slot);
        row.append(button);
      }
      results.append(row);
    }
  }
  async function brands(){
    try{
      const {brands}=await requestAI('knowledge/brands',{timeoutMs:9000});
      for(const b of brands)source.add(new Option('Verlauf · '+b.name,b.id));
      source.hidden=source.length<2;
    }catch{ /* Live reports also work without a configured knowledge vault. */ }
  }
  async function readReport(provider,period,account,signal){
    const response=await fetchReport(provider,period,account,signal);
    return {response,value:await response.json()};
  }
  function showReport(data,previous){
    if(data.provider!==provider||!data.learning)throw Error();
    report=data;
    goal.replaceChildren(...Object.keys(data.learning).map(key=>new Option(labels[key],key)));
    if(Object.hasOwn(data.learning,previous))goal.value=previous;
    goal.hidden=false;
    if(data.choices?.length){
      account.replaceChildren(...data.choices.map(p=>new Option(p.name,p.id)));
      account.value=data.targetId;
      account.hidden=data.choices.length<2;
    }
  }
  if(initial?.provider===provider){
    showReport(initial,initialGoal);
    live.hidden=link.hidden=true;
    source.options[0].textContent='Aktuelle Beiträge · '+initial.days+' Tage';
  }
  async function load(){
    pending?.abort();
    const request=pending=new AbortController();
    const signal=AbortSignal.any([request.signal,AbortSignal.timeout(16000)]);
    const brand=source.value;
    const period=initial?.provider===provider?initial.days:90;
    report=history=null;
    results.replaceChildren();
    status.textContent='Zeiten werden ausgewertet …';
    goal.hidden=account.hidden=true;
    live.hidden=true;
    try{
      const {response:res,value:data}=brand
        ?await readAI('knowledge/learning',{signal,headers:{'X-Takt-Brand':brand},data:{action:'timing',zone,provider}})
        :await readReport(provider,period,account.value,signal);
      if(request.signal.aborted)return;
      if(!data)throw Error();
      if(!res.ok){
        status.textContent=data.error?.message||(res.status===409?needsAccess[provider]||'Bitte das Konto verbinden.':'Kennzahlen gerade nicht verfügbar.');
        return;
      }
      if(brand)history=data;
      else{
        if(data.days!==period)throw Error();
        showReport(data,goal.value);
      }
      paint();
    }catch{
      if(!request.signal.aborted)status.textContent='Auswertung nicht verfügbar. Bitte erneut versuchen.';
    }finally{
      if(!request.signal.aborted){
        pending=null;
        live.hidden=!!(history||report);
        if(brand)live.textContent='Verlauf erneut laden';
      }
    }
  }
  void brands();
  const liveLabel=live.textContent;
  live.onclick=load;
  account.onchange=load;
  goal.onchange=paint;
  source.onchange=()=>{
    if(!source.value){
      live.textContent=liveLabel;
      if(provider==='x'){
        pending?.abort();
        pending=history=report=null;
        live.hidden=false;
        status.textContent='';
        results.replaceChildren();
        return;
      }
    }
    void load();
  };
  return {root,dispose:()=>pending?.abort(),update(nextState,nextSchedule){
    const changed=zone&&zone!==nextSchedule.timezone;
    zone=nextSchedule.timezone;
    state=nextState;
    schedule=nextSchedule;
    if(changed&&source.value)void load();
    else paint();
  }};
}
