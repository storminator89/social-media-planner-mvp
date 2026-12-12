import {actionIcon as icon} from './takt-icons.js';

// Keep line endings so the comparison also catches Markdown paragraph changes.
export function changes(before,after){
  if(before===after)return [];
  const lines=s=>s.match(/[^\n]*\n|[^\n]+$/g)||[];
  const a=lines(before),b=lines(after);
  let i=0,j=0,m=a.length,n=b.length;
  while(i<m&&j<n&&a[i]===b[j]){i++;j++}
  while(m>i&&n>j&&a[m-1]===b[n-1]){m--;n--}
  // Bound memory and DOM size even for pathological, mostly empty documents.
  const fallback=()=>[{old:a.slice(i,m).join(''),next:b.slice(j,n).join('')}];
  if((m-i)*(n-j)>500000||i===m||j===n)return fallback();
  const dp=Array.from({length:m-i+1},()=>new Uint16Array(n-j+1));
  for(let x=m-i-1;x>=0;x--)for(let y=n-j-1;y>=0;y--)
    dp[x][y]=a[x+i]===b[y+j]?1+dp[x+1][y+1]:Math.max(dp[x+1][y],dp[x][y+1]);
  const result=[];
  let x=0,y=0;
  while(x+i<m||y+j<n){
    if(a[x+i]===b[y+j]&&x+i<m&&y+j<n){x++;y++;continue}
    const start=x,end=y;
    while(x+i<m||y+j<n){
      if(x+i===m)y++;
      else if(y+j===n)x++;
      else if(a[x+i]===b[y+j])break;
      else if(dp[x+1][y]>=dp[x][y+1])x++;
      else y++;
    }
    result.push({old:a.slice(start+i,x+i).join(''),next:b.slice(end+j,y+j).join('')});
    if(result.length>80)return fallback();
  }
  return result;
}

function node(tag,text){
  const el=document.createElement(tag);
  el.textContent=text;
  return el;
}

export function compare(root,doc,result){
  root.replaceChildren();
  root.hidden=!doc;
  if(!doc)return;
  const blocks=changes(doc.body,result.body);
  root.append(node('summary',blocks.length?'Unterschiede zur eigenen Fassung anzeigen':'Text identisch'));
  for(const block of blocks){
    for(const [tag,label,value] of [['ins','Quelle',block.next],['del','Bisher',block.old]]){
      if(value)root.append(node(tag,label+' · '+(value.trim()?value:'Leerraum')));
    }
  }
  root.open=blocks.length>0;
}

export function checkSources(request,docs,review){
  const dialog=document.createElement('dialog');
  dialog.className='knowledge kn-web';
  dialog.setAttribute('aria-labelledby','kn-check-title');
  dialog.innerHTML=`<header><h2 id="kn-check-title">${icon('refresh')} Quellen prüfen</h2>
    <button aria-label="Schließen">${icon('x')}</button></header>
    <section class="kn-checks"></section><footer><span role="status"></span><button>Fertig</button></footer>`;
  document.body.append(dialog);
  const section=dialog.querySelector('section'),status=dialog.querySelector('[role=status]');
  const pending=new Set(),sources=docs.filter(d=>d.url);
  const rows=sources.map(doc=>{
    const row=document.createElement('div'),action=node('button','Wartet'),name=node('strong',doc.title);
    name.append(node('small',new URL(doc.url).hostname));
    action.disabled=true;
    row.append(name,action);section.append(row);
    return {doc,action};
  });
  let done=0,different=0,failed=0;
  function progress(){
    status.textContent=done+' / '+rows.length+' geprüft · '+different+' abweichend'+(failed?' · '+failed+' fehlgeschlagen':'');
  }
  async function check({doc,action}){
    const controller=new AbortController();
    pending.add(controller);
    const timer=setTimeout(()=>controller.abort(),18000);
    action.textContent='Prüfe …';
    action.disabled=true;
    try{
      const data=await request('knowledge/import',{url:doc.url},controller.signal);
      if(!dialog.open)return;
      const changed=data.body!==doc.body||data.url!==doc.url;
      if(changed)different++;
      action.textContent=changed?'Vergleichen':data.truncated?'Auszug identisch':'Text identisch';
      action.disabled=!changed;
      action.onclick=()=>review(doc,data,()=>{
        different--;action.disabled=true;action.textContent='Übernommen';progress();
      });
    }catch(error){
      if(!dialog.open)return;
      failed++;action.disabled=false;action.textContent='Erneut prüfen';
      const reason=node('small',error.name==='AbortError'?'Zeitüberschreitung':error.message);
      action.previousElementSibling.append(reason);
      action.onclick=()=>{failed--;done--;reason.remove();progress();check({doc,action})};
    }finally{
      clearTimeout(timer);pending.delete(controller);done++;progress();
    }
  }
  const queue=rows.slice();
  async function run(){while(dialog.open&&queue.length)await check(queue.shift())}
  for(const button of dialog.querySelectorAll('header button,footer button'))button.onclick=()=>dialog.close();
  dialog.onclose=()=>{for(const c of pending)c.abort();dialog.remove()};
  dialog.showModal();progress();run();run();
}
