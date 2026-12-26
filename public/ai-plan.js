import {timingOptions,validateAppointments} from './plan-timing.js';
import {recycleBrief} from './recycling.js';
import {node,sourceLink} from './editorial-ui.js';
import {editorialAngles} from './workflows/editorial-angles.mjs';
import {freePlanSlots,nextMonday} from './workflows/ai-week.mjs';
import {weeklyControls,weeklyRequest} from './ai-weekly.js';
import {morningState,resolveMorning} from './morning-api.js';
import {brandPicker,withoutBrand} from './ai-brands.js';
import {saveImage,describeImage} from './ai-gallery.js';
import {CHANNELS,addDays,dateKey,zonedInstant,zonedNow,validatePost,characterCount} from './model.js';
import {scheduleLocalTime} from './workflows/posting-schedules.mjs';
import {actionIcon as icon} from './takt-icons.js';
import {showModels,modelHeader} from './ai-model.js';

const labelPattern=/^Vorschlag (\d{4}-\d\d-\d\d) (\d\d:\d\d)$/;
export const proposalLabel=tag=>labelPattern.test(tag);
export function proposalTime(post,zone){
  if(post?.status!=='draft')return null;
  const match=post.tags?.find(proposalLabel)?.match(labelPattern);
  if(!match)return null;
  try{
    const instant=zonedInstant(match[1]+'T'+match[2],post.timeZone).toISOString();
    return {instant,local:scheduleLocalTime(instant,zone)};
  }catch{return null}
}

export function planDates(start,weeks,days,time){
  const first=new Date(start+'T12:00');
  return Array.from({length:weeks*7},(_,i)=>addDays(first,i))
    .filter(date=>days.includes(date.getDay())).map(date=>dateKey(date)+'T'+time);
}

export function channelBatches(rows,targets){
  const tasks=[];
  for(const id of targets){
    const missing=rows.filter(r=>r.selected&&!Object.hasOwn(r.variantTexts??{},id));
    while(missing.length)tasks.push({id,batch:missing.splice(0,5)});
  }
  return tasks;
}

export function planDrafts(rows,channels,zone,posts,now=new Date()){
  const occupied=new Map(),texts=new Set();
  for(const p of posts){
    const instant=proposalTime(p,zone)?.instant||(p.status==='scheduled'?
      p.scheduledInstant||zonedInstant(p.scheduledAt,p.timeZone).toISOString():null);
    if(instant)occupied.set(Date.parse(instant),[...occupied.get(Date.parse(instant))??[],...p.channels]);
  }

  return rows.filter(r=>r.selected).map(row=>{
    const {local,title,text,media}=row,i=rows.indexOf(row);
    const variantTexts={};
    const instant=zonedInstant(local,zone).getTime(),stamp=now.toISOString();
    const fail=reason=>{throw Error('Beitrag '+(i+1)+' · '+reason)};
    if(instant<=now.getTime())fail('Wähle einen zukünftigen Termin.');
    if(occupied.get(instant)?.some(id=>channels.includes(id)))fail('Termin auf diesem Kanal bereits belegt.');
    occupied.set(instant,channels);
    if(!title.trim()||!text.trim())fail('Titel und Text ergänzen.');
    for(const id of channels){
      const target=CHANNELS.find(c=>c.id===id);
      if(!target)fail('Kanal fehlt.');
      const own=Object.hasOwn(row.variantTexts??{},id);
      const value=(own?row.variantTexts[id]:text).trim();
      if(!value)fail(target.name+' · Text ergänzen.');
      if(characterCount(value)>target.limit)fail(target.name+' · maximal '+target.limit+' Zeichen.');
      if(own)variantTexts[id]=value;
    }
    const alt=row.alt?.trim();
    if(!media&&row.wantsImage)fail('Bitte Bild erstellen oder Auswahl aufheben.');
    if(media&&!alt)fail('Bitte den Alternativtext ergänzen.');
    if(texts.has(text.trim()))fail('Doppelter Beitrag.');
    texts.add(text.trim());
    const draft={id:crypto.randomUUID(),title:title.trim(),text:text.trim(),channels:[...channels],
      status:'draft',tags:['Vorschlag '+local.replace('T',' '),
        ...(row.evidence?.phase&&row.evidence.topic&&row.evidence.topic.length<=52?['Thema · '+row.evidence.topic]:[])],variantTexts,mediaItems:media?[{...media,alt}]:[],cover:null,
      scheduledAt:null,scheduledInstant:null,scheduleBinding:null,timeZone:zone,createdAt:stamp,updatedAt:stamp};
    const errors=validatePost(draft);
    if(errors.length)fail(errors[0]);
    return draft;
  });
}

