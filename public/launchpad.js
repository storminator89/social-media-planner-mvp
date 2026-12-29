import {escapeHTML as esc} from './html.js';
import {channelSets,withSignature} from './channel-sets.js';
import {createPadStore} from './desk-store.js';
import {slotCheck,busySlots,renderSlotHint} from './slot-check.js';
import {CHANNELS,addDays,dateKey,zonedNow} from './model.js';
import {actionIcon as icon,channelIconName} from './takt-icons.js';
import {isFileDrag,snapshotLaunchFiles} from './composer-file-drop.js';
import {attachLandscape} from './horizon.js';
import {effectiveText,inheritedChannels} from './variants.js';

const pad=n=>String(n).padStart(2,'0');
export const clockValue=m=>pad(Math.floor(m/60))+':'+pad(m%60);
export function dialMinute(x,y){
  return (Math.round(Math.atan2(x,-y)*48/Math.PI)+96)%96*15;
}
export function defaultSlot(zone,now){
  const today=zonedNow(zone,now);
  return {day:dateKey(today.getHours()<18?today:addDays(today,1)),minute:1080};
}
const name=id=>CHANNELS.find(c=>c.id===id)?.name;
const order=['instagram','facebook','linkedin','tiktok','youtube','x','bluesky','threads','mastodon','pinterest','reddit'];
// Shortcuts are presentation only. Never infer a publishing target.
export function recentNetworks(posts){
  const recent=posts.filter(p=>p.status!=='archived'&&p.status!=='idea'&&p.channels?.length)
    .sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||'')).slice(0,20);
  const ids=new Set(recent.flatMap(p=>p.channels).filter(id=>order.includes(id)));
  return [...new Set([...ids,'instagram','facebook','linkedin','x'])].slice(0,4);
}
export function launchpad(week,zone){
  return `<section class="launch" aria-label="Beitrag vorbereiten">
    <div class="landscape" aria-hidden="true"><canvas></canvas></div>
    <div class="launch-inner">
      <div class="write-pad">
        <div class="desk-bar">
          <button type="button" class="desk-switch" data-sets aria-haspopup="dialog">${icon('layers')}<span>Kanalset</span>${icon('chevron-down')}</button>
          <button type="button" class="desk-sign" data-sign title="Signatur einfügen" aria-label="Signatur einfügen" hidden>${icon('edit')}Signatur</button>
          <span class="desk-state" role="status" aria-live="polite"></span>
          <button type="button" data-blank aria-label="Text verwerfen" title="Text verwerfen" hidden>${icon('trash')}</button>
        </div>
        <div class="pad-platforms" role="group" aria-label="Kanäle wählen">
          ${order.map(id=>`<button type="button" data-pick-network="${id}" aria-label="${name(id)}" aria-pressed="false" title="${name(id)}" hidden>${icon(channelIconName(id))}</button>`).join('')}
          <details class="pad-chooser">
            <summary aria-label="Alle Kanäle anzeigen" title="Alle Kanäle">Weitere ${icon('chevron-down')}</summary>
            <div class="ui-disclosure-body">
              ${order.map(id=>`<button type="button" data-pad-choice="${id}" aria-pressed="false">${icon(channelIconName(id))}${name(id)}</button>`).join('')}
            </div>
          </details>
        </div>
        <div class="pad-edit">
          <div class="pad-tabs" role="group" aria-label="Kanaltexte" hidden></div>
          <textarea rows="2" maxlength="20000" aria-label="Beitragstext" placeholder="Was möchtest du teilen?"></textarea>
          <div class="pad-info"><button type="button" data-inherit hidden>${icon('undo')}Basistext</button><span data-length></span></div>
        </div>
        <div class="pad-fit" hidden>
          <button type="button" data-fix-channel>${icon('edit')}<span></span></button>
          <button type="button" data-fit-ai>${icon('sparkles')}KI kürzen</button>
        </div>
        <div class="desk-retry" role="alert" hidden></div>
        <div class="slot-advice" role="status" hidden></div>
        <div data-drop-error role="alert" hidden></div>
        <div class="pad-actions">
          <button type="button" data-launch="image" aria-label="Bild hinzufügen" title="Bild hinzufügen">${icon('image')}</button>
          <button type="button" data-launch="video" aria-label="Video hinzufügen" title="Video hinzufügen">${icon('video')}</button>
          <button type="button" data-launch="ai" aria-label="Takt KI öffnen" title="Takt KI öffnen">${icon('sparkles')}</button>
          <button type="button" data-launch="draft" title="Entwurf speichern" aria-label="Entwurf speichern">${icon('file')}<span>Entwurf</span></button>
          <button type="button" data-launch="plan" title="Im Editor prüfen" aria-haspopup="dialog">${icon('calendar')}Planen</button>
        </div>
      </div>
      <div class="orbit-clock">
        <div class="clock-face">
          <div class="clock-ring" role="slider" tabindex="0" aria-label="Uhrzeit in Viertelstunden" aria-valuemin="0" aria-valuemax="1439" aria-valuenow="1080">
            <span class="clock-sweep"></span>
          </div>
          <div class="clock-core">
            <button type="button" data-slot-label title="Tag im Kalender öffnen"></button>
            <div class="clock-digits">
              <input inputmode="numeric" maxlength="2" value="18" aria-label="Stunde" data-hour>
              <span>:</span>
              <input inputmode="numeric" maxlength="2" value="00" aria-label="Minute" data-minute>
            </div>
            <button type="button" class="clock-zone" data-action="settings" title="Zeitzone ändern">${esc(zone)} ${icon("chevron-down")}</button>
          </div>
        </div>
      </div>
      ${week}
    </div>
  </section>`;
}

