import {signalNames,detectSignals,frequentTopics,fitsSignal,previewText} from './inbox-signals.js';
import {communityTopics} from './workflows/community-topics.mjs';
import {action,node,editorialDialog,field,input} from './editorial-ui.js';
import {showModels,modelHeader} from './ai-model.js';
import {withoutBrand} from './ai-brands.js';

const labels={interest:'Kaufinteresse',concern:'Kritik',question:'Fragen'};
const icons={interest:'heart',concern:'alert',question:'help'};
function mark(entry){
  const area=entry.row.querySelector('.inbox-mark');
  area.replaceChildren();
  for(const [key,name] of Object.entries(signalNames)){
    if(!entry.signals[key])continue;
    const label=node('span','signal-'+key,name);
    label.title=entry.checked?'Mit KI geprüft':'Lokaler Hinweis anhand des Textes';
    area.append(label);
  }
  if(entry.checked)area.append(node('span','signal-ai','KI'));
  area.hidden=!area.childElementCount;
}

export function enrichComment(row,comment){
  const area=node('span','inbox-mark');
  row.querySelector('.inbox-byline').append(area);
  const entry={row,comment,signals:detectSignals(comment.text)};
  mark(entry);return entry;
}

export function createSignalUI({host,refresh,entries}){
  const requested=new URLSearchParams(location.search).get('signal');
  let selection=Object.hasOwn(signalNames,requested)?requested:'',account=null;
  const filters=node('div','signal-picks');
  filters.setAttribute('role','group');filters.setAttribute('aria-label','Hinweise aus dem Kommentartext');
  const more=node('div','signal-questions');
  const buttons=new Map();
  function select(key){
    selection=key===selection?'':key;
    refresh();
  }
  for(const [key,title] of Object.entries(labels)){
    const chip=action(title,()=>select(key),icons[key]);
    chip.append(node('b'));chip.dataset.signal=key;
    buttons.set(key,chip);filters.append(chip);
  }
  const ai=action('Mit KI prüfen',check,'sparkles');
  ai.hidden=true;filters.append(ai);
  const note=node('div','signal-note');
  note.setAttribute('role','status');
  host.append(filters,more,note);
  let groupKey='';
  function update(visible){
    host.hidden=!entries().length;
    for(const [key,chip] of buttons){
      chip.setAttribute('aria-pressed',String(selection===key));
      chip.querySelector('b').textContent=String(visible.filter(e=>e.signals[key]).length);
    }
    const rows=visible.filter(e=>!e.row.hidden&&e.comment.text);
    ai.disabled=!rows.length;
    const topics=frequentTopics(visible.map(e=>e.signals));
    if(Object.hasOwn(communityTopics,selection)&&!topics.some(t=>t.id===selection)){
      topics.unshift({id:selection,title:communityTopics[selection],count:visible.filter(e=>fitsSignal(e.signals,selection)).length});
    }
    const key=JSON.stringify([topics,selection]);
    if(groupKey===key)return;
    groupKey=key;more.replaceChildren();more.hidden=!topics.length;
    if(topics.length){
      more.append(node('strong','','Häufige Fragen'));
      for(const {title,count,id} of topics){
        const chip=action(title+' · '+count,()=>select(id));
        chip.dataset.topic=id;
        chip.setAttribute('aria-pressed',String(id===selection));more.append(chip);
      }
      if(topics.some(t=>t.id===selection)){
        const link=node('a','','Serie erstellen');
        link.href='/#faq='+selection;
        more.append(link);
      }
    }
  }
  function check(){
    const snapshot=entries();
    const rows=snapshot.filter(e=>!e.row.hidden&&e.comment.text?.trim()).slice(0,12);
    if(!rows.length)return;
    const {dialog,main,tools,run,message,panel}=editorialDialog('Kommentare prüfen');
    panel([]);
    const model=node('select');showModels(model,account,'text');
    if(!model.hidden)main.append(field('Modell',model));
    main.append(node('small','','Bis zu zwölf sichtbare Texte gehen an das gewählte KI-Modell. Prüfe persönliche Angaben. Leere Felder werden übersprungen.'));
    const fields=rows.map(({comment},index)=>{
      const box=input('comment'+index,previewText(comment.text).slice(0,1200).toWellFormed(),'',1200,2);
      main.append(field('Kommentar '+(index+1),box));
      return box;
    });
    const selected=()=>rows.map((entry,i)=>({entry,text:fields[i].value.trim()})).filter(e=>e.text);
    const send=action('Jetzt prüfen',()=>run(async()=>{
      if(snapshot!==entries())throw Error('Kommentare aktualisiert. Bitte Auswahl erneut öffnen.');
      const current=selected();
      if(!current.length)throw Error('Wähle mindestens einen Kommentar.');
      const reply=await fetch('/api/ai/generate',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
        signal:AbortSignal.timeout(70000),headers:{'X-Planner-Request':'1','Content-Type':'application/json',...withoutBrand(),...modelHeader(model)},
        body:JSON.stringify({kind:'triage',source:current.map(item=>item.text)})});
      const data=await reply.json();
      if(!reply.ok)throw Error(data.error?.message||'Prüfung nicht möglich.');
      if(snapshot!==entries()||data.result?.items?.length!==current.length)
        throw Error('Zuordnung nicht mehr eindeutig. Bitte erneut öffnen.');
      data.result.items.forEach((signals,i)=>{
        const {entry}=current[i];
        entry.signals=signals;entry.checked=true;mark(entry);
      });
      refresh();note.textContent=current.length+(current.length===1?' Text':' Texte')+' mit KI geprüft · bis zum Neuladen';
      dialog.close();
    },'KI prüft …'),'sparkles','primary');
    const changed=()=>{
      const count=selected().length;
      send.disabled=!count;message(count+(count===1?' Text':' Texte')+' · eine KI-Anfrage');
    };
    fields.forEach(box=>box.oninput=changed);
    tools.append(send);changed();
  }
  return {
    restore(previous){
      for(const row of entries()){
        const before=previous.get(row.key);
        if(before&&before.comment.text===row.comment.text){row.signals=before.signals;row.checked=true;mark(row)}
      }
    },
    configure(data){account=data;ai.hidden=!data.enabled},
    matches:e=>fitsSignal(e.signals,selection),
    update,
    get active(){return !!selection},
    reset(clear){if(clear)selection='';note.textContent='';host.hidden=true}
  };
}
