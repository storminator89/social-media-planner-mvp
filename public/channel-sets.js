import {CHANNELS} from './model.js';
import {actionIcon as icon,channelIconName} from './takt-icons.js';
import {deskRequest} from './desk-store.js';

const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const network=id=>icon(channelIconName(id));
const target=id=>CHANNELS.find(c=>c.id===id)?.name;
export function channelSets({current,apply,refresh}){
  let items=[],favorite='',version,loading,saving=false,formDirty=false;
  const dialog=document.createElement('dialog');
  dialog.className='set-dialog';
  dialog.setAttribute('aria-labelledby','set-title');
  dialog.innerHTML='<header class="info-head"><h2 id="set-title">Kanalsets</h2><button type="button" class="icon-button" data-dismiss aria-label="Schließen">'+icon('x')+'</button></header><div class="set-view"></div>';
  document.body.append(dialog);
  const view=dialog.lastElementChild;
  const get=id=>items.find(item=>item.id===id);
  function load(){
    if(!loading)loading=deskRequest('sets').then(result=>{
      items=result.data.items;
      favorite=result.data.favorite;
      version=result.version;
      refresh();
    }).catch(()=>{version=null}).finally(()=>{loading=null});
    return loading;
  }
  function title(text){
    dialog.querySelector('h2').textContent=text;
    formDirty=false;
  }
  function list(){
    title('Kanalsets');
    view.innerHTML=`<div class="set-list">${items.map(item=>`
      <div class="set-row">
        <button type="button" data-choose="${esc(item.id)}">
          <span><strong>${esc(item.name)}</strong>${item.id===favorite?'<small>Standard</small>':''}</span>
          <span class="set-icons">${item.channels.map(id=>`<span title="${esc(target(id))}" aria-label="${esc(target(id))}">${network(id)}</span>`).join('')}</span>
          <time>${icon('clock')}${item.time}</time>
        </button>
        <button type="button" data-edit="${esc(item.id)}" aria-label="${esc(item.name)} bearbeiten">${icon('edit')}</button>
      </div>`).join('')}</div>
      <div class="set-foot">
        <button type="button" class="button subtle" data-free>Ohne Set</button>
        ${items.length<12?'<button type="button" class="button primary" data-new>'+icon('plus')+'Neues Set</button>':''}
      </div>`;
    view.querySelector('button').focus();
  }
  function editor(id){
    const previous=get(id),item=previous||{id:crypto.randomUUID(),name:'',signature:'',...current()};
    title(previous?'Kanalset bearbeiten':'Neues Kanalset');
    view.innerHTML=`<form>
      <div class="set-fields">
        <label>Name<input name="label" required maxlength="40" autocomplete="off" placeholder="z. B. Produktnews"></label>
        <label>Uhrzeit<input type="time" name="clock" required></label>
      </div>
      <fieldset><legend>Kanäle</legend>
        <div class="set-platforms">${CHANNELS.map(c=>`<label><input type="checkbox" name="channel" value="${c.id}" ${item.channels.includes(c.id)?'checked':''}>${network(c.id)}${esc(c.name)}${icon('check')}</label>`).join('')}</div>
      </fieldset>
      <label>Signatur <span>Optional · auf Klick einfügen</span>
      <textarea name="signature" rows="3" maxlength="1200" placeholder="Link, Hashtags oder Grußformel"></textarea></label>
      <label class="set-default"><input type="checkbox" name="favorite" ${item.id===favorite||items.length===0?'checked':''}>Für neue Beiträge auf der Startseite vorauswählen</label>
      <p class="set-error" role="alert" hidden></p>
      <div class="set-foot">
        ${previous?'<button type="button" class="icon-button danger" data-remove aria-label="Kanalset löschen">'+icon('trash')+'</button>':''}
        <button type="button" class="button quiet" data-back>Abbrechen</button>
        <button type="submit" class="button primary">${icon('check')}Speichern &amp; nutzen</button>
      </div>
    </form>`;
    const form=view.querySelector('form');
    const field=key=>form.elements.namedItem(key);
    field('label').value=item.name;
    field('clock').value=item.time;
    field('signature').value=item.signature;
    field('label').focus();
    const problem=message=>{
      const error=form.querySelector('[role=alert]');
      error.textContent=message;
      error.hidden=false;
      error.scrollIntoView({block:'nearest'});
    };
    async function commit(data,chosen){
      if(saving)return;
      saving=true;
      for(const field of form.elements)field.disabled=true;
      try{
        const result=await deskRequest('sets',{version,data});
        version=result.version;
        items=data.items;
        favorite=data.favorite;
        formDirty=false;
        if(chosen){
          if(apply(chosen))dialog.close();
          else list();
        }else if(items.length)list();
        else dialog.close();
        refresh();
      }catch(error){
        if(error.conflict)version=null;
        problem(error.conflict?'In einem anderen Tab geändert. Schließe das Fenster und öffne die Kanalsets erneut.':'Speichern nicht bestätigt. Bitte erneut versuchen.');
      }finally{
        for(const field of form.elements)field.disabled=false;
        saving=false;
      }
    }
    form.oninput=()=>{formDirty=true};
    if(previous)form.querySelector('[data-remove]').onclick=()=>{
      if(confirm('Kanalset „'+item.name+'“ löschen? Bestehende Beiträge bleiben erhalten.')){
        void commit({items:items.filter(i=>i.id!==id),favorite:favorite===id?'':favorite});
      }
    };
    form.onsubmit=event=>{
      event.preventDefault();
      if(!version)return;
      const name=field('label').value.trim(),channels=new FormData(form).getAll('channel');
      if(!name)return problem('Gib dem Set einen Namen.');
      if(items.some(i=>i.id!==id&&i.name.toLowerCase()===name.toLowerCase()))return problem('Den Namen gibt es schon.');
      if(!channels.length)return problem('Wähle mindestens einen Kanal.');
      const updated={id:item.id,name,channels,signature:field('signature').value.trim(),time:field('clock').value};
      const next=previous?items.map(i=>i.id===id?updated:i):[...items,updated];
      void commit({items:next,favorite:field('favorite').checked?item.id:favorite===item.id?'':favorite},updated);
    };
  }
  async function open(){
    if(dialog.open||saving)return;
    dialog.showModal();
    if(!version){
      view.innerHTML='<p role="status">Kanalsets werden geladen …</p>';
      await load();
      if(!dialog.open)return;
    }
    if(!version){
      view.innerHTML='<p role="alert">Kanalsets sind gerade nicht verfügbar.</p><button class="button" data-dismiss>Schließen</button>';
    }else if(items.length)list();
    else editor();
  }
  function mayClose(){return !saving&&(!formDirty||confirm('Änderungen am Kanalset verwerfen?'))}
  dialog.addEventListener('cancel',e=>{if(!mayClose())e.preventDefault()});
  dialog.addEventListener('click',e=>{
    const button=e.target.closest('button');
    if(!button||saving)return;
    const data=button.dataset;
    if('dismiss' in data&&mayClose())dialog.close();
    if('back' in data&&mayClose())items.length?list():dialog.close();
    if('new' in data)editor();
    if(data.edit)editor(data.edit);
    if('free' in data&&apply(null))dialog.close();
    if(data.choose&&apply(get(data.choose)))dialog.close();
  });
  window.addEventListener('beforeunload',event=>{
    if(dialog.open&&(formDirty||saving)){
      event.preventDefault();
      event.returnValue=true;
    }
  });
  return {load,open,get,preferred:()=>get(favorite),get count(){return items.length}};
}

