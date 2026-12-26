import {compare} from './ai-source-review.js';
import {actionIcon as icon} from './takt-icons.js';

export function sourceLinks(value){
  const links=value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
    .map(s=>s.includes('://')?s:'https://'+s);
  const unique=[...new Set(links)];
  if(!unique.length||unique.length>12||unique.some(s=>s.length>1024))
    throw Error('Eine bis zwölf Webadressen mit je höchstens 1.024 Zeichen einfügen.');
  return unique;
}

// Offer only a public, stable GitHub release. Appending a link never loads it.
export function releaseLink(value){
  let links;
  try{links=sourceLinks(value)}catch{return null}
  if(links.length>=12)return null;
  const known=new Set(links.map(s=>s.toLowerCase().replace(/\/$/,'')));
  for(const link of links){
    const match=link.match(/^https:\/\/(?:www\.)?github\.com\/([a-z0-9-]{1,39})\/([a-z0-9_.-]{1,100})\/?$/i);
    if(!match)continue;
    const project=match[2].replace(/\.git$/i,'');
    if(!project||/^\.+$/.test(project))continue;
    const next='https://github.com/'+match[1]+'/'+project+'/releases/latest';
    if(!known.has(next.toLowerCase()))return next;
  }
  return null;
}

// Validate the complete selection before changing the local knowledge editor.
export function sourceSelection(docs,rows){
  const changes=[],seen=new Set();
  let chars=docs.reduce((n,d)=>n+d.body.length,0),count=docs.length;
  for(const row of rows){
    if(!row.selected)continue;
    const {url,body}=row,title=row.title.trim();
    const index=docs.findIndex(d=>d.url===(row.existing||url));
    const prior=docs[index];
    if(seen.has(url)||docs.some((d,i)=>i!==index&&d.url===url))
      throw Error('Diese Zieladresse ist bereits vorhanden.');
    seen.add(url);
    if(!title||!body.trim()||title.length>80||body.length>12000)
      throw Error('Titel und Text prüfen. Bis zu 12.000 Zeichen je Quelle.');
    if(prior?.title===title&&prior.body===body&&prior.url===url)continue;
    if(!prior)count++;
    chars+=body.length-(prior?.body.length??0);
    changes.push({index,doc:{title,body,url,active:false}});
  }
  if(count>12)throw Error('Bis zu zwölf Dokumente. Bitte weniger Quellen auswählen.');
  if(chars>48000)throw Error('Bitte die Auswahl um '+(chars-48000).toLocaleString('de-DE')+' Zeichen kürzen.');
  return {changes,chars};
}

