import {CHANNELS} from './data-client/planner-targets.mjs';
import {isInstagramUpgrade} from './queue-login-meta.js';

const oauthProviders=['facebook','instagram','linkedin','youtube','threads','tiktok','reddit','pinterest','bluesky'];

function loginAction({provider,route,verify}) {
  // Mastodon opens an internal consent page for one specific grant.
  if (provider==='mastodon') {
    if (typeof verify!=='function') return null;
    if (route==='profile') return 'Mastodon einrichten';
    if (route==='writing') return 'Mastodon-Schreibzugriff prüfen';
    return null;
  }
  if (!oauthProviders.includes(provider)) return null;
  if (provider==='instagram') {
    if (isInstagramUpgrade(route)) return 'Instagram über Facebook hinzufügen';
    if (route==='start') return 'Instagram über Facebook verbinden';
    if (route!=='instagram') return null;
  } else if (route!=='start') return null;
  return 'mit '+CHANNELS.find(channel=>channel.id===provider).name+' verbinden';
}

function offer(ticket,scheduled,xNote) {
  try {
    if (!ticket || typeof scheduled!=='boolean' || ticket.current()!==true) return null;
    const {provider,route}=ticket;
    const action=provider==='x'
      ? !scheduled && route==='intent' && typeof ticket.matchesText==='function' &&
        xNote?.isConnected && xNote.id==='composer-x-note' && xNote.textContent.trim() && 'Text in X öffnen'
      : loginAction(ticket);
    if (!action || ticket.selection!==undefined && (provider==='x' || !Array.isArray(ticket.selection) ||
        ticket.selection.length<2 || ticket.selection.length>CHANNELS.length || !ticket.selection.includes(provider) ||
        new Set(ticket.selection).size!==ticket.selection.length ||
        !ticket.selection.every(id=>CHANNELS.some(channel=>channel.id===id)))) return null;
    const binding=typeof route==='string'?route:[route.connectionId,route.revision,route.expiresAtMs];
    return {key:JSON.stringify([provider,binding,scheduled,ticket.selection]),text:(scheduled?'Planen':'Speichern')+' & '+action};
  } catch { return null; }
}

export function createComposerLogin({button,label,onSelect,xNote}) {
  let choice=null,version=0,pointer=null,keyboard=null;
  const cancelled={version:-1};
  function showNote(show) {
    if (xNote) xNote.hidden=!show;
    if (show) button.setAttribute('aria-describedby',xNote.id);
    else button.removeAttribute('aria-describedby');
  }
  function cancelPress() {
    pointer=null;
    if (keyboard!==null) keyboard=cancelled;
  }
  function clear() {
    ++version;
    choice=null;
    cancelPress();
    button.hidden=true;
    label.textContent='';
    showNote(false);
  }
  function update(ticket,scheduled) {
    const next=offer(ticket,scheduled,xNote);
    if (!next) return clear();
    // Unrelated account reads can redraw the same offer during a press.
    // Changing it and then switching back must still cancel that press.
    if (choice?.key!==next.key) {
      ++version;
      cancelPress();
    }
    choice={ticket,scheduled,key:next.key};
    if (label.textContent!==next.text) label.textContent=next.text;
    showNote(ticket.provider==='x');
    button.hidden=false;
  }
  function active() {
    if (choice?.ticket.provider==='x' && (!xNote?.isConnected || xNote.hidden ||
        xNote.checkVisibility?.({visibilityProperty:true})===false ||
        button.getAttribute('aria-describedby')!==xNote.id)) return false;
    return choice && !button.hidden && !button.disabled && button.isConnected && !button.ownerDocument.hidden &&
      button.closest('#composer[open]') && !button.closest('[hidden],[inert]') && !button.matches(':disabled') &&
      button.checkVisibility?.({visibilityProperty:true})!==false;
  }
  function hold() {
    // Keep the text matcher from the start of the press, even if a redraw
    // offers another X draft before the click. No text is read from the DOM.
    return {version,xTicket:choice.ticket.provider==='x'?choice.ticket:null};
  }

  button.addEventListener('pointerdown',event=>{
    if (!event.isTrusted) return;
    pointer=event.button===0 && event.isPrimary && active()?{...hold(),id:event.pointerId}:null;
  });
  button.addEventListener('pointercancel',()=>{pointer=null;});
  button.addEventListener('keydown',event=>{
    if (!event.isTrusted || !['Enter',' '].includes(event.key)) return;
    if (event.key===' ' && event.repeat && keyboard!==null) return;
    keyboard=!event.repeat && !event.isComposing && active()?hold():cancelled;
  });
  button.addEventListener('blur',cancelPress);
  button.addEventListener('click',event=>{
    if (!event.isTrusted || event.defaultPrevented || event.button!==0) return;
    const fromPointer=event.detail>0 || !!event.pointerType;
    const press=fromPointer?pointer:keyboard;
    pointer=null;
    if (fromPointer) {
      if (keyboard!==null) keyboard=cancelled;
      if (!press || event.pointerId!=null && press.id!==event.pointerId) return;
    } else {
      keyboard=null;
    }
    // A trusted activation from assistive technology may have no keydown.
    if (!active() || press && press.version!==version) return;
    const {ticket,scheduled}=choice;
    if (offer(ticket,scheduled,xNote)?.key!==choice.key) return clear();
    if (press?.xTicket && press.xTicket!==ticket && offer(press.xTicket,scheduled,xNote)?.key!==choice.key) return;
    onSelect(press?.xTicket??ticket,scheduled);
  });
  clear();
  return {update,clear};
}
