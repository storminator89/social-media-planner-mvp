import {action,field,node,iconAction} from './editorial-ui.js';
import {showModels} from './ai-model.js';
import {api} from './campaign-core.js';

const entries=data=>data.release?.reviews??[];
export function waitingLabel(check){
  if(check?.waitingFor==='stable')return 'Noch keine stabile Version';
  if(check?.waitingFor==='notes')return 'Wartet auf Release-Notizen';
  return '';
}
export function releaseSource(data,story,update,request){
  const review=entries(data).find(v=>v.story.id===story.id);
  return {...story,bundle:true,brandId:data.config.brandId,goal:review?.goal??data.config.goal,audience:review?.audience??data.config.audience,
    prepared:review,async handled(){
      if(!review)return;
      const latest=await request();
      if(entries(latest).some(v=>v.story.id===story.id))update(await request(latest,'resolve',{id:story.id}));
    }};
}

export function reviewCard(review,open,discard){
  const box=node('article','ed-story');
  const top=node('div','ed-line'),tools=node('div','ed-actions');
  top.append(node('h3','',review.story.title),node('small','',review.model));
  tools.append(action('Kampagne prüfen',open,'edit','primary'));
  if(discard)tools.append(iconAction('Vorschlag verwerfen',discard,'trash','quiet'));
  const sample=node('p','launch-excerpt',review.copy.linkedin);
  box.append(top,sample,tools);
  return box;
}

export async function pilotTab({ui,data,request,save,select,open}){
  const {main,tools,message,run}=ui;
  const {release:status,config}=data;
  const refresh=async(action,values)=>{
    const current=await request();
    if(current.edition!==data.edition)throw Error('Ziel oder Quellen geändert. Bitte den Autopiloten erneut öffnen.');
    if(action==='arm'&&current.version!==data.version)throw Error('Neue Treffer. Bitte den Autopiloten erneut öffnen.');
    const result=await request(current,action,values);
    save(result);select('releases');
  };
  for(const item of entries(data)){
    main.append(reviewCard(item,()=>open(item.story),()=>{
      if(confirm('Die vorbereitete Kampagne zu „'+item.story.title+'“ verwerfen?'))
        void run(()=>refresh('resolve',{id:item.story.id}));
    }));
  }
  const projects=config?.sources.filter(s=>s.kind==='release')??[];
  const state=node('div','ed-summary');
  const hint=status?.waiting?'Wird vorbereitet …':status?.paused?'Freigabe erneuern':
    status?.settings?'Neue Releases werden vorbereitet':'Neue Releases vorbereiten';
  const heading=node('div','ed-line');
  heading.append(node('h3','',hint));
  if(status?.settings||status?.paused){
    heading.append(action('Deaktivieren',()=>run(()=>refresh('stop')),'pause'));
  }
  state.append(heading);
  if(status?.waiting)state.append(node('p','','Bereits gestartete KI-Anfragen können Kosten verursachen.'));
  if(status?.failed)state.append(node('p','','Letzter Versuch ohne Ergebnis. Du kannst den Treffer im Radar manuell öffnen.'));
  if(entries(data).length===6)state.append(node('p','','Sechs Kampagnen warten auf Prüfung. Schließe eine ab, um Platz zu schaffen.'));
  main.append(state);
  if(status?.waiting){
    tools.append(action('Aktualisieren',()=>run(async()=>{save(await request());select('releases')}),'refresh'));
    return;
  }
  if(!config?.auto||!projects.length){
    state.append(node('p','','Füge ein GitHub-Projekt hinzu und aktiviere die tägliche Prüfung.'));
    tools.append(action('Ziel & Quellen',()=>select('config'),'settings','primary'));
    return;
  }
  const panel=node('div','ed-list'),model=node('select');
  model.name='pilot-model';
  const settings=status?.settings;
  const choices=[];
  for(const source of projects){
    const row=node('div','launch-project');
    const previous=settings?.projects.find(p=>p.url===source.url);
    const check=data.checks.find(c=>c.source===source.url),allowed=check?.ok;
    function control(text,checked){
      const label=node('label','ed-opt'),input=node('input');input.type='checkbox';input.checked=!!checked;
      label.append(input,node('span','',text));row.append(label);
      return input;
    }
    const label=source.url.split('/').slice(3,5).join('/');
    const pick=control(label,previous&&allowed),own=control('Eigenes Projekt',previous?.own);
    own.setAttribute('aria-label',label+' · eigenes Projekt');
    pick.disabled=!allowed;own.disabled=!pick.checked;
    pick.onchange=()=>{own.disabled=!pick.checked};
    if(!allowed)row.append(node('small','ed-problem','Quelle im Radar aktualisieren'));
    else if(waitingLabel(check))row.append(node('small','ed-meta',waitingLabel(check)));
    choices.push({url:source.url,pick,own});panel.append(row);
  }
  main.append(panel);
  const marker=document.createElement('span');main.append(marker);
  let profile;
  try{profile=await api('status')}catch{}
  if(!marker.isConnected)return;
  marker.remove();
  showModels(model,profile,'text',settings?.model);
  if(model.hidden){
    message('Bitte in Takt KI ein persönliches Textmodell einrichten.',true);
    return;
  }
  main.append(field('Textmodell',model));
  message('Max. 1 Textanfrage in 24 Stunden · keine Veröffentlichung');
  tools.append(action(settings?'Auswahl speichern':'Aktivieren',()=>run(async()=>{
    const projects=choices.filter(c=>c.pick.checked).map(c=>({url:c.url,own:c.own.checked}));
    if(!projects.length)throw Error('Wähle mindestens ein erreichbares Projekt.');
    if(!confirm('Ab dem nächsten neuen Release beim Öffnen der Übersicht höchstens eine kostenpflichtige Textanfrage in 24 Stunden mit '+model.value+' erlauben? Notizen, Ziel, Zielgruppe und ausgewähltes Markenwissen werden an OpenAI gesendet. Bild und Stimme bleiben separat.'))return;
    await refresh('arm',{model:model.value,projects,consent:true});
  }),'sparkles','primary'));
}
