import {actionIcon as icon} from './takt-icons.js';

export function webImport(request,docs,apply,existing){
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
    const match=docs.find(d=>d.url===result.url);
    const remaining=48000-docs.reduce((sum,d)=>sum+(d===match?0:d.body.length),0);
    save.textContent=match?'Ersetzen':'Übernehmen';
    const issue=!match&&docs.length>=12?'Die Bibliothek enthält bereits zwölf Dokumente.':
      !body.value.trim()||!title.value.trim()?'Titel und Text ergänzen.':
      body.value.length>remaining?'Noch '+remaining+' Zeichen frei. Bitte kürzen.':'';
    save.disabled=!!issue;
    note.textContent=issue||(match?'Ersetzt die bisherige Fassung beim Speichern. KI-Freigabe danach erneut wählen.':'Nach der Übernahme kannst du die Quelle für die KI freigeben.');
    find('small').textContent=(result.truncated?'Auszug · nur die ersten 12.000 Zeichen geladen · ':'')+body.value.length+' / 12.000';
  }
  title.oninput=body.oninput=refresh;
  url.oninput=()=>{result=null;save.disabled=preview.hidden=true;note.textContent=''};
  url.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();load.click()}};
  load.onclick=async()=>{
    if(controller||!url.value.trim())return;
    controller=new AbortController();
    const timer=setTimeout(()=>controller?.abort(),18000);
    save.disabled=preview.hidden=url.disabled=load.disabled=true;
    note.textContent='Quelle laden …';
    try{
      const value=url.value.trim();
      result=await request('knowledge/import',{url:value.includes('://')?value:'https://'+value},controller.signal);
      url.value=result.url;body.value=result.body;title.value=result.title;
      preview.hidden=false;refresh();
    }catch(error){note.textContent=error.name==='AbortError'?'Zeitüberschreitung. Bitte erneut versuchen.':error.message}
    finally{clearTimeout(timer);controller=null;url.disabled=load.disabled=false}
  };
  find('[data-close]').onclick=()=>dialog.close();
  dialog.onclose=()=>{controller?.abort();dialog.remove()};
  save.onclick=()=>{
    if(!result||save.disabled)return;
    const index=docs.findIndex(d=>d.url===result.url);
    if(index>=0&&!confirm('„'+docs[index].title+'“ einschließlich eigener Änderungen ersetzen?'))return;
    dialog.close();
    apply({title:title.value.trim(),body:body.value,active:false,url:result.url},index);
  };
  dialog.showModal();
  url.focus();
  if(existing){url.value=existing;load.click()}
}
