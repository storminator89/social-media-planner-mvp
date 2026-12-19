// Animate deliberate navigation, never background updates or autosaves.
const ease='cubic-bezier(.2,.8,.2,1)';
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const playing=new Set();

function animate(el,frames,duration=320,delay=0){
  if(!el?.animate||reduced.matches||document.hidden||!el.getClientRects().length)return;
  const animation=el.animate(frames,{duration,easing:ease,delay,fill:'backwards'});
  playing.add(animation);
  animation.oncancel=animation.onfinish=()=>playing.delete(animation);
  return animation;
}
function cancel(){
  for(const animation of playing)animation.cancel();
  playing.clear();
}
reduced.addEventListener('change',cancel);

// Capture just the illustration, never post content or controls. One static
// frame covers the new landscape as it paints, then the compositor fades it.
export function dissolveSky(canvas){
  if(reduced.matches||document.hidden||!canvas.animate||!canvas.isConnected)return;
  const layer=document.createElement('canvas');
  layer.className='sky-outgoing';
  layer.width=canvas.width;
  layer.height=canvas.height;
  const buffer=layer.getContext('2d',{alpha:false});
  if(!buffer)return;
  buffer.drawImage(canvas,0,0);
  canvas.after(layer);
  const clear=()=>layer.remove();
  const transition=animate(layer,[{opacity:1},{opacity:0}],440);
  if(transition)transition.finished.then(clear,clear);
  else clear();
}

function reveal(el,delay=0,distance=9){
  animate(el,[{opacity:.32,translate:'0 '+distance+'px'},{opacity:1,translate:'0 0'}],330,delay);
}

function mark(nav){
  return nav?.querySelector(':scope > .active, :scope > .nav-library:has(.active) > summary');
}

// A short transfer of the selected background keeps the text itself still.
function glide(from,to){
  if(!from||!to||from===to||!from.isConnected||!to.isConnected)return;
  const a=from.getBoundingClientRect(),b=to.getBoundingClientRect();
  if(!a.width||!b.width||Math.abs(a.top-b.top)>4)return;
  const target=to.closest('nav');
  if(!target)return;
  const pill=document.createElement('span');
  pill.className='nav-glide';
  pill.setAttribute('aria-hidden','true');
  const box=target.getBoundingClientRect();
  Object.assign(pill.style,{left:b.left-box.left+'px',top:b.top-box.top+'px',width:b.width+'px',height:b.height+'px',borderRadius:getComputedStyle(to).borderRadius});
  target.append(pill);
  const x=a.left-b.left;
  const run=pill.animate([
    {transform:'translateX('+x+'px) scaleX('+a.width/b.width+')',opacity:.8},
    {transform:'translateX(0) scaleX(1)',opacity:0}
  ],{duration:350,easing:ease});
  playing.add(run);
  run.onfinish=run.oncancel=()=>{playing.delete(run);pill.remove()};
}

export function installMotion(){
  const root=document.body;
  const navs=[document.querySelector('.main-nav'),document.querySelector('.mobile-nav')].filter(Boolean);
  let selected=navs.map(mark);
  let lastView;
  function change(){
    const view=root.dataset.plannerView||root.dataset.tool;
    if(!view||view===lastView)return;
    cancel();
    const previous=lastView;
    lastView=view;
    const active=navs.map(mark);
    if(!reduced.matches&&document.body.animate&&!document.hidden){
      if(previous)navs.forEach((_,i)=>glide(selected[i],active[i]));
      if(view==='home'){
        reveal(document.querySelector('.write-pad'),0,12);
        reveal(document.querySelector('.orbit-clock'),35,8);
        document.querySelectorAll('.rail-day').forEach((el,i)=>reveal(el,45+i*26,8));
      }else{
        reveal(document.querySelector('.panoramic h1'),0,7);
        reveal(document.querySelector('.view-toolbar:not([hidden])'),35,6);
        const first=document.querySelector('#connections-panel:not([hidden]), #content, .satellite main > :not(.panoramic,[hidden],script)');
        reveal(first,55,8);
      }
    }
    selected=active;
  }
  new MutationObserver(change).observe(root,{attributes:true,attributeFilter:['data-planner-view']});
  change();
  root.addEventListener('click',event=>{
    if(reduced.matches)return;
    const control=event.target.closest('#previous,#next,#today,[data-range],[data-queue-mode],[data-backlog-layout],[data-backlog-stage],[data-library-kind]');
    if(control)transitionEntries(control);
  },{capture:true});
  // Only react to an actual selection. Keyboard input gets the same feedback.
  root.addEventListener('click',event=>{
    if(reduced.matches)return;
    const hit=event.target.closest('button:not(:disabled),[role=tab],summary');
    if(!hit)return;
    if(hit.matches('[data-pick-network],#network-lens button,[data-tab],.channel-choice,[data-pick-day],.aid-launch,[data-library-kind],[data-connection-filter]')){
      animate(hit.querySelector('svg,strong')||hit,[{scale:'.84'},{scale:'1.09',offset:.55},{scale:'1'}],260);
    }else if(hit.matches('[data-action=refresh],[data-refresh],[data-reload],#refresh,.refresh-button')){
      animate(hit.querySelector('svg'),[{rotate:'0deg'},{rotate:'360deg'}],490);
    }
  });
}

// Wait one frame for the synchronous calendar render. Move the entries, while
// controls and focus remain anchored even on a quick series of page changes.
function transitionEntries(control){
  const calendar=control.matches('#previous,#next,#today,[data-range]');
  const container=document.querySelector('#content');
  if(!container)return;
  const before=container.firstElementChild;
  requestAnimationFrame(()=>{
    if(!container.isConnected||before===container.firstElementChild||reduced.matches)return;
    const items=Array.from(container.querySelectorAll(calendar
      ? '.day-column,.month-grid,.month-touch-grid,.day-plan,.agenda-list'
      : '.backlog-entry,.journal-row,.queue-planned-card,.library-media-card'));
    const direction=control.id==='previous'?-1:control.id==='next'?1:0;
    for(const [i,item] of items.slice(0,8).entries()){
      if(item.getBoundingClientRect().top>innerHeight)continue;
      const origin=direction ? (direction*13)+'px 0' : '0 6px';
      const order=direction<0?Math.min(items.length,8)-i-1:i;
      animate(item,[{opacity:.52,translate:origin},{opacity:1,translate:'0 0'}],245,order*15);
    }
  });
}
