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

export function planDrafts(rows,channels,zone,posts,now=new Date()){
  const occupied=new Map(),texts=new Set();
  for(const p of posts){
    const instant=proposalTime(p,zone)?.instant||(p.status==='scheduled'?
      p.scheduledInstant||zonedInstant(p.scheduledAt,p.timeZone).toISOString():null);
    if(instant)occupied.set(Date.parse(instant),[...occupied.get(Date.parse(instant))??[],...p.channels]);
  }
  const max=Math.min(...channels.map(id=>CHANNELS.find(c=>c.id===id)?.limit??0));
  return rows.filter(r=>r.selected).map(({local,title,text},i)=>{
    const instant=zonedInstant(local,zone).getTime(),stamp=now.toISOString();
    const fail=reason=>{throw Error('Beitrag '+(i+1)+' · '+reason)};
    if(instant<=now.getTime())fail('Wähle einen zukünftigen Termin.');
    if(occupied.get(instant)?.some(id=>channels.includes(id)))fail('Termin auf diesem Kanal bereits belegt.');
    occupied.set(instant,channels);
    if(!title.trim()||!text.trim())fail('Titel und Text ergänzen.');
    if(characterCount(text.trim())>max)fail('Maximal '+max+' Zeichen für die gewählten Kanäle.');
    if(texts.has(text.trim()))fail('Doppelter Beitrag.');
    texts.add(text.trim());
    const draft={id:crypto.randomUUID(),title:title.trim(),text:text.trim(),channels:[...channels],
      status:'draft',tags:['Vorschlag '+local.replace('T',' ')],variantTexts:{},mediaItems:[],cover:null,
      scheduledAt:null,scheduledInstant:null,scheduleBinding:null,timeZone:zone,createdAt:stamp,updatedAt:stamp};
    const errors=validatePost(draft);
    if(errors.length)fail(errors[0]);
    return draft;
  });
}

async function api(path,data,signal,model,knowledge){
  const response=await fetch('/api/ai/'+path,{method:data?'POST':'GET',signal,cache:'no-store',redirect:'error',
    headers:{'X-Planner-Request':'1',...(data?{'Content-Type':'application/json',...modelHeader(model),
      ...(!knowledge?{'X-Takt-Knowledge':'off'}:{})}:{})},body:data?JSON.stringify(data):undefined});
  const value=await response.json();
  if(!response.ok)throw Error(value.error?.message||'KI-Anfrage fehlgeschlagen.');
  return value;
}

