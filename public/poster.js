// Only same-origin planner media. Decode one frame for visible cards, not the
// whole library. Keep a small in-memory cache and at most two decoders alive.
const cache=new Map(), pending=new Map(), queue=new Set();
let running=0,observer;
function frame(src){
  return new Promise(resolve=>{
    const video=document.createElement('video');
    const timer=setTimeout(()=>finish(null),9000);
    function finish(image){
      clearTimeout(timer);
      video.onerror=video.onloadedmetadata=video.onseeked=null;
      video.removeAttribute('src');
      video.load();
      resolve(image);
    }
    video.muted=true;
    video.playsInline=true;
    video.preload='metadata';
    video.onerror=()=>finish(null);
    video.onloadedmetadata=()=>{video.currentTime=Math.min(0.65,video.duration/3)||0};
    video.onseeked=()=>{
      try{
        const {videoWidth:w,videoHeight:h}=video;
        if(!w||!h)return finish(null);
        const scale=Math.min(1,530/Math.max(w,h));
        const canvas=document.createElement('canvas');
        canvas.width=Math.round(w*scale);
        canvas.height=Math.round(h*scale);
        canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
        finish(canvas.toDataURL('image/webp',0.85));
      }catch{finish(null)}
    };
    video.src=src;
  });
}
function display(node,src,poster){
  if(!poster||!node.isConnected||node.dataset.posterSrc!==src)return;
  const image=document.createElement('img');
  image.alt='';
  image.draggable=false;
  image.src=poster;
  node.prepend(image);
  node.classList.add('has-poster');
}
function drain(){
  for(const node of queue){
    if(running>=2)break;
    queue.delete(node);
    if(!node.isConnected)continue;
    observer.unobserve(node);
    const src=node.dataset.posterSrc;
    if(!/^\/api\/planner\/media\/[A-Za-z0-9_-]+$/.test(src))continue;
    if(cache.has(src)){display(node,src,cache.get(src));continue}
    // Queue entries are status rows. Reuse an existing preview, but don't
    // request the original file before a deliberate edit or upload review.
    if(document.body.dataset.plannerView==='queue')continue;
    if(!pending.has(src)){
      running++;
      pending.set(src,frame(src).then(poster=>{
        if(poster){
          if(cache.size>=36)cache.delete(cache.keys().next().value);
          cache.set(src,poster);
        }
        return poster;
      }).finally(()=>{pending.delete(src);running--;drain()}));
    }
    pending.get(src).then(poster=>display(node,src,poster));
  }
}
const root=document.querySelector('#content');
if(root&&'IntersectionObserver' in window&&!navigator.connection?.saveData){
  const selector='[data-poster-src]';
  observer=new IntersectionObserver(entries=>{
    for(const entry of entries){
      if(entry.isIntersecting)queue.add(entry.target);
      else queue.delete(entry.target);
    }
    drain();
  },{rootMargin:'100px'});
  function watch(node,added){
    if(node.nodeType!==1)return;
    const update=item=>{
      if(!added){observer.unobserve(item);queue.delete(item)}
      else if(!item.classList.contains('has-poster'))observer.observe(item);
    };
    if(node.matches(selector))update(node);
    node.querySelectorAll(selector).forEach(update);
  }
  new MutationObserver(records=>{
    for(const record of records){
      record.removedNodes.forEach(node=>watch(node,false));
      record.addedNodes.forEach(node=>watch(node,true));
    }
  }).observe(root,{childList:true,subtree:true});
  watch(root,true);
}
