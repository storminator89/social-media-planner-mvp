import {brandPicker,withoutBrand,evidenceLabel} from './ai-brands.js';
import {openKnowledge} from './ai-knowledge.js';
import {saveImage,describeImage,startPost} from './ai-gallery.js';
import {showModels, modelHeader} from './ai-model.js';
import {actionIcon as icon} from './takt-icons.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const modes={text:['Text','edit'],image:['Bild','image'],voice:['Stimme','mic'],transcribe:['Transkript','file']};
const prompts={
  home:['Beitrag','Ideen','Hook'],drafts:['Überarbeiten','Kürzen','Hook'],calendar:['Wochenplan','Ideen','Serie'],
  list:['Wochenplan','Serie','Ideen'],queue:['Serie','Kürzen','Hook'],ideas:['Ideen','Beitrag','Serie'],media:['Bildidee','Alt-Text','Beitrag'],
  backlog:['Ideen','Serie','Wochenplan'],archive:['Überarbeiten','Serie','Hook'],insights:['Analyse','Ideen','Wochenplan'],
  comments:['Antwort','Kürzen','Überarbeiten'],performance:['Analyse','Ideen','Wochenplan'],studio:['Sprechtext','Hook','Bildidee'],
  connections:['Profiltext','Beitrag','Kürzen'],automation:['Serie','Wochenplan','Ideen'],'post-groups':['Analyse','Serie','Hook']
};
const tasks={
  Beitrag:'Schreibe einen klaren Social-Media-Beitrag.',Ideen:'Entwickle fünf unterschiedliche Ideen mit je einem konkreten Einstieg.',
  Hook:'Schlage drei kurze, konkrete Einstiege ohne Clickbait vor.',Überarbeiten:'Formuliere klarer und persönlicher. Erhalte Fakten und Links.',
  Kürzen:'Kürze auf die Hälfte, ohne Fakten oder Links zu verlieren.',Wochenplan:'Erstelle einen konkreten Plan für fünf Tage mit Thema, Format und Einstieg je Tag.',
  Serie:'Entwirf eine Reihe aus drei aufeinander aufbauenden Beiträgen.',Bildidee:'Beschreibe ein präzises Motiv für einen Social Post.',
  'Alt-Text':'Formuliere aus meiner Bildbeschreibung einen knappen, sachlichen Alternativtext.',
  Analyse:'Analysiere nur die angegebenen Daten. Nenne konkrete nächste Experimente.',
  Antwort:'Entwirf eine freundliche, sachliche Antwort auf diesen Kommentar.',
  Sprechtext:'Schreibe einen gut sprechbaren 20-Sekunden-Text ohne Regieanweisungen.',Profiltext:'Entwirf eine kurze Profilbeschreibung.'
};
const glyph=id=>id==='mic'?'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3m-3 0h6"/></svg>':icon(id);
const button=(id,label,symbol='',style='')=>`<button type="button" class="${style}" data-cmd="${id}">${symbol?glyph(symbol):''}${label}</button>`;
const options=values=>values.map(([id,text])=>`<option value="${esc(id)}">${esc(text)}</option>`).join('');
const select=(key,label,values)=>`<label>${label}<select name="${key}">${options(values)}</select></label>`;
const panel=document.createElement('dialog');
panel.className='ai-desk';
panel.setAttribute('aria-labelledby','ai-heading');
const find=s=>panel.querySelector(s);
const field=name=>find('[name="'+name+'"]');
const cmd=id=>find('[data-cmd="'+id+'"]');
const view=()=>document.body.dataset.plannerView||location.pathname.split('/').pop().split('.')[0];
let ctx,account,mode,lastMode,task,controller,objectURL,asset,resultMode,writing=false,epoch=0;
function message(text,error=false){
  const node=find('.aid-note');
  node.textContent=text;node.hidden=!text;node.classList.toggle('bad',error);
}
async function request(path,data,signal,selector,scope){
  if(!scope&&selector&&panel.contains(selector)){
    const use=path!=='describe'&&find('[data-use-notes]')?.checked;
    scope=use?ctx.brands.headers():withoutBrand();
  }
  const file=data instanceof Blob;
  const res=await fetch('/api/ai/'+path,{method:data?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{'X-Planner-Request':'1',...modelHeader(selector),
      ...scope,...(data?{'Content-Type':file?data.type:'application/json'}:{})},
    signal,body:data?file?data:JSON.stringify(data):undefined});
  if(!res.ok){
    const reason=await res.json().catch(()=>null);
    throw Error(reason?.error?.message||'Verbindung fehlgeschlagen. Bitte erneut öffnen.');
  }
  if(path==='image'||path==='speech')return res.blob();
  return res.json();
}
function resetMedia(){
  find('audio')?.pause();
  if(objectURL)URL.revokeObjectURL(objectURL);
  objectURL=null;asset=null;resultMode=null;
  if(ctx)ctx.media=null;
  if(field('caption'))field('caption').parentElement.hidden=true;
}
function close(){
  if(writing)return;
  epoch++;controller?.abort();controller=null;
  resetMedia();panel.close();panel.replaceChildren();ctx=null;account=null;
}
async function work(label,run,lock=false){
  if(controller)return;
  const token=++epoch;
  const operation=new AbortController();
  controller=operation;writing=lock;
  const timeout=setTimeout(()=>operation.abort(),125000);
  find('.aid-inner').inert=true;
  panel.setAttribute('aria-busy','true');
  cmd('close').disabled=lock;
  cmd('stop').hidden=lock;
  message(label);
  try{
    await run(controller.signal,()=>token===epoch&&panel.open);
    if(token===epoch&&find('.aid-note').textContent===label)message('');
  }catch(e){
    if(token===epoch)message(e.name==='AbortError'?'Anfrage beendet.':e.message||'Anfrage fehlgeschlagen.',true);
  }finally{
    clearTimeout(timeout);
    if(token===epoch){
      controller=null;writing=false;
      find('.aid-inner').inert=false;cmd('close').disabled=false;cmd('stop').hidden=true;
      panel.setAttribute('aria-busy','false');
    }
  }
}