export function reviewDrafts({rows,targets,zone,posts,channels,separate,now=new Date()}){
  const selected=rows.filter(row=>row.selected);
  const items=[];
  for(const ids of separate?targets.map(id=>[id]):[targets]){
    const id=ids[0];
    const prepared=separate?rows.map(row=>({...row,local:row.appointments?.[id]?.value,
      text:row.variantTexts?.[id]??row.text,variantTexts:{}})):rows;
    try{
      validateAppointments({rows:prepared,targets:ids,posts,channels,zone,now:now.getTime()});
      const drafts=planDrafts(prepared,ids,zone,posts,now);
      drafts.forEach((draft,i)=>items.push({draft,source:selected[i]}));
    }catch(error){
      const name=separate?CHANNELS.find(c=>c.id===id)?.name:null;
      throw Error(name&&!error.message.startsWith(name)?name+' · '+error.message:error.message);
    }
  }
  return items;
}

async function api(path,data,signal,model,knowledge){
  const response=await fetch('/api/ai/'+path,{method:data?'POST':'GET',signal,cache:'no-store',redirect:'error',
    headers:{'X-Planner-Request':'1',...(data?{'Content-Type':'application/json',...modelHeader(model),
      ...(path==='describe'?withoutBrand():knowledge)}:{})},body:data?JSON.stringify(data):undefined});
  if(path==='image'&&response.ok)return response.blob();
  const value=await response.json();
  if(!response.ok)throw Error(value.error?.message||'KI-Anfrage fehlgeschlagen.');
  return value;
}