export function quickText(initial={}){
  const data={text:initial.text||'',channels:[...(initial.channels||[])],variantTexts:{...initial.variantTexts}};
  let target='base';
  return {
    get target(){return target},
    get value(){return target==='base'?data.text:effectiveText(data,target)},
    get dirty(){return !!data.text||Object.keys(data.variantTexts).length>0},
    get channels(){return [...data.channels]},
    own(id){return Object.hasOwn(data.variantTexts,id)},
    select(id){if(id==='base'||data.channels.includes(id))target=id},
    toggle(id){
      if(!order.includes(id))return;
      if(data.channels.includes(id)){
        data.channels=data.channels.filter(c=>c!==id);
        delete data.variantTexts[id];
        if(target===id)target='base';
      }else data.channels.push(id);
    },
    input(value){
      if(target==='base')data.text=value;
      else data.variantTexts[target]=value;
    },
    inherit(){delete data.variantTexts[target]},
    snapshot(){return structuredClone(data)}
  };
}

// The shared text only affects channels without their own variant. Keep
// individual limits visible even after switching back to the shared tab.
export function padLimits(post, target) {
  const affected=target==='base'?inheritedChannels(post):[target];
  const baseCount=Array.from(post.text).length;
  const counts=new Map();
  for(const id of post.channels){
    const channel=CHANNELS.find(c=>c.id===id);
    if(!channel)continue;
    const length=Object.hasOwn(post.variantTexts,id)?Array.from(post.variantTexts[id]).length:baseCount;
    if(length>channel.limit)counts.set(id,{...channel,over:length-channel.limit});
  }
  const channels=CHANNELS.filter(c=>affected.includes(c.id));
  const limit=Math.min(20000,...channels.map(c=>c.limit));
  const length=target==='base'?baseCount:Array.from(effectiveText(post,target)).length;
  const worst=counts.get(target)??Array.from(counts.values()).sort((a,b)=>b.over-a.over)[0];
  return {counts,worst,limit,length,affected};
}

