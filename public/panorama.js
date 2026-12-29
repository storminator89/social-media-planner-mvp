import './comment-alerts.js';
import {installPlanTimeline} from './plan-timeline.js';
import {installMotion,dissolveSky} from './motion.js';
import {installComposerShelf} from './composer-shelf.js';
import {decorateSky} from './scenery.js';
import {installAIDesk} from './ai-desk.js';
import {attachLandscape} from './horizon.js';
import {actionIcon as icon,createActionIcon,channelIconName} from './takt-icons.js';

// All links are same-origin. Keep the planner's existing view buttons so that
// switching sections doesn't discard unfinished input in the launchpad.
const primary=[
  ['home','Übersicht','grid'],['calendar','Planung','calendar'],['drafts','Entwürfe','file'],
  ['queue','Queue','layers'],['backlog','Inhalte','copy'],['studio.html','Studio','sparkles']
];
const more=[
  ['media','Medien','image'],['comments.html','Kommentare','inbox'],
  ['connections','Verbindungen','link'],['ideas','Ideen','edit'],
  ['archive','Archiv','archive'],['insights','Statistik','chart']
];
const tools=[
  ['team.html','Kunden & Freigaben','check-circle'],
  ['performance.html','Beitragsleistung','heart'],['post-groups.html','Kanalstatus','layers'],
  ['automation.html#mcp','MCP & API','settings']
];
const sceneTimes={
  calendar:1080,list:1080,drafts:411,queue:1215,backlog:940,media:1010,archive:10,
  ideas:460,connections:1118,insights:1310,studio:1145,comments:430,performance:1300,team:1015,
  'post-groups':1185,automation:1355,linkedin:855,meta:975,'pinterest-publish':1085,
  mastodon:380,'mastodon-publish':410,'social-publish':1098,'reddit-publish':475,
  'bluesky-publish':780,'tiktok-upload':1250
};
const motifs={
  calendar:'sail',list:'sail',drafts:'balloon',queue:'bridge',backlog:'town',media:'sail',
  ideas:'balloon',archive:'town',connections:'beacon',insights:'stars',studio:'stars',
  comments:'town',team:'bridge',performance:'stars','post-groups':'bridge',automation:'stars'
};
const file=location.pathname.split('/').pop().replace(/\.html$/,'');
const planner=document.getElementById('main');
const root=document.body;
if(!planner)root.dataset.tool=file;
const heading=document.querySelector('main > :is(.page-heading,.performance-heading,.studio-heading,.page-header)');

function link([key,text,glyph],withIcon=true){
  const href=key.includes('.html')?'/'+key:'/#'+key;
  const item=document.createElement('a');
  item.setAttribute('href',href);
  item.className='nav-item';
  if(withIcon)item.innerHTML=icon(glyph);
  item.append(text);
  if(href.split(/[?#]/)[0]===location.pathname)item.setAttribute('aria-current','page');
  return item;
}

function standaloneNav(){
  root.classList.add('satellite');
  let bar=document.querySelector('body > header');
  if(!bar){
    bar=document.createElement('header');
    bar.innerHTML='<a class="brand" href="/#home" aria-label="Takt Übersicht"><span aria-hidden="true"><i></i><i></i><i></i></span>takt.</a>';
    bar.append(heading.querySelector('.back'));
    root.prepend(bar);
  }
  bar.classList.add('sky-bar');
  const nav=document.createElement('nav');
  nav.setAttribute('aria-label','Hauptnavigation');
  nav.className='sky-nav';
  nav.append(...primary.map(item=>link(item,false)));
  const menu=document.createElement('details');
  menu.className='sky-more';
  menu.innerHTML='<summary>Mehr '+icon('chevron-down')+'</summary><div class="orbit-menu"></div>';
  const items=menu.lastElementChild;
  for(const entry of primary){
    const a=link(entry);
    a.classList.add('compact-route');
    items.append(a);
  }
  items.append(...[...more,...tools].map(entry=>link(entry)));
  nav.append(menu);
  bar.querySelector('.brand').after(nav);
  document.addEventListener('click',event=>{
    if(!menu.contains(event.target)||event.target.closest('a'))menu.open=false;
  });
  document.addEventListener('keydown',event=>{
    if(menu.open&&event.key==='Escape'){
      menu.open=false;
      menu.querySelector('summary').focus();
    }
  });
  menu.addEventListener('focusout',event=>{
    if(event.relatedTarget&&!menu.contains(event.relatedTarget))menu.open=false;
  });
}

// The existing select remains the single source of truth for filtering,
// including keyboard changes, resets, and navigation from the queue.
function installLens(){
  const select=document.querySelector('#channel-filter');
  const group=document.querySelector('#network-lens');
  const label=document.querySelector('.filter-label');
  const grid=document.createElement('div');
  grid.className='lens-track';
  group.replaceChildren(grid);
  let keys='';
  const update=()=>{
    group.hidden=!['calendar','list','drafts','backlog','queue','archive'].includes(root.dataset.plannerView);
    label.textContent=!group.hidden&&select.value!=='all'?select.selectedOptions[0]?.label||'Filter':'Filter';
    if(group.hidden)return;
    const items=[...select.options];
    const signature=JSON.stringify(items.map(item=>[item.value,item.label]));
    if(signature!==keys){
      keys=signature;
      grid.replaceChildren(...items.map(({label,value})=>{
        const item=document.createElement('button');
        item.type='button';
        item.value=value;
        if(value!=='all')item.append(createActionIcon(channelIconName(value)));
        item.append(label);
        return item;
      }));
    }
    for(const button of grid.children)button.setAttribute('aria-pressed',String(button.value===select.value));
  };
  grid.addEventListener('keydown',event=>{
    if(event.altKey||event.metaKey||event.ctrlKey||event.shiftKey)return;
    const buttons=[...grid.children];
    const index=buttons.indexOf(event.target);
    const target={ArrowLeft:index-1,ArrowRight:index+1,ArrowUp:index-2,ArrowDown:index+2,
      Home:0,End:buttons.length-1}[event.key];
    if(target==null)return;
    event.preventDefault();
    buttons[target]?.focus();
  });
  grid.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button)return;
    select.value=select.value===button.value?'all':button.value;
    select.dispatchEvent(new Event('change',{bubbles:true}));
  });
  new MutationObserver(update).observe(select,{childList:true});
  select.addEventListener('change',update);
  update();
}

