import {marketPanel} from './market-radar.js';
import {action,iconAction,node,sourceLink,field,input,choose,editorialDialog} from './editorial-ui.js';
import {objectiveButton,objectiveFields,strategyPanel} from './strategy.js';
import {pilotTab,releaseSource,reviewCard,waitingLabel} from './release-pilot.js';
import {brandPicker} from './ai-brands.js';
import {previewConfig} from './autopilot-start.js';

const kinds=[['own','Eigene Website'],['release','GitHub-Releases'],['industry','News & RSS'],['competitor','Wettbewerb']];
const date=ms=>new Intl.DateTimeFormat('de-DE',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(ms);
const active=data=>data.items.filter(item=>!item.hidden);
const titles={own:'Website',release:'Release',industry:'News',competitor:'Wettbewerb'};

export async function radarRequest(data,action,params){
  const res=await fetch('/api/ai/radar',{method:action?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{'X-Planner-Request':'1',...(action?{'Content-Type':'application/json'}:{})},
    signal:AbortSignal.timeout(action==='prepare'?92000:action==='refresh'?45000:12000),
    body:action?JSON.stringify({action,version:data.version,...params}):undefined});
  const body=await res.json();
  if(!res.ok)throw Object.assign(Error(body?.error?.message||'Radar nicht verfügbar.'),{code:body?.error?.code});
  if(!body?.version||!Array.isArray(body.items))throw Error('Radar nicht verfügbar.');
  return body;
}

function brief(data,story,repeat){
  const {goal,audience,topics,brandId}=data.config;
  const angle=story?'Greife dieses Thema mit einer eigenen Perspektive auf.':'Plane abwechslungsreiche Beiträge passend zum Ziel.';
  return {edition:data.edition,brandId,goal,audience,repeat,...(data.strategy?{plan:data.strategy.plan}:{}),topics:[...new Set(topics.split(/[,\n]+/).map(x=>x.trim()).filter(Boolean))].slice(0,12),
    prompt:[goal,angle].filter(Boolean).join('\n'),stories:story?[story]:active(data)};
}

function openRadar(start,{update,plan,campaigns,access},firstTab,entry){
  const ui=editorialDialog('Autopilot','sparkles'),{main,tools,panel,tab,message,run,close}=ui;
  let data=start,archived=false,query='',mode='all';
  const save=value=>{data=value;update(data);void access.morning?.refresh()};
  const select=(name,options)=>{
    const editing=name==='config';
    const tabs=[tab('Content Radar',()=>select('feed'),name==='feed'),tab('Markt',()=>select('market'),name==='market'),tab('Ziel & Quellen',()=>select('config'),editing)];
    if(data.strategy)tabs.push(tab('Strategie',()=>select('strategy'),name==='strategy'));
    if(data.config?.sources.some(item=>item.kind==='release')||data.release)
      tabs.push(tab('Releases',()=>select('releases'),name==='releases'));
    if(access.morning&&(access.morning.available||data.morningReady))tabs.push(action('Morgenbriefing',()=>{close();void access.morning.open()},'clock','quiet'));
    panel(tabs);
    if(name==='releases')void pilotTab({ui,data,request:radarRequest,save,select,open:launch});
    else if(name==='strategy'&&data.strategy)strategyPanel({ui,data,edit:()=>select('config'),zone:access.zone,
      transfer:(start,weeks=1)=>{const source=brief(data,null,false);close();plan(false,{...source,range:{start,weeks}})},
      results:()=>access.results(async()=>{
        try{save(await radarRequest());if(ui.dialog.open)select('strategy')}
        catch{message('Bitte die Monatswerte erneut laden.',true)}
      })});
    else if(name==='market')marketPanel({ui,data,edit:opts=>select('config',{...opts,market:true}),
      refresh:()=>refresh('market'),plan:(story,topic)=>{
        const source=brief(data,story,false);
        // Keep discovered terms and third-party copy in the untrusted source excerpt.
        if(topic&&!topic.discovered)source.topics=[topic.label];
        else source.topics=[];
        source.prompt=[data.config.goal,topic&&!topic.discovered?'Schwerpunkt: '+topic.label:'',
          'Ordne das Thema aus eigener Sicht ein. Gib ein konkretes Praxisbeispiel und einen nächsten Schritt. Übernimm keine Formulierungen der Quelle.'].filter(Boolean).join('\n');
        close();plan(false,source);
      }});
    else if(editing)configure(options);else feed();
  };
  function launch(story){close();campaigns(releaseSource(data,story,update,radarRequest))}
  function transfer(story,repeat=false){
    if(repeat&&!data.config.goal){select('config');message('Bitte zuerst ein Ziel eintragen.');return}
    const source=brief(data,story,repeat);
    close();plan(false,source);
  }
  async function refresh(target='feed'){
    save(await radarRequest(data,'refresh'));
    archived=false;query='';mode='all';select(target);
    if(data.checks.some(c=>!c.ok))message('Einige Quellen sind nicht erreichbar. Adressen unter „Ziel & Quellen“ prüfen.',true);
    else message('Aktualisiert · '+date(data.last));
  }
  function feed(){
    if(!data.config){
      main.append(node('h3','','Welche Themen sind dir wichtig?'),node('p','','Speichere dein Ziel oder beobachte öffentliche Quellen.'));
      tools.append(action('Einrichten',()=>select('config'),'plus','primary'));return;
    }
    const {sources,goal}=data.config;
    const top=node('div','ed-line');
    const info=node('div','ed-lead');
    info.append(node('small','',data.last?'Stand '+date(data.last):'Dein Ziel'),node('h3','',goal||'Themen aus deinen Quellen'));
    top.append(info);
    if(sources.length)top.append(iconAction('Quellen aktualisieren',()=>run(refresh,'Prüfe Quellen …'),'refresh'));
    main.append(top);
    if(sources.length){
      const filters=node('div','ed-filters'),search=input('search',query,'Themen durchsuchen',100);
      search.type='search';search.setAttribute('aria-label','Themen durchsuchen');
      const kind=choose([['all','Alle Quellen'],...kinds.filter(([key])=>sources.some(s=>s.kind===key))],mode,'Quellen filtern');
      const bin=iconAction(archived?'Aktive Themen':'Ausgeblendete Themen',()=>{archived=!archived;select('feed')},'archive');
      bin.setAttribute('aria-pressed',String(archived));
      filters.append(search,kind,bin);
      const list=node('div','ed-list');
      main.append(filters,list);
      const render=()=>{
        list.replaceChildren();
        const matches=data.items.filter(item=>item.hidden===archived&&(mode==='all'||item.kind===mode)&&
          (item.title+' '+item.body+' '+item.url).toLocaleLowerCase('de').includes(query.toLocaleLowerCase('de')));
        for(const story of matches){
          const card=node('article','ed-story');
          const meta=node('div','ed-meta');
          meta.append(node('strong','ed-badge',titles[story.kind]),sourceLink(story),node('span','',date(story.date||story.found)));
          const expand=node('details','ed-detail');
          expand.append(node('summary','',story.title),node('p','',story.body));
          const bar=node('div','ed-actions');
          if(story.matches.length)bar.append(node('small','ed-match',story.matches.join(' · ')));
          const change=()=>run(async()=>{
            save(await radarRequest(data,archived?'restore':'hide',{id:story.id}));
            render();message(archived?'Wiederhergestellt.':'Ausgeblendet. Im Archiv wiederherstellbar.');
          });
          bar.append(iconAction(archived?'Wiederherstellen':'Ausblenden',change,archived?'undo':'archive','quiet'));
          if(!archived){
            if(story.kind==='release'){
              const ready=data.release?.reviews.some(r=>r.story.id===story.id);
              const open=action(ready?'Kampagne prüfen':'Release-Kampagne',()=>launch(story),'sparkles','primary');
              if(!ready&&data.release?.waiting){open.disabled=true;open.title='Die Kampagne wird vorbereitet.'}
              bar.append(open);
            }
            bar.append(action('Serie',()=>{close();campaigns({...story,brandId:data.config.brandId,goal:data.config.goal})},'layers'),
              action('Beitrag planen',()=>transfer(story),'edit'));
          }
          card.append(meta,expand,bar);list.append(card);
        }
        if(!archived&&(mode==='all'||mode==='release'))for(const check of data.checks){
          const status=waitingLabel(check);
          if(!status||!check.source.toLocaleLowerCase('de').includes(query.toLocaleLowerCase('de')))continue;
          const row=node('article','ed-story'),info=node('div','ed-meta');
          row.append(node('strong','ed-detail',check.source.split('/').slice(3,5).join('/')));
          info.append(node('span','ed-badge','GitHub'),node('span','',status));
          row.append(info);
          list.append(row);
        }
        if(!list.childElementCount)list.append(node('p','ed-empty',!data.last?'Aktualisiere deine Quellen.':archived?'Keine ausgeblendeten Themen.':'Keine passenden Themen.'));
      };
      search.oninput=()=>{query=search.value;render()};
      kind.onchange=()=>{mode=kind.value;render()};render();
    }else main.append(action('Quelle hinzufügen',()=>select('config'),'plus'));
    if(data.checks.some(c=>!c.ok))message('Quellen prüfen',true);
    tools.append(action('Einmal planen',()=>transfer(null),'calendar'),
      action('Wöchentlich vorbereiten',()=>transfer(null,true),'sparkles','primary'));
  }
  function configure(options={}){
    const preview=entry?.proposal?previewConfig(data.config,entry.proposal):null;
    const config=preview?.config??data.config??{};
    if(entry?.invalid)message('Vorlage ungültig. Bitte die Quellen selbst eintragen.',true);
    const shortcuts=node('div','ed-actions radar-shortcuts');
    if(preview){
      const top=node('div','ed-line radar-preview');
      const status=preview.changed?'Vorlage aus Link · Nicht gespeichert':'Keine neuen Angaben';
      top.append(node('strong','ed-meta',status));
      if(preview.changed)top.append(iconAction('Zurücksetzen',()=>{entry=null;select('config')},'undo','quiet'));
      main.append(top,shortcuts);
      if(preview.full)message('Maximal acht Quellen. Nicht alle Adressen passen in den Radar.',true);
    }
    const goal=input('goal',config.goal,'Was möchtest du mit deinen Beiträgen erreichen?',600,2);
    const audience=input('audience',config.audience,'z. B. IT-Leitungen im Mittelstand',300);
    const topics=input('topics',config.topics,'KI, Entwicklung, Open Source',240);
    const brand=node('select','brand-picker');
    const brands=brandPicker(brand,{initial:config.brandId,manage:false,warn:text=>message(text,true)});
    const duo=node('div','ed-pair');
    duo.append(field('Zielgruppe',audience),field('Markenwissen',brand));
    main.append(field('Ziel',goal),duo,field('Schwerpunkte',topics));
    const objective=objectiveFields(main,config.objective);
    const head=node('div','ed-line'),sources=node('div','ed-rows');
    const add=action('Quelle',()=>append({kind:'industry',url:''},true),'plus');
    head.append(node('h3','','Quellen'),add);
    const opt=node('label','ed-opt'),auto=node('input');auto.type='checkbox';auto.checked=!!config.auto;
    opt.append(auto,document.createTextNode(data.morning?'Tägliche Prüfung für Release-Aufträge erlauben':'Beim Öffnen der Übersicht täglich prüfen'));
    main.append(head,sources,opt);
    function count(){add.disabled=sources.children.length>=8;opt.hidden=!sources.childElementCount}
    function append(source,focus=false){
      const row=node('div','ed-row');
      const kind=choose(kinds,source.kind,'Art der Quelle');
      const address=input('url',source.url,'https://…',1024);address.type='url';address.setAttribute('aria-label','Öffentliche HTTPS-Adresse');
      const check=data.checks.find(c=>c.source===source.url);
      let shortcut;
      const remove=iconAction('Quelle entfernen',()=>{shortcut?.remove();row.remove();count()},'trash','quiet');
      row.append(kind,address,remove);
      if(preview?.extra.includes(source)){
        const url=new URL(source.url);
        const label=source.kind==='release'?url.pathname.split('/').slice(1,3).join('/'):url.hostname;
        shortcut=action('',()=>{
          address.focus({preventScroll:true});row.scrollIntoView({block:'center'});
        },source.kind==='release'?'tag':'link');
        shortcut.append(node('span','',label));
        shortcut.setAttribute('aria-label','Quelle prüfen · '+label);
        shortcuts.append(shortcut);
        row.append(node('small','ed-meta','Neu · '+label));
      }
      if(check&&!check.ok){
        row.append(node('small','ed-problem','Nicht erreichbar · Adresse und Format prüfen.'));
        address.setAttribute('aria-invalid','true');
      }else if(waitingLabel(check))row.append(node('small','ed-meta',waitingLabel(check)));
      const clearStatus=()=>{shortcut?.remove();row.querySelector('small')?.remove();address.removeAttribute('aria-invalid')};
      address.oninput=kind.onchange=clearStatus;
      sources.append(row);count();
      if(focus)address.focus();
    }
    for(const entry of config.sources||[])append(entry);
    count();
    if(options.add&&sources.childElementCount<8)append({kind:options.add,url:''},true);
    if(options.topic||options.topics){
      const values=topics.value.split(/[,\n]+/).map(x=>x.trim()).filter(Boolean);
      if(options.topic){
        const next=[...values,options.topic].join(', ');
        if(values.length>=12||next.length>240)message('Bitte zuerst die Schwerpunkte kürzen. Maximal 12 Begriffe und 240 Zeichen.',true);
        else topics.value=next;
      }
      topics.focus();
    }
    if(data.config)tools.append(iconAction('Ziel und Radar löschen',()=>{
      if(confirm('Ziel, Quellen, Themen und offene Release-Vorschläge löschen? Bereits erstellte Wochenvorschläge bleiben erhalten.'))
        void run(async()=>{save(await radarRequest(data,'clear'));close()});
    },'trash','quiet'));
    tools.append(action(preview?.extra.length?'Speichern & prüfen':'Speichern',()=>run(async()=>{
      brands.headers();
      const links=[...sources.children].map(row=>({kind:row.querySelector('select').value,url:row.querySelector('input').value.trim()}));
      const next={goal:goal.value.trim(),audience:audience.value.trim(),topics:topics.value.trim(),brandId:brands.id,auto:auto.checked&&!!links.length,sources:links,...objective()};
      if(next.objective&&!next.goal){goal.focus();throw Error('Bitte dein redaktionelles Ziel ergänzen.')}
      if(!next.goal&&!links.length){goal.focus();throw Error('Ziel oder Quelle ergänzen.')}
      if(data.config&&data.config.brandId!==brands.id&&!confirm('Marke wechseln? Bisherige Radar-Treffer und offene Release-Vorschläge werden gelöscht.'))return;
      if(data.config?.brandId===brands.id&&data.release?.reviews.some(r=>!links.some(l=>l.url===r.story.source))&&
        !confirm('Die offenen Vorschläge der entfernten Projekte verwerfen?'))return;
      if(preview&&data.config?.auto&&next.auto&&links.some(item=>!data.config.sources.some(s=>s.url===item.url))&&
        !confirm('Neue Quellen zur täglichen Prüfung hinzufügen? Für die automatische Vorbereitung ist eine neue Freigabe nötig.'))return;
      save(await radarRequest(data,'save',{config:next}));
      entry=null;
      if(links.length&&!data.last){message('Prüfe Quellen …');await refresh(options.market?'market':'feed')}
      else{select(options.market?'market':data.strategy?'strategy':'feed');if(options.market||!data.strategy)message('Gespeichert.')}
    },'Speichern …'),'check','primary'));
  }
  select(firstTab??(data.config?'feed':'config'));
}

let checking,preparing;
export async function showRadarHome(root,openPlan,campaigns,{entry,...access}={zone:'UTC'}){
  if(!root)return;
  function paint(value){
    if(!root.isConnected)return;
    root.hidden=false;root.replaceChildren();
    const {release}=value,ready=release?.reviews??[];
    const available=value.config,items=active(value);
    const update=latest=>{
      // Saving the drafts replaces the entire home view. In that case
      // refresh its current node instead of painting a detached summary.
      if(root.isConnected)paint(latest);
      else void showRadarHome(document.getElementById('radar-home'),openPlan,campaigns,access);
    };
    const launch=story=>campaigns(releaseSource(value,story,update,radarRequest));
    const summary=node('div','ed-lead');
    summary.append(node('small','','Autopilot'),node('h3','',available?.goal||'Dein Content Radar'));
    const controls=node('div','ed-actions launch-tools');
    const open=(tab,entry)=>openRadar(value,{update,plan:openPlan,campaigns,access},tab,entry);
    controls.append(action('Kampagnen',()=>campaigns(),'layers'),action('Markt',()=>open('market'),'chart'));
    if(available){
      controls.append(action(items.length+' '+(items.length===1?'Thema':'Themen'),()=>open('feed'),'search'),
        iconAction('Ziel & Quellen',()=>open('config'),'settings','quiet'));
    }else controls.append(action('Ziel & Quellen',()=>open('config'),'plus'));
    controls.lastElementChild.dataset.radarSettings='';
    root.append(node('div','ed-beacon'),summary);
    if(value.strategy)root.append(objectiveButton(value,()=>open('strategy')));
    root.append(controls);
    if(available?.sources.some(s=>s.kind==='release')||release){
      const label=release?.waiting?'Wird vorbereitet …':release?.paused?'Freigabe erneuern':
        ready.length?ready.length+' bereit':release?.failed?'Prüfen':release?.settings?'Aktiv':'Einrichten';
      const link=action('Releases · '+label,()=>open('releases'),'sparkles','quiet');
      link.dataset.radarReleases='';summary.append(link);
    }
    if(ready.length){
      const wrap=node('section','launch-waiting');
      wrap.setAttribute('aria-label','Vorbereitete Release-Kampagnen');
      for(const row of ready.slice(0,2))wrap.append(reviewCard(row,()=>launch(row.story)));
      root.append(wrap);
    }
    const stories=items.filter(s=>!ready.some(r=>r.story.id===s.id));
    if(stories.length){
      const topics=node('div','ed-highlights');
      for(const story of stories.slice(0,3)){
        const release=story.kind==='release';
        const button=action('',()=>release?
          launch(story):
          openPlan(false,brief(value,story,false)),'','ed-highlight');
        if(release&&value.release?.waiting)button.disabled=true;
        button.append(node('small','',[release?'Release-Kampagne':titles[story.kind],story.matches[0]||new URL(story.url).hostname.replace(/^www\./,'')].join(' · ')),
          node('strong','',story.title));button.title=(release?'Release-Kampagne':'Beitrag vorbereiten')+' · '+story.title;topics.append(button);
      }
      root.append(topics);
    }
    if(value.checks.some(c=>!c.ok))summary.append(node('small','ed-problem','Quellen prüfen'));
    return open;
  }
  async function check(){
    const data=await radarRequest();
    if(!data.due||document.hidden||!document.querySelector('#radar-home'))return data;
    try{return await radarRequest(data,'refresh')}catch{return radarRequest()}
  }
  try{
    if(entry){
      const open=paint(await radarRequest());
      if(!entry.morning&&open&&!document.querySelector('dialog[open]'))open(entry.market?'market':'config',entry);
      return;
    }
    checking??=check().finally(()=>{checking=null});
    const result=await checking;
    paint(result);
    if(result.release?.due&&!document.hidden&&root.isConnected){
      paint({...result,release:{...result.release,waiting:true}});
      const marker=root.firstChild;
      preparing??=radarRequest(result,'prepare').catch(()=>radarRequest()).finally(()=>{preparing=null});
      void preparing.then(value=>{if(marker.isConnected)paint(value)},()=>{if(marker.isConnected)paint(result)});
    }
    if((result.due||result.release?.due)&&document.hidden)document.addEventListener('visibilitychange',()=>{
      if(root.isConnected&&!document.hidden)void showRadarHome(root,openPlan,campaigns,access);
    },{once:true});
  }catch{if(entry&&root.isConnected)access.notify?.('Autopilot konnte nicht geladen werden.')}
}