export async function openAIPlan({zone,channels,channel,posts,commit,setup}){
  const dialog=document.createElement('dialog');
  dialog.className='redplan';
  dialog.setAttribute('aria-labelledby','rp-heading');
  const tomorrow=dateKey(addDays(zonedNow(zone),1));
  const options=CHANNELS.filter(c=>channels.some(x=>x.id===c.id&&x.enabled));
  dialog.innerHTML=`<header><h2 id="rp-heading">${icon('sparkles')} KI-Redaktionsplan</h2>
    <button data-close aria-label="Schließen">${icon('x')}</button></header>
    <div class="rp-brief">
      <label>Thema und Ziel<textarea maxlength="1800" rows="3" placeholder="Zeige kleinen Teams, wie sie mit KI im Alltag Zeit sparen. Wechsle zwischen Praxistipps und Einblicken ins Team."></textarea></label>
      <div class="rp-dates"><label>Ab<input type="date" min="${tomorrow}" value="${tomorrow}"></label>
      <label>Zeitraum<select name="weeks">${[1,2,3,4].map(n=>`<option value="${n}">${n} ${n===1?'Woche':'Wochen'}</option>`).join('')}</select></label>
      <label>Uhrzeit<input type="time" value="10:00"></label></div>
      <fieldset><legend>Wochentage</legend><div class="rp-days">${['Mo','Di','Mi','Do','Fr','Sa','So'].map((day,i)=>
        `<button data-day="${(i+1)%7}" aria-pressed="${[0,2,4].includes(i)}">${day}</button>`).join('')}</div></fieldset>
      <fieldset><legend>Kanäle</legend><div class="rp-channels">${options.map(c=>
        `<button data-network="${c.id}" aria-pressed="${c.id===channel}">${icon(c.id==='x'?'x-brand':c.id)}${c.name}</button>`).join('')}</div></fieldset>
      <div class="rp-settings"><label><input type="checkbox" checked>KI-Wissen verwenden</label>
        <select aria-label="Textmodell" name="model" hidden></select></div>
    </div>
    <div class="rp-results" hidden></div>
    <footer><span role="status">KI wird geladen …</span><button data-setup hidden>OpenAI einrichten</button>
    <button data-back hidden>Zurück</button><button data-next disabled>Plan erstellen</button></footer>`;
  document.body.append(dialog);
  const find=s=>dialog.querySelector(s),all=s=>[...dialog.querySelectorAll(s)];
  const brief=find('.rp-brief'),results=find('.rp-results'),next=find('[data-next]'),back=find('[data-back]');
  const note=find('[role=status]'),model=find('[name=model]'),close=find('[data-close]');
  const checked=key=>all('[data-'+key+'][aria-pressed=true]').map(b=>b.dataset[key]);
  const weeks=()=>Number(find('[name=weeks]').value);
  let rows=[],targets=[],saving=false,active=null,ready=false,review=false;
  function dismiss(){
    if(saving||rows.length&&!confirm('Vorschläge verwerfen?'))return;
    active?.abort();dialog.close();
  }
  dialog.oncancel=e=>{e.preventDefault();dismiss()};
  dialog.onclose=()=>dialog.remove();
  close.onclick=dismiss;
  dialog.showModal();
  function update(){
    if(!ready||active||saving)return;
    const count=review?rows.filter(r=>r.selected).length:checked('day').length*weeks();
    next.disabled=!count||!review&&(!checked('network').length||checked('day').length>5);
    note.textContent=review?'Nur Entwürfe · kein Versand':checked('day').length>5?'Bis zu fünf Tage pro Woche':
      count+' Beiträge · '+weeks()+' KI-'+(weeks()===1?'Anfrage':'Anfragen')+' · '+zone;
    next.textContent=review?count+(count===1?' Entwurf speichern':' Entwürfe speichern'):'Plan erstellen';
  }
  for(const b of all('[data-day],[data-network]'))b.onclick=()=>{
    b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));update();
  };
  find('[name=weeks]').onchange=update;
  function showReview(){
    review=true;brief.hidden=true;results.hidden=false;back.hidden=false;
    const max=Math.min(...options.filter(c=>targets.includes(c.id)).map(c=>c.limit));
    const summary=document.createElement('strong');
    summary.textContent=options.filter(c=>targets.includes(c.id)).map(c=>c.name).join(' · ')+' · '+zone;
    results.replaceChildren(summary);
    for(const [i,row] of rows.entries()){
      const card=document.createElement('article');
      card.innerHTML=`<div><label><input type="checkbox" checked>Beitrag ${i+1}</label>
        <input aria-label="Terminvorschlag ${i+1}" type="datetime-local"></div>
        <input aria-label="Titel ${i+1}" type="text" maxlength="100">
        <textarea aria-label="Beitragstext ${i+1}" maxlength="1600" rows="4"></textarea><small></small>`;
      const [include,date,title]=card.querySelectorAll('input'),copy=card.querySelector('textarea');
      date.value=row.local;title.value=row.title;copy.value=row.text;
      const sync=()=>{
        row.selected=include.checked;row.local=date.value;row.title=title.value;row.text=copy.value;
        card.classList.toggle('skipped',!row.selected);
        const length=characterCount(copy.value.trim());
        card.querySelector('small').textContent=length+' / '+max;
        card.querySelector('small').classList.toggle('over',length>max);
        update();
      };
      card.oninput=sync;sync();results.append(card);
    }
    dialog.scrollTop=0;update();
  }
  back.onclick=()=>{
    if(saving||!confirm('Vorschläge verwerfen und Angaben ändern?'))return;
    rows=[];review=false;results.hidden=true;brief.hidden=false;back.hidden=true;update();
  };
  next.onclick=async()=>{
    if(active){active.abort();return}
    if(!ready||saving)return;
    if(review){
      try{
        const drafts=planDrafts(rows,targets,zone,posts);
        if(!drafts.length)return;
        saving=true;results.inert=true;close.disabled=next.disabled=back.disabled=true;
        note.textContent='Entwürfe speichern …';
        await commit(drafts);dialog.close();
      }catch(e){note.textContent=e.message}
      finally{saving=false;results.inert=false;close.disabled=next.disabled=back.disabled=false}
      return;
    }
    const prompt=find('textarea').value.trim(),start=find('[type=date]').value,time=find('[type=time]').value;
    if(!prompt){note.textContent='Gib ein Thema an.';find('textarea').focus();return}
    if(!start||start<tomorrow||!time){note.textContent='Bitte Startdatum und Uhrzeit prüfen.';return}
    const days=checked('day').map(Number),dates=planDates(start,weeks(),days,time);
    targets=checked('network');
    active=new AbortController();brief.inert=true;
    next.textContent='Abbrechen';
    let failure='';
    try{
      for(let i=0;i<weeks();i++){
        const slots=dates.slice(i*days.length,(i+1)*days.length);
        note.textContent='Woche '+(i+1)+' von '+weeks()+' · '+rows.length+' Texte fertig';
        const data={kind:'plan',prompt,channels:targets,count:slots.length,
          source:JSON.stringify({slots,zone,previousTopics:rows.map(r=>r.title)})};
        const {result}=await api('generate',data,active.signal,model,find('input[type=checkbox]').checked);
        if(result?.posts?.length!==slots.length)throw Error('Unvollständige Woche.');
        rows.push(...result.posts.map((p,j)=>({...p,local:slots[j],selected:true})));
      }
    }catch(e){failure=e.name==='AbortError'?'Erstellung gestoppt.':e.message}
    finally{active=null;brief.inert=false}
    if(!dialog.open)return;
    if(rows.length)showReview();else update();
    if(failure)note.textContent=failure+(rows.length?' Fertige Vorschläge bleiben erhalten.':'');
  };
  try{
    const status=await api('status');
    if(!status.enabled){note.textContent='Textmodell erforderlich.';find('[data-setup]').hidden=false;
      find('[data-setup]').onclick=()=>{dialog.close();setup()};return}
    showModels(model,status,'text');ready=true;update();
  }catch{note.textContent='KI-Status nicht verfügbar.'}
}
