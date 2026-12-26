import {node,action,iconAction,editorialDialog,field,input,choose} from './editorial-ui.js';
import {openResults} from './outcomes.js';
import {brandPicker,savedBrand} from './ai-brands.js';
import {angles} from './recycling.js';
import {metricName,metrics,measures,api,campaignRequest} from './campaign-core.js';
import {CHANNELS,displayTitle} from './model.js';

const number=n=>n.toLocaleString('de-DE');
const moment=(t,zone)=>new Intl.DateTimeFormat('de-DE',{timeZone:zone,day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(t);
const nameOf=id=>CHANNELS.find(c=>c.id===id)?.name||id;
function counter(name,value,min=1){
  const element=input(name,value,'',7);
  element.type='number';element.min=String(min);element.max='1000000';element.step='1';
  return element;
}
function campaignStats(data,posts,zone,report){
  const {percent,status,count,planned,first,last,measured}=measures(data,posts,Date.now(),report);
  const card=node('div','ed-summary');
  const top=node('div','ed-line');
  top.append(node('h3','',data.name),node('span','ed-badge',status));
  const metric=node('div','ed-line');
  metric.append(node('strong','',number(count)+' / '+number(data.target)+' '+metricName(data.metric)),node('span','',number(percent)+' %'));
  const progress=node('progress');progress.max=100;progress.value=Math.min(percent,100);progress.setAttribute('aria-label','Zielerreichung');
  const footer=node('div','ed-line');
  footer.append(node('small','',planned+' von '+data.entries.length+' geplant'));
  if(measured)footer.append(node('small','',measured.entries?'Aus Messlinks der Beiträge':'Manuell erfasst'));
  if(first)footer.append(node('small','',moment(first,zone)+(last!==first?' – '+moment(last,zone):'')));
  card.append(top,node('p','',data.goal),metric,progress,footer);
  return card;
}

export function openCampaigns({posts,zone,plan,edit,schedule,experiments,source=null,selected=null,changed=()=>{}}){
  const ui=editorialDialog('Kampagnen','layers');
  ui.dialog.addEventListener('close',()=>changed(),{once:true});
  const {main,tools,tab,panel,close,run,message}=ui;
  let state,report;
  function paint(mode){
    panel([tab('Kampagnen',list,mode==='list'),tab('Content-Recycling',()=>compose(),mode==='new'),tab('A/B-Tests',()=>{close();experiments()},false)]);
  }
  function update(data){
    state=data;changed(data);
  }
  function list(){
    paint('list');
    if(!state.items.length){
      const empty=node('div','ed-intro');
      empty.append(node('h3','','Aus einem Thema wird eine Serie.'),
        node('p','','Starte mit einem Artikel, einem Beitrag oder einer eigenen Idee.'));
      main.append(empty);
    }
    for(const campaign of state.items){
      const card=campaignStats(campaign,posts,zone,report);
      card.append(action('Kampagne öffnen',()=>details(campaign),'calendar'));
      main.append(card);
    }
    tools.append(action('Beiträge zuordnen',()=>configure(null),'link'),
      action('Neue Serie',()=>compose(),'plus','primary'));
  }
  function details(campaign){
    paint('list');
    const card=campaignStats(campaign,posts,zone,report);
    const bar=node('div','ed-actions');
    bar.append(action('Website-Erfolg',()=>openResults({posts:posts.filter(p=>campaign.entries.some(e=>e.id===p.id)),zone,
      subset:campaign.entries.map(e=>e.id),changed:data=>{report=data;details(campaign)}}),'chart'),action('Ziel & Beiträge',()=>configure(campaign),'edit'),
      iconAction('Kampagne entfernen',()=>run(async()=>{
        if(!confirm('Kampagne entfernen? Beiträge und Termine bleiben erhalten.'))return;
        update(await campaignRequest(state,'remove',campaign.id));list();
      }),'trash','quiet'));
    card.append(bar);main.append(card);
    const {rows}=measures(campaign,posts);
    const pending=rows.filter(row=>row.post?.status==='draft'&&row.local);
    const group=node('div','ed-list');
    for(const row of rows){
      const post=row.post;
      const item=node('article','ed-story');
      const meta=node('div','ed-meta');
      meta.append(node('strong','ed-badge',row.format),
        node('span','',!post?'Aus der Planung entfernt':post.status==='scheduled'?'Geplant':/^X-Thread · [23]\/3$/.test(row.format)?'Antwortentwurf':'Entwurf'));
      if(row.at)meta.append(node('span','',moment(row.at,zone)));
      item.append(meta);
      if(post){
        const copy=node('details','ed-detail');
        copy.append(node('summary','',post.title||displayTitle(post)),node('p','',post.text));
        for(const [id,text] of Object.entries(post.variantTexts??{}))copy.append(node('strong','',nameOf(id)),node('p','',text));
        const actions=node('div','ed-line');
        actions.append(node('small','',post.channels.map(nameOf).join(' · ')));
        const actionsRight=node('div','ed-actions');
        actionsRight.append(iconAction('Beitrag wiederverwenden',()=>compose({title:post.title||displayTitle(post),body:post.text,brandId:campaign.brandId}),'copy'));
        if(row.format.startsWith('X-Thread · ')){
          actionsRight.append(action('Kopieren',async()=>{
            try{
              await navigator.clipboard.writeText(post.variantTexts?.x||post.text);
              message(row.format+' kopiert.');
            }catch{
              copy.open=true;
              const range=document.createRange(),selection=window.getSelection();
              range.selectNodeContents(copy.querySelector('p'));
              selection?.removeAllRanges();selection?.addRange(range);
              message('Bitte den markierten Text kopieren.');
            }
          },'copy'));
        }
        if(row.format==='Short'){
          const studio=node('a','ed-source','Short-Studio');
          studio.href='./studio.html?draft='+encodeURIComponent(post.id);
          actionsRight.append(studio);
        }
        actionsRight.append(action('Bearbeiten',()=>{close();edit(post.id)},'edit'));
        actions.append(actionsRight);
        item.append(copy,actions);
      }
      group.append(item);
    }
    main.append(group);
    if(pending.length){
      message('Kalender · kein automatischer Versand');
      tools.append(action(pending.length+' einplanen',()=>run(async()=>{
        if(!confirm('Alle '+pending.length+' vorgeschlagenen Termine im Kalender einplanen? Der Versand bleibt separat.'))return;
        await schedule(pending.map(r=>r.id));
        ui.dialog.close();
      },'Plane Termine …'),'calendar','primary'));
    }else tools.append(action('Zur Übersicht',list,'layers'));
  }
  function goalFields(data={}){
    const name=input('name',data.name,'z. B. Produktstart im Mai',46);
    const goal=input('goal',data.goal,'Was soll sich für wen ändern?',600,2);
    const metric=choose(metrics,data.metric??'planned','Kennzahl');
    const target=counter('target',data.target??5);
    const current=counter('count',data.count??0,0);
    const brand=node('select','brand-picker');
    const brands=brandPicker(brand,{initial:data.brandId,manage:false,warn:text=>message(text,true)});
    const pair=node('div','ed-pair');
    pair.append(field('Kampagnenname',name),field('Markenwissen',brand));
    const numbers=node('div','ed-numbers');
    const progress=field('Manueller Stand',current);
    metric.onchange=()=>{progress.hidden=metric.value==='planned'};
    metric.onchange();
    numbers.append(field('Ziel messen',metric),field('Zielwert',target),progress);
    main.append(pair,field('Ziel',goal),numbers);
    return ()=>{
      brands.headers();
      if(!name.value.trim()||!goal.value.trim()||!target.value||!target.validity.valid||
         (!progress.hidden&&(!current.value||!current.validity.valid)))throw Error('Kampagnenname, Ziel und Werte ergänzen.');
      return {name:name.value.trim(),goal:goal.value.trim(),brandId:brands.id,metric:metric.value,
        target:Number(target.value),count:progress.hidden?0:Number(current.value)};
    };
  }
  function configure(data){
    paint('list');
    const fields=goalFields(data);
    const selected=new Map((data?.entries??[]).map(e=>[e.id,e]));
    const search=input('filter','','Beiträge durchsuchen',100);search.type='search';search.setAttribute('aria-label','Beiträge durchsuchen');
    const choices=node('div','ed-list');
    const limit=10*CHANNELS.length;
    const count=()=>message(selected.size+' von '+limit+' Beiträgen');
    const render=()=>{
      const rows=posts.filter(p=>['draft','scheduled'].includes(p.status)&&
        [p.title,p.text,...p.tags].join(' ').toLowerCase().includes(search.value.toLowerCase()));
      const missing=(data?.entries??[]).filter(e=>!posts.some(p=>p.id===e.id)).map(e=>({id:e.id,title:'Aus der Planung entfernt'}));
      choices.replaceChildren();
      for(const post of [...missing,...rows].sort((a,b)=>Number(selected.has(b.id))-Number(selected.has(a.id)))){
        const label=node('label','ed-opt');
        const box=node('input');box.type='checkbox';box.checked=selected.has(post.id);
        box.onchange=()=>{
          if(box.checked&&selected.size>=limit){box.checked=false;message('Maximal '+limit+' Beiträge.',true);return}
          if(box.checked)selected.set(post.id,{id:post.id,format:'Beitrag'});else selected.delete(post.id);
          count();
        };
        label.append(box,node('span','',post.title||displayTitle(post)));choices.append(label);
      }
      if(!choices.childElementCount)choices.append(node('p','ed-empty','Keine passenden Beiträge.'));
    };
    search.oninput=render;main.append(search,choices);render();count();
    tools.append(action('Speichern',()=>run(async()=>{
      if(!selected.size)throw Error('Wähle mindestens einen Beitrag.');
      const id=data?.id??crypto.randomUUID();
      update(await campaignRequest(state,'save',id,{...fields(),entries:[...selected.values()]}));
      details(state.items.find(c=>c.id===id));
    },'Speichern …'),'check','primary'));
  }

  function compose(seed=source){
    paint('new');
    const title=(seed?.title||'').replace(/\s+/gu,' ').trim().slice(0,46).toWellFormed();
    const fields=goalFields({name:title,brandId:seed?.brandId,goal:seed?.goal,target:10});
    const origin=node('div','ed-line');
    const medium=choose([['text','Text'],['post','Aus Beiträgen'],['url','Webseite oder GitHub']],'text','Quelle auswählen');
    origin.append(node('h3','','Ausgangsmaterial'),medium);
    const sourceBox=node('div','ed-line');
    const article=input('source',(seed?.body??'').slice(0,11000).toWellFormed(),'Text oder Stichpunkte einfügen',11000,4);
    let sourceTitle=title||'Eigener Text',url=seed?.url??null;
    const name=main.querySelector('[name=name]');
    function fill(value,label,link=null){
      article.value=value.slice(0,11000).toWellFormed();sourceTitle=label;url=link;
      if(!name.value)name.value=label.slice(0,46).toWellFormed();
      message(value.length>11000?'Die ersten 11.000 Zeichen wurden übernommen.':'Text übernommen.');
    }
    medium.onchange=()=>{
      sourceBox.replaceChildren();
      if(medium.value==='post'){
        const options=choose([['','Beitrag auswählen'],...posts.filter(p=>p.text?.trim()).map(p=>[p.id,p.title||displayTitle(p)])],'','Beitrag auswählen');
        options.onchange=()=>{const p=posts.find(p=>p.id===options.value);if(p)fill(p.text,p.title||displayTitle(p))};
        sourceBox.append(options);
      }else if(medium.value==='url'){
        const address=input('url','','https://…',1024);address.type='url';address.setAttribute('aria-label','Öffentliche HTTPS-Adresse');
        const read=action('Einlesen',()=>run(async()=>{
          const data=await api('knowledge/import',{url:address.value.trim()});fill(data.body,data.title,data.url);
        },'Quelle wird gelesen …'),'link');
        sourceBox.append(address,read);
      }
      sourceBox.hidden=!sourceBox.childElementCount;
    };
    medium.onchange();main.append(origin,sourceBox,article);article.setAttribute('aria-label','Ausgangstext');
    const pick=node('div','ed-line'),formats=node('div','ed-actions');
    const buttons=()=>[...formats.children];
    const selection=()=>buttons().flatMap((b,i)=>b.getAttribute('aria-pressed')==='true'?[i]:[]);
    let last=10;
    const toggle=action('Auswahl aufheben',()=>{
      const all=selection().length!==angles.length;
      for(const b of buttons())b.setAttribute('aria-pressed',String(all));
      note();
    },'check','quiet');
    const metric=main.querySelector('select[aria-label=Kennzahl]');
    const target=main.querySelector('[name=target]');
    function note(){
      const n=selection().length;
      if(metric.value==='planned'&&Number(target.value)===last)target.value=String(n||1);
      last=n||1;
      toggle.lastChild.textContent=n===angles.length?'Auswahl aufheben':'Alle auswählen';
      message(n+(n===1?' Format':' Formate')+' · als Entwürfe');
    }
    pick.append(node('h3','','Formate'),toggle);
    for(const [label] of angles){
      const button=action(label,()=>{button.setAttribute('aria-pressed',String(button.getAttribute('aria-pressed')!=='true'));note()});
      button.setAttribute('aria-pressed','true');formats.append(button);
    }
    main.append(pick,formats);note();
    tools.append(action('Termine & Kanäle',()=>{
      try{
        const data=fields(),formats=selection(),source=article.value.trim();
        if(!formats.length||!source)throw Error('Text ergänzen und mindestens ein Format wählen.');
        const id=crypto.randomUUID();
        const series={...data,source,sourceTitle,url,formats,
          async remember(entries){
            const result=await campaignRequest(state,'save',id,{...data,entries});
            update(result);
          }};
        close();plan(false,{series,brandId:data.brandId,prompt:data.goal,stories:[],topics:[]});
      }catch(error){message(error.message,true)}
    },'calendar','primary'));
  }
  function load(){
    return run(async()=>{
      [state,report]=await Promise.all([campaignRequest(),api('results').catch(()=>null)]);
      if(source?.reusePost)source={...source,brandId:await savedBrand(source.reusePost)};
      const item=state.items.find(c=>c.id===selected);
      if(item)details(item);else if(source)compose();else list();
    });
  }
  tools.append(action('Neu laden',load,'refresh'));void load();
}
