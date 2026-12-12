import {compare} from './ai-source-review.js';
import {actionIcon as icon} from './takt-icons.js';

export function webImport(request,docs,apply,existing,cached){
  const dialog=document.createElement('dialog');
  dialog.className='knowledge kn-web';
  dialog.setAttribute('aria-labelledby','kn-web-heading');
  dialog.innerHTML=`<header><h2 id="kn-web-heading">${icon('link')} Website oder GitHub</h2>
    <button data-close aria-label="Schließen">${icon('x')}</button></header>
    <section>
      <label for="kn-url">Öffentliche Seite oder GitHub-Repository</label>
      <div class="kn-doc-row"><input id="kn-url" type="url" autocomplete="off" placeholder="https://…" maxlength="1024">
        <button data-fetch>${icon('refresh')}Vorschau laden</button></div>
      <div data-preview hidden>
        <input aria-label="Titel der Quelle" maxlength="80">
        <details class="kn-diff" hidden></details>
        <textarea aria-label="Importtext" maxlength="12000"></textarea>
        <small></small>
      </div>
    </section>
    <footer><span role="status">GitHub-Projekte werden über ihre README eingelesen.</span>
      <button data-save disabled>Übernehmen</button></footer>`;
  document.body.append(dialog);
  const find=s=>dialog.querySelector(s),url=find('#kn-url'),load=find('[data-fetch]'),save=find('[data-save]');
  const note=find('[role=status]'),preview=find('[data-preview]'),body=find('textarea'),title=find('[data-preview] input');
  let result,controller;
  function refresh(){
    const match=docs.find(d=>d.url===(existing||result.url));
    const remaining=48000-docs.reduce((sum,d)=>sum+(d===match?0:d.body.length),0);
    save.textContent=match?'Ersetzen':'Übernehmen';
    const issue=!match&&docs.length>=12?'Die Bibliothek enthält bereits zwölf Dokumente.':
      !body.value.trim()||!title.value.trim()?'Titel und Text ergänzen.':
      body.value.length>remaining?'Noch '+remaining+' Zeichen frei. Bitte kürzen.':'';
    save.disabled=!!issue||!!match&&body.value===match.body&&title.value===match.title&&result.url===match.url;
    if(existing&&docs.some(d=>d!==match&&d.url===result.url)){
      save.disabled=true;note.textContent='Zieladresse bereits vorhanden.';return;
    }
    note.textContent=save.disabled&&!issue?'Keine Änderungen.':issue||(match?'Ersetzt die bisherige Fassung beim Speichern. KI-Freigabe danach erneut wählen.':'Nach der Übernahme kannst du die Quelle für die KI freigeben.');
    find('small').textContent=(result.truncated?'Auszug · nur die ersten 12.000 Zeichen geladen · ':'')+body.value.length+' / 12.000';
  }
  title.oninput=body.oninput=refresh;
  url.oninput=()=>{result=null;save.disabled=preview.hidden=true;note.textContent=''};
  url.onkeydown=e=>{if(e.key==='Enter'&&!load.hidden){e.preventDefault();load.click()}};
  function display(data){
    result=data;
    const match=docs.find(d=>d.url===(existing||data.url));
    url.value=data.url;body.value=data.body;title.value=match?.title||data.title;
    compare(find('.kn-diff'),match,data);
    preview.hidden=false;refresh();
  }
  load.onclick=async()=>{
    if(controller||!url.value.trim())return;
    controller=new AbortController();
    const timer=setTimeout(()=>controller?.abort(),18000);
    save.disabled=preview.hidden=url.disabled=load.disabled=true;
    note.textContent='Quelle laden …';
    try{
      const value=url.value.trim();
      const data=await request('knowledge/import',{url:value.includes('://')?value:'https://'+value},controller.signal);
      display(data);
    }catch(error){note.textContent=error.name==='AbortError'?'Zeitüberschreitung. Bitte erneut versuchen.':error.message}
    finally{clearTimeout(timer);controller=null;url.disabled=load.disabled=false}
  };
  find('[data-close]').onclick=()=>dialog.close();
  dialog.onclose=()=>{controller?.abort();dialog.remove()};
  save.onclick=()=>{
    if(!result||save.disabled)return;
    const index=docs.findIndex(d=>d.url===(existing||result.url));
    if(index>=0&&!confirm('„'+docs[index].title+'“ einschließlich eigener Änderungen ersetzen?'))return;
    dialog.close();
    apply({title:title.value.trim(),body:body.value,active:false,url:result.url},index);
  };
  dialog.showModal();
  url.focus();
  if(existing){
    url.readOnly=true;url.value=existing;
    if(cached){load.hidden=true;display(cached)}
    else load.click();
  }
}
