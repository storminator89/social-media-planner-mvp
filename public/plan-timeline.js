// One keyboard tab stop on the chart, with the same day links as the ranking.
export function installPlanTimeline(content){
  let current;
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(sync):null;
  function sync(){
    if(!current)return;
    const plot=current.querySelector('.daily-counts');
    const pager=current.querySelector('.timeline-pager');
    pager.hidden=plot.scrollWidth<=plot.clientWidth+1;
    pager.firstElementChild.disabled=plot.scrollLeft<=1;
    pager.lastElementChild.disabled=plot.scrollLeft+plot.clientWidth>=plot.scrollWidth-1;
  }
  function bind(){
    const timeline=content.querySelector('.plan-timeline');
    if(timeline===current)return;
    observer?.disconnect();
    current=timeline;
    if(!current)return;
    const plot=timeline.querySelector('.daily-counts');
    const days=Array.from(plot.children);
    days.forEach((day,index)=>{
      const level=Number(day.dataset.level);
      if(Number.isFinite(level)&&level>=0&&level<=100)day.style.setProperty('--level',level+'%');
      day.style.setProperty('--step',String(Math.min(index,14)));
    });
    const caption=timeline.querySelector('[data-day-caption]');
    function describe(day){
      caption.textContent=day.dataset.caption;
    }
    function select(day){
      plot.querySelector('[tabindex="0"]').tabIndex=-1;
      day.tabIndex=0;
      describe(day);
    }
    plot.onfocusin=e=>select(e.target);
    plot.onpointerover=e=>{
      const day=e.target.closest('button');
      if(day)describe(day);
    };
    plot.onpointerleave=()=>describe(plot.querySelector('[tabindex="0"]'));
    plot.onkeydown=e=>{
      const index=days.indexOf(e.target);
      const next={Home:0,End:days.length-1,ArrowRight:index+1,ArrowLeft:index-1};
      if(!Object.hasOwn(next,e.key))return;
      e.preventDefault();
      const day=days[Math.max(0,Math.min(next[e.key],days.length-1))];
      day.focus({preventScroll:true});
      day.scrollIntoView({block:'nearest',inline:'nearest'});
    };
    timeline.querySelector('.timeline-pager').onclick=e=>{
      const pan=e.target.closest('[data-pan]');
      if(!pan)return;
      const n=Math.max(1,Math.floor(plot.clientWidth/days[0].offsetWidth)-1);
      const start=Math.round(plot.scrollLeft/days[0].offsetWidth);
      const index=Math.max(0,Math.min(days.length-1,start+n*Number(pan.dataset.pan)));
      select(days[index]);
      plot.scrollTo({left:days[index].offsetLeft,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    };
    plot.onscroll=sync;
    observer?.observe(plot);
    sync();
  }
  new MutationObserver(bind).observe(content,{childList:true});
  bind();
}
