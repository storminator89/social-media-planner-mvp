import {action,iconAction,node} from './editorial-ui.js';
import {channelIconName,createActionIcon} from './takt-icons.js';
import {actionIcon as icon} from './takt-icons.js';
import {CHANNELS} from './data-client/planner-targets.mjs';

export async function weeklyRequest(action,state,settings){
  const res=await fetch('/api/ai/weekly',{method:action?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{'X-Planner-Request':'1',...(action?{'Content-Type':'application/json'}:{})},
    signal:AbortSignal.timeout(action==='prepare'?75000:12000),
    body:action?JSON.stringify({action,version:state.version,...(action==='resolve'?{indices:settings}:settings?{settings}:{})}):undefined});
  const data=await res.json();
  if(!res.ok)throw Object.assign(Error(data?.error?.message||'Wochenplan nicht verfügbar.'),{code:data?.error?.code});
  if(!data?.version||!Array.isArray(data.rows))throw Error('Wochenplan nicht bestätigt.');
  return data;
}

const dates=new Intl.DateTimeFormat('de-DE',{day:'numeric',month:'short',timeZone:'UTC'});
const short=day=>dates.format(new Date(day+'T12:00Z'));
function summary(state){
  if(state.rows.length)return state.rows.length+(state.rows.length===1?' Vorschlag':' Vorschläge')+' ab '+short(state.week);
  if(state.status==='preparing')return 'Woche wird vorbereitet …';
  if(state.status==='full')return 'Keine freien Termine ab '+short(state.week);
  if(state.status==='failed')return 'Keine Vorschläge erhalten · nächste Woche neuer Versuch';
  if(state.settings&&state.morning)return state.morning==='paused'?'Morgenbriefing pausiert':'Wochenplan im Morgenbriefing';
  return state.settings?'Wochenplan aktiv':'Jede Woche vorbereiten';
}

// Suggestions stay in the encrypted review queue until the selected rows
// have been accepted as drafts or explicitly dismissed.
export function proposalCards(root,state,open,discardRow){
  const morning=!!state.pending;
  const cards=node('section','daily-proposals');
  cards.setAttribute('aria-label',morning?'Tagesvorschläge':'Vorbereitete Beiträge');
  const label=new Intl.DateTimeFormat('de-DE',{timeZone:'UTC',weekday:'short',day:'numeric',month:'short'});
  for(const [index,entry] of (morning?state.pending:state.rows).entries()){
    const settings=morning?entry:state.settings;
    const row=morning?entry.row:entry;
    const item=node('article','daily-proposal'),bar=node('div','daily-bar');
    const [day,clock]=row.local.split('T');
    const targets=node('span','daily-channels');
    let channel=settings.targets[0];
    const excerpt=node('span','daily-text',row.text);
    for(const id of settings.targets){
      const name=CHANNELS.find(c=>c.id===id)?.name;
      if(name){
        if(morning?settings.targets.length>1:settings.channelVersions){
          const icon=iconAction(name+' anzeigen',()=>{
            channel=id;
            excerpt.textContent=row.variantTexts?.[id]??row.text;
            for(const button of targets.children)button.setAttribute('aria-pressed',String(button===icon));
          },channelIconName(id),'daily-network');
          icon.setAttribute('aria-pressed',String(channel===id));targets.append(icon);
        }else{
          const icon=node('span');icon.title=name;icon.setAttribute('aria-label',name);
          icon.append(createActionIcon(channelIconName(id)));targets.append(icon);
        }
      }
    }
    const meta=node('time','',label.format(new Date(day+'T12:00Z'))+' · '+clock);
    meta.dateTime=row.local;meta.title=settings.zone;
    const discard=iconAction('Vorschlag verwerfen · '+row.title,async()=>{
      if(!confirm('Nur diesen Vorschlag verwerfen?'))return;
      root.inert=true;
      try{
        if(morning)return await discardRow(entry);
        await weeklyRequest('resolve',state,[index]);
        if(root.isConnected)await showWeeklyHome(root,open);
      }catch(error){
        if(root.isConnected){
          const status=node('p','daily-error',error.message||'Bitte Vorschläge erneut öffnen.');
          status.setAttribute('role','alert');root.querySelector('.daily-error')?.remove();root.append(status);
        }
      }finally{root.inert=false}
    },'trash','quiet');
    bar.append(targets,discard);
    const select=action('',()=>open(morning?{morning:entry,channel}:{version:state.version,index,channel}),'','daily-edit');
    select.append(meta,node('strong','',row.title),excerpt);
    const edit=node('span','daily-caption','Bearbeiten');edit.prepend(createActionIcon('edit'));
    select.append(edit);item.append(bar,select);cards.append(item);
  }
  root.append(cards);
}

