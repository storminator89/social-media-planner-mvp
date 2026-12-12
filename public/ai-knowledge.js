import {showModels} from './ai-model.js';
import {actionIcon as icon} from './takt-icons.js';

const sections={
  company:['Firma','layers',4000,'Was macht deine Firma besonders?','## Angebot\nWas bietest du an?\n\n## Zielgruppe\nWem hilfst du und wobei?'],
  personal:['Über mich','bookmark',3000,'Was sollen Menschen über dich wissen?','## Meine Rolle\nWoran arbeitest du?\n\n## Perspektive\nWas ist dir wichtig?'],
  style:['Schreibstil','edit',2000,'Wie sollen deine Beiträge klingen?','## Ton und Ansprache\nZum Beispiel: direkt, warm, per Du.\n\n## Vermeiden\nWelche Formulierungen passen nicht zu dir?'],
  terms:['Glossar','tag',600,'Namen, Schreibweisen und Aussprache','Produktname – Aussprache\nAbkürzung – Bedeutung'],
  history:['Beiträge','layers']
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

export async function openKnowledge(request){
  if(document.querySelector('.knowledge[open]'))return;
  const dialog=element('dialog');
  dialog.className='knowledge';
  dialog.setAttribute('aria-labelledby','kn-title');
  dialog.innerHTML=`<header><h2 id="kn-title">${icon('sparkles')} KI-Wissen</h2>
    <button data-close aria-label="Schließen">${icon('x')}</button></header>
    <div class="kn-body" hidden>
      <nav aria-label="Wissensbereiche">${Object.entries(sections).map(([id,[label,g]])=>
        `<button data-section="${id}">${icon(g)}${label}<small></small></button>`).join('')}</nav>
      <section>
        <div class="kn-heading"><h3></h3><div class="kn-mode">
          <button data-mode="write">${icon('edit')}Bearbeiten</button><button data-mode="read">${icon('eye')}Ansicht</button>
        </div></div>
        <div class="kn-editor">
          <div class="kn-tools">${tools.map(([symbol,name],i)=>`<button data-tool="${i}" title="${name}" aria-label="${name}">${symbol}</button>`).join('')}
            <span>Markdown</span></div>
          <textarea spellcheck="true" dir="auto"></textarea>
          <div class="kn-preview" hidden></div>
        </div>
        <div class="kn-count"><span></span><output></output></div>
        <div class="kn-history" hidden>
          <label><input type="checkbox" role="switch">Aus meinen Beiträgen lernen</label>
          <p>Bei jedem Textauftrag erhält die KI die fünf neuesten unterschiedlichen Veröffentlichungen aus Takt als Stilbeispiele. Pro Beitrag bis zu 650 Zeichen.</p>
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
  const area=find('textarea'),toggle=find('input'),status=find('[role=status]'),save=find('[data-save]');
  let current='company',reading=false,saving=false,notes,version,original,examples;
  const dirty=()=>!!notes&&original!==JSON.stringify(notes);
  function close(){
    if(!saving&&(!dirty()||confirm('Ungespeicherte Änderungen verwerfen?')))dialog.close();
  }
  dialog.oncancel=e=>{e.preventDefault();close()};
  dialog.onclose=()=>dialog.remove();
  find('[data-close]').onclick=close;
  dialog.showModal();
  try{
    ({notes,version}=await request('knowledge'));
  }catch(e){
    status.textContent=e.message;
    save.textContent='Erneut versuchen';save.disabled=false;
    save.onclick=()=>{dialog.close();openKnowledge(request)};
    return;
  }
  if(!dialog.open)return;
  original=JSON.stringify(notes);
  find('.kn-body').hidden=false;
  toggle.checked=notes.history;
  const analyse=find('[data-analyse]'),picker=find('select');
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
    if(!examples.length&&!partial)posts.append(element('p','Sobald du über Takt veröffentlichst, erscheinen hier deine Beispiele.'));
    for(const {channel,excerpt} of examples){
      const row=element('article');
      row.append(element('strong',channel),element('p',excerpt));
      posts.append(row);
    }
    if(!examples.length)return;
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
    if(pending||saving)return;
    pending=new AbortController();
    const timer=setTimeout(()=>pending?.abort(),90000);
    find('.kn-body').inert=true;save.disabled=true;
    status.textContent='Stil wird analysiert …';
    try{
      const data={kind:'style',prompt:'Erstelle aus diesen Veröffentlichungen eine kurze Stilanleitung mit maximal 600 Zeichen.',source:JSON.stringify(examples)};
      const {result}=await request('generate',data,pending.signal,picker);
      const next=[notes.style.trim(),result.text].filter(Boolean).join('\n\n');
      if(next.length>sections.style[2])throw Error('Zu wenig Platz. Bitte kürze deinen Schreibstil vor der Analyse.');
      notes.style=next;reading=false;show('style');
      area.scrollTop=area.scrollHeight;
      status.textContent='Stilvorschlag ergänzt · prüfen und speichern';
    }catch(e){status.textContent=e.name==='AbortError'?'Analyse abgebrochen.':e.message;save.disabled=!dirty()}
    finally{clearTimeout(timer);pending=null;find('.kn-body').inert=false}
  };
  function update(){
    save.disabled=!dirty();
    analyse.disabled=!notes.history;
    status.textContent=dirty()?'Ungespeicherte Änderungen':'Gespeicherte Angaben gehen bei KI-Aufträgen an den Anbieter.';
    for(const b of all('[data-section]')){
      const id=b.dataset.section;
      b.querySelector('small').textContent=id==='history'?(notes.history?'An':'Aus'):notes[id].trim()?'✓':'';
    }
    find('output').textContent=area.value.length+' / '+area.maxLength;
  }
  function show(id){
    current=id;
    const history=id==='history';
    if(history&&!examples)void loadExamples();
    for(const b of all('[data-section]'))b.setAttribute('aria-pressed',String(b.dataset.section===id));
    find('h3').textContent=sections[id][0];
    for(const el of all('.kn-editor,.kn-mode,.kn-count'))el.hidden=history;
    find('.kn-history').hidden=!history;
    if(!history){
      const [label,,limit,question,placeholder]=sections[id];
      area.setAttribute('aria-label',label);
      area.value=notes[id];area.maxLength=limit;area.placeholder=placeholder;
      area.hidden=find('.kn-tools').hidden=reading;
      find('.kn-preview').hidden=!reading;
      if(reading)find('.kn-preview').replaceChildren(preview(area.value||'Noch keine Angaben.'));
      for(const b of all('[data-mode]'))b.setAttribute('aria-pressed',String(reading===(b.dataset.mode==='read')));
      find('.kn-count span').textContent=id==='terms'?'Auch für Stimme und Transkription':question;
    }
    update();
  }
  area.oninput=()=>{notes[current]=area.value;update()};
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
    if(saving||pending||!dirty())return;
    saving=true;save.disabled=true;find('.kn-body').inert=true;status.textContent='Speichern …';
    try{
      ({version}=await request('knowledge',{notes,version}));
      original=JSON.stringify(notes);update();
      status.textContent='Gespeichert · aktiv ab der nächsten Anfrage';
    }catch(e){status.textContent=e.message;save.disabled=false}
    finally{saving=false;find('.kn-body').inert=false}
  };
  dialog.onkeydown=e=>{
    if(saving||!(e.ctrlKey||e.metaKey))return;
    const key=e.key.toLowerCase();
    if(key==='s'){e.preventDefault();save.click()}
    if(e.target===area&&['b','i'].includes(key)){e.preventDefault();format(key==='b'?1:2)}
  };
  show(current);
}