// In the full editor a set is additive. In particular, changing the audience
// must never silently discard other target texts, change a date or sign a post.
export function editorSets({locked}){
  const dialog=document.querySelector('#composer'),channels=dialog.querySelector('#composer-channels');
  const bar=dialog.querySelector('.editor-sets');
  const select=bar.querySelector('select'),clock=bar.querySelector('[data-set-clock]'),sign=bar.querySelector('[data-set-sign]');
  const time=dialog.querySelector('#post-time'),text=dialog.querySelector('#post-text');
  const fields=()=>Array.from(channels.querySelectorAll('input'));
  const notice=message=>{dialog.querySelector('#variant-announcement').textContent=message};
  let generation=0,items=[],selected;
  function refresh(){
    bar.hidden=!dialog.open||!items.length||locked()||!!channels.querySelector('input:disabled');
    if(bar.hidden)return;
    const inputs=fields();
    const matches=item=>item.channels.every(id=>inputs.some(input=>input.value===id&&input.checked));
    if(!selected||!matches(selected)){
      const count=inputs.filter(input=>input.checked).length;
      const exact=items.filter(item=>item.channels.length===count&&matches(item));
      selected=exact.length===1?exact[0]:null;
    }
    select.value=selected?.id||'';
    clock.hidden=!selected||time.value===selected.time||time.disabled||time.readOnly;
    if(selected)clock.querySelector('.preset-at').textContent=selected.time;
    sign.hidden=!selected?.signature||text.readOnly||text.disabled;
  }
  async function opened(){
    const id=++generation;
    bar.hidden=true;selected=null;items=[];
    if(!dialog.open)return;
    try{
      const result=await deskRequest('sets');
      if(!dialog.open||generation!==id)return;
      items=result.data.items;
      select.replaceChildren(new Option('Set hinzufügen',''),...items.map(item=>new Option(item.name,item.id)));
      select.options[0].disabled=true;
      refresh();
    }catch{/* The regular editor also works without presets. */}
  }
  select.onchange=()=>{
    const choice=items.find(item=>item.id===select.value);
    const inputs=fields();
    if(!choice||locked()||inputs.some(input=>input.disabled))return refresh();
    const add=inputs.filter(input=>!input.checked&&choice.channels.includes(input.value));
    selected=choice;
    for(const input of add)input.checked=true;
    if(add.length){
      add[0].dispatchEvent(new Event('change',{bubbles:true}));
      notice('Hinzugefügt: '+add.map(input=>target(input.value)).join(', '));
    }
    refresh();
  };
  clock.onclick=()=>{
    if(!selected||locked()||time.readOnly||time.disabled)return;
    time.value=selected.time;
    time.dispatchEvent(new Event('input',{bubbles:true}));
    time.dispatchEvent(new Event('change',{bubbles:true}));
    refresh();time.focus();
  };
  sign.onclick=()=>{
    if(!selected?.signature||locked()||text.readOnly||text.disabled)return;
    const value=withSignature(text.value,selected.signature);
    if(value.length>text.maxLength){notice('Kein Platz für die Signatur.');text.focus();return}
    if(value!==text.value){
      text.value=value;
      text.dispatchEvent(new Event('input',{bubbles:true}));
    }
    text.focus();text.setSelectionRange(value.length,value.length);
  };
  new MutationObserver(opened).observe(dialog,{attributes:true,attributeFilter:['open']});
  new MutationObserver(refresh).observe(channels,{childList:true});
  new MutationObserver(refresh).observe(dialog.querySelector('#schedule-binding-status'),{childList:true});
  dialog.addEventListener('change',refresh);
}
export function withSignature(text,signature){
  const before=text.trimEnd();
  if(!signature||before===signature||before.endsWith('\n'+signature))return text;
  return before?before+'\n\n'+signature:signature;
}