export function padAIContext(copy){
  const target=copy.target,source=copy.value;
  const {limit,affected}=padLimits(copy.snapshot(),target);
  const channel=CHANNELS.find(c=>c.id===target);
  const tooLong=channel && Array.from(source).length>limit;
  return {channels:affected,source,channelLabel:channel?.name,
    ...(tooLong?{task:'Kürzen',shorten:'Kürze den Text für '+channel.name+' auf höchstens '+limit+
      ' Zeichen inklusive Leerzeichen. Erhalte Fakten und Links. Gib nur den fertigen Beitrag zurück.'}:{}),
    stillCurrent:()=>target===copy.target && source===copy.value &&
      JSON.stringify(affected)===JSON.stringify(padLimits(copy.snapshot(),target).affected)};
}

export function installLaunchpad(root,zone,proceed,{posts=()=>[],enabled=true}={}){
  let copy=quickText(),slot,stage,landscape,handedOff,dragging=false,shortcuts=[];
  const find=s=>stage.querySelector(s);
  let active='',started=false,edited=false,restored=false,hadText=false,resetTime=false,slots,advice,checkTimer;
  const sets=channelSets({
    current:()=>({time:clockValue(slot.minute),channels:copy.channels}),
    apply:choose,refresh:refreshDesk
  });
  const backup=createPadStore({
    onStatus:refreshDesk,
    restore(data){
      hadText=!!data;
      if(!data){
        if(!edited||!copy.dirty)return;
        copy=quickText();active='';
        if(stage?.isConnected)controls();
        return;
      }
      restored=true;
      copy=quickText(data);
      active=data.setId;
      resetTime=data.zone!==zone()||stage?.isConnected&&!hasDay(data.day);
      slot=resetTime?defaultSlot(zone(),new Date()):{day:data.day,minute:data.minute};
      if(stage?.isConnected){
        if(!hasDay(slot.day))slot=defaultSlot(zone(),new Date());
        controls();time(slot.minute);
      }
    }
  });
  function hasDay(day){return Array.from(stage.querySelectorAll('[data-pick-day]')).some(b=>b.dataset.pickDay===day)}
  function refreshDesk(){
    if(!stage?.isConnected)return;
    const profile=sets.get(active);
    const setup=root.querySelector('[data-setup-set]');
    if(setup){
      setup.hidden=!enabled;
      setup.querySelector('[data-set-title]').textContent=profile?.name||(sets.count?'Kanalsets öffnen':'Kanalset anlegen');
    }
    find('[data-sets] span').textContent=profile?.name||'Kanalset';
    find('[data-sign]').hidden=!profile?.signature;
    find('[data-blank]').hidden=!copy.dirty;
    find('.desk-state').textContent=({saving:'Sichert …',saved:'Gesichert',restored:'Fortgesetzt'})[backup.status]||'';
    const retry=find('.desk-retry'),conflict=backup.status==='conflict';
    retry.hidden=!conflict&&backup.status!=='error'&&backup.status!=='account';
    if(!retry.hidden){
      retry.innerHTML=backup.status==='account'?'Konto gewechselt. Text kopieren und neu laden.':
        conflict?'Zwei Fassungen <button type="button" data-compare-pad>Vergleichen</button>':
        'Sicherung nicht bestätigt. <button type="button" data-retry-pad>Erneut versuchen</button>';
    }
  }
  function changed(immediate=false){
    edited=true;
    if(enabled&&(copy.dirty||hadText)){
      hadText=copy.dirty;
      backup.change(hadText?{...copy.snapshot(),...slot,zone:zone(),setId:active}:null,immediate);
    }
    refreshDesk();
  }
  function choose(profile,initial=false){
    const keep=profile?.channels||[];
    const snap=copy.snapshot();
    const removed=Object.keys(snap.variantTexts).filter(id=>!keep.includes(id));
    if(removed.length&&!confirm('Eigene Texte für '+removed.map(name).join(', ')+' entfernen?'))return false;
    for(const id of removed)delete snap.variantTexts[id];
    copy=quickText({...snap,channels:keep});
    active=profile?.id||'';
    if(profile){
      const [h,m]=profile.time.split(':').map(Number);
      slot.minute=h*60+m;
      if(initial){
        const today=zonedNow(zone());
        slot.day=dateKey(today.getHours()*60+today.getMinutes()>=slot.minute?addDays(today,1):today);
      }
    }
    if(stage?.isConnected){controls();time(slot.minute)}
    if(!initial)changed();
    refreshDesk();
    return true;
  }
  function clear(){
    copy=quickText();active='';resetTime=false;
    if(sets.preferred())choose(sets.preferred(),true);
    else if(stage?.isConnected)controls();
    changed(true);
  }
  function showAdvice(){
    if(!stage?.isConnected)return;
    advice=slotCheck({...slot,zone:zone(),channels:copy.channels,slots});
    const hint=find('.slot-advice');
    renderSlotHint(hint,advice,slot.day);
    if(!advice&&resetTime){
      hint.hidden=false;
      hint.innerHTML='Text wiederhergestellt · neuen Termin prüfen <button type="button" data-check-date>Passt</button>';
    }
  }
  function queueCheck(){
    clearTimeout(checkTimer);
    if(!dragging)checkTimer=setTimeout(showAdvice,110);
  }
  function comparePad(){
    const pair=backup.comparison;
    if(!pair)return;
    const dialog=document.createElement('dialog');
    dialog.className='set-dialog desk-compare';
    dialog.setAttribute('aria-labelledby','compare-heading');
    const card=(data,title,choice)=>{
      const channels=data?.channels.map(name).join(' · ');
      const parts=data?[
        ['Basistext',data.text],
        ...Object.entries(data.variantTexts).map(([id,text])=>[name(id),text])
      ]:[];
      return `<section><h3>${title}</h3>
        ${data?`<small>${esc(channels)}<br>${esc(data.day.split('-').reverse().join('.'))} · ${clockValue(data.minute)} · ${esc(data.zone)}</small>`:'<small>Kein Text gespeichert</small>'}
        <div tabindex="0">${parts.map(([label,value])=>`<strong>${esc(label)}</strong><p>${esc(value)||'–'}</p>`).join('')}</div>
        <button type="button" class="button subtle" data-version="${choice}">${data?'Diese Fassung behalten':'Text verwerfen'}</button>
      </section>`;
    };
    dialog.innerHTML=`<header class="info-head"><h2 id="compare-heading">Fassungen vergleichen</h2>
      <button class="icon-button" autofocus aria-label="Schließen" type="button">${icon('x')}</button></header>
      <div class="set-view">${card(pair.local,'Dieser Tab','local')}${card(pair.remote,'Im Konto','remote')}</div>`;
    document.body.append(dialog);
    dialog.onclose=()=>dialog.remove();
    dialog.onclick=e=>{
      const button=e.target.closest('button');
      if(!button)return;
      const choice=button.dataset.version;
      if(choice){
        if(!confirm(choice==='remote'?'Die lokale Fassung durch den Kontostand ersetzen?':'Die gespeicherte Fassung im Konto durch diese ersetzen?'))return;
        void backup.resolve(choice);
      }
      dialog.close();
    };
    dialog.showModal();
  }
  function signature(){
    const signature=sets.get(active)?.signature;
    if(!signature)return;
    const input=find('textarea');
    const value=withSignature(copy.value,signature);
    if(copy.value===value){input.focus();return}
    if(value.length>input.maxLength){
      const error=find('[data-drop-error]');
      error.textContent='Kein Platz für die Signatur.';error.hidden=false;
      return;
    }
    copy.input(value);controls();changed();
    input.focus();input.setSelectionRange(value.length,value.length);
  }
  function time(minute){
    slot.minute=(minute+1440)%1440;
    const value=clockValue(slot.minute);
    find('[data-hour]').value=value.slice(0,2);
    find('[data-minute]').value=value.slice(3);
    const ring=find('.clock-ring');
    ring.style.setProperty('--hour',slot.minute/4+'deg');
    ring.setAttribute('aria-valuenow',slot.minute);
    ring.setAttribute('aria-valuetext',value+' Uhr');
    stage.dataset.light=slot.minute<360||slot.minute>=1200?'moon':slot.minute<540||slot.minute>960?'sunset':'day';
    landscape.paint(slot.minute);
    markDay();
  }
  function markDay(){
    for(const button of stage.querySelectorAll('[data-pick-day]')){
      const active=button.dataset.pickDay===slot.day;
      button.setAttribute('aria-pressed',String(active));
      button.title=active?'Ausgewählter Tag · '+clockValue(slot.minute)+' Uhr':'Tag wählen';
      if(active){
        const date=find('[data-slot-label]');
        date.textContent=button.dataset.shortDate;
        date.setAttribute('aria-label',button.dataset.shortDate+' im Kalender öffnen');
      }
    }
    const label=find('[data-slot-label]').textContent+' · '+clockValue(slot.minute)+' Uhr';
    for(const b of root.querySelectorAll('[data-fit-draft]')){
      b.title='Für '+label+' vorbereiten';
      b.setAttribute('aria-label',b.title);
    }
    queueCheck();
    find('[data-launch=plan]').title=label+' · Im Editor prüfen';
  }
  function counter(){
    const {counts,worst,limit,length}=padLimits(copy.snapshot(),copy.target);
    const info=find('[data-length]');
    info.textContent=length||copy.target!=='base'?length+' / '+limit.toLocaleString('de-DE'):'';
    info.classList.toggle('over',length>limit);
    const fit=find('.pad-fit');
    fit.hidden=!worst;
    if(worst){
      find('[data-fix-channel] span').textContent=worst.name+' · '+worst.over+' Zeichen zu lang';
      find('[data-fit-ai]').setAttribute('aria-label','Text für '+worst.name+' mit KI kürzen');
    }
    find('[data-inherit]').hidden=!copy.own(copy.target);
    for(const tab of stage.querySelectorAll('[data-pad-target]')){
      const id=tab.dataset.padTarget;
      tab.classList.toggle('custom',copy.own(id));
      tab.classList.toggle('too-long',counts.has(id));
      if(counts.has(id))tab.setAttribute('aria-label',name(id)+' · '+counts.get(id).over+' Zeichen zu lang');
      else tab.removeAttribute('aria-label');
    }
    find('[data-launch=draft]').disabled=!copy.dirty;
  }
  function controls(){
    const selected=copy.channels;
    const visible=[...new Set([...selected,...shortcuts])].slice(0,Math.max(selected.length,4));
    for(const button of stage.querySelectorAll('[data-pick-network],[data-pad-choice]')){
      const {pickNetwork,padChoice}=button.dataset;
      button.setAttribute('aria-pressed',String(selected.includes(pickNetwork||padChoice)));
      if(!pickNetwork)continue;
      const hide=!visible.includes(pickNetwork);
      if(hide&&button===document.activeElement)find('.pad-chooser summary').focus({preventScroll:true});
      button.hidden=hide;
    }
    const tabs=find('.pad-tabs');
    tabs.hidden=!copy.channels.length;
    tabs.innerHTML=['base',...copy.channels].map(id=>`<button type="button" data-pad-target="${id}" aria-pressed="${copy.target===id}">${name(id)||'Basistext'}</button>`).join('');
    const active=tabs.querySelector('[aria-pressed=true]');
    if(active)tabs.scrollLeft=active.offsetLeft-tabs.clientWidth/2+active.offsetWidth/2;
    const input=find('textarea');
    input.value=copy.value;
    input.placeholder=copy.target==='base'?'Was möchtest du teilen?':'Text für '+name(copy.target);
    input.setAttribute('aria-label',copy.target==='base'?'Beitragstext':input.placeholder);
    counter();refreshDesk();queueCheck();
  }
  function send(action,files){
    if(!stage?.isConnected)return;
    const token=Symbol();
    if(proceed({action,files,token,...copy.snapshot(),day:slot.day,clock:clockValue(slot.minute),zone:zone()}))handedOff=token;
  }
  function mount(){
    const next=root.querySelector('.launch');
    if(next===stage)return;
    landscape?.destroy();
    dragging=false;
    stage=next;
    if(!stage)return;
    if(!slot||!hasDay(slot.day)){
      if(slot&&copy.dirty)resetTime=true;
      slot=defaultSlot(zone(),new Date());
    }
    const dial=find('.clock-face'),ring=find('.clock-ring');
    landscape=attachLandscape(find('canvas'),dial);
    const currentPosts=posts();
    slots=busySlots(currentPosts,zone());
    shortcuts=recentNetworks(currentPosts);
    find('.desk-bar').hidden=!enabled;
    if(!started&&enabled){
      started=true;
      Promise.all([sets.load(),backup.load()]).then(()=>{
        if(!edited&&!restored&&sets.preferred())choose(sets.preferred(),true);
      });
    }
    controls();time(slot.minute);
    const track=event=>{
      const r=ring.getBoundingClientRect();
      const minute=dialMinute(event.clientX-r.left-r.width/2,event.clientY-r.top-r.height/2);
      if(minute===slot.minute)return;
      time(minute);
      changed();
    };
    ring.onpointerdown=event=>{
      if(!event.isPrimary||event.button!==0)return;
      clearTimeout(checkTimer);
      ring.setPointerCapture(event.pointerId);
      dragging=true;
      track(event);
    };
    ring.onlostpointercapture=()=>{dragging=false;queueCheck()};
    ring.onpointermove=event=>{if(ring.hasPointerCapture(event.pointerId))track(event)};
    ring.onkeydown=event=>{
      const delta={ArrowLeft:-15,ArrowRight:15,ArrowDown:-15,ArrowUp:15,PageDown:-60,PageUp:60,Home:-slot.minute,End:1425-slot.minute};
      if(!Object.hasOwn(delta,event.key))return;
      event.preventDefault();time(slot.minute+delta[event.key]);changed();
    };
    for(const [field,limit,unit] of [[find('[data-hour]'),23,60],[find('[data-minute]'),59,1]]){
      const update=()=>{
        if(!/^\d{1,2}$/.test(field.value)||Number(field.value)>limit){time(slot.minute);return}
        time(unit===60?Number(field.value)*60+slot.minute%60:slot.minute-slot.minute%60+Number(field.value));changed();
      };
      field.onfocus=()=>field.select();
      field.onclick=()=>field.select();
      field.onblur=update;
      field.oninput=()=>{
        field.value=field.value.replace(/\D/g,'');
        if(field.value.length!==2)return;
        if(Number(field.value)>limit){field.select();return}
        update();
        if(unit===60)find('[data-minute]').focus();
      };
      field.onkeydown=event=>{
        if(event.key==='Enter'){event.preventDefault();field.blur()}
        if(event.key==='ArrowUp'||event.key==='ArrowDown'){
          event.preventDefault();time(slot.minute+(event.key==='ArrowUp'?unit:-unit));changed();field.select();
        }
      };
    }
    find('textarea').oninput=event=>{copy.input(event.target.value);counter();find('[data-drop-error]').hidden=true;changed()};
    find('textarea').onkeydown=event=>{
      if((event.ctrlKey||event.metaKey)&&event.key==='Enter'&&!event.isComposing){event.preventDefault();event.stopPropagation();send('plan')}
    };
    const dropMark=event=>{
      if(!isFileDrag(event.dataTransfer))return;
      event.preventDefault();
      event.dataTransfer.dropEffect='copy';
      stage.classList.add('receiving');
    };
    stage.ondragover=stage.ondragenter=dropMark;
    stage.ondragleave=event=>{
      if(!stage.contains(event.relatedTarget))stage.classList.remove('receiving');
    };
    stage.ondrop=event=>{
      stage.classList.remove('receiving');
      if(!isFileDrag(event.dataTransfer))return;
      event.preventDefault();
      let files;
      try{files=snapshotLaunchFiles(event.dataTransfer)}
      catch{
        const message=find('[data-drop-error]');
        message.hidden=false;
        message.textContent='Wähle bis zu zehn Bilder oder ein einzelnes MP4- oder WebM-Video.';
        return;
      }
      find('[data-drop-error]').hidden=true;
      send('files',files);
    };
    stage.onclick=event=>{
      const b=event.target.closest('button');
      if(!b)return;
      const {pickDay,padTarget,launch}=b.dataset;
      const pickNetwork=b.dataset.pickNetwork||b.dataset.padChoice;
      if(b.hasAttribute('data-sets'))void sets.open();
      else if(b.hasAttribute('data-sign'))signature();
      else if(b.hasAttribute('data-blank')){
        if(confirm('Text und Kanalvarianten verwerfen?'))clear();
      }else if(b.hasAttribute('data-retry-pad'))void backup.load();
      else if(b.hasAttribute('data-compare-pad'))comparePad();
      else if(b.hasAttribute('data-check-date')){
        resetTime=false;showAdvice();changed();
      }else if(b.hasAttribute('data-slot-next')){
        showAdvice();
        if(advice?.next){slot=advice.next;time(slot.minute);changed();showAdvice()}
      }else if(b.hasAttribute('data-slot-label')){
        find('[data-pick-day][aria-pressed=true]').parentElement.querySelector('[data-open-day]').click();
      }else if(pickDay){slot.day=pickDay;markDay();changed()}
      else if(pickNetwork){
        if(copy.own(pickNetwork)&&!confirm('Eigenen Text für '+name(pickNetwork)+' entfernen?'))return;
        copy.toggle(pickNetwork);active='';controls();changed();
      }else if(padTarget){copy.select(padTarget);controls();find('textarea').focus({preventScroll:true})}
      else if(b.hasAttribute('data-inherit')){
        if(confirm('Eigenen Text durch den Basistext ersetzen?')){copy.inherit();controls();changed()}
      }else if(b.hasAttribute('data-fix-channel')||b.hasAttribute('data-fit-ai')){
        const issue=padLimits(copy.snapshot(),copy.target).worst;
        if(!issue)return;
        copy.select(issue.id);
        controls();
        const field=find('textarea');
        field.focus({preventScroll:true});
        if(b.hasAttribute('data-fit-ai'))send('ai');
        else field.setSelectionRange(Array.from(copy.value).slice(0,issue.limit).join('').length,copy.value.length);
      }else if(launch)send(launch);
    };
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)void backup.flush();else queueCheck();
  });
  root.addEventListener('click',e=>{
    if(e.target.closest('[data-setup-set]')&&enabled)void sets.open();

  });
  new MutationObserver(mount).observe(root,{childList:true});
  mount();
  window.addEventListener('beforeunload',event=>{
    if(enabled?backup.unsafe:copy.dirty){event.preventDefault();event.returnValue=true}
  });
  return {
    aiContext(){
      const source=copy,context=padAIContext(source);
      return {...context,stillCurrent:()=>copy===source && stage?.isConnected && context.stillCurrent()};
    },
    edit(){send('ai-image');return copy.target},
    get slot(){return slot&&{...slot,clock:clockValue(slot.minute)}},
    saved(token){
      if(!token||token!==handedOff)return;
      handedOff=null;clear();
    }
  };
}
