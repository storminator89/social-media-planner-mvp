import {homeDeleteButton} from './home-overview.js';
import {CHANNELS} from './data-client/planner-targets.mjs';
import {actionIcon,channelIconName} from './takt-icons.js';
import {homeDeliveries} from './home-delivery.js';
import {readHomeAccounts} from './home-accounts.js';

const names=new Map(CHANNELS.map(channel=>[channel.id,channel.name]));
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const labels={
  rejected:'Versand abgelehnt',blocked:'Versand blockiert',unconfirmed:'Ausgang offen',
  expired:'Versandfrist abgelaufen',waiting:'Übergabe fällig',inbox:'Im TikTok-Postfach',
  renew:'Freigabe abgelaufen',choose:'Facebook-Seite wählen'
};
const filters={all:'Alle',attention:'Prüfen',account:'Konten',waiting:'Übergabe'};
const pageSize=3;

export function homeProviders(state){
  const channels=new Map(state.channels.filter(c=>c.enabled!==false).map(c=>[c.id,c.platform??c.id]));
  const platforms=new Set();
  for(const post of state.posts){
    if(!['draft','scheduled'].includes(post.status))continue;
    for(const id of post.channels){
      const provider=channels.get(id);
      if(names.has(provider))platforms.add(provider);
    }
  }
  return [...platforms];
}

function orderedTasks(state,journal,accounts,now){
  const deliveries=homeDeliveries(state,journal,now);
  const attention=deliveries.filter(item=>item.kind==='attention');
  const grants=accounts.map(account=>({...account,kind:'account',title:names.get(account.provider)}));
  return [...attention,...grants,...deliveries.filter(item=>item.kind==='waiting')];
}

function taskMarkup(task,index,formatter){
  const {kind,state,provider,channelName,title,href,recordedAt}=task;
  const account=kind==='account';
  const date=recordedAt&&Number.isFinite(Date.parse(recordedAt))?formatter.format(new Date(recordedAt)):'';
  const details=[!account&&channelName,labels[state],date].filter(Boolean).join(' · ');
  const action=account?'Konto öffnen':href?'Beleg prüfen':'Zur Queue';
  const element=href?'a':'button';
  const target=href?'href="'+escape(href)+'"':'type="button"';
  return `<li><${element} ${target} class="home-task" data-home-task="${kind}" data-home-index="${index}">
    <span class="home-task-logo">${actionIcon(channelIconName(provider))}</span>
    <span class="home-task-copy"><strong>${escape(title)}</strong><small>${escape(details)}</small></span>
    <span class="home-task-action"><span>${action}</span>${actionIcon('chevron-right')}</span>
  </${element}>${kind==='waiting'&&task.postId?homeDeleteButton(task.postId,title):''}</li>`;
}

