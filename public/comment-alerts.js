import {boundedMastodonRequest as request} from './mastodon-request.js';

const key='takt.facebook.alerts.v1';
const inbox='/comments.html?provider=facebook';
export function changedPosts(posts,since) {
  return posts.filter(post=>post.comments?.some(comment=>Date.parse(comment.time)>since))
    .map(post=>post.id);
}

function install() {
  const button=document.querySelector('[data-comment-alerts]');
  const desktop=()=>window.Notification?.permission==='granted';
  let running=false;
  function since(){
    try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; }
  }
  function render(){
    if(!button)return;
    const active=!!since();
    button.setAttribute('aria-pressed',String(active));
    button.querySelector('span').textContent=active ? desktop()?'Hinweise an':'Hinweise in Takt' : 'Benachrichtigen';
    button.title=active?'Facebook-Hinweise ausschalten':'Neue Facebook-Kommentare bei geöffnetem Takt melden';
  }
  function notify(ids) {
    document.getElementById('comment-notice')?.remove();
    const box=document.createElement('aside'), link=document.createElement('a'), close=document.createElement('button');
    box.id='comment-notice';
    box.setAttribute('role','status');
    box.style.cssText='position:fixed;bottom:1rem;right:1rem;z-index:10000;max-width:calc(100vw - 2rem);display:flex;align-items:center;gap:1rem;padding:.8rem 1rem;background:#302744;color:white;border-radius:1rem;box-shadow:0 6px 24px #251d4133';
    link.href=inbox;
    link.textContent='Neue Facebook-Kommentare ansehen';
    link.style.color='white';
    close.type='button';
    close.textContent='×';
    close.style.cssText='color:white;background:none;border:0;font-size:1.5rem;cursor:pointer';
    close.setAttribute('aria-label','Hinweis schließen');
    close.onclick=()=>box.remove();
    box.append(link,close);
    document.body.append(box);
    window.dispatchEvent(new CustomEvent('takt-comments',{detail:ids}));
    if(desktop()){
      try {
        const alert=new Notification('Takt · Neue Facebook-Kommentare',{tag:'takt-facebook-comments'});
        alert.onclick=()=>{window.focus();location.assign(inbox);alert.close();};
      }catch { /* The in-app link also works on browsers without desktop notifications. */ }
    }
  }
  async function check(){
    const start=since();
    if(!start||running)return;
    running=true;
    try {
      const {response,value}=await request('/api/providers/meta/comments?provider=facebook',{
        credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'X-Planner-Request':'1',Accept:'application/json'}
      },{timeoutMs:18000});
      if(!response.ok||!Array.isArray(value?.posts)||since()!==start)return;
      const ids=changedPosts(value.posts,start);
      if(!ids.length)return;
      const newest=Math.max(...value.posts.flatMap(post=>(post.comments||[]).map(c=>Date.parse(c.time)||0)));
      localStorage.setItem(key,String(newest));
      notify(ids);
    }catch { /* A failed poll never acknowledges unseen comments. */ }
    finally { running=false; }
  }
  if(button)button.onclick=async()=>{
    try {
      if(since())localStorage.removeItem(key);
      else {
        localStorage.setItem(key,String(Date.now()));
        if(window.Notification?.permission==='default') {
          try { await Notification.requestPermission(); }catch { /* in-app only */ }
        }
        void check();
      }
      render();
    }catch { button.querySelector('span').textContent='Speicherung blockiert'; }
  };
  window.addEventListener('storage',event=>{
    if(event.key!==key)return;
    render();
    if(Number(event.newValue)>Number(event.oldValue)&&event.oldValue)window.dispatchEvent(new CustomEvent('takt-comments',{detail:null}));
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void check();});
  render();
  void check();
  setInterval(check,60000);
}
if(typeof document!=='undefined' && location.protocol==='https:')install();
