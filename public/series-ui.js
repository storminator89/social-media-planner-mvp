import {CHANNELS,displayTitle,validatePost,filterPosts} from './model.js';
import {actionIcon as icon,channelIconName} from './takt-icons.js';
import {SERIES_LIMIT} from './workflows/draft-series.mjs';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const title=post=>post.title?.trim()||displayTitle(post);
const labels=['Mo','Di','Mi','Do','Fr','Sa','So'];
const timeLabel=(instant,zone)=>new Intl.DateTimeFormat('de-DE',{timeZone:zone,weekday:'short',day:'2-digit',month:'short'}).format(new Date(instant));
const inputTime=(post,entry)=>({...post,status:'scheduled',scheduledAt:entry.local,scheduledInstant:entry.instant,timeZone:entry.timezone});

export function seriesIssue(post,channels,now=new Date()){
  if(post.status!=='draft'||post.scheduleBinding!==null||post.scheduledAt!==null||post.scheduledInstant!==null)return 'Termin prüfen';
  if(!post.channels.length)return 'Kanal wählen';
  if(post.channels.some(id=>!channels.some(c=>c.id===id&&c.enabled)))return 'Kanal deaktiviert';
  // Use one known valid future instant to run the editor's content checks.
  const instant=new Date(now.getTime()+86400000).toISOString();
  const test=inputTime(post,{instant,local:instant.slice(0,16),timezone:'UTC'});
  return validatePost(test,now)[0]||'';
}

export function seriesSelection(eligible,selected){
  const visible=new Set(eligible);
  return eligible.every(id=>selected.includes(id))?selected.filter(id=>!visible.has(id)):
    Array.from(new Set([...selected,...eligible])).slice(0,SERIES_LIMIT);
}

export const seriesButton=()=>`<button type="button" class="series-launch" data-series-launch aria-haspopup="dialog">${icon('calendar')}Serie planen</button>`;

function markup(){
  return `<header class="info-head"><h2 id="series-title">Serie planen</h2>
    <button class="icon-button" type="button" data-do="close" aria-label="Schließen">${icon('x')}</button></header>
  <div class="series-mobile">
    <button type="button" data-do="pick">Entwürfe <span data-count></span></button>
    <button type="button" data-do="dates">Termine</button>
  </div>
  <div class="series-work">
    <section class="series-pick" aria-label="Entwürfe auswählen">
      <div class="series-bar">
        <label>${icon('search')}<input type="search" placeholder="Entwürfe suchen" aria-label="Entwürfe suchen"></label>
        <button type="button" data-do="all">Alle</button>
      </div>
      <div class="series-cards"></div>
      <div class="series-selection"><span role="status"></span><button type="button" data-do="reset">Auswahl aufheben</button></div>
    </section>
    <section class="series-dates" aria-label="Terminvorschau">
      <div class="series-options">
        <div class="series-fields">
          <label>Ab<input type="date" name="start" required></label>
          <label>Uhrzeit<input type="time" name="first" value="10:00" required></label>
          <label hidden>Weitere Zeit<input type="time" name="second" value="17:00"></label>
          <button type="button" data-do="toggle-time" aria-label="Zweite Uhrzeit hinzufügen" title="Zweite Uhrzeit hinzufügen">${icon('plus')}</button>
        </div>
        <div class="series-week" role="group" aria-label="Wochentage">
          ${labels.map((label,i)=>`<button type="button" data-day="${i+1}" aria-pressed="${i<5}">${label}</button>`).join('')}
        </div>
        <div class="series-presets">
          <button type="button" data-week="12345">Mo – Fr</button>
          <button type="button" data-week="135">Mo, Mi, Fr</button>
          <button type="button" data-week="1234567">Täglich</button>
          <small data-zone></small>
        </div>
      </div>
      <p class="series-info" role="status" hidden></p>
      <ol class="series-timeline"></ol>
      <div class="series-placeholder">${icon('calendar')}<span>Wähle deine Entwürfe</span></div>
    </section>
  </div>
  <div class="series-problem" role="alert" hidden></div>
  <footer>
    <span class="series-recap" role="status"></span>
    <button type="button" class="button subtle" data-do="undo" hidden>${icon('undo')}Rückgängig</button>
    <button type="button" class="button primary" data-do="next">Termine wählen ${icon('arrow-right')}</button>
    <button type="button" class="button primary" data-do="apply"></button>
    <button type="button" class="button primary" data-do="calendar" hidden>Zum Kalender ${icon('arrow-right')}</button>
  </footer>`;
}