export async function openAIPlan({zone,channels,channel,posts,commit,setup,openWeek=false,radar=null,refreshWeekly=()=>{},warn=()=>{}}){
  const series=radar?.series,morning=openWeek?.morning;
  const dialog=document.createElement('dialog');
  dialog.className='redplan';
  dialog.setAttribute('aria-labelledby','rp-heading');
  const tomorrow=dateKey(addDays(zonedNow(zone),1));
  const options=CHANNELS.filter(c=>channels.some(x=>x.id===c.id&&x.enabled));
  if(radar?.range?.start===nextMonday(Date.now(),zone)&&radar?.plan?.topic&&
     options.some(c=>c.id===radar.plan.channel))channel=radar.plan.channel;
  dialog.innerHTML=`<header><h2 id="rp-heading">${icon('sparkles')} KI-Redaktionsplan</h2>
    <button data-close aria-label="Schließen">${icon('x')}</button></header>
    <details class="rp-weekly" hidden></details>
    <div class="rp-brief">
      <label>Thema und Ziel<textarea maxlength="1800" rows="3" placeholder="Zeige kleinen Teams, wie sie mit KI im Alltag Zeit sparen. Wechsle zwischen Praxistipps und Einblicken ins Team."></textarea></label>
      <div class="rp-dates"><strong class="rp-period" hidden></strong><label>Ab<input type="date" min="${tomorrow}" value="${tomorrow}"></label>
      <label>Zeitraum<select name="weeks">${[1,2,3,4].map(n=>`<option value="${n}">${n} ${n===1?'Woche':'Wochen'}</option>`).join('')}</select></label>
      <label>Uhrzeit<input type="time" value="10:00"></label></div>
      <fieldset><legend>Wochentage</legend><div class="rp-days">${['Mo','Di','Mi','Do','Fr','Sa','So'].map((day,i)=>
        `<button data-day="${(i+1)%7}" aria-pressed="${[0,2,4].includes(i)}">${day}</button>`).join('')}</div></fieldset>
      <fieldset><legend>Kanäle</legend><div class="rp-channels">${options.map(c=>
        `<button data-network="${c.id}" aria-pressed="${c.id===channel}">${icon(c.id==='x'?'x-brand':c.id)}${c.name}</button>`).join('')}</div></fieldset>
      <label class="rp-per-network" hidden><input type="checkbox" name="channel-versions"><span>Eigener Text je Kanal</span><small></small></label>
      <div class="rp-slot-check" aria-label="Termine" hidden></div>
      <div class="rp-settings"><select class="brand-picker" aria-label="Marke für den Redaktionsplan"></select><label hidden><input type="checkbox" checked>Wissen</label>
        <select aria-label="Textmodell" name="model" hidden></select></div>
    </div>
    <div class="rp-results" hidden></div>
    <footer><span role="status">KI wird geladen …</span><button data-setup hidden>OpenAI einrichten</button>
    <button type="button" data-enable hidden>Wöchentlich aktivieren</button><button data-back hidden>Zurück</button><button data-next disabled>Plan erstellen</button></footer>`;
  document.body.append(dialog);
  const find=s=>dialog.querySelector(s),all=s=>[...dialog.querySelectorAll(s)];
  const brief=find('.rp-brief'),results=find('.rp-results'),next=find('[data-next]'),back=find('[data-back]');
  const note=find('[role=status]'),model=find('[name=model]'),close=find('[data-close]');
  const checked=key=>all('[data-'+key+'][aria-pressed=true]').map(b=>b.dataset[key]);
  const weeks=()=>Number(find('[name=weeks]').value);
  const useKnowledge=brief.querySelector('.rp-settings input[type=checkbox]');
  const versions=find('[name=channel-versions]');
  const useVersions=()=>versions.checked&&checked('network').length>1?{channelVersions:true}:{};
  versions.onchange=update;
  const brands=brandPicker(find('.brand-picker'),{initial:morning?.brandId??radar?.brandId,changed:id=>{useKnowledge.parentElement.hidden=!id}});
  const useNotes=()=>{
    const headers=useKnowledge.checked?brands.headers():withoutBrand();
    if(radar&&(headers['X-Takt-Brand']??null)!==radar.brandId)
      throw Error('Bitte die Marke des Radars beibehalten oder das Ziel dort ändern.');
    return headers;
  };
  if(radar){
    find('textarea').value=radar.prompt;
    const context=node('div','rp-evidence');
    context.append(node('strong','',series?'Kampagne · '+series.name:radar.repeat?'Autopilot · Content Radar':'Content Radar'));
    const story=radar.stories[0];
    if(series){
      context.append(node('p','',series.formats.length+' Formate · '+series.sourceTitle));
      const n=series.formats.length;
      find('[name=weeks]').value=String(Math.ceil(n/5));
      for(const b of all('[data-day]'))b.setAttribute('aria-pressed',String(Number(b.dataset.day)>=1&&Number(b.dataset.day)<=Math.min(n,5)));
      find('.brand-picker').inert=useKnowledge.inert=true;
      find('#rp-heading').lastChild.textContent=' Serie planen';
    }else if(radar.range){
      find('[type=date]').value=radar.range.start;
      find('[name=weeks]').value=String(radar.range.weeks);
      context.append(node('span','','Strategie · '+(radar.range.weeks===1?'eine Woche':radar.range.weeks+' Wochen')));
    }else if(story&&radar.stories.length===1&&!radar.repeat){
      context.append(sourceLink(story),node('p','',story.title));
      const first=all('[data-day]').find(b=>b.dataset.day===String(new Date(tomorrow+'T12:00').getDay()));
      for(const b of all('[data-day]'))b.setAttribute('aria-pressed',String(b===first));
    }else context.append(node('span','',radar.stories.length+' Themen · '+(radar.audience||'Eigene Schwerpunkte')));
    brief.prepend(context);
  }
  const weekly=find('.rp-weekly'),calendar=find('.rp-slot-check');
  const enable=find('[data-enable]');
  function repeating(){return !review&&!enable.hidden}
  let weeklyReview=null,weekBusy=false,edition=radar?.edition;
  let pendingArt,timing;
  let status,rows=[],targets=[],saving=false,active=null,ready=false,review=false;
  function dismiss(){
    if(active&&review){active.abort();return}
    if(weekBusy||saving||rows.length&&!confirm(morning?'Bearbeitung schließen? Dein Tagesvorschlag bleibt erhalten.':weeklyReview?'Bearbeitung schließen? Die ursprünglichen Wochenvorschläge bleiben erhalten.':'Vorschläge verwerfen?'))return;
    active?.abort();dialog.close();
  }
  dialog.oncancel=e=>{e.preventDefault();dismiss()};
  dialog.onclose=()=>dialog.remove();
  close.onclick=dismiss;
  dialog.showModal();
  function plannedWeeks(){
    const start=repeating()?nextMonday(Date.now(),zone):find('[type=date]').value;
    const time=find('[type=time]').value,days=checked('day').map(Number);
    const length=repeating()?1:weeks();
    find('[type=date]').parentElement.hidden=find('[name=weeks]').parentElement.hidden=repeating();
    const period=find('.rp-period');
    period.hidden=!repeating();
    if(repeating()){
      const fmt=new Intl.DateTimeFormat('de-DE',{day:'numeric',month:'short',timeZone:'UTC'});
      const monday=new Date(start+'T12:00Z');
      period.textContent=fmt.format(monday)+' – '+fmt.format(new Date(monday.getTime()+6*86400000));
    }
    const targets=checked('network');
    if(!start||start<tomorrow||!time||!days.length||days.length>5||!targets.length){
      calendar.hidden=true;return [];
    }
    const dates=planDates(start,length,days,time);
    const slots=freePlanSlots({posts,channels,zone,targets,dates});
    const batches=[];
    const fragments=[];
    let remaining=series?.formats.length??Infinity;
    const format=new Intl.DateTimeFormat('de-DE',{weekday:'short',day:'numeric',month:'numeric',timeZone:'UTC'});
    for(let i=0;i<length;i++){
      const group=slots.slice(i*days.length,(i+1)*days.length);
      const free=group.filter(r=>!r.reason).map(r=>r.local).slice(0,remaining);
      remaining-=free.length;
      if(free.length)batches.push(free);
      for(const row of group){
        if(series&&!row.reason&&!free.includes(row.local))continue;
        const pill=document.createElement('span');
        const target=options.find(c=>c.id===row.id);
        const reason=row.reason?[row.reason,target?.name].filter(Boolean).join(' · '):'frei';
        pill.textContent=format.format(new Date(row.local.slice(0,10)+'T12:00Z'))+' · '+reason;
        if(row.reason)pill.className='rp-unavailable';
        fragments.push(pill);
      }
    }
    calendar.replaceChildren(...fragments);
    calendar.hidden=false;
    return batches;
  }
  function update(){
    if(!ready||active||saving||weekBusy)return;
    if(review&&pendingArt?.()){
      next.disabled=false;next.textContent='Zur Bildauswahl ↑';
      note.textContent=pendingArt()+(pendingArt()===1?' Motiv':' Motive')+' ausgewählt · noch nicht erstellt';
      return;
    }
    const batches=review?[]:plannedWeeks();
    const count=review?rows.filter(r=>r.selected).length*(timing?.separate?targets.length:1):batches.flat().length;
    if(review)enable.hidden=true;
    else{
      const channels=checked('network').length;
      versions.parentElement.hidden=channels<2;
      versions.parentElement.querySelector('small').textContent=versions.checked&&count?
        count*channels+' Texte · höhere KI-Kosten möglich':'In derselben KI-Anfrage';
    }
    next.hidden=repeating();
    const missing=series&&!review&&count>0&&count<series.formats.length;
    next.disabled=!count||missing;
    enable.disabled=!checked('network').length||!checked('day').length||checked('day').length>5;
    note.textContent=review?(timing?.scheduled?'Nur Kalender · kein Versand':'Nur Entwürfe · kein Versand'):!checked('network').length?'Kanal auswählen':
      !checked('day').length||checked('day').length>5?'Ein bis fünf Tage pro Woche':
      !count?repeating()?'Nächste Woche belegt · keine KI-Anfrage':'Keine freien Termine · Auswahl prüfen':
      missing?count+' von '+series.formats.length+' Terminen frei · Zeitraum verlängern':
      count+(count===1?' Beitrag':' Beiträge')+' · '+batches.length+' KI-'+(batches.length===1?'Anfrage':'Anfragen')+' · '+zone;
    next.textContent=review&&timing?.scheduled?count+' einplanen':review?count+(count===1?' Entwurf speichern':' Entwürfe speichern'):'Plan erstellen';
  }
  const loadWeekly=weeklyControls({
    root:weekly,enable,update,
    afterChange(action){
      if(action==='enable')dialog.close();
      refreshWeekly(action);
    },
    setBusy:value=>{
      weekBusy=value;brief.inert=weekly.inert=value;
      close.disabled=back.disabled=next.disabled=enable.disabled=value;
      if(!value){next.disabled=!ready;update()}
    },
    getSettings(){
      const prompt=find('textarea').value.trim(),targets=checked('network'),days=checked('day').map(Number);
      const time=find('[type=time]').value;
      if(!prompt||!targets.length||days.length<1||days.length>5||!time||!model.value)
        throw Error('Thema, Uhrzeit, Modell, Kanäle und ein bis fünf Tage auswählen.');
      const headers=useNotes();
      return {prompt,targets,days,time,zone,model:model.value,...useVersions(),brandId:headers['X-Takt-Brand']??null,...(edition?{radar:edition}:{})};
    },
    async restore(settings){
      if(!ready||!status.choices?.text?.includes(settings.model))throw Error('Bitte OpenAI-Modell prüfen.');
      if(settings.zone!==zone||settings.targets.some(id=>!options.some(c=>c.id===id)))
        throw Error('Kanäle oder Zeitzone geändert. Bitte Vorgaben prüfen.');
      radar=null;edition=settings.radar;
      brief.querySelector('.rp-evidence')?.remove();
      await brands.refresh(settings.brandId);
      if(brands.id!==settings.brandId)throw Error('Bitte Marke prüfen.');
      useKnowledge.checked=true;
      model.value=settings.model;
      versions.checked=!!settings.channelVersions;
      find('textarea').value=settings.prompt;
      find('[type=time]').value=settings.time;
      find('[type=date]').value=nextMonday(Date.now(),zone);
      find('[name=weeks]').value='1';
      for(const b of all('[data-day]'))b.setAttribute('aria-pressed',String(settings.days.includes(Number(b.dataset.day))));
      for(const b of all('[data-network]'))b.setAttribute('aria-pressed',String(settings.targets.includes(b.dataset.network)));
      weekly.open=true;
    },
    review(state){
      weeklyReview=state;
      const single=typeof openWeek==='object'&&openWeek?.version===state.version&&state.rows[openWeek.index];
      rows=state.rows.map((row,index)=>({...row,index,selected:true})).filter(row=>!single||row.index===openWeek.index);
      if(typeof openWeek==='object'&&!single)warn('Vorschläge aktualisiert. Bitte die neue Auswahl prüfen.');
      const channel=single?openWeek.channel:null;
      openWeek=false;
      targets=state.settings.targets;
      showReview(channel);
    }
  });
  for(const b of all('[data-day],[data-network]'))b.onclick=()=>{
    b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));update();
  };
  find('[name=weeks]').onchange=update;
  for(const field of all('.rp-dates input'))field.oninput=update;
  function showReview(channel=null){
    const separate=rows.every(r=>!!r.variantTexts&&targets.slice(1).every(id=>Object.hasOwn(r.variantTexts,id)));
    review=true;weekly.hidden=true;brief.hidden=true;results.hidden=false;back.hidden=!!morning;
    const networks=options.filter(c=>targets.includes(c.id));
    const bar=document.createElement('section');
    bar.className='rp-batch';
    bar.innerHTML=`<strong></strong><div><button data-adapt></button>
      <button data-all-images>Alle Bilder auswählen</button></div>
      <div class="rp-art" hidden>
        <select aria-label="Bildmodell" name="art-model"></select>
        <select aria-label="Bildformat" name="format">
          <option value="1024x1024">Quadrat · 1:1</option>
          <option value="1024x1536">Hoch · 2:3</option>
          <option value="1536x1024">Quer · 3:2</option>
        </select>
        <select aria-label="Bildqualität" name="quality"><option value="medium">Standard</option><option value="low">Entwurf</option><option value="high">Hoch</option></select>
        <label><input type="checkbox" checked data-auto-alt>Alt-Texte mit KI</label>
        <button data-create-images></button>
      </div>`;
    bar.querySelector('strong').textContent=[...networks.map(c=>c.name),zone,brands.name].join(' · ');
    timing=timingOptions({networks,channels,bar,rows,posts,zone,onchange:update,error:message=>{note.textContent=message}});
    results.replaceChildren(bar);
    const adapt=find('[data-adapt]'),allImages=find('[data-all-images]'),generate=find('[data-create-images]');
    const art=find('[name=art-model]'),autoAlt=find('[data-auto-alt]');
    showModels(art,status,'image');
    autoAlt.checked=!!status.selected?.text;
    autoAlt.parentElement.hidden=!autoAlt.checked;
    allImages.hidden=!status.imageEnabled;
    find('[name=format]').hidden=find('[name=quality]').hidden=!status.selected?.image;
    const controls=new Map();
    const available=()=>rows.filter(r=>r.selected&&!r.media);
    const wanted=()=>available().filter(r=>r.wantsImage);
    pendingArt=()=>wanted().length;
    function refresh(){
      const tasks=channelBatches(rows,targets),count=wanted().length;
      adapt.disabled=!tasks.length;
      adapt.textContent=tasks.length?'Kanaltexte erstellen · '+tasks.length+(tasks.length===1?' KI-Anfrage':' KI-Anfragen'):'Kanaltexte fertig';
      adapt.hidden=separate||targets.length<2;
      allImages.disabled=!available().length;
      allImages.textContent=count&&count===available().length?'Bildauswahl aufheben':'Alle Bilder auswählen';
      find('.rp-art').hidden=!count;
      const requests=(autoAlt.checked?2:1)*count;
      generate.textContent=count+(count===1?' Bild erstellen':' Bilder erstellen')+' · '+requests+(requests===1?' KI-Anfrage':' KI-Anfragen');
      update();
    }
    function renderImage(row){
      const {media}=row;
      const {imageBox,want,idea}=controls.get(row);
      imageBox.hidden=!media;want.parentElement.hidden=!status.imageEnabled||!!media;
      idea.hidden=!!media||!row.wantsImage;
      if(!media){imageBox.replaceChildren();return}
      imageBox.innerHTML=`<img alt=""><label>Alternativtext<input type="text" maxlength="500" placeholder="Was zeigt das Bild?"></label>
        <button title="Aus dem Beitrag entfernen, in der Mediathek behalten" aria-label="Bild vom Beitrag lösen">${icon('x')}</button>`;
      imageBox.querySelector('img').src=media.url;
      const field=imageBox.querySelector('input');
      field.value=row.alt;
      field.oninput=()=>{row.alt=field.value};
      imageBox.querySelector('button').onclick=()=>{
        row.media=null;row.alt='';row.wantsImage=false;want.checked=false;renderImage(row);refresh();
      };
    }
    for(const [i,row] of rows.entries()){
      row.variantTexts={...row.variantTexts};
      const card=document.createElement('article');
      card.innerHTML=`<div><label><input type="checkbox" checked>Beitrag ${i+1}</label>
        <input aria-label="Terminvorschlag ${i+1}" type="datetime-local"></div>
        <input aria-label="Titel ${i+1}" type="text" maxlength="100">
        <div class="rp-versions"></div>
        <textarea aria-label="Beitragstext ${i+1}" maxlength="1600" rows="4"></textarea>
        <div class="rp-copy-actions"><button data-reset hidden>Basistext verwenden</button><small></small></div>
        <label><input type="checkbox" data-want>Bild erstellen</label>
        <textarea data-idea aria-label="Bildidee ${i+1}" rows="2" maxlength="1800" placeholder="Optionales Motiv · sonst passend zum Basistext"></textarea>
        <div class="rp-image" hidden></div>`;
      if(row.evidence){
        const source=node('details','rp-evidence');
        const {focus,topic,title,url,excerpt}=row.evidence;
        source.append(node('summary','',[focus,title||topic].filter(Boolean).join(' · ')));
        if(url)source.append(sourceLink(row.evidence),node('p','',excerpt));
        else source.append(node('p','',excerpt||'Aus Ziel und Schwerpunkten'));
        card.querySelector('div').after(source);
      }
      const [include,date,title,want]=card.querySelectorAll('input'),copy=card.querySelector('textarea');
      const idea=card.querySelector('[data-idea]'),tabs=card.querySelector('.rp-versions'),reset=card.querySelector('[data-reset]');
      date.value=row.local;title.value=row.title;copy.value=row.text;
      let current=separate?(targets.includes(channel)?channel:targets[0]):'';
      const targetsByTab=separate?networks:[{id:'',name:'Basis'},...networks];
      if(separate){
        tabs.classList.add('rp-native');
        idea.placeholder='Optionales Motiv · sonst passend zum Text für '+networks.find(c=>c.id===targets[0]).name;
      }
      for(const {id} of targetsByTab){
        const tab=document.createElement('button');
        tab.dataset.copy=id;tab.onclick=()=>{current=id;display()};
        tabs.append(tab);
      }
      tabs.hidden=targets.length===1;
      function display(){
        const custom=Object.hasOwn(row.variantTexts,current);
        const value=custom?row.variantTexts[current]:row.text;
        if(copy.value!==value)copy.value=value;
        reset.hidden=separate||!custom;
        for(const [index,tab] of [...tabs.children].entries()){
          const {id,name}=targetsByTab[index];
          tab.textContent=name+(!separate&&Object.hasOwn(row.variantTexts,id)?' ✓':'');
          tab.setAttribute('aria-pressed',String(current===id));
        }
        if(separate)copy.setAttribute('aria-label',networks.find(c=>c.id===current).name+' · Beitragstext '+(i+1));
        const inherited=networks.filter(c=>!Object.hasOwn(row.variantTexts,c.id));
        const limit=current?networks.find(c=>c.id===current).limit:Math.min(1600,...inherited.map(c=>c.limit));
        const length=characterCount(value.trim());
        card.querySelector('small').textContent=length+' / '+Math.min(limit,1600);
        card.querySelector('small').classList.toggle('over',length>limit);
      }
      copy.oninput=()=>{
        if(current&&(!separate||current!==targets[0]))row.variantTexts[current]=copy.value;
        else row.text=copy.value;
        display();refresh();
      };
      reset.onclick=()=>{delete row.variantTexts[current];display();refresh()};
      date.oninput=()=>{row.local=date.value};
      timing.attach(row,date);
      title.oninput=()=>{row.title=title.value};
      include.onchange=()=>{
        row.selected=include.checked;
        card.classList.toggle('skipped',!row.selected);refresh();
      };
      want.onchange=()=>{row.wantsImage=want.checked;renderImage(row);refresh()};
      controls.set(row,{display,want,idea,imageBox:card.querySelector('.rp-image')});
      results.append(card);display();renderImage(row);
    }
    async function run(tasks,work,label){
      if(active||saving||!tasks.length)return;
      active=new AbortController();
      results.inert=back.disabled=true;
      next.textContent='Abbrechen';
      let failure='';
      try{
        for(const [i,item] of tasks.entries()){
          active.signal.throwIfAborted();
          note.textContent=label+' · '+(i+1)+' / '+tasks.length;
          await work(item,active.signal);
        }
      }catch(e){failure=e.name==='AbortError'?'Gestoppt. Bisherige Ergebnisse bleiben erhalten.':e.message}
      finally{active=null;results.inert=back.disabled=false}
      if(!dialog.open)return;
      refresh();if(failure)note.textContent=failure;else if(!pendingArt())note.textContent=label+' fertig · bitte prüfen';
    }
    adapt.onclick=()=>run(channelBatches(rows,targets),async({id,batch},signal)=>{
      if(batch.some(row=>!row.text.trim()||!row.title.trim()))throw Error('Bitte zuerst Titel und Basistexte ergänzen.');
      const source=JSON.stringify(batch.map(({title,text})=>({title,text})));
      const data={kind:'adapt',count:batch.length,channels:[id],source,prompt:'Formuliere die Beiträge in der Ausgangssprache passend für '+id+'.'};
      const {result}=await api('generate',data,signal,model,useNotes());
      if(result?.posts?.length!==batch.length)throw Error('Unvollständige Kanaltexte.');
      batch.forEach((row,i)=>{row.variantTexts[id]=result.posts[i].text;controls.get(row).display()});
    },'Kanaltexte');
    allImages.onclick=()=>{
      const on=wanted().length!==available().length;
      for(const row of available()){
        row.wantsImage=on;controls.get(row).want.checked=on;renderImage(row);
      }
      refresh();
    };
    autoAlt.onchange=refresh;
    generate.onclick=()=>run(wanted(),async(row,signal)=>{
      const idea=controls.get(row).idea.value.trim()||row.text.trim();
      if(!idea)throw Error('Bitte ein Motiv oder einen Basistext ergänzen.');
      const data={prompt:'Erstelle ein eigenständiges Social-Media-Motiv ohne Schrift zu folgendem Thema: '+idea};
      if(status.selected?.image){data.size=find('[name=format]').value;data.quality=find('[name=quality]').value}
      const blob=await api('image',data,signal,art,useNotes());
      signal.throwIfAborted();
      row.media=await saveImage(blob);
      row.alt='';renderImage(row);
      if(autoAlt.checked){
        signal.throwIfAborted();
        const image=await new Promise((ok,fail)=>{
          const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=()=>fail(Error('Bild konnte nicht gelesen werden.'));reader.readAsDataURL(blob);
        });
        const answer=await api('describe',{image},signal,model,useNotes());
        row.alt=answer.result.text.slice(0,500).trim();
        renderImage(row);
        row.media=await describeImage(row.media,row.alt);
      }
    },'Bildauswahl');
    dialog.scrollTop=0;refresh();
  }
  back.onclick=()=>{
    if(saving||!confirm(weeklyReview?'Bearbeitung verlassen? Die ursprünglichen Wochenvorschläge bleiben erhalten.':'Vorschläge verwerfen und Angaben ändern?'))return;
    if(weeklyReview)weekly.open=true;
    weeklyReview=null;weekly.hidden=!!series||!status.choices?.text?.length;rows=[];review=false;results.hidden=true;brief.hidden=false;back.hidden=true;update();
  };
  next.onclick=async()=>{
    if(active){active.abort();return}
    if(!ready||saving||weekBusy||repeating())return;
    if(review){
      if(pendingArt?.()){
        find('.rp-art').scrollIntoView({block:'center'});
        find('[data-create-images]').focus({preventScroll:true});return;
      }
      try{
        const items=reviewDrafts({rows,targets,zone,posts,channels,separate:timing.separate});
        if(!items.length)return;
        saving=true;results.inert=true;close.disabled=next.disabled=back.disabled=true;
        const scheduled=timing.scheduled;
        const drafts=items.map(item=>item.draft);
        note.textContent=scheduled?'Kalender aktualisieren …':'Entwürfe speichern …';
        if(weeklyReview&&(await weeklyRequest()).version!==weeklyReview.version)
          throw Error('Die Wochenvorschläge wurden bereits bearbeitet. Bitte neu öffnen.');
        let savedMorning;
        if(morning){
          savedMorning=await morningState();
          if(!savedMorning.pending?.some(p=>p.id===morning.id))throw Error('Dieser Tagesvorschlag wurde bereits bearbeitet.');
          const prefix='morning-'+morning.id;
          if(posts.some(p=>p.id===prefix||p.id.startsWith(prefix+'-')))throw Error('Schon im Kalender. Du kannst den Vorschlag im Briefing verwerfen.');
          for(const draft of drafts)draft.id=prefix+(timing.separate?'-'+draft.channels[0]:'');
        }
        const selected=rows.filter(row=>row.selected);
        for(const row of selected){
          if(row.media&&row.alt.trim()!==row.media.alt){
            row.media=await describeImage(row.media,row.alt.trim());
            for(const {draft,source} of items)if(source===row)draft.mediaItems=[row.media];
          }
        }
        if(series)for(const {draft,source} of items){
          draft.tags.push('Kampagne · '+series.name,source.evidence.focus);
        }
        await commit(drafts,brands,scheduled);
        if(series)try{
          await series.remember(items.map(({draft,source})=>({id:draft.id,format:source.evidence.focus})));
        }catch{warn('Beiträge gespeichert. Zuordnung unter Kampagnen → Beiträge zuordnen prüfen.')}
        if(morning)try{await resolveMorning(savedMorning,morning.id)}
        catch{warn('Beitrag gespeichert. Den offenen Tagesvorschlag bitte im Briefing prüfen.')}
        if(weeklyReview)try{await weeklyRequest('resolve',weeklyReview,selected.map(row=>row.index))}
        catch{warn('Beiträge gespeichert. Offene Wochenvorschläge bitte prüfen.')}
        dialog.close();
      }catch(e){note.textContent=e.message}
      finally{saving=false;results.inert=false;close.disabled=next.disabled=back.disabled=false}
      return;
    }
    const prompt=find('textarea').value.trim(),start=find('[type=date]').value,time=find('[type=time]').value;
    if(!prompt){note.textContent='Gib ein Thema an.';find('textarea').focus();return}
    if(!start||start<tomorrow||!time){note.textContent='Bitte Startdatum und Uhrzeit prüfen.';return}
    const batches=plannedWeeks();
    if(!batches.length){update();return}
    targets=checked('network');
    active=new AbortController();brief.inert=true;
    next.textContent='Abbrechen';
    let failure='';
    try{
      weekly.inert=true;
      for(const [i,slots] of batches.entries()){
        note.textContent='Woche '+(i+1)+' von '+batches.length+' · '+rows.length+' Texte fertig';
        const {context,evidence}=series?recycleBrief(series,slots,rows.length):editorialAngles(radar,slots,rows.length,{targets,next:nextMonday(Date.now(),zone)});
        const data={kind:'plan',prompt,channels:targets,count:slots.length,...useVersions(),
          source:JSON.stringify({slots,zone,previousTopics:rows.map(r=>r.title),...context})};
        const {result}=await api('generate',data,active.signal,model,useNotes());
        if(result?.posts?.length!==slots.length)throw Error('Unvollständige Woche.');
        rows.push(...result.posts.map((p,j)=>({...p,local:slots[j],selected:true,evidence:evidence[j]})));
      }
    }catch(e){failure=e.name==='AbortError'?'Erstellung gestoppt.':e.message}
    finally{active=null;weekly.inert=brief.inert=false}
    if(!dialog.open)return;
    if(rows.length)showReview();else update();
    if(failure)note.textContent=failure+(rows.length?' Fertige Vorschläge bleiben erhalten.':'');
  };
  try{
    status=await api('status');
    if(morning){
      find('#rp-heading').lastChild.textContent=' Tagesvorschlag prüfen';
      brief.hidden=true;
      if(morning.targets.some(id=>!options.some(c=>c.id===id))){
        note.textContent='Bitte die Kanäle des Vorschlags wieder aktivieren.';return;
      }
      if(morning.brandId)await brands.refresh(morning.brandId);
      if(brands.id!==morning.brandId){note.textContent='Bitte die Marke des Vorschlags prüfen.';return}
      showModels(model,status,'text');
      if(status.choices?.text?.includes(morning.model))model.value=morning.model;
      targets=morning.targets;
      rows=[{...morning.row,selected:true}];
      ready=true;
      showReview(openWeek.channel);
      if(morning.zone!==zone)note.textContent='Zeitzone geändert. Bitte Termin prüfen.';
      return;
    }
    if(!series&&!status.choices?.text?.length){
      weekly.dataset.disabled='true';
      if(location.protocol==='https:')await loadWeekly(false);
    }
    if(!status.enabled){note.textContent='Textmodell erforderlich.';find('[data-setup]').hidden=false;
      find('[data-setup]').onclick=()=>{dialog.close();setup()};return}
    showModels(model,status,'text');ready=true;update();
    if(!series&&status.choices?.text?.length){
      next.disabled=true;brief.inert=true;
      await loadWeekly(openWeek);
      if(radar&&!weekly.hidden){
        weekly.open=!!radar.repeat;
        if(radar.repeat)weekly.querySelector('strong').textContent='Autopilot · jede Woche vorbereiten';
      }
      if(!weekBusy){brief.inert=false;update()}
    }
  }catch{note.textContent='KI-Status nicht verfügbar.'}
}