function createBackdrop(){
  const backdrop=document.createElement('div');
  backdrop.className='sky-landscape';
  backdrop.setAttribute('aria-hidden','true');
  backdrop.innerHTML='<canvas></canvas><i></i>';
  return backdrop;
}

// Paint only while a dialog is visible. Its landscape uses the same palette as
// the underlying workspace and doesn't intercept editor clicks or keystrokes.
function dialogScenes(){
  if(typeof ResizeObserver==='undefined')return;
  const scenes=new WeakMap();
  new MutationObserver(records=>{
    for(const {target} of records){
      if(!target.matches('dialog'))continue;
      const current=scenes.get(target);
      if(!target.open){
        current?.landscape.destroy();
        current?.backdrop.remove();
        scenes.delete(target);
      }else if(!current){
        const header=target.querySelector('.composer-head,.info-head');
        if(!header)continue;
        const backdrop=createBackdrop();
        header.prepend(backdrop);
        const landscape=attachLandscape(backdrop.firstElementChild,backdrop.lastElementChild,{panorama:true});
        landscape.paint(sceneTimes[root.dataset.plannerView]??1098);
        scenes.set(target,{backdrop,landscape});
      }
    }
  }).observe(root,{attributes:true,attributeFilter:['open'],subtree:true});
}

function mountScenes(){
  const backdrop=createBackdrop();
  const canvas=backdrop.firstElementChild;
  const dial=backdrop.lastElementChild;
  let landscape,previous;
  function paint(){
    const view=planner?root.dataset.plannerView:file;
    if(previous===view)return;
    previous=view;
    if(!view||view==='home'){
      landscape?.destroy();
      landscape=null;
      backdrop.remove();
      heading.classList.remove('panoramic');
      return;
    }
    heading.classList.add('panoramic');
    if(!landscape){
      heading.prepend(backdrop);
      if(typeof ResizeObserver==='undefined')return;
      landscape=attachLandscape(canvas,dial,{panorama:true,transition:dissolveSky});
    }
    decorateSky(backdrop,motifs[view]||'beacon');
    landscape.paint(sceneTimes[view]??sceneTimes.connections);
  }
  if(planner)new MutationObserver(paint).observe(root,{attributes:true,attributeFilter:['data-planner-view']});
  paint();
}

if(heading){
  if(planner){
    const channels=document.querySelector('.orbit-menu .sidebar-channel-filter');
    channels.before(...tools.map(entry=>link(entry)));
    document.querySelector('#more-manage').parentNode.append(...tools.map(entry=>link(entry)));
    installLens();
    installComposerShelf();
    installPlanTimeline(document.getElementById('content'));
    dialogScenes();
  }else{
    if (heading.classList.contains('page-heading') && file !== 'automation') root.classList.add('publisher-view');
    standaloneNav();
    if(file==='mastodon-publish'){
      const mark=createActionIcon('mastodon');
      mark.classList.add('provider-icon');
      heading.querySelector('h1').before(mark);
    }
    const cover=document.querySelector('#studio-cover');
    if(cover&&typeof ResizeObserver!=='undefined'){
      const backdrop=createBackdrop();
      cover.append(backdrop);
      attachLandscape(backdrop.firstElementChild,backdrop.lastElementChild,{panorama:true}).paint(sceneTimes.studio);
    }
  }
  mountScenes();
}

installAIDesk();
installMotion();
