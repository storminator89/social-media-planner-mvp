import {brandStyles,styleDefaults} from './workflows/brand-identity.mjs';
import {inspectArt,voiceStudy,contrastInk} from './brand-style.js';
import {showModels} from './ai-model.js';
import {withoutBrand} from './ai-brands.js';
import {action,node,field,choose,input} from './editorial-ui.js';

const labels={tone:'Ton',address:'Ansprache',rhythm:'Satzlänge',icons:'Emojis',motif:'Bildwelt',light:'Licht'};
const fallback=['#46349a','#ffb46e','#ffede7','#e8e5ff'];
export function brandEditor(root,{brandId,name,notes,change,mode,request,transport,setBusy,status}){
  let values=structuredClone(notes.identity??styleDefaults());
  const picture=node('img');picture.alt='Referenzbild';
  const swatches=node('div','dna-swatches');
  const cover=node('div','dna-board');
  const caption=node('strong','',name||'Deine Marke');
  const hint=node('span');
  const visual=node('div','dna-art');
  visual.append(node('b'),node('i'),node('span'));
  visual.setAttribute('aria-hidden','true');
  cover.append(caption,hint,visual,picture);
  const buttons=node('div','dna-bar');
  const file=node('input');file.type='file';file.accept='image/jpeg,image/png,image/webp';file.hidden=true;
  const colors=node('div','dna-block');
  const textBox=input('visual',values.visual,'Motive, Perspektive, Komposition …',1000,3);
  const avoid=input('avoid',values.avoid,'Wörter, Motive oder Stile …',480,2);
  const ai=node('div','dna-bar');
  const model=node('select');
  const withAI=action('Bildstil ableiten',()=>work(async signal=>{
    if(!picture.hasAttribute('src'))return;
    if(!confirm('Das angezeigte Bild in verkleinerter Form an das gewählte KI-Modell senden?'))return;
    const {result}=await transport('describe',{image:picture.src,purpose:'brand'},signal,model,withoutBrand());
    if(!root.isConnected)return;
    const suggested=[textBox.value.trim(),result.text.trim()].filter(Boolean).join('\n\n');
    if(suggested.length>textBox.maxLength)throw Error('Bitte die Bildsprache vor der Analyse kürzen.');
    textBox.value=values.visual=suggested;update();status.textContent='Bildsprache prüfen und speichern.';
  },'Bildstil wird analysiert …'),'sparkles');
  ai.hidden=picture.hidden=true;ai.append(model,withAI);
  const fromPosts=node('div','dna-sample');
  const controls={};
  function board(){
    const colors=values.palette.length?values.palette:fallback;
    cover.style.backgroundColor=colors[0];cover.style.color=contrastInk(colors[0]);
    cover.style.setProperty('--dna-2',colors[1]||'#fff');
    cover.style.setProperty('--dna-3',colors[2]||colors[0]);
    cover.style.setProperty('--dna-4',colors[3]||'#ffffff96');
    hint.textContent=[values.tone!=='neutral'?brandStyles.tone[values.tone]:'',
      values.motif!=='neutral'?brandStyles.motif[values.motif]:'',
      values.palette.length?values.palette[0].toUpperCase():'Farbvorschau'].filter(Boolean).join(' · ');
  }
  function update(){
    board();
    if(JSON.stringify(values)===JSON.stringify(styleDefaults()))delete notes.identity;
    else notes.identity=structuredClone(values);
    change();
  }
  async function work(task,label){
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),90000);
    if(!setBusy(controller)){clearTimeout(timer);return}
    status.textContent=label;
    try{await task(controller.signal)}
    catch(e){status.textContent=e.name==='AbortError'?'Vorgang abgebrochen.':e.message}
    finally{clearTimeout(timer);setBusy(null)}
  }
  const selects=node('div','dna-fields');
  for(const [key,choices] of Object.entries(brandStyles)){
    const select=choose(Object.entries(choices),values[key],labels[key]);
    select.onchange=()=>{values[key]=select.value;update()};
    controls[key]=select;
    selects.append(field(labels[key],select));
  }
  const add=action('Farbe',()=>{
    values.palette.push(fallback[values.palette.length]??'#202032');update();paint();
    swatches.querySelector(':scope > div:last-child label input')?.focus();
  },'plus');
  function paint(){
    board();swatches.replaceChildren();
    add.hidden=values.palette.length>=6;
    for(const [i,hex] of values.palette.entries()){
      const cell=node('div');
      const label=node('label');
      const input=node('input');input.type='color';input.value=hex;
      const name=i?'Farbe '+(i+1):'Akzentfarbe';
      input.setAttribute('aria-label',name);
      const code=node('span','',hex.toUpperCase());
      label.style.backgroundColor=hex;label.style.color=contrastInk(hex);
      input.oninput=()=>{
        label.style.backgroundColor=input.value;label.style.color=contrastInk(input.value);
        values.palette[i]=input.value;code.textContent=input.value.toUpperCase();update();
      };
      label.append(input,code);cell.append(label);
      const tools=node('div');
      if(i){
        const swap=action('',()=>{
          [values.palette[0],values.palette[i]]=[values.palette[i],values.palette[0]];paint();update();
        },'arrow-left');
        swap.title=name+' als Akzent';swap.setAttribute('aria-label',swap.title);tools.append(swap);
      }else tools.append(node('small','','Akzent'));
      const remove=action('',()=>{values.palette.splice(i,1);paint();update()},'x');
      remove.title=name+' entfernen';remove.setAttribute('aria-label',remove.title);tools.append(remove);
      cell.append(tools);swatches.append(cell);
    }
    for(const k in controls)controls[k].value=values[k];
  }
  const clearPic=action('Bild schließen',()=>{picture.removeAttribute('src');picture.hidden=clearPic.hidden=ai.hidden=true},'x');
  clearPic.hidden=true;
  file.onchange=()=>{
    if(!file.files[0])return;
    const upload=file.files[0];file.value='';
    void work(async signal=>{
      const study=await inspectArt(upload);
      if(!root.isConnected||signal.aborted)return;
      values.palette=study.palette;values.light=study.light;
      picture.src=study.image;picture.hidden=clearPic.hidden=false;
      paint();update();
      status.textContent='Farben lokal ermittelt. Das Bild bleibt auf diesem Gerät.';
      ai.hidden=true;
      try{
        const account=await request('status',undefined,signal);
        if(!signal.aborted&&account.enabled&&account.choices?.text?.length){
          showModels(model,account,'text');model.setAttribute('aria-label','Modell für Bildstil');ai.hidden=false;
        }
      }catch{ /* A local palette does not require an AI account. */ }
    },'Farben bestimmen …');
  };
  buttons.append(action('Farben aus Bild',()=>file.click(),'image'),add,clearPic,file);
  colors.append(buttons,swatches,ai);
  textBox.oninput=()=>{values.visual=textBox.value;update()};
  avoid.oninput=()=>{values.avoid=avoid.value;update()};
  const writing=node('div','dna-bar');
  if(brandId){
    writing.append(action('Aus Beiträgen lernen',()=>work(async signal=>{
      const {examples}=await request('knowledge/examples',undefined,signal);
      const result=voiceStudy(examples);
      if(!result)throw Error('Noch keine bestätigten Beiträge für diese Marke.');
      const {mean,count,traits}=result;
      const labels=Object.entries(traits).filter(([,v])=>v!=='neutral').map(([key,v])=>brandStyles[key][v]);
      const use=action('Übernehmen',()=>{
        for(const [key,v] of Object.entries(traits))if(v!=='neutral')values[key]=v;
        fromPosts.replaceChildren();paint();update();
      },'check');
      fromPosts.replaceChildren(node('strong','',labels.join(' · ')),
        node('small','',count+(count===1?' Beitrag':' Beiträge')+' · Ø '+mean+' Wörter pro Satz'),use);
      status.textContent='Lokal aus deiner Auswahl abgeleitet.';
    },'Beiträge lesen …'),'layers'));
  }
  writing.append(action('Schreibstil',()=>mode('style'),'edit'));
  const reset=action('Zurücksetzen',()=>{
    if(!confirm('Markenprofil zurücksetzen? Der Schreibstil und die Dokumente bleiben erhalten.'))return;
    values=styleDefaults();textBox.value=avoid.value='';clearPic.click();fromPosts.replaceChildren();paint();update();
  },'undo');
  root.replaceChildren(cover,colors,selects,writing,fromPosts,field('Bildsprache',textBox),field('Vermeiden',avoid),reset);
  paint();
}