export function installSeries(root,{context,preview,cancel,commit,undo,cover,calendar,edit,changed}){
  const dialog=document.createElement('dialog');
  dialog.className='series-dialog';
  dialog.setAttribute('aria-labelledby','series-title');
  dialog.innerHTML=markup();
  document.body.append(dialog);
  const el=sel=>dialog.querySelector(sel);
  const els=sel=>Array.from(dialog.querySelectorAll(sel));
  const btn=id=>el('[data-do="'+id+'"]');
  const field=name=>el('[name="'+name+'"]');
  const cards=el('.series-cards'),times=el('.series-timeline'),problem=el('.series-problem'),note=el('.series-info');
  const search=el('input[type=search]'),second=field('second').parentElement;
  let source,posts,rows,choices,selected,review,extra=false,saved=false,busy=false,blocked=false;
  function showMessage(message){
    problem.hidden=!message;
    problem.textContent=message||'';
  }
  function page(which){
    dialog.dataset.page=which;
    for(const id of ['pick','dates'])btn(id).setAttribute('aria-pressed',String(which===id));
  }
  function showDrafts(){
    const visible=new Set(filterPosts(posts,{query:search.value}).map(p=>p.id));
    const needle=search.value.trim().toLocaleLowerCase('de');
    choices=[];
    let count=0;
    for(const [id,row] of rows){
      row.node.hidden=!visible.has(id)&&!row.key.includes(needle);
      if(!row.node.hidden){
        count++;
        if(!row.issue)choices.push(id);
      }
    }
    el('.series-none').hidden=count>0;
    checkSelection();
  }
  function checkSelection(){
    const full=selected.length>=SERIES_LIMIT;
    for(const [id,row] of rows){
      if(row.issue)continue;
      const i=selected.indexOf(id);
      row.node.setAttribute('aria-pressed',String(i!==-1));
      row.node.disabled=full&&i===-1;
      row.node.querySelector('.series-mark').textContent=i===-1?'':String(i+1);
    }
    el('.series-selection span').textContent=selected.length+' ausgewählt'+(full?' · Maximum':'');
    el('[data-count]').textContent=selected.length||'';
    const all=choices.every(id=>selected.includes(id));
    btn('all').textContent=choices.length&&all?'Abwählen':search.value?'Alle Treffer':'Alle auswählen';
    btn('all').disabled=!choices.length||full&&!all;
    btn('reset').hidden=!selected.length;
    btn('next').disabled=!selected.length;
  }
  function makeCards(){
    cards.innerHTML=posts.map((post,i)=>{
      const issue=seriesIssue(post,source.channels);
      const networks=post.channels.map(id=>CHANNELS.find(c=>c.id===id)?.name||id).join(', ');
      rows.set(post.id,{post,issue,key:[title(post),networks,...post.tags].join(' ').toLocaleLowerCase('de')});
      return `<button type="button" data-card="${i}" class="series-card ${issue?'needs-edit':''}" ${issue?'':'aria-pressed="false"'}>
        <span class="series-thumb">${cover(post,'agenda-cover')||icon('file')}</span>
        <span class="series-title"><strong>${esc(title(post))}</strong>
        ${issue?`<small>${esc(issue)}</small>`:`<span class="series-channels" title="${esc(networks)}"><span class="sr-only">${esc(networks)}</span>${post.channels.map(id=>icon(channelIconName(id))).join('')}</span>`}</span>
        ${issue?icon('edit'):'<span class="series-mark"></span>'}</button>`;
    }).join('')+'<p class="series-none" hidden>Keine passenden Entwürfe</p>';
    for(const node of cards.querySelectorAll('[data-card]'))rows.get(posts[node.dataset.card].id).node=node;
    showDrafts();
  }
  function draw(){
    const entries=review?.entries||[];
    el('.series-placeholder').hidden=!!entries.length||!!selected.length;
    const skip=review?.skipped;
    const notices=[];
    if(skip?.occupied)notices.push(skip.occupied+' × belegt oder zu nah');
    if(skip?.dst)notices.push(skip.dst+' × Zeitumstellung');
    note.hidden=!notices.length||saved;
    note.textContent='Übersprungen · '+notices.join(' · ');
    times.innerHTML=entries.map(({postId,instant,local,timezone},index)=>{
      const post=rows.get(postId).post;
      const action=(what,glyph,label,disabled=false)=>`<button type="button" data-do="${what}" aria-label="${label} · ${esc(title(post))}" title="${label}" ${disabled?'disabled':''}>${icon(glyph)}</button>`;
      return `<li data-slot="${index}">
        <time datetime="${esc(instant)}"><strong>${esc(local.slice(11))}</strong>${esc(timeLabel(instant,timezone))}</time>
        <span class="series-title"><strong>${esc(title(post))}</strong><small>${post.channels.map(id=>esc(CHANNELS.find(c=>c.id===id)?.name||id)).join(' · ')}</small></span>
        <span class="series-order">${saved?action('open-day','chevron-right','Tag öffnen'):
          action('up','chevron-up','Früher',index===0)+action('down','chevron-down','Später',index===entries.length-1)+action('remove','x','Auswahl entfernen')}</span></li>`;
    }).join('');
    const count=entries.length;
    btn('apply').disabled=!count||blocked;
    btn('apply').innerHTML=icon('calendar')+(count?count+' einplanen':'Einplanen');
    const end=entries.at(-1)?.local;
    const from=entries[0]?.local;
    const date=local=>local.slice(0,10).split('-').reverse().join('.');
    el('.series-recap').textContent=saved?'In der Planung gespeichert':count?
      (date(from)+(date(from)===date(end)?'':' – '+date(end))):'';
  }
  function refresh(){
    if(saved||busy||blocked)return;
    cancel(review);review=null;
    showMessage('');
    checkSelection();
    const days=els('[data-day][aria-pressed=true]').map(b=>Number(b.dataset.day));
    for(const button of els('[data-week]'))button.setAttribute('aria-pressed',String(button.dataset.week===days.join('')));
    if(selected.length){
      try{
        const start=field('start').value;
        if(!start||start<field('start').min)throw Error('Wähle heute oder ein späteres Datum.');
        const hours=[field('first').value];
        if(extra)hours.push(field('second').value);
        const plan=preview(source,{postIds:[...selected],days,times:hours,start});
        for(const entry of plan.entries){
          const post=rows.get(entry.postId).post;
          const errors=validatePost(inputTime(post,entry));
          if(errors.length){cancel(plan);throw Error(title(post)+' · '+errors[0])}
        }
        review=plan;
      }catch(error){showMessage(error.message)}
    }
    draw();
  }
  function extraTime(on){
    extra=on;second.hidden=!extra;
    btn('toggle-time').innerHTML=icon(extra?'x':'plus');
    btn('toggle-time').title=extra?'Zweite Uhrzeit entfernen':'Zweite Uhrzeit hinzufügen';
    btn('toggle-time').setAttribute('aria-label',btn('toggle-time').title);
  }
  function setWeek(values){
    for(const button of els('[data-day]'))button.setAttribute('aria-pressed',String(values.includes(button.dataset.day)));
  }
  function open(){
    if(dialog.open||busy)return;
    const ctx=context();
    if(!ctx?.posts.length)return;
    source=ctx.state;posts=ctx.posts;rows=new Map();selected=[];
    saved=false;blocked=false;review=null;
    dialog.dataset.done='false';
    el('h2').textContent='Serie planen';
    btn('undo').hidden=btn('calendar').hidden=true;
    btn('apply').hidden=false;
    field('start').min=ctx.today;
    field('start').value=ctx.start;
    field('first').value='10:00';field('second').value='17:00';
    el('[data-zone]').textContent=source.settings.timezone;
    setWeek('12345');extraTime(false);
    search.value='';
    page('pick');makeCards();refresh();
    dialog.showModal();
    cards.scrollTop=times.scrollTop=0;
    btn('all').focus({preventScroll:true});
  }
  function freeze(value){
    busy=value;
    dialog.setAttribute('aria-busy',String(value));
    el('.series-work').inert=value||blocked;
    for(const control of els('footer button,.series-mobile button,[data-do=close]'))control.disabled=value;
    if(!value)btn('apply').disabled=blocked||!review;
  }
  async function save(back=false){
    if(busy||blocked||!review||saved!==back)return;
    if(!back&&review.entries.some(e=>Date.parse(e.instant)<=Date.now())){
      refresh();showMessage('Die Uhrzeit ist verstrichen. Bitte die neuen Termine prüfen.');return;
    }
    freeze(true);showMessage('');
    try{
      const updated=back?await undo(source,review):await commit(source,review);
      source=updated;
      changed(updated);
      if(back){dialog.close();return}
      saved=true;
      dialog.dataset.done='true';page('dates');
      el('h2').textContent='Serie eingeplant';
      btn('undo').hidden=btn('calendar').hidden=false;
      btn('apply').hidden=true;
      draw();times.scrollTop=0;
    }catch(error){
      blocked=true;
      btn('undo').hidden=true;
      showMessage(error.status===409?'Die Planung wurde inzwischen geändert. Bitte neu laden.':
        'Speicherung nicht bestätigt. Bitte neu laden und die Planung prüfen.');
    }finally{
      freeze(false);
      if(dialog.open)(blocked?btn('close'):btn('calendar')).focus();
    }
  }
  root.addEventListener('click',e=>{if(e.target.closest('[data-series-launch]'))open()});
  search.oninput=showDrafts;
  for(const input of els('.series-fields input'))input.oninput=refresh;
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
  dialog.addEventListener('close',()=>{
    cancel(review);review=null;source=null;rows=null;posts=null;
    cards.replaceChildren();times.replaceChildren();
    el('.series-work').inert=false;
  });
  window.addEventListener('beforeunload',event=>{
    if(busy){event.preventDefault();event.returnValue=''}
  });
  dialog.addEventListener('click',e=>{
    const button=e.target.closest('button');
    if(!button||button.disabled||busy)return;
    const {do:action,card,day,week}=button.dataset;
    const pos=Number(button.closest('[data-slot]')?.dataset.slot);
    if(action==='close')return dialog.close();
    if(saved&&['open-day','calendar'].includes(action)){
      const day=review.entries[pos||0].local.slice(0,10);
      dialog.close();calendar(day,action==='open-day');return;
    }
    if(blocked)return;
    if(action==='undo')return void save(true);
    if(saved)return;
    if(action==='apply')return void save();
    if(action==='pick'||action==='dates'||action==='next'){
      page(action==='pick'?'pick':'dates');
      if(action==='next')field('start').focus({preventScroll:true});
      return;
    }
    if(card!==undefined){
      const id=posts[card].id;
      if(rows.get(id).issue){
        if(!selected.length||confirm('Auswahl schließen und Entwurf bearbeiten?')){dialog.close();edit(id)}
        return;
      }
      selected=selected.includes(id)?selected.filter(v=>v!==id):[...selected,id];
    }else if(day)button.setAttribute('aria-pressed',String(button.getAttribute('aria-pressed')!=='true'));
    else if(week)setWeek(week);
    else if(action==='all')selected=seriesSelection(choices,selected);
    else if(action==='reset')selected=[];
    else if(action==='toggle-time')extraTime(!extra);
    else if(action==='remove')selected.splice(pos,1);
    else if(action==='up'||action==='down'){
      const dest=pos+(action==='up'?-1:1);
      [selected[pos],selected[dest]]=[selected[dest],selected[pos]];
      refresh();
      const row=el('[data-slot="'+dest+'"]');
      (row?.querySelector('[data-do="'+action+'"]:enabled')||row?.querySelector('button:enabled'))?.focus();
      return;
    }else return;
    refresh();
    if(action==='remove'){
      const next=el('[data-slot="'+Math.min(selected.length-1,pos)+'"] [data-do=remove]');
      (next||btn('close')).focus();
    }
  });
}
