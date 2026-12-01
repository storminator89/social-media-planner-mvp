import {actionIcon} from './takt-icons.js';

const escape=value=>String(value).replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));

export function renderConnectionCard({id,name,icon=id,siteLabel='',tone,label,primary='',options='',optionsLabel='Einrichtung',open=false,notice='',className='',busy=false}){
  const optionsId=`connection-${id}-options`;
  const toggle=options&&`<button class="${primary?'icon-button':'button subtle'} account-toggle" type="button" data-account-toggle="${id}" aria-label="${escape(name)} · ${escape(optionsLabel)}" aria-expanded="${open}" aria-controls="${optionsId}">${actionIcon(primary?'more':'chevron-down')}${primary?'':escape(optionsLabel)}</button>`;
  return `<article class="connection-card${className?' '+className:''}" aria-labelledby="connection-${id}" aria-busy="${busy}">
    <div class="account-row" data-account-row="${id}">
      <div class="connection-card-heading"><span class="connection-logo">${actionIcon(icon)}</span><div><h2 id="connection-${id}">${escape(name)}${siteLabel?` <small>${escape(siteLabel)}</small>`:''}</h2><span class="connection-status ${tone}">${escape(label)}</span></div></div>
      <div class="account-controls">${primary}${toggle||''}</div>
    </div>
    ${notice}
    ${options?`<div class="account-row-body" id="${optionsId}" data-provider="${id}" ${open?'':'hidden'}>${options}</div>`:''}
  </article>`;
}