function settings(){
  const ready=account.connected;
  const modelOptions=ready?Object.entries(modes).map(([id,[label]])=>{
    const values=account.choices[id];
    return values.length?select(id,label,values.map(v=>[v,v])):'';
  }).join(''):'';
  find('.aid-config').innerHTML=`<div class="aid-link">
    <strong>${icon(ready?'check-circle':'lock')} OpenAI ${ready?'verbunden':''}</strong>
    <a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer">API-Keys ${icon('arrow-right')}</a></div>
    ${!account.available?'<p>Für die Schlüsseleingabe fehlt der sichere Serverspeicher.</p>':`
    <label>${ready?'Schlüssel ersetzen':'API-Schlüssel'}
      <input type="password" maxlength="1003" placeholder="sk-…" autocomplete="off" spellcheck="false" name="credential" autocapitalize="off">
    </label>
    <div class="aid-row"><small>Verschlüsselt pro Konto · Abrechnung über OpenAI</small>
      ${button('connect',ready?'Ersetzen':'Prüfen & verbinden','lock',ready?'':'solid')}</div>
    ${ready?`<div class="aid-models">${modelOptions}</div>
      ${button('refresh','Modelle aktualisieren','refresh')}
      ${account.brand?'<label>Früherer Markenstil <small>Nur zum Kopieren · inaktiv</small><textarea name="brand" readonly rows="3"></textarea></label>':''}
      <div class="aid-row">${button('disconnect','Schlüssel löschen','trash','danger')}${button('save','Speichern','check','solid')}</div>`:''}`}`;
  if(ready){
    for(const [kind,id] of Object.entries(account.selected))if(id)field(kind).value=id;
    if(field('brand'))field('brand').value=account.brand;
  }
}
function setMode(next){
  if(next==='image'&&mode==='text'&&field('answer')&&resultMode==='text'){
    const text=field('answer').value.trim();
    if(text&&field('motif').value===motif(ctx.source)){
      field('motif').value=motif(text);
      field('caption').value=text;
      field('caption').parentElement.hidden=false;
    }
  }
  if(field('credential'))field('credential').value='';
  if(next!=='voice')find('audio')?.pause();
  mode=next;panel.scrollTop=0;
  if(mode!=='settings')lastMode=mode;
  message('');
  panel.dataset.mode=mode;
  for(const tab of panel.querySelectorAll('[data-tab]'))tab.setAttribute('aria-pressed',String(tab.dataset.tab===mode));
  for(const section of panel.querySelectorAll('[data-panel]'))section.hidden=section.dataset.panel!==mode;
  find('.aid-config').hidden=mode!=='settings';
  find('.aid-context').hidden=mode==='settings';
  find('.aid-create').hidden=mode==='settings';
  if(mode==='settings'){settings();return}
  const model=account?.selected?.[mode];
  const ready=model||mode==='text'&&account.envText||mode==='image'&&account.envImage;
  const picker=find('.aid-model');
  showModels(picker,account,mode,ctx.picks[mode]);
  picker.onchange=()=>{ctx.picks[mode]=picker.value};
  cmd('generate').innerHTML=glyph(modes[mode][1])+({text:'Vorschlag erstellen',image:'Bild erstellen',voice:'Stimme erzeugen',transcribe:'Transkribieren'})[mode];
  cmd('generate').disabled=!ready;cmd('generate').hidden=!ready;
  cmd('setup').hidden=!!ready;
  if(!ready)message(account.connected?'Kein passendes Modell im OpenAI-Projekt.':'OpenAI einmalig verbinden.');
  find('.aid-result').hidden=resultMode!==mode;
  find('.aid-create').classList.toggle('has-result',resultMode===mode);
  if(mode==='image'&&!account.connected){
    field('size').value='1024x1536';field('quality').value='medium';
    field('size').disabled=field('quality').disabled=true;
  }else field('size').disabled=field('quality').disabled=false;
}
function configure(action){
  const data={action,version:account.version};
  if(action==='connect'){
    data.key=field('credential').value.trim();
    if(!data.key)return message('Bitte deinen OpenAI-Schlüssel eingeben.',true);
    field('credential').value='';
  }else if(action==='preferences'){
    data.brand=account.brand||'';
    data.selected=Object.fromEntries(Object.keys(modes).map(kind=>[kind,field(kind)?.value||null]));
  }else if(action==='remove'&&!confirm('Gespeicherten OpenAI-Schlüssel und Markenstil aus Takt löschen?'))return;
  const draftModels=Object.fromEntries(Object.keys(modes).map(kind=>[kind,field(kind)?.value]));
  void work(action==='refresh'?'Lade Modelle …':action==='connect'?'Schlüssel wird geprüft …':'Speichert …',async(signal,active)=>{
    const result=await request('openai',data,signal);
    if(!active())return;
    account=result;
    ctx.picks={};
    if(find('#alt-model'))showModels(find('#alt-model'),account,'text');
    document.dispatchEvent(new Event('takt-ai-changed'));
    if(action==='refresh'){
      settings();
      for(const [kind,id] of Object.entries(draftModels)){
        if(account.choices[kind].includes(id))field(kind).value=id;
      }
      message('Modelle aktualisiert.');
      return;
    }
    if(action==='remove'){
      resetMedia();find('.aid-result').replaceChildren();settings();
    }
    else setMode(lastMode);
    message(action==='remove'?'Schlüssel gelöscht.':action==='connect'?'OpenAI verbunden.':'Gespeichert.');
  },true);
}
function inputBlock(){
  const ideas=prompts[view()]||['Beitrag','Kürzen','Hook'];
  task=ctx.task||ideas[0];
  return `<div class="aid-config" hidden></div>
    <div class="aid-create" hidden>
      <div class="aid-in">
        <section data-panel="text">
          <div class="aid-tools">${[...new Set([task,...ideas,'Beitrag','Überarbeiten','Hook'])].slice(0,5).map(label=>button('task',label)).join('')}</div>
          <label>${ctx.channelLabel?'Text für '+esc(ctx.channelLabel):'Text oder Thema'}<textarea rows="6" name="source" maxlength="20000" placeholder="Worum geht es?"></textarea></label>
          <label>Auftrag<textarea name="prompt" rows="2" maxlength="2000"></textarea></label>
        </section>
        <section data-panel="image">
          <label hidden>Beitragstext<textarea name="caption" rows="4" maxlength="20000" placeholder="Optional"></textarea></label>
          <label>Bildidee<textarea name="motif" maxlength="2000" rows="6" placeholder="Motiv, Farben, Stimmung …"></textarea></label>
          <div class="aid-row">${select('size','Format',[['1024x1024','Quadrat · 1:1'],['1024x1536','Hoch · 2:3'],['1536x1024','Quer · 3:2']])}
          ${select('quality','Qualität',[['medium','Standard'],['low','Entwurf'],['high','Hoch']])}</div>
        </section>
        <section data-panel="voice">
          <label>Sprechtext<textarea name="script" rows="6" maxlength="2400" placeholder="Dein Text zum Einsprechen"></textarea></label>
          <div class="aid-row">${select('voiceName','Stimme',['marin','cedar','coral','alloy','ash','sage'].map(id=>[id,id[0].toUpperCase()+id.slice(1)]))}
          ${select('style','Vortrag',[['natural','Natürlich'],['calm','Ruhig'],['energetic','Dynamisch'],['professional','Professionell']])}</div>
          <small>KI-Stimme · Bei Veröffentlichung als solche kennzeichnen.</small>
        </section>
        <section data-panel="transcribe">
          <label>Audiodatei<input name="audioFile" type="file" accept=".mp3,.m4a,.webm,.ogg,.flac,.wav"></label>
          <small>MP3, M4A, WebM, OGG, FLAC oder WAV · bis 20 MiB</small>
        </section>
        <div class="aid-submit">
          <select class="aid-model ai-picker" aria-label="Modell" hidden></select>${button('setup','OpenAI einrichten','settings')}${button('generate','','','solid')}
        </div>
      </div>
      <section class="aid-result" hidden></section>
    </div>`;
}
function useTask(name){
  task=name;field('prompt').value=name==='Kürzen'&&ctx.shorten?ctx.shorten:tasks[name];
  for(const el of panel.querySelectorAll('[data-cmd=task]'))el.setAttribute('aria-pressed',String(el.textContent===name));
}
function result(value){
  resetMedia();resultMode=mode;
  const out=find('.aid-result');
  out.hidden=false;
  find('.aid-create').classList.add('has-result');
  if(value instanceof Blob){
    const image=mode==='image';
    objectURL=URL.createObjectURL(value);
    asset=new File([value],image?'Takt-Motiv.png':value.type==='audio/wav'?'Takt-Stimme.wav':'Takt-Stimme.mp3',{type:value.type});
    out.innerHTML=(image?`<img alt="Erstelltes Motiv">
      <div class="aid-gallery"><span role="status">Speichert in Mediathek …</span>
      ${button('store-alt','Speichern','check')}</div>

      <label>Alternativtext<textarea name="alt" maxlength="500" rows="2" placeholder="Was zeigt das Bild?"></textarea></label>
      <select hidden class="ai-picker" id="alt-model" aria-label="Modell für Alternativtext"></select>
      ${account?.selected?.text?button('describe','Alt-Text vorschlagen','sparkles'):''}`:
      '<strong>KI-Stimme</strong><audio controls preload="metadata"></audio>')+
      `<div class="aid-row"><a download="${esc(asset.name)}">${icon('download')}Download</a>
      ${(image||ctx.audio)?button('use',image?ctx.imageLabel||'Beitrag planen':'Als Tonspur','check','solid'):''}</div>`;
    if(image){
      field('caption').parentElement.hidden=false;
      field('caption').value=ctx.caption??ctx.source??'';
      cmd('store-alt').hidden=true;
      field('alt').oninput=()=>{cmd('store-alt').hidden=!field('alt').value.trim()||field('alt').value.trim()===ctx.media?.alt};
      const altModel=find('#alt-model');
      showModels(altModel,account,'text',ctx.picks.alt||ctx.picks.text);
      altModel.onchange=()=>{ctx.picks.alt=altModel.value};
    }
    out.querySelector(image?'img':'audio').src=objectURL;
    out.querySelector('a').href=objectURL;
  }else{
    out.innerHTML=`<label>${mode==='text'?'Vorschlag':'Transkript'}<textarea rows="9" name="answer"></textarea></label>
      <div class="aid-tools">${button('copy','Kopieren','copy')}${button('read','Vorlesen','mic')}${button('illustrate','Als Bild','image')}</div>
      ${ctx.target?`<div class="aid-row">${ctx.source?button('append','Anhängen','plus'):''}${button('insert',ctx.source?'Text ersetzen':'Übernehmen','check','solid')}</div>`:''}
      ${ctx.inEditor?'':button('draft','Beitrag planen','calendar','solid')}`;
    field('answer').value=value.result.text;
    const label=evidenceLabel(value.evidence);
    if(label){
      const hint=document.createElement('small');
      hint.textContent=label;
      out.prepend(hint);
    }
  }
  if(matchMedia('(max-width:740px)').matches)out.scrollIntoView({block:'start'});
  else out.scrollIntoView({block:'nearest'});
}
async function saveDescription(){
  if(!ctx.media)throw Error('Bitte die Mediathek prüfen.');
  const alt=field('alt').value.trim();
  if(alt===ctx.media.alt)return;
  ctx.media=await describeImage(ctx.media,alt);
  cmd('store-alt').hidden=true;
  find('.aid-gallery span').textContent='✓ Mit Alt-Text gespeichert';
}
function generate(){
  let path,data;
  if(mode==='text'){
    path='generate';
    data={kind:({Antwort:'reply',Analyse:'insights',Überarbeiten:'improve',Kürzen:'improve'})[task]||'caption',prompt:field('prompt').value.trim()||tasks[task],
      source:field('source').value.trim(),channels:ctx.channels||[]};
    if(!data.source&&data.prompt===tasks[task])return message('Ergänze ein Thema oder einen Auftrag.',true);
  }else if(mode==='image'){
    path='image';data={prompt:field('motif').value.trim()};
    if(!data.prompt)return message('Beschreibe dein Motiv.',true);
    if(account.connected){data.size=field('size').value;data.quality=field('quality').value}
  }else if(mode==='voice'){
    path='speech';data={text:field('script').value.trim(),voice:field('voiceName').value,style:field('style').value};
    if(!data.text)return message('Gib einen Sprechtext ein.',true);
  }else{
    path='transcribe';data=field('audioFile').files[0];
    if(!data?.size||data.size>20*1024*1024)return message('Audiodatei bis 20 MiB auswählen.',true);
  }
  void work('Wird erstellt …',async(signal,active)=>{
    const reply=await request(path,data,signal,find('.aid-model'));
    if(!active())return;
    if(path!=='image')return result(reply);
    if(!field('caption').parentElement.hidden)ctx.caption=field('caption').value;
    result(reply);
    writing=true;
    cmd('close').disabled=true;
    cmd('stop').hidden=true;
    message('Speichert in Mediathek …');
    try{
      ctx.media=await saveImage(asset);
      find('.aid-gallery span').textContent='✓ In Mediathek gespeichert';
      message('');
    }catch(error){
      find('.aid-gallery span').textContent='Speicherung unbestätigt';
      throw error;
    }
  });
}
function motif(text){return text?'Erstelle ein ausdrucksstarkes Social-Media-Motiv ohne Schrift zum Thema:\n'+text.slice(0,1900).toWellFormed():''}
function capturedField(){
  const target=[...document.querySelectorAll('.write-pad textarea,#post-text,#idea-text,#inbox-draft,#meta-text,#meta-change-text,#text,#bluesky-text,#description,#studio-text-source,#studio-prompt')]
    .find(el=>el.tagName==='TEXTAREA'&&el.getClientRects().length&&!el.readOnly&&!el.disabled);
  return {target,source:target?.value||''};
}
export function openAIDesk(options={}){
  if(panel.open)return;
  ctx={...capturedField(),...options,picks:{}};
  if(ctx.target)ctx.original=ctx.target.value;
  lastMode=ctx.mode&&ctx.mode!=='settings'?ctx.mode:'text';
  if(!panel.isConnected)document.body.append(panel);
  panel.innerHTML=`<header class="info-head"><h2 id="ai-heading">${icon('sparkles')} Takt KI</h2>
    <button type="button" data-knowledge aria-label="KI-Wissen" title="KI-Wissen">${icon('bookmark')} Wissen</button>
    <button type="button" data-tab="settings" title="OpenAI einrichten" aria-label="OpenAI einrichten">${icon('settings')}</button>
    <button type="button" data-cmd="close" aria-label="Schließen">${icon('x')}</button></header>
    <div class="aid-inner">
      <div class="aid-tabs">${Object.entries(modes).map(([id,[name,g]])=>`<button type="button" data-tab="${id}">${glyph(g)}${name}</button>`).join('')}</div>
      <div class="aid-context" hidden>
        <select class="brand-picker" aria-label="Marke für Takt KI"></select>
        <label hidden><input type="checkbox" data-use-notes checked>Wissen</label>
        <button type="button" data-knowledge="sources">${icon('eye')}Quellen</button></div>
      ${inputBlock()}
    </div>
    <div class="aid-foot"><span class="aid-note" role="status" hidden></span>${button('stop','Abbrechen','x')}</div>`;
  const brand=find('.brand-picker'),toggle=find('[data-use-notes]');
  function clearPreviousResult(){
    if(!resultMode)return;
    resetMedia();find('.aid-result').replaceChildren();find('.aid-result').hidden=true;
    find('.aid-create').classList.remove('has-result');
    field('motif').value=motif(ctx.source);
    field('script').value=(ctx.script??ctx.source??'').slice(0,2400);
    ctx.caption=ctx.source;
  }
  toggle.onchange=clearPreviousResult;
  if(ctx.brands){
    // For an open composer, the post's selector is authoritative, not a second
    // mutable selector. The user can still temporarily opt out for this request.
    brand.replaceChildren(new Option(ctx.brands.name,ctx.brands.id||''));
    brand.disabled=true;toggle.parentElement.hidden=!ctx.brands.id;
  }else{
    let previous=null;
    ctx.brands=brandPicker(brand,{initial:ctx.initialBrand,changed:id=>{
      if(!panel.contains(brand))return;
      toggle.parentElement.hidden=!id;
      if(id!==previous){clearPreviousResult();toggle.checked=true}
      previous=id;
    }});
  }
  field('source').value=(ctx.source||'').slice(0,20000);
  field('motif').value=motif(ctx.source);
  field('script').value=(ctx.script??ctx.source??'').slice(0,2400);
  useTask(task);
  panel.showModal();
  void work('Verbindung prüfen …',async(signal,active)=>{
    const info=await request('openai',null,signal);
    if(!info.connected){
      const fallback=await request('status',null,signal);
      info.envText=fallback.enabled;info.envImage=fallback.imageEnabled;
    }
    if(!active())return;
    account=info;
    setMode(ctx.mode==='settings'||!info.connected&&!info.envText&&!info.envImage?'settings':lastMode);
  });
}
panel.addEventListener('cancel',e=>{e.preventDefault();close()});
panel.addEventListener('click',async event=>{
  const b=event.target.closest('button');
  if(!b||!panel.open)return;
  const {tab,cmd:action}=b.dataset;
  if(action==='close')return close();
  if(action==='stop')return controller?.abort();
  if(controller||!account)return;
  if(tab)return setMode(tab);
  if(action==='task')return useTask(b.textContent);
  if(action==='refresh'||action==='connect'||action==='disconnect'||action==='save')return configure(({disconnect:'remove',save:'preferences'})[action]||action);
  if(action==='generate')return generate();
  if(action==='describe')return work('Alt-Text wird erstellt …',async(signal,active)=>{
    const image=await new Promise((ok,fail)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=fail;reader.readAsDataURL(asset)});
    const answer=await request('describe',{image},signal,find('#alt-model'));
    if(active()){
      field('alt').value=answer.result.text.slice(0,500);
      field('alt').oninput();
      if(ctx.media){
        writing=true;
        cmd('close').disabled=true;
        cmd('stop').hidden=true;
        await saveDescription();
      }
    }
  });
  if(action==='store-alt')return work('Speichert …',saveDescription,true);
  if(action==='use'){
    const use=mode==='image'?ctx.attach:ctx.audio;
    if(!asset||(!use&&mode!=='image'))return;
    const file=asset,alt=field('alt')?.value.trim();
    if(mode==='image'&&!alt){
      field('alt').focus();
      return message('Ergänze einen Alternativtext oder lass ihn vorschlagen.',true);
    }
    await work('Wird übernommen …',async()=>{
      if(mode==='image'){
        if(!ctx.media)throw Error('Bitte Bild herunterladen und die Mediathek prüfen.');

        await saveDescription();
        const caption=field('caption').value;
        if(use)await use(ctx.media,caption,ctx.brands.id);
        else startPost(caption,ctx.media,ctx.brands.id);
      }else await use(file);
      writing=false;close();
    },true);return;
  }
  const answer=field('answer')?.value.trim();
  if(!answer)return;
  if(action==='read'){field('script').value=answer.slice(0,2400);setMode('voice');return}
  if(action==='illustrate'){ctx.caption=answer;field('caption').value=answer;field('caption').parentElement.hidden=false;field('motif').value=motif(answer);setMode('image');return}
  if(action==='copy'){
    try{await navigator.clipboard.writeText(answer);if(panel.open)message('Kopiert.')}
    catch{field('answer')?.select();if(panel.open)message('Text markiert. Bitte kopieren.')}
    return;
  }
  if(action==='draft'){
    try{if(ctx.draft)ctx.draft(answer,ctx.brands.id);else startPost(answer,null,ctx.brands.id);close()}catch(e){message(e.message,true)}
    return;
  }
  if(action==='insert'||action==='append'){
    const target=ctx.target;
    if((ctx.stillCurrent&&!ctx.stillCurrent())||!target?.isConnected||!target.getClientRects().length||target.readOnly||target.disabled||target.value!==ctx.original)
      return message('Der Ausgangstext hat sich geändert. Bitte den Vorschlag kopieren.',true);
    const value=action==='append'?target.value.trimEnd()+'\n\n'+answer:answer;
    if(target.maxLength>=0&&value.length>target.maxLength)return message('Zu lang für dieses Feld. Kürze den Vorschlag.',true);
    target.value=value;
    target.dispatchEvent(new Event('input',{bubbles:true}));
    close();target.focus();
  }
});