let loading;
export async function showWeeklyHome(root,open,readOnly=false){
  if(!root)return;
  function paint(label,review=false){
    if(!root.isConnected)return;
    root.hidden=false;
    root.innerHTML='<div>'+icon('sparkles')+'<strong></strong><button type="button" class="button subtle"></button></div>';
    root.querySelector('strong').textContent=label;
    const button=root.querySelector('button');
    button.textContent=review?'Vorschläge prüfen':'Wochenplan';
    button.onclick=()=>open(review);
  }
  async function check(){
    let state=await weeklyRequest();
    if(state.due){
      if(document.hidden||!document.querySelector('#weekly-home'))return state;
      paint('Woche wird vorbereitet …');
      try{state=await weeklyRequest('prepare',state)}
      catch(e){
        if(e.code==='WEEKLY_CHANGED')return weeklyRequest();
        return {issue:e.code?e.message:'Wochenplan bitte prüfen.'};
      }
    }
    return state;
  }
  try{
    if(!readOnly)loading??=check().finally(()=>{loading=null});
    const result=await (readOnly?weeklyRequest():loading);
    if(!root.isConnected)return;
    if(result.issue)paint(result.issue);
    else if(result.settings){
      paint(summary(result),!!result.rows.length);
      if(result.rows.length)proposalCards(root,result,open);
    }
    else root.hidden=true;
    if(!readOnly&&result.due&&document.hidden){
      document.addEventListener('visibilitychange',()=>{
        if(root.isConnected&&!document.hidden)void showWeeklyHome(root,open);
      },{once:true});
    }
    if(result.status==='preparing')setTimeout(()=>{if(root.isConnected)void showWeeklyHome(root,open,readOnly)},10000);
  }catch{/* The regular planner remains available without the optional vault. */}
}

export function weeklyControls({root,getSettings,restore,review,afterChange,setBusy,enable,update}){
  let state,available=false;
  root.innerHTML=`<summary>${icon('sparkles')}<strong></strong>${icon('chevron-down')}</summary>
    <div><p data-info></p><p data-stored></p><div>
      <button data-review>Vorschläge prüfen</button>
      <button data-discard>Verwerfen</button>
      <button data-restore>Vorgaben laden</button>

      <button data-stop>Deaktivieren</button>
    </div><span aria-live="polite"></span></div>`;
  const el=name=>name==='enable'?enable:root.querySelector('[data-'+name+']');
  const message=root.querySelector('span[aria-live]');
  function paint(){
    const s=state.settings,ready=!!state.rows.length;
    root.querySelector('strong').textContent=summary(state);
    el('info').textContent=ready?'Die Vorschläge bleiben bis zur Prüfung erhalten.':
      state.morning?'Vorbereitung im Morgenbriefing. Änderungen dort erneut bestätigen.':
      'Beim ersten Öffnen der Übersicht pro Woche plant Takt die Folgewoche. Bis zu fünf freie Termine, eine kostenpflichtige Textanfrage, kein Versand.';
    el('stored').textContent=s?[s.days.map(d=>['So','Mo','Di','Mi','Do','Fr','Sa'][d]).join(', '),s.time,s.zone,
      ...s.targets.map(id=>CHANNELS.find(c=>c.id===id)?.name),...(s.channelVersions?['Eigener Text je Kanal']:[]),s.model].join(' · '):'';
    el('stored').hidden=!s;
    el('stop').hidden=!s;
    el('discard').hidden=el('review').hidden=!ready;
    el('restore').hidden=!s||ready||root.dataset.disabled==='true';
    if(root.dataset.disabled==='true'){
      el('review').hidden=true;
      el('info').textContent='OpenAI erneut verbinden, um den Wochenplan zu bearbeiten.';
    }
    available=!!state&&state.status!=='preparing'&&!ready;
    el('enable').textContent=s?'Aktuelle Vorgaben übernehmen':'Wöchentlich aktivieren';
    root.hidden=false;
    mode();
  }
  function mode(){
    enable.hidden=!available||!root.open||root.hidden||root.dataset.disabled==='true';
    update();
  }
  root.ontoggle=mode;
  async function run(task){
    message.textContent='';
    setBusy(true);
    try{await task()}catch(e){message.textContent=e.message;root.open=true}
    finally{setBusy(false)}
  }
  async function change(action,settings){
    state=await weeklyRequest(action,state,settings);
    paint();
    message.textContent=action==='stop'?'Deaktiviert.':action==='dismiss'?'Vorschläge verworfen.':'Gespeichert.';
    afterChange(action);
  }
  el('enable').onclick=()=>run(async()=>{
    const s=getSettings();
    if(!confirm('Beim Öffnen der Übersicht bis zu eine kostenpflichtige Textanfrage pro Woche mit '+s.model+' erlauben? Takt speichert deine Vorgaben und nutzt die gewählte Wissenseinstellung. '+(s.channelVersions?'Jeder Kanal erhält einen eigenen Text. Dafür können höhere Ausgabekosten anfallen. ':'')+(s.radar?'Ziel, Zielgruppe und passende Auszüge deiner Radar-Quellen werden an OpenAI übermittelt. ':'')+'Die Vorschläge werden nicht veröffentlicht.'))return;
    await change('enable',s);
  });
  el('stop').onclick=()=>run(async()=>{
    if(confirm('Wochenplan deaktivieren und gespeicherte Vorgaben sowie offene Vorschläge löschen?'))await change('stop');
  });
  el('discard').onclick=()=>run(async()=>{if(confirm('Diese Wochenvorschläge verwerfen?'))await change('dismiss')});
  el('restore').onclick=()=>run(()=>restore(state.settings));
  el('review').onclick=()=>run(async()=>{await restore(state.settings);review(state)});
  return async autoReview=>{
    try{
      state=await weeklyRequest();
      if(root.dataset.disabled==='true'&&!state.settings)return;
      paint();
    }
    catch(e){
      if(e.code==='WEEKLY_UNAVAILABLE'||root.dataset.disabled==='true')return;
      root.hidden=false;root.open=true;
      root.querySelector('strong').textContent='Wochenplan';
      root.querySelector('div').replaceChildren(document.createTextNode('Bitte Wochenplan erneut öffnen.'));
      return;
    }
    if(state.rows.length||autoReview)root.open=true;
    mode();
    if(autoReview&&state.rows.length&&root.isConnected&&root.dataset.disabled!=='true')el('review').click();
  };
}
