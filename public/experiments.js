import {editorialDialog,node,field,input,choose,action,iconAction} from './editorial-ui.js';
import {api} from './campaign-core.js';
import {dimensions,trialMetrics,onlineMetrics,trialDay} from './workflows/trial-results.mjs';
import {planDrafts} from './ai-plan.js';
import {nextMonday} from './workflows/ai-week.mjs';
import {displayTitle,dateKey,zonedNow,CHANNELS} from './model.js';
import {effectiveText} from './variants.js';
import {brandPicker} from './ai-brands.js';
import {showModels,modelHeader} from './ai-model.js';
import {openResults} from './outcomes.js';

const label={missingPost:'Beiträge prüfen',changed:'Fassung geändert',running:'Messzeitraum läuft',incomplete:'Tage fehlen',
  missing:'Messwerte prüfen',thin:'Zu wenig Daten',overlap:'Kein klarer Unterschied',lead:'Vorsprung'};
const letter=i=>i?'B':'A';
const displayDay=date=>date.split('-').reverse().join('.');
const percent=value=>(value*100).toLocaleString('de-DE',{maximumFractionDigits:2})+' %';
const network=id=>CHANNELS.find(c=>c.id===id)?.name||id;
const dayInput=(day,name)=>{
  const box=input(name,day,'',10);
  box.type='date';return box;
};
function reading(name,n){
  const z=input(name,n,'',10);z.type='number';z.min='0';z.max='1000000000';z.step='1';
  return z;
}
function stateLabel({results:r}){
  return r.adopted?'Übernommen':r.winner===null?label[r.state]:'Variante '+letter(r.winner)+' liegt vorn';
}

