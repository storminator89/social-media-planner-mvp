import {brandEditor} from './brand-editor.js';
import {identityReference} from './workflows/brand-identity.mjs';
import {channelNames,metricLabels} from './report-channels.js';
import {checkSources} from './ai-source-review.js';
import {webImport} from './ai-web-import.js';
import {showModels} from './ai-model.js';
import {actionIcon as icon} from './takt-icons.js';

const sections={
  company:['Firma','layers',4000,'Was macht deine Firma besonders?','## Angebot\nWas bietest du an?\n\n## Zielgruppe\nWem hilfst du und wobei?'],
  personal:['Über mich','bookmark',3000,'Was sollen Menschen über dich wissen?','## Meine Rolle\nWoran arbeitest du?\n\n## Perspektive\nWas ist dir wichtig?'],
  identity:['Brand DNA','image'],
  style:['Schreibstil','edit',2000,'Wie sollen deine Beiträge klingen?','## Ton und Ansprache\nZum Beispiel: direkt, warm, per Du.\n\n## Vermeiden\nWelche Formulierungen passen nicht zu dir?'],
  terms:['Glossar','tag',600,'Namen, Schreibweisen und Aussprache','Produktname – Aussprache\nAbkürzung – Bedeutung'],
  documents:['Dokumente','folder',12000,'','Schreibe hier deine Notizen in Markdown …'],
  history:['Beiträge','layers'],
  sources:['Quellen','eye']
};
const tools=[['H','Überschrift','## ',''],['B','Fett','**','**'],['I','Kursiv','*','*'],['•','Liste','- ',''],['1.','Nummerierung','1. ',''],['“','Zitat','> ','']];
function element(name,text){
  const node=document.createElement(name);
  if(text!==undefined)node.textContent=text;
  return node;
}
// Markdown subset. Never interpret user HTML or load external resources.
export function preview(source){
  const root=element('article');
  for(const line of source.split(/\r\n?|\n|\u2028|\u2029/)){
    const [,prefix='',text]=line.match(/^(?:(#{1,3}|[-*]|\d+\.|>)\s+)?(.*)$/u);
    const kind=prefix.startsWith('#')?'h'+(prefix.length+1):prefix==='>'?'blockquote':prefix?/\d/.test(prefix)?'ol':'ul':'p';
    const list=kind==='ol'||kind==='ul';
    const block=element(list?'li':kind);
    if(list){
      if(root.lastElementChild?.localName!==kind)root.append(element(kind));
      root.lastElementChild.append(block);
    }else root.append(block);
    if(!text)block.append(element('br'));
    for(const token of text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g)){
      const style=token.startsWith('**')&&token.endsWith('**')&&token.length>4?'strong':/^\*[^*]+\*$/.test(token)?'em':/^`[^`]+`$/.test(token)?'code':'';
      const n=style==='strong'?2:1;
      block.append(style?element(style,token.slice(n,-n)):token);
    }
  }
  return root;
}

export async function openKnowledge(transport,start='company',task='text',paused=false,brandId=null,onChange=()=>{}){
  // The dialog owns its original ID, even when other dialogs/tabs change.
  const request=(path,data,signal,selector)=>transport(path,data,signal,selector,
    brandId?{'X-Takt-Brand':brandId,...(path==='generate'?{'X-Takt-Style-Examples':version}:{})}:{});
  if(document.querySelector('.knowledge[open]'))return;
  const dialog=element('dialog');
  dialog.className='knowledge';
  dialog.setAttribute('aria-labelledby','kn-title');
  dialog.innerHTML=`<header><h2 id="kn-title">${icon('sparkles')} KI-Wissen</h2>
    <div class="kn-brand" hidden>
      <select aria-label="Markenwissen bearbeiten" class="brand-picker"></select>
      <button data-rename title="Umbenennen" aria-label="Marke umbenennen">${icon('edit')}</button>
      <button data-new>${icon('plus')}Marke</button>
    </div>
    <button data-close aria-label="Schließen">${icon('x')}</button></header>
    <form class="kn-new" hidden>
      <input aria-label="Markenname" placeholder="Markenname" required maxlength="60" autocomplete="off">
      <label hidden><input type="checkbox"> Unzugeordnetes Wissen kopieren</label>
      <button type="button" data-cancel>Abbrechen</button><button type="submit">Anlegen</button>
    </form>
    <div class="kn-body" hidden>
      <nav aria-label="Wissensbereiche">${Object.entries(sections).map(([id,[label,g]])=>
        `<button data-section="${id}">${icon(g)}${label}<small></small></button>`).join('')}</nav>
      <section>
        <div class="kn-heading"><h3></h3><div class="kn-mode">
          <button data-mode="write">${icon('edit')}Bearbeiten</button><button data-mode="read">${icon('eye')}Ansicht</button>
        </div></div>
        <div class="kn-sources" hidden></div>
        <div class="kn-dna" hidden></div>
        <div class="kn-library" hidden>
          <div class="kn-doc-row">
            <input data-search type="search" aria-label="Dokumente durchsuchen" placeholder="Titel oder Inhalt suchen">
            <button data-check-sources hidden>${icon('refresh')}Quellen prüfen</button>
            <button data-web>${icon('link')}Web &amp; GitHub</button>
            <button data-import>${icon('download')}Datei</button>
            <input data-file type="file" accept=".md,.txt,.markdown" hidden>
            <button data-add>${icon('plus')}Neu</button>
          </div>
          <div class="kn-list"></div>
          <div class="kn-origin" hidden><span></span><button data-reload>${icon('refresh')}Aktualisieren</button></div>
          <div class="kn-doc-row kn-doc-meta">
            <input data-title maxlength="80" aria-label="Dokumenttitel" placeholder="Titel">
            <label><input data-active type="checkbox">Für KI verwenden</label>
            <button data-export title="Markdown herunterladen" aria-label="Markdown herunterladen">${icon('download')}</button>
            <button data-remove title="Dokument entfernen" aria-label="Dokument entfernen">${icon('trash')}</button>
          </div>
        </div>
        <div class="kn-editor">
          <div class="kn-tools">${tools.map(([symbol,name],i)=>`<button data-tool="${i}" title="${name}" aria-label="${name}">${symbol}</button>`).join('')}
            <span>Markdown</span></div>
          <textarea spellcheck="true" dir="auto"></textarea>
          <div class="kn-preview" hidden></div>
        </div>
        <div class="kn-count"><span></span><output></output></div>
        <div class="kn-history" hidden>
          <div class="kn-learning" hidden>
            <strong>Erfolgsmuster</strong>
            <div aria-live="polite"></div>
            <a href="/performance.html" target="_blank" rel="noopener">Kanal auswerten</a>
          </div>
          <label><input type="checkbox" role="switch">Texte als Stilbeispiele verwenden</label>
          <p>Nur bestätigte Beiträge dieser Marke · bis zu 5 × 650 Zeichen.</p>
          <div class="kn-analyse" hidden>
            <select hidden aria-label="Modell für Stilvorschlag"></select>
            <button data-analyse>${icon('sparkles')}Stil ableiten</button>
          </div>
          <div class="kn-posts"></div>
        </div>
      </section>
    </div>
    <footer><span role="status">Wissen laden …</span><button data-save disabled>${icon('check')}Speichern</button></footer>`;
  document.body.append(dialog);
  const find=s=>dialog.querySelector(s),all=s=>dialog.querySelectorAll(s);
  const area=find('textarea'),toggle=find('.kn-history input'),status=find('[role=status]'),save=find('[data-save]');
  let current=start,reading=false,saving=false,notes,version,original,examples,brands,legacy;
  const dirty=()=>!!notes&&original!==JSON.stringify(notes);
  function close(){
    if(!saving&&(!dirty()||confirm('Ungespeicherte Änderungen verwerfen?')))dialog.close();
  }
  dialog.oncancel=e=>{e.preventDefault();close()};
  dialog.onclose=()=>dialog.remove();
  find('[data-close]').onclick=close;
  dialog.showModal();
  try{
    ({notes,version,brands,legacy}=await request('knowledge'));
  }catch(e){
    status.textContent=e.message;
    save.textContent='Erneut versuchen';save.disabled=false;
    save.onclick=()=>{dialog.close();openKnowledge(transport,start,task,paused,brandId,onChange)};
    return;
  }
  if(!dialog.open)return;
  const brandBox=find('.kn-brand'),brandList=find('.kn-brand select'),create=find('.kn-new');
  const nameInput=create.querySelector('input'),copy=create.querySelector('input[type=checkbox]');
  const rename=find('[data-rename]'),body=find('.kn-body');
  function reopen(id){
    dialog.close();
    void openKnowledge(transport,current,task,paused,id,onChange);
  }
  if(!brandId&&!legacy&&brands.length){reopen(brands[0].id);return}
  notes.documents??=[];
  original=JSON.stringify(notes);
  brandBox.hidden=false;
  if(legacy)brandList.append(new Option('Nicht zugeordnet',''));
  for(const brand of brands)brandList.append(new Option(brand.name,brand.id));
  brandList.value=brandId||'';
  brandList.hidden=!brandList.options.length;
  rename.hidden=!brandId;
  brandList.onchange=()=>{
    const id=brandList.value||null;
    brandList.value=brandId||'';
    if(!saving&&!pending&&(!dirty()||confirm('Ungespeicherte Änderungen verwerfen?')))reopen(id);
  };
  const blank=!legacy&&!brands.length;
  body.hidden=blank;
  toggle.checked=notes.history;
  toggle.disabled=!brandId;
  if(!brandId)find('.kn-history p').textContent='Nicht zugeordnet · kein KI-Versand.';
  function editName(renaming){
    if(saving||pending||dirty()&&!confirm('Ungespeicherte Änderungen verwerfen?'))return;
    create.hidden=false;body.inert=true;brandBox.inert=true;save.disabled=true;
    nameInput.value=renaming?brands.find(b=>b.id===brandId).name:'';
    copy.checked=false;copy.parentElement.hidden=renaming||!legacy||!!brandId;
    create.querySelector('[type=submit]').textContent=renaming?'Umbenennen':'Anlegen';
    create.querySelector('[data-cancel]').onclick=()=>{
      if(blank)return close();
      create.hidden=true;body.inert=brandBox.inert=false;update();
    };
    create.onsubmit=async e=>{
      e.preventDefault();
      if(saving||pending)return;
      saving=true;create.inert=true;
      try{
        const data={action:renaming?'rename':'create',name:nameInput.value,version,
          ...(renaming?{brandId}:{copyLegacy:copy.checked})};
        const next=await transport('knowledge/brands',data);
        onChange();
        reopen(next.brandId);
      }catch(e){status.textContent=e.message}
      finally{saving=false;create.inert=false}
    };
    status.textContent='';
    nameInput.focus();nameInput.select();
  }
  rename.onclick=()=>editName(true);
  find('[data-new]').onclick=()=>editName(false);
  const analyse=find('[data-analyse]'),picker=find('.kn-history select');
  const learning=find('.kn-learning'),rules=learning.querySelector('div');
  learning.hidden=!brandId;
  async function loadRules(body){
    if(!brandId||learning.hasAttribute('aria-busy'))return;
    learning.setAttribute('aria-busy','true');
    rules.textContent=body?'Wird deaktiviert …':'Wird geladen …';
    try{
      const data=await request('knowledge/learning',body);
      rules.replaceChildren();
      for(const [provider,rule] of Object.entries(data.rules)){
        const goal=metricLabels(provider)[rule.goal];
        const row=element('div');
        const off=element('button','Deaktivieren');
        off.type='button';
        off.onclick=()=>loadRules({action:'remove',provider,version:data.version});
        const report=element('a',[channelNames[provider],goal,rule.days+' Tage',rule.ready?rule.count+' Beiträge':'Noch kein Muster'].join(' · '));
        report.href='/performance.html?'+new URLSearchParams({provider,days:rule.days});
        report.target='_blank';report.rel='noopener';
        row.append(report,off);
        rules.append(row);
      }
      if(!rules.children.length)rules.textContent='Noch keine Auswertung für diese Marke aktiviert.';
    }catch(error){rules.textContent=error.message}
    finally{learning.removeAttribute('aria-busy')}
  }
  const refreshRules=()=>{if(current==='history'&&dialog.open)void loadRules()};
  window.addEventListener('focus',refreshRules);
  dialog.addEventListener('close',()=>window.removeEventListener('focus',refreshRules),{once:true});
  const posts=find('.kn-posts');
  let loading=false;
  async function loadExamples(){
    if(loading)return;
    loading=true;
    posts.replaceChildren(element('p','Beiträge laden …'));
    find('.kn-analyse').hidden=true;
    let partial=false;
    try{
      ({examples,partial}=await request('knowledge/examples'));
    }catch{examples=[];partial=true}
    loading=false;
    if(!dialog.open)return;
    posts.replaceChildren();
    if(partial){
      const retry=element('button','Erneut versuchen');
      retry.type='button';retry.onclick=loadExamples;
      posts.append(element('p','Einige Beiträge konnten nicht geladen werden.'),retry);
    }
    if(!examples.length&&!partial)posts.append(element('p','Keine bestätigten Beiträge für diese Marke.'));
    for(const {channel,excerpt} of examples){
      const row=element('article');
      row.append(element('strong',channel),element('p',excerpt));
      posts.append(row);
    }
    if(!examples.length||!brandId)return;
    try{
      const info=await request('status');
      if(!info.enabled||loading||!examples.length)return;
      showModels(picker,info,'text');
      find('.kn-analyse').hidden=false;
    }catch{}
  }
  let pending;
  dialog.addEventListener('close',()=>pending?.abort());
  analyse.onclick=async()=>{
    if(pending||saving||!brandId||!notes.history)return;
    pending=new AbortController();
    const timer=setTimeout(()=>pending?.abort(),90000);
    brandBox.inert=find('.kn-body').inert=true;save.disabled=true;
    status.textContent='Stil wird analysiert …';
    try{
      const data={kind:'style',prompt:'Erstelle aus diesen Veröffentlichungen eine kurze Stilanleitung mit maximal 600 Zeichen.',source:JSON.stringify(examples)};
      const {result}=await request('generate',data,pending.signal,picker);
      const next=[notes.style.trim(),result.text].filter(Boolean).join('\n\n');
      if(next.length>sections.style[2])throw Error('Zu wenig Platz. Bitte kürze deinen Schreibstil vor der Analyse.');
      notes.style=next;reading=false;show('style');
      area.scrollTop=area.scrollHeight;
      status.textContent='Stilvorschlag ergänzt · prüfen und speichern';
    }catch(e){update();status.textContent=e.name==='AbortError'?'Analyse abgebrochen.':e.message}
    finally{clearTimeout(timer);pending=null;brandBox.inert=find('.kn-body').inert=false}
  };
  const docs=notes.documents;
  const title=find('[data-title]'),active=find('[data-active]'),search=find('[data-search]');
  const file=find('[data-file]'),list=find('.kn-list');
  let selected=0;
  function used(){return docs.reduce((sum,d)=>sum+d.body.length,0)}
  function openSource(url,cached,onApplied){
    webImport(request,docs,changes=>{
      search.value='';
      for(const {doc,index} of changes){
        selected=index<0?docs.length:index;
        docs[selected]=doc;
      }
      reading=false;show('documents');
      status.textContent=(changes.length===1?'Quelle':changes.length+' Quellen')+' übernommen · prüfen und speichern';
      onApplied?.();
    },url,cached);
  }
  find('[data-check-sources]').onclick=()=>checkSources(request,docs,(doc,data,done)=>openSource(doc.url,data,done));
  find('[data-web]').onclick=()=>openSource();
  find('[data-reload]').onclick=()=>openSource(docs[selected]?.url);
  function showList(){
    list.replaceChildren();
    const q=search.value.toLowerCase().trim();
    docs.forEach((doc,i)=>{
      if(q&&!(doc.title+' '+doc.body).toLowerCase().includes(q))return;
      const item=element('button');
      item.type='button';
      item.setAttribute('aria-pressed',String(i===selected));
      item.append(element('span',doc.title||'Ohne Titel'));
      if(doc.active)item.append(element('small','KI'));
      item.onclick=()=>{selected=i;show('documents')};
      list.append(item);
    });
    if(!list.children.length)list.append(element('p',docs.length?'Keine Treffer':'Lege ein Dokument an oder importiere eine Markdown-Datei.'));
  }
  function documentView(){
    const doc=docs[selected];
    showList();
    find('[data-check-sources]').hidden=!docs.some(d=>d.url);
    find('.kn-doc-meta').hidden=!doc;
    find('.kn-origin').hidden=!doc?.url;
    find('.kn-origin span').textContent=doc?.url||'';
    if(doc){title.value=doc.title;active.checked=doc.active}
    find('[data-add]').disabled=find('[data-import]').disabled=docs.length>=12;
  }
  function add(name,body=''){
    if(docs.length>=12)return;
    search.value='';
    selected=docs.push({title:name,body,active:false})-1;
    reading=false;show('documents');title.focus();title.select();
  }
  search.oninput=showList;
  title.oninput=()=>{docs[selected].title=title.value;showList();update()};
  active.onchange=()=>{docs[selected].active=active.checked;showList();update()};
  find('[data-add]').onclick=()=>add('Neues Dokument');
  find('[data-import]').onclick=()=>file.click();
  file.onchange=async()=>{
    const source=file.files[0];file.value='';
    if(!source)return;
    try{
      if(!/\.(md|markdown|txt)$/i.test(source.name)||source.size>48000)throw Error();
      const body=new TextDecoder('utf-8',{fatal:true}).decode(await source.arrayBuffer());
      if(body.length>12000||body.includes('\0'))throw Error();
      if(dialog.open&&!saving&&!pending)add(source.name.replace(/\.[^.]+$/,'').slice(0,80).toWellFormed()||'Import',body);
    }catch{status.textContent='Bitte eine UTF-8-Datei (.md oder .txt) mit höchstens 12.000 Zeichen wählen.'}
  };
  find('[data-remove]').onclick=()=>{
    if(!confirm('Dokument „'+docs[selected].title+'“ entfernen?'))return;
    docs.splice(selected,1);selected=Math.max(0,selected-1);search.value='';show('documents');
  };
  find('[data-export]').onclick=()=>{
    const doc=docs[selected],link=element('a');
    link.download=(doc.title||'Dokument')+'.md';
    link.href=URL.createObjectURL(new Blob([doc.body],{type:'text/markdown;charset=utf-8'}));
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  };
  function sources(){
    const root=find('.kn-sources');
    root.replaceChildren();
    const audio=['voice','transcribe'].includes(task);
    const rows=[];
    for(const key of audio?['terms']:['company','personal','style','terms']){
      if(notes[key].trim())rows.push([sections[key][0],notes[key]]);
    }
    const identity=identityReference(notes.identity,task==='image');
    if(identity&&!audio)rows.push(['Brand DNA',Object.values(identity).flat().join(' · ')]);
    if(identity?.tone&&task==='voice')rows.push(['Brand DNA',identity.tone]);
    if(!audio)for(const d of docs)if(d.active&&d.body.trim())rows.push([d.title,d.body]);
    root.append(element('p',!brandId?'Nicht für KI aktiviert.':paused?'KI-Wissen ist in diesem Dialog ausgeschaltet. Gespeicherte Quellen':dirty()?'Vorschau nach dem Speichern':audio?'Für Stimme und Transkript':'Für Texte und Bilder'));
    if(!audio&&docs.filter(d=>d.active).reduce((sum,d)=>sum+d.body.length,0)>6000)
      root.append(element('p','Pro Anfrage wählt Takt anhand der Stichwörter bis zu 6.000 Zeichen aus den aktiven Dokumenten.'));
    for(const [name,body] of rows){
      const detail=element('details');
      detail.append(element('summary',name),preview(body));root.append(detail);
    }
    if(!audio&&task!=='image'&&brandId){
      const b=element('button','Erfolgsmuster und Stilbeispiele ansehen');
      b.onclick=()=>show('history');root.append(b);
    }else if(!rows.length)root.append(element('p','Keine Quellen aktiv.'));
  }
  function update(){
    const issue=used()>48000?'Maximal 48.000 Dokumentzeichen. Bitte kürze einen Text.':
      docs.some(d=>!d.title.trim())?'Gib jedem Dokument einen Titel.':'';
    save.disabled=!dirty()||!!issue||!create.hidden;
    analyse.disabled=!brandId||!notes.history;
    status.textContent=issue||(dirty()?'Ungespeicherte Änderungen':brandId?'Aktiv bei Auswahl dieser Marke.':'Nicht zugeordnet · kein KI-Versand');
    if(current==='documents')find('.kn-count span').textContent=used().toLocaleString('de-DE')+' / 48.000 gesamt';
    if(current==='sources')sources();
    for(const b of all('[data-section]')){
      const id=b.dataset.section;
      b.querySelector('small').textContent=id==='documents'?docs.length:id==='sources'?'':id==='identity'?(notes.identity?'✓':''):id==='history'?(notes.history?'✓':''):notes[id].trim()?'✓':'';
    }
    find('output').textContent=area.value.length+' / '+area.maxLength;
  }
  function show(id){
    current=id;
    const history=id==='history';
    if(history)void loadRules();
    if(history&&!examples)void loadExamples();
    for(const b of all('[data-section]'))b.setAttribute('aria-pressed',String(b.dataset.section===id));
    const library=id==='documents',summary=id==='sources';
    find('.kn-library').hidden=!library;
    find('.kn-sources').hidden=!summary;
    if(library)documentView();

    const dna=find('.kn-dna');
    dna.hidden=id!=='identity';
    if(!dna.hidden&&!dna.childElementCount)brandEditor(dna,{
      brandId,name:brands.find(b=>b.id===brandId)?.name,notes,request,transport,status,mode:show,change:update,
      setBusy(controller){
        if(controller&&(saving||pending))return false;
        pending=controller;
        brandBox.inert=body.inert=!!controller;
        const prior=status.textContent;
        update();if(controller)save.disabled=true;
        status.textContent=prior;
        return true;
      }
    });
    const editing=dna.hidden&&!history&&!summary&&(!library||docs.length>0);
    find('h3').textContent=sections[id][0];
    for(const el of all('.kn-editor,.kn-mode,.kn-count'))el.hidden=!editing;
    find('.kn-history').hidden=!history;
    if(editing){
      const [label,,limit,question,placeholder]=sections[id];
      area.setAttribute('aria-label',label);
      area.value=library?docs[selected].body:notes[id];area.maxLength=limit;area.placeholder=placeholder;
      area.hidden=find('.kn-tools').hidden=reading;
      find('.kn-preview').hidden=!reading;
      if(reading)find('.kn-preview').replaceChildren(preview(area.value||'Noch keine Angaben.'));
      for(const b of all('[data-mode]'))b.setAttribute('aria-pressed',String(reading===(b.dataset.mode==='read')));
      find('.kn-count span').textContent=id==='terms'?'Auch für Stimme und Transkription':question;
    }
    update();
  }
  area.oninput=()=>{
    if(current==='documents'){docs[selected].body=area.value;showList()}
    else notes[current]=area.value;
    update();
  };
  toggle.onchange=()=>{notes.history=toggle.checked;update()};
  for(const b of all('[data-section]'))b.onclick=()=>show(b.dataset.section);
  for(const b of all('[data-mode]'))b.onclick=()=>{reading=b.dataset.mode==='read';show(current)};
  function format(index){
    const [,name,left,right]=tools[index];
    let start=area.selectionStart;
    const end=area.selectionEnd;
    if(!right)start=area.value.slice(0,start).lastIndexOf('\n')+1;
    const value=area.value.slice(start,end)||name;
    const replacement=left+value+right;
    if(area.value.length+replacement.length-end+start>area.maxLength)return;
    area.setRangeText(replacement,start,end);
    area.focus();area.setSelectionRange(start+left.length,start+left.length+value.length);
    area.oninput();
  }
  for(const b of all('[data-tool]'))b.onclick=()=>format(b.dataset.tool);
  save.onclick=async()=>{
    if(saving||pending||!dirty()||save.disabled)return;
    saving=true;save.disabled=true;brandBox.inert=find('.kn-body').inert=true;status.textContent='Speichern …';
    try{
      ({version}=await request('knowledge',{notes,version}));
      original=JSON.stringify(notes);update();
      onChange();status.textContent=brandId?'Gespeichert':'Gespeichert · kein KI-Versand';
    }catch(e){status.textContent=e.message;save.disabled=false}
    finally{saving=false;brandBox.inert=find('.kn-body').inert=false}
  };
  dialog.onkeydown=e=>{
    if(saving||!(e.ctrlKey||e.metaKey))return;
    const key=e.key.toLowerCase();
    if(key==='s'){e.preventDefault();save.click()}
    if(e.target===area&&['b','i'].includes(key)){e.preventDefault();format(key==='b'?1:2)}
  };
  if(blank){save.hidden=true;editName(false)}
  else show(current);
}
