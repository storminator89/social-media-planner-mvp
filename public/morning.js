import {action,iconAction,node,field,input,choose,editorialDialog} from './editorial-ui.js';
import {channelIconName,createActionIcon} from './takt-icons.js';
import {CHANNELS} from './data-client/planner-targets.mjs';
import {morningState,resolveMorning} from './morning-api.js';
import {proposalCards} from './ai-weekly.js';

const dayNames=['Sonntag','Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag'];
const week=[1,2,3,4,5,6,0];
const names={daily:'Tagesbeitrag',sources:'Quellen',weekly:'Wochenplan',releases:'Releases'};
const outcomes={checked:'aktuell',partial:'teilweise erreichbar',idle:'nichts fällig',ready:'bereit',waiting:'Prüfung offen',
  failed:'fehlgeschlagen',changed:'neu bestätigen',full:'kein freier Platz'};
const calendar=(ms,timeZone)=>new Intl.DateTimeFormat('de-DE',{timeZone,weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(ms);
const date=day=>new Intl.DateTimeFormat('de-DE',{timeZone:'UTC',weekday:'short',day:'numeric',month:'short'}).format(new Date(day+'T12:00Z'));
function summary(state){
  if(!state.active)return state.settings?'Pausiert':'Im Hintergrund vorbereiten';
  if(state.changed.length)return 'Einstellungen prüfen';
  if(state.running)return state.running==='running'?'Wird vorbereitet …':'Lauf unterbrochen';
  if(state.health==='late')return 'Timer verspätet';
  if(state.pending.length>=state.limit)return 'Tagesvorschläge prüfen';
  if(Object.values(state.history[0]?.results??{}).some(r=>['failed','partial','full'].includes(r)))return 'Lauf prüfen';
  return state.next?date(state.next.day)+' bis '+state.settings.time:'Aktiv';
}
function badge(icon){
  const spot=node('span','am-spot');
  spot.append(createActionIcon(icon));
  return spot;
}
function toggle(label,checked,change,icon){
  const button=action(label,()=>{
    button.setAttribute('aria-pressed',String(button.getAttribute('aria-pressed')!=='true'));change();
  },icon,'am-toggle');
  button.setAttribute('aria-pressed',String(checked));
  return button;
}
function timeField(name,value){
  const control=node('input');control.type='time';control.name=name;control.value=value;control.required=true;
  return control;
}
function history(ui,state,zone){
  const {main,tools}=ui;
  const timer=node('div','am-clock-line');
  const label=state.health==='late'?'Timer verspätet':state.lastTick?'Letztes Signal':'Warte auf erstes Signal';
  timer.append(badge('clock'),node('strong','',label));
  if(state.lastTick)timer.append(node('span','',calendar(state.lastTick,zone)));
  main.append(timer);
  if(!state.history.length)main.append(node('p','ed-empty','Hier siehst du nach dem ersten Lauf, was Takt vorbereitet hat.'));
  for(const entry of state.history){
    const row=node('article','am-history');
    const start=node('div','ed-line');
    start.append(node('strong','',date(entry.day)),node('small','',calendar(entry.at,zone)));
    row.append(start);
    for(const key of Object.keys(names)){
      const status=entry.results[key];
      if(!status)continue;
      const item=node('div','am-result'),problem=['failed','partial','changed','full'].includes(status);
      item.append(createActionIcon(problem?'alert':status==='ready'||status==='checked'?'check-circle':'clock'),
        node('span','',names[key]),node('span',problem?'ed-problem':'',outcomes[status]??'prüfen'));
      row.append(item);
    }
    main.append(row);
  }
  tools.append(action('Schließen',ui.close,'check','primary'));
}

function settings(ui,state,access,onSave){
  const {main,tools,message,close}=ui;
  const {options,active}=state;
  const saved=state.settings,original=saved?.daily;
  const zone=options.zone||access.zone;
  const wrap=node('div','am-schedule');
  const time=timeField('ready-time',saved?.time??'07:00');
  const label=field('Bereit bis',time),zoneName=node('span','am-zone',zone);
  label.classList.add('am-deadline');
  label.append(zoneName);
  const days=node('div','am-days');
  days.setAttribute('role','group');days.setAttribute('aria-label','Wochentage');
  const chosen=group=>Array.from(group.querySelectorAll('[aria-pressed=true]'),b=>b.value);
  for(const id of week){
    const day=toggle(dayNames[id].slice(0,2),(saved?.days??week).includes(id),update);
    day.setAttribute('aria-label',dayNames[id]);day.value=id;days.append(day);
  }
  wrap.append(label,days);main.append(wrap);
  const leaving=fn=>()=>{close();fn()};
  const checks={};
  function task(key,icon,copy,checked,available,setup){
    const line=node('div','am-task'),left=node('label','am-choice');
    const body=node('span','am-info');
    body.append(node('strong','',names[key]),node('small','',copy));
    left.append(badge(icon),body);
    const check=node('input');check.type='checkbox';check.name=key;
    check.checked=available&&!!checked;check.disabled=!available;check.onchange=update;
    check.setAttribute('aria-label',names[key]);checks[key]=check;
    if(available){check.setAttribute('role','switch');left.append(check)}
    line.append(left);
    if(!available&&setup)line.append(action(setup.label,leaving(setup.fn),'chevron-right','quiet'));
    main.append(line);
  }
  const sources=options.sources>0;
  task('sources','search',sources?options.sources+(options.sources===1?' Quelle':' Quellen')+' · ohne KI':'Website, RSS oder GitHub',
    saved?saved.sources:true,sources,{label:'Einrichten',fn:access.radar});
  const channels=CHANNELS.filter(c=>access.channels.some(x=>x.id===c.id&&x.enabled));
  const canWrite=!!options.models.length&&!!channels.length;
  task('daily','edit',canWrite?'Ein Entwurf mit Texten je Kanal':!options.models.length?'Textmodell erforderlich':'Bitte einen Kanal aktivieren',
    saved?original:canWrite,canWrite,!options.models.length?{label:'OpenAI',fn:access.setup}:null);
  const detail=node('div','am-copy');
  const networks=node('div','am-networks');
  networks.setAttribute('role','group');networks.setAttribute('aria-label','Kanäle');
  const defaultId=channels.find(c=>c.id===access.channel)?.id||channels.find(c=>c.id==='facebook')?.id||channels[0]?.id;
  for(const channel of channels){
    const control=toggle(channel.name,original?original.targets.includes(channel.id):channel.id===defaultId,update,channelIconName(channel.id));
    control.value=channel.id;networks.append(control);
  }
  const prompt=input('daily-prompt',original?.prompt,options.goal||'z. B. Praktische KI-Tipps für kleine Teams',900,2);
  const model=choose(options.models.map(id=>[id,id]),options.models.includes(original?.model)?original.model:options.model,'Textmodell');
  const slot=timeField('post-time',original?.time??'11:00');
  const pair=node('div','am-model');
  pair.append(field('Textmodell',model),field('Wunschzeit im Kalender',slot));
  detail.append(field(options.goal?'Auftrag · sonst dein Radar-Ziel':'Thema und Ziel',prompt),networks,pair);
  main.append(detail);
  task('weekly','calendar',options.weekly?'Bei Fälligkeit · '+options.weekly.model:'Vorschläge für die nächste Woche',
    saved?saved.weekly:false,!!options.weekly,{label:'Zum Plan',fn:()=>access.open(false)});
  if(options.releases||saved?.releases)task('releases','layers',options.releases?
    'Nur neue Versionen · '+options.releases.model:'Projektfreigabe fehlt',saved?.releases,!!options.releases,{label:'Freigabe',fn:access.releases});
  const terms=node('div','am-terms'),price=node('small'),consent=node('label','am-opt'),billing=node('input');
  billing.type='checkbox';
  const costInfo=node('span');
  billing.setAttribute('aria-label','Kostenpflichtige OpenAI-Anfragen im Hintergrund erlauben');
  costInfo.append(node('strong','','OpenAI-Kosten erlauben'),price);
  consent.append(billing,costInfo);
  tools.before(consent);
  const note=node('small');
  terms.append(note);main.append(terms);
  const apply=action(active?'Änderungen speichern':saved?'Fortsetzen':'Aktivieren',save,'check','primary');
  if(active)tools.append(action('Pausieren',()=>onSave({action:'pause'}),'pause','quiet'));
  tools.append(apply);
  function update(event){
    const daily=checks.daily.checked,release=checks.releases?.checked??false;
    if(release)checks.sources.checked=true;
    checks.sources.disabled=!sources||release;
    const cost=Number(daily)+Number(release)+Number(checks.weekly.checked);
    if(event?.target!==billing)billing.checked=false;
    detail.hidden=!daily;
    consent.hidden=!cost;
    price.textContent=cost?'Max. '+cost+(cost===1?' KI-Anfrage':' KI-Anfragen')+' pro gewähltem Tag':'Ohne Modellkosten';
    note.textContent=(cost?(daily?'Bei '+state.limit+' offenen Tagesvorschlägen pausiert der nächste Entwurf. ':''):'Ohne Modellkosten. ')+'Kein automatischer Versand.';
    apply.disabled=!!(state.running==='running'||!time.value||!chosen(days).length||!Object.values(checks).some(t=>t.checked)||
      cost&&!billing.checked||daily&&(!model.value||!slot.value||!chosen(networks).length||!prompt.value.trim()&&!options.goal));
    if(state.running==='running')message('Vorbereitung läuft …');
    else if(!chosen(days).length)message('Bitte Wochentage wählen.');
    else if(daily&&!chosen(networks).length)message('Bitte Kanal wählen.');
    else if(daily&&!prompt.value.trim()&&!options.goal)message('Bitte ein Thema eingeben.');
    else if(state.changed.length)message(state.changed.map(k=>names[k]).join(', ')+' · neu bestätigen',true);
    else if(state.health==='late')message('Timer verspätet · Verlauf prüfen',true);
    else if(active)message(summary(state));
    else message('');
  }
  function save(){
    const settings={days:chosen(days).map(Number),time:time.value,zone,sources:checks.sources.checked,
      weekly:checks.weekly.checked,releases:checks.releases?.checked??false,daily:checks.daily.checked?
        {prompt:prompt.value.trim(),model:model.value,time:slot.value,targets:chosen(networks)}:null};
    onSave({action:'enable',settings,stamp:state.stamp,consent:consent.hidden||billing.checked});
  }
  for(const el of [time,slot,prompt,model])el.oninput=update;
  billing.onchange=update;
  update();
}

export function morningHome(root,access){
  let latest,sequence=0;
  function paint(state){
    if(!root?.isConnected)return;
    latest=state;
    root.hidden=!state.available;root.replaceChildren();
    if(root.hidden)return;
    const bar=node('div','am-strip');
    const info=node('span','am-info');
    info.append(node('strong','','Morgenbriefing'),node('small','',summary(state)));
    const launch=action('',()=>open(),'','am-launch');
    launch.append(node('span','am-sun'),info,createActionIcon(state.settings?'settings':'chevron-right'));
    bar.append(launch);
    if(state.pending.length)bar.append(node('span','am-count',state.pending.length+' zur Prüfung'));
    if(state.active&&state.health==='late')bar.classList.add('am-warning');
    root.append(bar);
    if(state.pending.length){
      proposalCards(root,state,access.open,async entry=>{
        const next=await resolveMorning(state,entry.id);
        paint(next);
      });
    }
  }
  async function refresh(changesOnly=false){
    if(!root?.isConnected)return;
    const token=++sequence;
    try{
      const data=await morningState();
      if(token===sequence&&(!changesOnly||!latest||data.version!==latest.version||
        data.health!==latest.health||data.running!==latest.running||data.stamp!==latest.stamp)){
        paint(data);
        if(changesOnly)access.reloadReviews?.();
      }
      return data;
    }catch{
      if(!changesOnly&&token===sequence&&root.isConnected){
        root.hidden=false;
        root.replaceChildren(action('Morgenbriefing neu laden',()=>refresh(),'refresh','daily-link'));
      }
    }
  }
  async function open(){
    if(document.querySelector('dialog[open]'))return;
    const ui=editorialDialog('Morgenbriefing','clock');
    ui.dialog.classList.add('am-dialog');ui.dialog.id='morning-dialog';
    const data=await ui.run(morningState);
    if(!ui.dialog.open||!data)return;
    paint(data);
    if(!data.available){ui.message('Nur auf der privaten Takt-Site mit Cloud-Timer verfügbar.');return}
    const save=async body=>{
      const next=await ui.run(()=>morningState({...body,version:data.version}),'Speichern …');
      if(!next)return;
      sequence++;paint(next);ui.close();
      if(next.active&&next.next)access.notify('Morgenbriefing aktiv · '+date(next.next.day)+' bis '+next.settings.time);
      else access.notify('Morgenbriefing pausiert. Deine Vorschläge bleiben erhalten.');
    };
    const show=log=>{
      ui.dialog.querySelector('.am-opt')?.remove();
      ui.panel([ui.tab('Zeitplan',()=>show(false),!log),ui.tab('Verlauf',()=>show(true),log)]);
      if(log)history(ui,data,data.settings?.zone||access.zone);
      else settings(ui,data,access,save);
      ui.nav.append(iconAction('Neu laden',()=>{ui.close();void open()},'refresh','quiet'));
    };
    show(false);
  }
  if(root){
    if(access.entry)void open();
    else void refresh();
  }
  return {open,refresh,get available(){return latest?.available}};
}
