import {CHANNELS,addDays,dateKey,zonedNow} from './model.js';
import {actionIcon as icon,channelIconName} from './takt-icons.js';
import {isFileDrag,snapshotLaunchFiles} from './composer-file-drop.js';
import {attachLandscape} from './horizon.js';
import {effectiveText} from './variants.js';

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
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const order=['instagram','facebook','linkedin','tiktok','youtube','x','bluesky','threads','mastodon','pinterest','reddit'];
export function launchpad(week,zone){
  return `<section class="launch" aria-label="Beitrag vorbereiten">
    <div class="landscape" aria-hidden="true"><canvas></canvas></div>
    <div class="launch-inner">
      <div class="write-pad">
        <div class="pad-platforms" role="group" aria-label="Kanäle wählen">
          ${order.map(id=>`<button type="button" data-pick-network="${id}" aria-label="${name(id)}" aria-pressed="false" title="${name(id)}">${icon(channelIconName(id))}</button>`).join('')}
        </div>
        <div class="pad-edit">
          <div class="pad-tabs" role="group" aria-label="Kanaltexte" hidden></div>
          <textarea rows="2" maxlength="20000" aria-label="Beitragstext" placeholder="Was möchtest du teilen?"></textarea>
          <div class="pad-info"><button type="button" data-inherit hidden>${icon('undo')}Basistext</button><span data-length></span></div>
        </div>
        <div data-drop-error role="alert" hidden></div>
        <div class="pad-actions">
          <button type="button" data-launch="image" aria-label="Bild hinzufügen" title="Bild hinzufügen">${icon('image')}</button>
          <button type="button" data-launch="video" aria-label="Video hinzufügen" title="Video hinzufügen">${icon('video')}</button>
          <button type="button" data-launch="ai" aria-label="KI-Texthilfe" title="KI-Texthilfe">${icon('sparkles')}</button>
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
            <span class="clock-zone">${esc(zone)}</span>
          </div>
        </div>
      </div>
      ${week}
    </div>
  </section>`;
}

export function quickText(){
  const data={text:'',channels:[],variantTexts:{}};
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

export function installLaunchpad(root,zone,proceed){
  let copy=quickText(),slot,stage,landscape,handedOff;
  const find=s=>stage.querySelector(s);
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
    find('[data-launch=plan]').title=label+' · Im Editor prüfen';
  }
  function counter(){
    const defs=CHANNELS.filter(c=>copy.target===c.id||copy.target==='base'&&copy.channels.includes(c.id)&&!copy.own(c.id));
    const max=Math.min(20000,...defs.map(c=>c.limit)),length=Array.from(copy.value).length;
    const info=find('[data-length]');
    info.textContent=length||copy.target!=='base'?length+' / '+max.toLocaleString('de-DE'):'';
    info.classList.toggle('over',length>max);
    find('[data-inherit]').hidden=!copy.own(copy.target);
    for(const b of stage.querySelectorAll('[data-pad-target]'))b.classList.toggle('custom',copy.own(b.dataset.padTarget));
    find('[data-launch=draft]').disabled=!copy.dirty;
  }
  function controls(){
    for(const button of stage.querySelectorAll('[data-pick-network]')){
      button.setAttribute('aria-pressed',String(copy.channels.includes(button.dataset.pickNetwork)));
    }
    const tabs=find('.pad-tabs');
    tabs.hidden=!copy.channels.length;
    tabs.innerHTML=['base',...copy.channels].map(id=>`<button type="button" data-pad-target="${id}" aria-pressed="${copy.target===id}">${name(id)||'Basistext'}</button>`).join('');
    const active=tabs.querySelector('[aria-pressed=true]');
    if(active)tabs.scrollLeft=active.offsetLeft-tabs.offsetLeft-tabs.clientWidth/2+active.offsetWidth/2;
    const input=find('textarea');
    input.value=copy.value;
    input.placeholder=copy.target==='base'?'Was möchtest du teilen?':'Text für '+name(copy.target);
    input.setAttribute('aria-label',copy.target==='base'?'Beitragstext':input.placeholder);
    counter();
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
    stage=next;
    if(!stage)return;
    if(!slot||!Array.from(stage.querySelectorAll('[data-pick-day]')).some(b=>b.dataset.pickDay===slot.day))slot=defaultSlot(zone(),new Date());
    const dial=find('.clock-face'),ring=find('.clock-ring');
    landscape=attachLandscape(find('canvas'),dial);
    controls();time(slot.minute);
    const track=event=>{
      const r=ring.getBoundingClientRect();
      time(dialMinute(event.clientX-r.left-r.width/2,event.clientY-r.top-r.height/2));
    };
    ring.onpointerdown=event=>{
      if(!event.isPrimary||event.button!==0)return;
      ring.setPointerCapture(event.pointerId);
      track(event);
    };
    ring.onpointermove=event=>{if(ring.hasPointerCapture(event.pointerId))track(event)};
    ring.onkeydown=event=>{
      const delta={ArrowLeft:-15,ArrowRight:15,ArrowDown:-15,ArrowUp:15,PageDown:-60,PageUp:60,Home:-slot.minute,End:1425-slot.minute};
      if(!Object.hasOwn(delta,event.key))return;
      event.preventDefault();time(slot.minute+delta[event.key]);
    };
    for(const [field,limit,unit] of [[find('[data-hour]'),23,60],[find('[data-minute]'),59,1]]){
      const update=()=>{
        if(!/^\d{1,2}$/.test(field.value)||Number(field.value)>limit){time(slot.minute);return}
        time(unit===60?Number(field.value)*60+slot.minute%60:slot.minute-slot.minute%60+Number(field.value));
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
          event.preventDefault();time(slot.minute+(event.key==='ArrowUp'?unit:-unit));field.select();
        }
      };
    }
    find('textarea').oninput=event=>{copy.input(event.target.value);counter()};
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
      const {pickDay,pickNetwork,padTarget,launch}=b.dataset;
      if(b.hasAttribute('data-slot-label')){
        find('[data-pick-day][aria-pressed=true]').parentElement.querySelector('[data-open-day]').click();
      }else if(pickDay){slot.day=pickDay;markDay()}
      else if(pickNetwork){
        if(copy.own(pickNetwork)&&!confirm('Eigenen Text für '+name(pickNetwork)+' entfernen?'))return;
        copy.toggle(pickNetwork);controls();
      }else if(padTarget){copy.select(padTarget);controls();find('textarea').focus({preventScroll:true})}
      else if(b.hasAttribute('data-inherit')){
        if(confirm('Eigenen Text durch den Basistext ersetzen?')){copy.inherit();controls()}
      }else if(launch)send(launch);
    };
  }
  new MutationObserver(mount).observe(root,{childList:true});
  mount();
  window.addEventListener('beforeunload',event=>{
    if(copy.dirty){event.preventDefault();event.returnValue=true}
  });
  return {
    get slot(){return slot&&{...slot,clock:clockValue(slot.minute)}},
    saved(token){
      if(!token||token!==handedOff)return;
      copy=quickText();handedOff=null;
      if(stage?.isConnected)controls();
    }
  };
}