export function openExperiments({posts,channels,zone,commit,edit,schedule}){
  const ui=editorialDialog('A/B-Tests','chart');
  const {main,panel,tab,message,run,tools,dialog}=ui;
  let state,account;
  const byId=id=>posts.find(p=>p.id===id);
  const titleOf=p=>p.title||displayTitle(p);
  const options=channels.filter(c=>c.enabled);
  const today=dateKey(zonedNow(zone));
  const optionsFor=channel=>posts.filter(p=>['draft','scheduled'].includes(p.status)&&p.channels.includes(channel)&&effectiveText(p,channel)?.trim());
  function page(mode){
    panel([tab('Vergleiche',list,mode==='list'),tab('Varianten schreiben',()=>create(false),mode==='new'),
      tab('Beiträge vergleichen',()=>create(true),mode==='old')]);
  }
  async function save(action,id,data={}){
    state=await api('experiments',{version:state.version,action,id,...data});
    const trial=state.items.find(i=>i.id===id);
    if(trial)show(trial);else list();
  }
  function list(){
    page('list');
    if(!state.items.length){
      const blurb=node('div','ed-intro');
      blurb.append(node('h3','','Welcher Einstieg wirkt?'),node('p','','Vergleiche zwei Varianten auf demselben Kanal über gleich lange Zeiträume.'));
      main.append(blurb);
    }
    for(const entry of state.items){
      const card=node('article','ed-story'),top=node('div','ed-line');
      top.append(node('strong','ed-badge',network(entry.channel)),node('span','',stateLabel(entry)));
      const bar=node('div','ed-line');
      bar.append(node('small','',dimensions[entry.axis][0]+' · '+trialMetrics[entry.metric].join(' / ')),
        action('Auswerten',()=>show(entry),'chart'));
      card.append(top,node('h3','',entry.name),bar);main.append(card);
    }
    tools.append(action('Varianten schreiben',()=>create(false),'plus','primary'));
  }
  function create(existing){
    page(existing?'old':'new');
    const networks=existing?options.filter(c=>optionsFor(c.id).length>1):options;
    if(!networks.length){
      main.append(node('p','ed-empty',existing?'Speichere zuerst zwei unterschiedliche Beiträge für denselben Kanal.':'Aktiviere zuerst einen Kanal.'));
      return;
    }
    const name=input('name','','z. B. Einladung zum Workshop',60);
    const brand=node('select');
    const picker=brandPicker(brand,{manage:false,warn:text=>message(text,true)});
    const channel=choose(networks.map(c=>[c.id,network(c.id)]),networks[0].id,'Kanal');
    const axis=choose(Object.entries(dimensions).map(([v,[text]])=>[v,text]),'opening','Testmerkmal');
    const metric=choose(Object.entries(trialMetrics).map(([v,labels])=>[v,labels.join(' / ')]),'leads','Zielgröße');
    const source=choose([['manual','Werte eingeben'],['links','Messlinks']],'manual','Messung');
    const days=choose([1,3,7,14,30].map(n=>[n,n+(n===1?' Tag':' Tage')]),'7','Messdauer');
    const columns=node('div','ed-pair');
    columns.append(field('Testname',name),field('Markenwissen',brand),field('Kanal',channel),field('Testmerkmal',axis));
    const metrics=node('div','ed-numbers ed-trial-metrics');
    metrics.append(field('Zielgröße',metric),field('Messung',source),field('Messdauer',days));
    metric.onchange=()=>{
      const auto=onlineMetrics.includes(metric.value);
      source.querySelector('[value=links]').disabled=!auto;
      if(!auto)source.value='manual';
    };
    main.append(columns,metrics);
    const pair=node('div','ed-pair ed-pair-start');
    const parts=[0,1].map(i=>{
      const card=node('div','ed-story'),heading=node('strong');
      const text=input('text'+i,'','Variante '+letter(i),20000,6);
      const post=node('select');
      const date=dayInput(existing?trialDay(today,-14+i*7):trialDay(nextMonday(Date.now(),zone),7*i),'start'+i);
      const time=input('time'+i,'10:00','',5);time.type='time';
      if(existing){
        text.readOnly=true;
        post.onchange=()=>{
          const p=byId(post.value);
          text.value=p?effectiveText(p,channel.value):'';
          if(p?.scheduledAt)date.value=p.scheduledAt.slice(0,10);
        };
        card.append(heading,field('Beitrag '+letter(i),post),field('Text',text),field('Messbeginn',date));
      }else card.append(heading,field('Text '+letter(i),text),field('Erster Tag',date),field('Uhrzeit · '+zone,time));
      pair.append(card);return {post,text,heading,date,time};
    });
    function assign(){
      parts.forEach(({heading},i)=>heading.textContent=letter(i)+' · '+dimensions[axis.value][i+1]);
      if(!existing)return;
      const candidates=optionsFor(channel.value);
      parts.forEach(({post},i)=>{
        post.replaceChildren(...candidates.map(p=>new Option(titleOf(p),p.id)));
        post.selectedIndex=i;post.onchange();
      });
    }
    axis.onchange=()=>parts.forEach(({heading},i)=>heading.textContent=letter(i)+' · '+dimensions[axis.value][i+1]);
    channel.onchange=assign;assign();
    if(!existing&&account?.enabled){
      const draft=input('source','','Zum Beispiel eine vorhandene Einladung',6000,3);
      const model=node('select');showModels(model,account,'text');
      const bar=node('div','ed-line');
      const generate=action('A und B erstellen',()=>run(async()=>{
        if(!draft.value.trim())throw Error('Bitte das Thema oder den Ausgangstext ergänzen.');
        if(parts.some(p=>p.text.value.trim())&&!confirm('Beide Varianten durch neue Vorschläge ersetzen?'))return;
        const response=await fetch('/api/ai/generate',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
          signal:AbortSignal.timeout(70000),headers:{'X-Planner-Request':'1','Content-Type':'application/json',...modelHeader(model),...picker.headers()},
          body:JSON.stringify({kind:'experiment',channel:channel.value,axis:axis.value,source:draft.value.trim()})});
        const data=await response.json();
        if(!response.ok)throw Error(data.error?.message||'KI-Vorschlag nicht verfügbar.');
        parts.forEach((v,i)=>v.text.value=data.result.posts[i].text);
        if(!name.value)name.value=data.result.posts[0].title.slice(0,60).toWellFormed();
        message('Prüfe, ob sich nur das Testmerkmal unterscheidet.');
      },'Varianten werden geschrieben …'),'sparkles');
      if(!model.hidden)bar.append(field('Textmodell',model));
      bar.append(generate);main.append(field('Ausgangstext für die KI',draft),bar);
    }
    main.append(pair);
    message(existing?'Beide Zeiträume ab dem gewählten ersten Tag.':'Zwei Entwürfe mit Terminvorschlag · kein Versand');
    const id=crypto.randomUUID();
    let pending=null;
    const submit=action(existing?'Vergleich anlegen':'Als Entwürfe speichern',()=>run(async()=>{
      if(pending){await save('create',id,{data:pending});return}
      picker.headers();
      if(!name.value.trim()||parts.some(p=>!p.date.value||!p.text.value.trim()))throw Error('Testname, Texte und Daten ergänzen.');
      if(parts[0].text.value.trim()===parts[1].text.value.trim())throw Error('Wähle unterschiedliche Texte.');
      const data={name:name.value.trim(),axis:axis.value,brandId:picker.id,channel:channel.value,
        source:source.value,metric:metric.value,days:Number(days.value)};
      let ids;
      if(existing)ids=parts.map(p=>p.post.value);
      else {
        const rows=parts.map(({date,time,text},i)=>({
          local:date.value+'T'+time.value,title:name.value.trim()+' · '+letter(i),text:text.value,selected:true}));
        const drafts=planDrafts(rows,[channel.value],zone,posts);
        posts=await commit(drafts,picker);
        ids=drafts.map(d=>d.id);
        for(const element of main.querySelectorAll('input,textarea,select,button'))element.disabled=true;
        submit.lastChild.textContent='Zuordnung wiederholen';
      }
      data.pair=parts.map((p,i)=>({post:ids[i],start:p.date.value}));
      if(!existing)pending=data;
      try{await save('create',id,{data})}
      catch(e){
        if(existing)throw e;
        throw Error('Entwürfe gespeichert. Zuordnung prüfen. '+e.message);
      }
    },'Speichern …'),existing?'chart':'check','primary');
    tools.append(submit);
  }
  function show(entry){
    page('list');
    const r=entry.results;
    const heading=node('div','ed-line');
    heading.append(node('h3','',entry.name),node('strong','ed-badge',stateLabel(entry)));
    const [events,observations]=trialMetrics[entry.metric];
    main.append(heading,node('small','',[network(entry.channel),events+' / '+observations,entry.days+(entry.days===1?' Tag':' Tage'),entry.zone].join(' · ')));
    const pair=node('div','ed-pair ed-pair-start');
    const current=entry.pair.map(({post,start},i)=>{
      const card=node('article','ed-story');
      const p=byId(post),sample=r.sample[i],value=r.counts[i];
      const top=node('div','ed-line');
      top.append(node('strong','ed-badge',letter(i)),node('small','',displayDay(start)+' – '+displayDay(trialDay(start,entry.days-1))));
      card.append(top,node('h3','',dimensions[entry.axis][i+1]),node('strong','ed-rate',sample?percent(sample.rate):'–'));
      if(sample){
        const meter=node('progress');meter.value=sample.rate;meter.max=1;meter.setAttribute('aria-label',letter(i)+' · '+events);
        card.append(meter,node('small','','95 % · '+sample.range.map(percent).join(' – ')));
      }
      const postText=node('details','ed-detail');
      postText.append(node('summary','',p?titleOf(p):'Beitrag fehlt'),node('p','',p?effectiveText(p,entry.channel):''));
      const n=reading('n'+i,value.observations),k=reading('k'+i,value.events);
      if(entry.source==='manual'){
        card.append(field(observations,n),field(events,k));
      }else{
        card.append(node('span','',value.events+' von '+value.observations),node('small','',value.loaded+' / '+value.expected+' Tageswerte'));
      }
      card.append(postText);
      if(p)card.append(action('Bearbeiten',()=>{dialog.close();edit(p.id)},'edit','quiet'));
      pair.append(card);return {n,k};
    });
    main.append(pair);
    const advice={
      missingPost:'Beide Fassungen müssen auf dem gewählten Kanal verfügbar sein.',
      changed:'Prüfe die bearbeiteten Beiträge und setze den Messbeginn neu.',
      running:'Der letzte Messtag ist der '+displayDay(r.end)+'.',
      incomplete:'Für jeden Link müssen alle Tageswerte vorliegen, auch Tage mit null Besuchen.',
      missing:'Für beide Varianten neue Werte eingeben. Nur ein Zielereignis pro Beobachtung zählen.',
      thin:'Mindestens 100 Beobachtungen je Variante und zehn Zielereignisse insgesamt nötig.',
      overlap:'Die geschätzten Bereiche überschneiden sich.',
      lead:'Unterschied von '+((r.delta??0)*100).toLocaleString('de-DE',{maximumFractionDigits:2})+' Prozentpunkten. Organische Reichweite und Zeitpunkt können das Ergebnis beeinflussen.'
    };
    main.append(node('p','ed-preview',advice[r.state]));
    const actions=node('div','ed-actions');
    const edited=()=>current.some(({k,n},i)=>k.value!==String(entry.manual[i].events)||n.value!==String(entry.manual[i].observations));
    const submit=action('Werte speichern',()=>run(async()=>{
      const rows=current.map(({n,k})=>{
        if(!n.value||!k.value||!n.validity.valid||!k.validity.valid||Number(k.value)>Number(n.value))
          throw Error('Bitte ganze Zahlen eingeben. Ereignisse dürfen die Beobachtungen nicht übersteigen.');
        return {observations:Number(n.value),events:Number(k.value)};
      });
      await save('measure',entry.id,{rows});
    }),'check','primary');
    if(entry.source==='links')actions.append(action('Messlinks',()=>{
      const subset=entry.pair.map(v=>v.post);
      openResults({posts:posts.filter(p=>subset.includes(p.id)),zone,subset,channel:entry.channel,
        changed:()=>void load(entry.id)});
    },'link'));
    if(entry.pair.every(row=>byId(row.post)?.status==='draft'&&byId(row.post).tags.some(t=>t.startsWith('Vorschlag '))))
      actions.append(action('Beide einplanen',()=>run(async()=>{
        if(!confirm('Beide Termine im Kalender einplanen? Du gibst den Versand separat frei.'))return;
        await schedule(entry.pair.map(v=>v.post));dialog.close();
      }),'calendar'));
    actions.append(action('Messbeginn ändern',()=>restart(entry),'clock'),iconAction('Test entfernen',()=>run(async()=>{
      if(confirm('Test einschließlich Lernhinweis entfernen? Die Beiträge bleiben erhalten.'))await save('remove',entry.id);
    }),'trash','quiet'));
    main.append(actions);
    if(entry.approved)tools.append(action('Lernhinweis entfernen',()=>run(()=>save('forget',entry.id)),'undo'));
    if(entry.brandId&&r.winner!==null&&!r.adopted)tools.append(action('Für KI übernehmen',()=>run(async()=>{
      if(entry.source==='manual'&&edited())throw Error('Speichere die neuen Werte zuerst.');
      if(!confirm('„'+dimensions[entry.axis][r.winner+1]+'“ künftig für diese Marke auf '+network(entry.channel)+' berücksichtigen?'))return;
      await save('adopt',entry.id,{proof:r.proof});
    }),'sparkles'));
    if(entry.source==='manual'&&!['missingPost','changed'].includes(r.state)){
      submit.disabled=true;
      for(const row of current)row.k.oninput=row.n.oninput=()=>{submit.disabled=!edited()};
      tools.append(submit);
    }
  }
  function restart(entry){
    page('list');
    main.append(node('h3','',entry.name),node('p','','Die aktuellen Fassungen ersetzen den Vergleich. Manuelle Zahlen und der Lernhinweis werden zurückgesetzt.'));
    const pair=node('div','ed-pair');
    const dates=entry.pair.map(({start},i)=>{
      const date=dayInput(start,'start'+i);
      pair.append(field('Beginn '+letter(i),date));return date;
    });
    main.append(pair);
    tools.append(action('Abbrechen',()=>show(entry),'x'),action('Neu beginnen',()=>run(async()=>{
      const pair=entry.pair.map(({post},i)=>({post,start:dates[i].value}));
      await save('restart',entry.id,{pair});
    }),'refresh','primary'));
  }
  function load(id){
    return run(async()=>{
      [state,account]=await Promise.all([api('experiments'),api('status').catch(()=>null)]);
      const item=state.items.find(v=>v.id===id);
      if(item)show(item);else list();
    });
  }
  tools.append(action('Aktualisieren',()=>load(),'refresh'));void load();
}
