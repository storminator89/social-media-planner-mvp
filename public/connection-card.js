import {actionIcon} from './takt-icons.js';
import {CHANNELS} from './data-client/planner-targets.mjs';

const escape=value=>String(value).replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));

// Open the planner with one channel selected. No credential or publishing action.
export function accountPlanButton(id,{compact=false,icon='edit',manual=false}={}){
  const channel=CHANNELS.find(item=>item.id===id);
  if(!channel)return '';
  const text=manual?'Beitrag planen':'Beitrag erstellen';
  const label=escape(text+' · '+channel.name);
  return `<button type="button" class="${compact?'icon-button':'button subtle'} account-plan" data-account-plan="${id}" aria-label="${label}" title="${label}">${actionIcon(icon)}${compact?(icon==='edit'?'<span class="plan-caption">Erstellen</span>':''):manual?'<span class="plan-full">Beitrag planen</span><span class="plan-short">Planen</span>':text}</button>`;
}

export function renderConnectionCard({id,name,icon=id,siteLabel='',shortcut='',tone,label,primary='',options='',optionsLabel='Einrichtung',open=false,notice='',className='',busy=false}){
  const optionsId=`connection-${id}-options`;
  const toggle=options&&`<button class="${primary?'icon-button':'button subtle'} account-toggle" type="button" data-account-toggle="${id}" aria-label="${escape(name)} · ${escape(optionsLabel)}" title="${escape(optionsLabel)}" aria-expanded="${open}" aria-controls="${optionsId}">${actionIcon(primary?'more':'chevron-down')}${primary?'':escape(optionsLabel)}</button>`;
  return `<article class="connection-card${className?' '+className:''}" aria-labelledby="connection-${id}" aria-busy="${busy}">
    <div class="account-row" data-account-row="${id}">
      <div class="connection-card-heading"><span class="connection-logo">${actionIcon(icon)}</span><div><h2 id="connection-${id}">${escape(name)}${siteLabel?` <small>${escape(siteLabel)}</small>`:''}</h2>${shortcut}<span class="connection-status ${tone}${label==='Einrichtung erforderlich'?' sr-only':''}">${escape(label)}</span></div></div>
      <div class="account-controls">${primary}${toggle||''}</div>
    </div>
    ${notice}
    ${options?`<div class="account-row-body" id="${optionsId}" data-provider="${id}" ${open?'':'hidden'}>${options}</div>`:''}
  </article>`;
}