function renderPanel({tasks,filter,limit,loading,incomplete,timeZone}){
  const count=tasks.length;
  const groups=Object.keys(filters).map(key=>[key,key==='all'?count:tasks.filter(item=>item.kind===key).length]);
  const tabs=count>pageSize && groups.filter(([,size])=>size).length>2?
    groups.filter(([,size])=>size).map(([key,size])=>
      `<button type="button" data-home-filter="${key}" aria-pressed="${filter===key}">${filters[key]} <span>${size}</span></button>`
    ).join(''):'';
  const rows=tasks.map((task,index)=>({task,index})).filter(({task})=>filter==='all'||filter===task.kind);
  const formatter=new Intl.DateTimeFormat('de-DE',{timeZone,day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
  const more=rows.length>limit;
  const title=loading?'Wird geprüft …':count?'Offen':'Versand';
  const header=`<div class="home-actions-heading">
    <h2 id="home-actions-title">${actionIcon('inbox')}${title}${count?` <span>${count}</span>`:''}</h2>
    <div class="home-action-tools">
      <button type="button" class="button quiet" data-home-journal>${actionIcon('list')}Verlauf</button>
      <button type="button" class="icon-button" data-home-refresh aria-label="Aufgaben aktualisieren" title="Aktualisieren" aria-disabled="${loading}">${actionIcon('refresh')}</button>
    </div>
  </div>`;
  return header+
    (incomplete?`<p class="home-incomplete" data-home-incomplete role="status">${actionIcon('alert')}Versandverlauf unvollständig</p>`:'')+
    (tabs?`<div class="home-task-filters" role="group" aria-label="Offene Aufgaben filtern">${tabs}</div>`:'')+
    (count?`<ul id="home-task-list">${rows.slice(0,limit).map(({task,index})=>taskMarkup(task,index,formatter)).join('')}</ul>`:'')+
    (rows.length>pageSize?`<button type="button" class="button quiet home-task-more" data-home-more aria-controls="home-task-list" aria-expanded="${limit>pageSize}">
      ${more?'Weitere anzeigen · '+(rows.length-limit):'Weniger anzeigen'}${actionIcon(more?'chevron-down':'chevron-up')}</button>`:'');
}

// A short-lived, read-only view of the current plan. A late refresh cannot
// replace another screen or provide evidence for starting an upload.
export function createHomeActions({siteOrigin,readJournal,readAccounts=readHomeAccounts,now=Date.now,onOpen}){
  let root,plan,providers,controller,completedAt,filter,limit,rows=[],journal,accounts=[];
  function hide(){
    controller?.abort();
    controller=null;
    root=null;
    plan=null;
    providers=[];
    completedAt=null;
    rows=[];
    journal=null;
    accounts=[];
  }
  function draw(){
    if(!root)return;
    const active=root.ownerDocument.activeElement;
    const restore=root.contains(active)&&['data-home-refresh','data-home-journal'].find(attr=>active?.hasAttribute(attr));
    const loading=!!controller;
    rows=loading?[]:orderedTasks(plan,journal,accounts,now());
    const incomplete=!loading&&(!journal||!!journal.errors?.length||journal.historyPartial||journal.schedule?.hasMore);
    root.setAttribute('aria-busy',String(loading));
    root.innerHTML=renderPanel({tasks:rows,filter,limit,loading,incomplete,timeZone:plan.settings.timezone});
    root.hidden=false;
    if(restore)root.querySelector('['+restore+']')?.focus({preventScroll:true});
  }
  async function refresh(){
    if(!root||controller||!providers?.length)return;
    const request=controller=new AbortController();
    const snapshot=plan;
    filter='all';
    limit=pageSize;
    draw();
    const results=await Promise.allSettled([
      readJournal(snapshot,providers),
      siteOrigin?readAccounts(providers,{siteOrigin,signal:request.signal,now}):[]
    ]);
    if(controller!==request||request.signal.aborted||snapshot!==plan)return;
    controller=null;
    completedAt=now();
    journal=results[0].value;
    accounts=results[1].value??[];
    draw();
  }
  function show(node,state){
    if(!node||!state){hide();return;}
    if(plan!==state){
      hide();
      plan=state;
      providers=homeProviders(state);
    }
    root=node;
    if(!providers.length){root.hidden=true;return;}
    if(!controller&&(completedAt===null||now()-completedAt>=60000))return refresh();
    draw();
  }
  function click(event,state){
    const button=event.target.closest('button');
    if(!button||!root?.contains(button)||state!==plan)return;
    if(button.hasAttribute('data-home-refresh'))return void refresh();
    if(button.hasAttribute('data-home-journal'))return onOpen({kind:'journal'});
    if(controller)return;
    const {homeFilter,homeIndex}=button.dataset;
    if(Object.hasOwn(filters,homeFilter)){
      filter=homeFilter;
      limit=pageSize;
      draw();
      root.querySelector('[data-home-filter="'+filter+'"]')?.focus({preventScroll:true});
    }else if(button.hasAttribute('data-home-more')){
      const size=rows.filter(task=>filter==='all'||task.kind===filter).length;
      const previous=limit;
      limit=size>limit?limit+10:pageSize;
      draw();
      const items=root.querySelectorAll('[data-home-task]');
      (items[limit>previous?previous:0]??root.querySelector('[data-home-more]'))?.focus();
    }else if(/^\d+$/.test(homeIndex)&&rows[homeIndex]){
      onOpen(rows[homeIndex]);
    }
  }
  return {show,hide,refresh,click};
}