let plannerContext=()=>({});
export function registerAIComposer(context){plannerContext=context}
export function openPlannerAI(){openAIDesk({mode:view()==='media'?'image':'text',...plannerContext()})}

export function installAIDesk(){
  const bar=document.querySelector('.topbar-right,.sky-bar');
  if(!bar)return;
  const launcher=document.createElement('button');
  launcher.type='button';launcher.className='aid-launch';launcher.title='Takt KI öffnen';launcher.setAttribute('aria-label','Takt KI öffnen');
  launcher.setAttribute('aria-haspopup','dialog');launcher.innerHTML=glyph('sparkles')+'<span>KI</span>';
  if(bar.classList.contains('sky-bar'))bar.querySelector('.sky-nav').after(launcher);
  else bar.prepend(launcher);
  launcher.onclick=openPlannerAI;
  document.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){
      e.preventDefault();launcher.click();
    }
  });
  document.addEventListener('takt-manage-brands',e=>{
    const picker=e.detail.picker;
    void openKnowledge(request,'company','text',false,picker.id,()=>picker.refresh());
  });
  document.addEventListener('click',e=>{
    const knowledgeButton=e.target.closest('[data-knowledge]');
    if(knowledgeButton){
      const picker=panel.open?ctx?.brands:null;
      const paused=panel.open&&(!picker?.id||!find('[data-use-notes]')?.checked);
      return openKnowledge(request,knowledgeButton.dataset.knowledge||'company',panel.open?mode:'text',paused,picker?.id,()=>{
        picker?.refresh();
        knowledgeButton.dispatchEvent(new Event('brands-updated'));
      });
    }
    if(e.target.closest('[data-new-ai-image]'))return openPlannerAI();
    const trigger=e.target.closest('[data-ai-settings]');
    if(trigger)openAIDesk({mode:'settings',source:'',target:null});
  });
}
