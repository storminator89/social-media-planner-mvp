import {action,node,editorialDialog,field,input,sourceLink} from './editorial-ui.js';
import {brandPicker} from './ai-brands.js';
import {showModels} from './ai-model.js';
import {channelIconName,createActionIcon} from './takt-icons.js';
import {api,campaignRequest} from './campaign-core.js';
import {releaseMedia,propose} from './release-media.js';
import {channelName,channelLimit,makeReleaseRows,fillRelease,releaseStart,releaseDrafts} from './release-plan.js';

const plain=value=>value.replace(/\s+/gu,' ').trim().slice(0,46).toWellFormed();
function checkbox(label,value=false){
  const control=node('input');control.type='checkbox';control.checked=value;
  const row=node('label','ed-opt');row.append(control,node('span','',label));
  return {row,control};
}
function sourceHeader(story){
  const head=node('div','ed-line');
  head.append(node('h3','',story.title),sourceLink(story));
  return head;
}

export function openRelease({zone,posts,channels,source,commit,show,changed}){
  const ui=editorialDialog('Release-Kampagne','sparkles');
  const {main,tools,dialog,message,panel,run}=ui;
  dialog.classList.add('release-dialog');
  const prefix='release-'+source.id;
  const linkUrl=source.tagUrl||source.url;
  const stop=action('Abbrechen',()=>active?.abort(),'x','quiet');
  const close=dialog.querySelector('.ed-head .ed-icon');
  close.before(stop);stop.hidden=true;
  const brand=node('select'),model=node('select');
  const brands=brandPicker(brand,{initial:source.brandId,manage:false,warn:text=>message(text,true)});
  const name=input('release-name',plain(source.title),'Kampagne',46);
  const goal=input('release-goal',source.goal||'Zeige den konkreten Nutzen des Releases und bitte um Feedback.','Ziel',600,2);
  const start=input('release-start',releaseStart(zone),'',10);start.type='date';start.min=start.value;
  const article=input('release-source',source.body,'Release-Notizen',9000,5);
  const own=checkbox('Eigene Veröffentlichung'),link=checkbox('Quellenlink bei Facebook und LinkedIn ergänzen',true);
  let state,status,rows,media,shortEditor,active,dirty=false;
  const leave=()=>!dirty||confirm('Kampagne ohne Speichern verlassen? Bereits erzeugte Bilder bleiben in der Mediathek.');
  close.onclick=()=>{if(!active&&!close.disabled&&leave())dialog.close()};
  dialog.addEventListener('cancel',e=>{if(!e.defaultPrevented&&!leave())e.preventDefault()});
  const exit=e=>{if(dirty){e.preventDefault();e.returnValue=''}};
  window.addEventListener('beforeunload',exit);
  dialog.addEventListener('close',()=>{window.removeEventListener('beforeunload',exit);changed()},{once:true});
  const job=(task,label)=>run(async()=>{
    active=new AbortController();stop.hidden=false;
    try{await task(active.signal)}
    catch(e){if(active.signal.aborted)message('Abgebrochen. Bereits gesendete Anfragen können Kosten verursachen.');else throw e}
    finally{active=null;stop.hidden=true;shortEditor?.sync()}
  },label);
  const open=id=>{
    dirty=false;dialog.close();show(id);
    void source.handled?.().catch(()=>{});
  };
  const existing=()=>state.items.find(c=>c.id===prefix);

  function settings(){
    panel([]);
    main.append(sourceHeader({...source,url:linkUrl}));
    const articleDetails=node('details','launch-detail');
    articleDetails.append(node('summary','','Release-Notizen'),field('Inhalt für die KI',article));
    const pair=node('div','ed-pair');pair.append(field('Kampagne',name),field('Ab dem · '+zone,start));
    const models=node('div','ed-pair');
    models.append(field('Marke',brand));
    model.name='release-text';
    showModels(model,status,'text');
    if(!model.hidden)models.append(field('Textmodell',model));
    main.append(articleDetails,pair,field('Ziel',goal),models,own.row,link.row);
    const preview=node('div','launch-formats');
    function list(){
      if(!start.value||start.value<start.min){preview.replaceChildren();return}
      rows=makeReleaseRows({start:start.value,posts,channels,zone});
      preview.replaceChildren();
      for(const row of rows){
        const label=node('span');
        label.append(createActionIcon(channelIconName(row.channel)),node('span','',row.name));
        preview.append(label);
      }
    }
    start.onchange=list;list();
    main.append(preview);
    message('Eine Textanfrage · Bild und Stimme separat');
    const prepare=async manual=>{
      if(!name.value.trim()||!goal.value.trim()||!article.value.trim())throw Error('Titel, Ziel und Notizen ergänzen.');
      if(!start.value||start.value<start.min||!start.validity.valid)throw Error('Bitte einen Starttag ab morgen wählen.');
      list();
      if(!rows.length)throw Error('Bitte zuerst einen passenden Kanal aktivieren.');
      brands.headers();
      const seed={linkedin:'',facebook:'',instagram:'',thread:['','',''],visual:'',followup:'',
        short:{caption:'',scenes:Array.from({length:5},()=>({heading:'',text:'',seconds:6}))}};
      const data={kind:'release',channels:[...new Set(rows.map(r=>r.channel))],
        prompt:['Schreibe die Kampagne auf Deutsch.',own.control.checked?'Eigenes Release.':'Fremdes Release. Neutrale Einordnung.',
          goal.value.trim(),source.audience?'Zielgruppe '+source.audience:''].filter(Boolean).join('\n'),
        source:JSON.stringify({title:source.title,notes:article.value.trim()})};
      const copy=manual?seed:await propose('generate',data,model,brands,active.signal);
      active.signal.throwIfAborted();
      fillRelease(rows,copy);
      if(!manual&&link.control.checked){
        for(const row of rows)if(['facebook','linkedin'].includes(row.channel)&&!row.parts[0].includes(linkUrl))
          row.parts[0]+='\n\n'+linkUrl;
      }
      review(copy);
    };
    tools.append(action('Selbst schreiben',()=>job(()=>prepare(true),'Vorlagen …'),'edit',status.enabled?'quiet':'primary'));
    if(status.enabled)tools.append(action('Texte erstellen',()=>job(()=>prepare(false),'Texte und Drehbuch …'),'sparkles','primary'));
    else message('Ohne Textmodell · manuell ausfüllen');
  }

  function review(copy){
    dirty=true;
    panel([]);
    main.append(sourceHeader({title:name.value.trim(),url:linkUrl}));
    const tabs=node('div','launch-panels'),side=node('div','launch-rail'),content=node('div','launch-forms');
    tabs.append(side,content);
    main.append(tabs);
    const cards=[];
    const total=node('span');
    const store=action('',()=>run(save,'Speichere Entwürfe …'),'check','primary');
    store.append(total);
    const select=target=>{
      for(const {form,button} of cards){
        form.hidden=form!==target;
        button.setAttribute('aria-pressed',String(!form.hidden));
      }
      main.scrollTop=0;
      const active=cards.find(c=>c.form===target)?.wrap;
      if(active&&side.scrollWidth>side.clientWidth)side.scrollLeft=active.offsetLeft-side.offsetLeft;
    };
    function update(){
      for(const {row,info,form,wrap} of cards){
        const missing=(row.id==='short'&&!media.hasVideo)||(row.id==='instagram'&&!media.hasImage);
        const date=row.local?new Intl.DateTimeFormat('de-DE',{timeZone:'UTC',day:'numeric',month:'short'}).format(new Date(row.local.slice(0,10)+'T12:00Z'))+' · '+row.local.slice(11):'Ohne Termin';
        info.textContent=!row.selected?'Ausgelassen':missing?(row.id==='short'?'Nur Skript':'Ohne Bild'):date;
        wrap.classList.toggle('omitted',!row.selected);
        const when=form.querySelector('input[type=datetime-local]');
        when.disabled=missing||!row.selected;
        when.closest('label').hidden=missing;
      }
      const selected=rows.filter(r=>r.selected);
      const n=selected.reduce((sum,r)=>sum+r.parts.length,0);
      total.textContent=n+(n===1?' Entwurf speichern':' Entwürfe speichern');store.disabled=!n;
    }
    media=releaseMedia({ui,copy,brands,status,textModel:model,job,title:name.value.trim(),update});
    for(const row of rows){
      const wrap=node('div','launch-option');
      const check=node('input');check.type='checkbox';check.checked=true;
      check.setAttribute('aria-label',row.name+' aufnehmen');check.onchange=()=>{row.selected=check.checked;update()};
      const form=node('section','launch-form');form.hidden=true;
      const button=action('',()=>select(form),channelIconName(row.channel),'launch-pick');
      const label=node('span'),info=node('small');
      label.append(node('strong','',row.name),info);button.append(label);
      wrap.append(check,button);side.append(wrap);
      const header=node('div','ed-line');
      const when=input('release-date-'+row.id,row.local,'',16);when.type='datetime-local';
      when.oninput=()=>{row.local=when.value;update()};
      const moment=node('div','ed-lead');
      moment.append(node('h3','',channelName(row.channel)),node('small','',row.name));
      header.append(moment,field((row.custom?'Posting-Zeit':'Termin')+' · '+zone,when));
      form.append(header);
      if(row.id==='thread')form.append(node('small','','Startbeitrag im Kalender. Die zwei Antworten bleiben als Entwürfe für X erhalten.'));
      for(const [i,part] of row.parts.entries()){
        const title=row.id==='thread'?['Startbeitrag','Erste Antwort','Zweite Antwort'][i]:row.id==='short'?'Videotext':'Beitrag';
        const text=input('release-'+row.id+'-'+i,part,title,Math.min(4000,channelLimit(row.channel)),row.id==='thread'?3:row.id==='short'?2:6);
        const count=node('small','launch-count');
        const change=()=>{
          row.parts[i]=text.value;
          const n=[...text.value].length;
          count.textContent=n+' / '+channelLimit(row.channel);
          count.classList.toggle('ed-problem',n>channelLimit(row.channel));
        };
        change();text.oninput=change;form.append(field(title,text),count);
      }
      if(row.id==='instagram')media.picture(form);
      if(row.id==='short')shortEditor=media.short(form);
      cards.push({row,form,button,info,wrap});
      content.append(form);
    }
    select(cards[0].form);update();
    main.addEventListener('input',()=>message(''));
    message('Termine als Vorschlag · kein Versand');
    tools.append(store);
    async function save(){
      const fresh=await campaignRequest();
      if(fresh.items.length>=80)throw Error('Bitte zuerst eine Kampagne entfernen.');
      if(fresh.items.some(c=>c.id===prefix))throw Error('Die Kampagne ist bereits gespeichert. Bitte erneut öffnen.');
      const selected=id=>rows.some(r=>r.selected&&r.id===id);
      const params={rows,channels,posts,zone,name:name.value.trim(),prefix};
      const missing=selected('instagram')&&!media.hasImage||selected('short')&&!media.hasVideo;
      if(missing&&!confirm('Für Formate ohne Bild oder Video nur den Text bzw. das Drehbuch ohne Termin sichern?'))return;
      if(selected('short')&&!media.hasVideo){
        const script=shortEditor.scenes.filter(s=>s.text.trim()).map(s=>[s.heading,s.text].filter(Boolean).join('\n')).join('\n\n');
        if(script)params.rows=rows.map(r=>r.id!=='short'?r:{...r,parts:[[r.parts[0],script].filter(Boolean).join('\n\n')]});
      }
      releaseDrafts(params);
      const assets=await media.prepare({includeImage:selected('instagram'),includeVideo:selected('short')});
      const {drafts,entries}=releaseDrafts({...params,...assets});
      const campaign={name:params.name,goal:goal.value.trim(),metric:'planned',count:0,target:rows.filter(r=>r.selected).length,
        brandId:brands.id,entries};
      await commit(drafts,brands);
      dirty=false;
      try{
        await campaignRequest(fresh,'save',prefix,campaign);
        open(prefix);
      }catch{
        const retry=async()=>{
          const latest=await campaignRequest();
          if(!latest.items.some(c=>c.id===prefix))await campaignRequest(latest,'save',prefix,campaign);
          open(prefix);
        };
        panel([]);main.append(node('h3','','Entwürfe gespeichert'),node('p','','Die Kampagne konnte nicht zugeordnet werden. Die Entwürfe bleiben erhalten.'));
        tools.append(action('Zuordnung erneut versuchen',()=>run(retry),'refresh','primary'));
      }
    }
  }
  async function load(){
    [state,status]=await Promise.all([campaignRequest(),api('status').catch(()=>({enabled:false}))]);
    if(existing()){open(prefix);return}
    if(posts.some(p=>p.id.startsWith(prefix+'-')))throw Error('Entwürfe für dieses Release sind vorhanden. Unter Kampagnen → Beiträge zuordnen prüfen.');
    if(source.prepared){
      await brands.refresh(source.brandId);
      brands.headers();
      if(brands.id!==source.brandId)throw Error('Marke nicht mehr verfügbar. Bitte den Content Radar prüfen.');
      const {copy,model:used}=source.prepared;
      showModels(model,status,'text',used);
      rows=makeReleaseRows({start:start.value,posts,channels,zone});
      if(!rows.length)throw Error('Bitte zuerst einen passenden Kanal aktivieren.');
      fillRelease(rows,copy);
      for(const row of rows)if(['facebook','linkedin'].includes(row.channel)&&!row.parts[0].includes(linkUrl))
        row.parts[0]+='\n\n'+linkUrl;
      review(copy);
      dirty=false;
      main.addEventListener('input',()=>{dirty=true});
      message('Vorbereitet · '+used+' · '+brands.name);
    }else settings();
  }
  tools.append(action('Erneut laden',()=>run(load),'refresh'));
  void run(load);
}
