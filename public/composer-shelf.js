import {actionIcon} from './takt-icons.js';

// Older projects can have a smaller set of configured channels.
export function defaultPostChannels(channels, filter, draft) {
  if (filter === 'all' && draft) return [];
  const target = filter === 'all' ? 'instagram' : filter;
  return channels.some(c => c.id === target && c.enabled !== false) ? [target] : [];
}

// Keep the original inputs and their order. The compact view mirrors each
// live account hint on the corresponding text tab, including expiry changes.
export function installComposerShelf(){
  const channels=document.getElementById('composer-channels');
  const tabs=document.getElementById('variant-tabs');
  const label=channels?.closest('fieldset')?.querySelector('legend > span:first-child');
  if(!channels||!tabs||!label)return;
  const updateCount = channelDisclosure(channels,label);
  function sync(){
    updateCount();
    for(const hint of channels.querySelectorAll('[data-composer-account]')){
      const channel=hint.dataset.composerAccount;
      const name=hint.previousElementSibling.textContent;
      const description=hint.getAttribute('aria-label')||'';
      const link=hint.closest('label');
      link.title=description?name+' · '+description:name;
      const tab=document.getElementById('text-tab-'+channel);
      if(!tab)continue;
      tab.title=link.title;
      tab.setAttribute('aria-describedby',hint.id);
      tab.dataset.accountState=hint.dataset.accountState||'';
      tab.dataset.accountHint=hint.hidden?'':hint.textContent;
    }
  }
  const changes=new MutationObserver(sync);
  changes.observe(channels,{childList:true,subtree:true,attributes:true,attributeFilter:['data-account-state','hidden']});
  changes.observe(tabs,{childList:true});
  sync();
}
export function channelDisclosure(channels,label){
  const toggle=document.createElement('button');
  toggle.type='button';
  toggle.id='channel-details';
  toggle.setAttribute('aria-controls',channels.id);
  toggle.innerHTML='Kanäle <span></span>'+actionIcon('chevron-down');
  label.replaceWith(toggle);
  const number=toggle.querySelector('span');

  function expand(value){
    toggle.setAttribute('aria-expanded',String(value));
    toggle.title=value?'Kompakte Kanalauswahl':'Kanalnamen und Konten anzeigen';
    channels.classList.toggle('compact',!value);
  }
  function sync(){
    const count=channels.querySelectorAll('input:checked').length;
    number.textContent=count||'';
    number.hidden=!count;
  }
  toggle.onclick=()=>expand(toggle.getAttribute('aria-expanded')!=='true');
  expand(false);
  channels.addEventListener('change',sync);
  sync();
  return sync;
}