export function webImport(request,docs,apply,existing,cached){
  const dialog=document.createElement('dialog');
  dialog.className='knowledge kn-web kn-import';
  dialog.setAttribute('aria-labelledby','kn-web-heading');
  dialog.innerHTML=`<header><h2 id="kn-web-heading">${icon('link')} Web &amp; GitHub</h2>
    <button data-close aria-label="Schließen">${icon('x')}</button></header>
    <section>
      <label for="kn-url">Webadressen · eine pro Zeile</label>
      <textarea id="kn-url" rows="3" autocomplete="off" spellcheck="false" placeholder="https://…&#10;https://github.com/…" maxlength="15000"></textarea>
      <div class="kn-fetch-row"><small>Webseiten, README, Markdown, TXT und Releases</small>
        <button data-release hidden>${icon('plus')} Release ergänzen</button>
        <button data-fetch>${icon('refresh')} Vorschau laden</button></div>
      <div class="kn-source-list"></div>
    </section>
    <footer><span role="status">Bis zu zwölf Quellen</span>
      <button data-save disabled>Übernehmen</button></footer>`;
  document.body.append(dialog);
  const find=s=>dialog.querySelector(s),url=find('#kn-url'),load=find('[data-fetch]'),save=find('[data-save]');
  const note=find('[role=status]'),list=find('.kn-source-list');
  let rows=[],pending=false,edited=false;
  const controllers=new Set();
  function refresh(){
    save.disabled=true;
    if(pending)return;
    try{
      const {changes,chars}=sourceSelection(docs,rows);
      const n=changes.length;
      save.textContent=n>1?n+' übernehmen':changes[0]?.index>=0?'Ersetzen':'Übernehmen';
      save.disabled=!n;
      note.textContent=n?chars.toLocaleString('de-DE')+' / 48.000 Zeichen · KI-Freigabe separat':
        !rows.length?'Keine Quelle geladen.':rows.some(r=>r.selected)?'Keine Änderungen.':'Quellen auswählen.';
    }catch(error){note.textContent=error.message}
  }
  function display(card,data,single,order=0){
    const match=docs.find(d=>d.url===(existing||data.url));
    if(rows.some(r=>r.url===data.url)){
      card.textContent='Schon geladen · '+data.url;return;
    }
    const row={...data,title:match?.title||data.title,existing,selected:single||!match};
    row.order=order;
    rows.push(row);rows.sort((a,b)=>a.order-b.order);
    card.innerHTML=`<div class="kn-source-head"><label><input type="checkbox"><strong></strong></label><small></small></div>
      <details><summary></summary><div data-preview>
        <input aria-label="Titel der Quelle" maxlength="80">
        <details class="kn-diff" hidden></details>
        <textarea aria-label="Importtext" maxlength="12000"></textarea>
        <small></small>
      </div></details>`;
    const get=s=>card.querySelector(s),check=get('input[type=checkbox]'),title=get('[data-preview] input'),body=get('textarea');
    check.checked=row.selected;
    get('summary').textContent=row.url;
    get('details').open=single;
    title.value=row.title;
    body.value=row.body;
    function paint(){
      get('strong').textContent=row.title||'Ohne Titel';
      get('.kn-source-head small').textContent=!match?'Neu':match.body===row.body&&match.title===row.title&&match.url===row.url?'Identisch':'Ersetzt Fassung';
      get('[data-preview] small').textContent=(data.truncated?'Auszug · ':'')+row.body.length+' / 12.000';
      refresh();
    }
    compare(get('.kn-diff'),match,data);
    check.onchange=()=>{row.selected=check.checked;refresh()};
    title.oninput=body.oninput=()=>{
      row.title=title.value;row.body=body.value;edited=true;
      row.selected=check.checked=true;
      paint();
    };
    paint();
  }
  const release=find('[data-release]');
  release.onclick=()=>{
    const link=releaseLink(url.value);
    if(!link||existing||pending)return;
    url.value=url.value.trim()+'\n'+link;
    url.oninput();url.focus();
  };
  url.oninput=()=>{
    release.hidden=!!existing||!releaseLink(url.value);
    save.disabled=true;
    note.textContent='Vorschau neu laden.';
    list.hidden=true;
  };
  url.onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!load.hidden){e.preventDefault();load.click()}};
  load.onclick=async()=>{
    if(pending)return;
    let links;
    try{links=sourceLinks(url.value)}catch(e){note.textContent=e.message;return}
    if(edited&&!confirm('Eigene Änderungen in der Vorschau verwerfen?'))return;
    edited=false;rows=[];list.hidden=false;
    pending=save.disabled=url.disabled=release.disabled=load.disabled=true;
    const cards=links.map(link=>{
      const card=document.createElement('article');
      card.textContent=link;return card;
    });
    list.replaceChildren(...cards);
    let cursor=0,done=0;
    async function read(){
      while(dialog.open&&cursor<links.length){
        const i=cursor++,card=cards[i],controller=new AbortController();
        controllers.add(controller);
        const timer=setTimeout(()=>controller.abort(),18000);
        const issue=document.createElement('span');
        try{
          const data=await request('knowledge/import',{url:links[i]},controller.signal);
          if(dialog.open)display(card,data,links.length===1,i);
        }catch(error){
          issue.textContent=error.name==='AbortError'?'Zeitüberschreitung':error.message;
          card.replaceChildren(document.createTextNode(links[i]),issue);
        }finally{
          controllers.delete(controller);clearTimeout(timer);
          note.textContent=(++done)+' / '+links.length+' geprüft';
        }
      }
    }
    note.textContent='Quellen laden …';
    try{await Promise.all([read(),read()])}
    finally{pending=url.disabled=release.disabled=load.disabled=false;refresh()}
  };
  find('[data-close]').onclick=()=>dialog.close();
  dialog.onclose=()=>{for(const controller of controllers)controller.abort();dialog.remove()};
  save.onclick=()=>{
    if(pending||save.disabled||list.hidden)return;
    const {changes}=sourceSelection(docs,rows);
    if(!changes.length)return;
    const replaced=changes.filter(c=>c.index>=0).map(c=>docs[c.index].title);
    if(replaced.length&&!confirm('Diese Fassungen einschließlich eigener Änderungen ersetzen?\n'+replaced.join('\n')))return;
    dialog.close();
    apply(changes);
  };
  dialog.showModal();
  url.focus();
  if(existing){
    url.readOnly=true;url.value=existing;url.rows=1;
    if(cached){
      load.hidden=true;
      const card=document.createElement('article');list.append(card);display(card,cached,true);
    }else load.click();
  }
}
