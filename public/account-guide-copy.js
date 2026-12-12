import {guideAddresses} from './account-guide-addresses.js';

// Resolve clipboard access only during the explicit copy action. Permission
// errors and an unavailable API leave the public address available by hand.
export function createGuideCopy({dialog,siteOrigin,writeText=value=>navigator.clipboard.writeText(value),timeoutMs=2000}) {
  const doc=dialog.ownerDocument;
  let pending,lastFeedback;
  function invalidate() {
    pending?.abort();
    pending=null;
    if (lastFeedback) lastFeedback.textContent='';
    lastFeedback=null;
  }
  async function copy(id,route,index) {
    invalidate();
    if (!Number.isSafeInteger(index) || index<0 || !['direct','facebook'].includes(route)) return;
    const value=guideAddresses(id,siteOrigin,route)[index];
    if (!value) return;
    const find=selector=>dialog.querySelector(selector);
    const fieldSelector='textarea[data-guide-address="'+index+'"]';
    const buttonSelector='button[data-guide-copy="'+index+'"]';
    const feedbackSelector='[data-guide-feedback="'+index+'"]';
    const field=find(fieldSelector),button=find(buttonSelector),feedback=find(feedbackSelector);
    if (!field || !button || !feedback) return;
    const active=()=>dialog.open && dialog.isConnected && !doc.hidden && !button.disabled && !field.disabled &&
      !button.hidden && !field.hidden && button.checkVisibility?.({visibilityProperty:true})!==false && find(fieldSelector)===field &&
      find(buttonSelector)===button && find(feedbackSelector)===feedback;
    if (!active()) return;

    const request=new AbortController(),{signal}=request;
    pending=request;
    lastFeedback=feedback;
    const abort=()=>request.abort();
    doc.addEventListener('visibilitychange',abort,{signal});
    doc.defaultView?.addEventListener('pagehide',abort,{signal});
    dialog.addEventListener('close',abort,{signal});
    dialog.addEventListener('cancel',abort,{signal});
    const current=()=>!signal.aborted && active();
    function restore() {
      field.readOnly=true;
      if (field.value!==value) field.value=value;
    }
    function select() {
      if (doc.hasFocus?.()===false || ![button,field,dialog,doc.body].includes(doc.activeElement)) return false;
      try {
        field.focus({preventScroll:true});
        if (!current() || doc.activeElement!==field) return false;
        field.select();
        return field.selectionStart===0 && field.selectionEnd===value.length;
      } catch { return false; }
    }
    let timer;
    try {
      restore();
      feedback.textContent='';
      const stop=new Promise(resolve=>{
        signal.addEventListener('abort',()=>resolve(false),{once:true});
        timer=setTimeout(()=>resolve(false),timeoutMs);
      });
      let copied=false;
      try {
        const result=writeText(value);
        if (typeof result?.then==='function') {
          copied=await Promise.race([Promise.resolve(result).then(status=>status===undefined),stop]);
        }
      } catch { /* Do not expose platform errors or retry a pending write. */ }
      if (!current()) return;
      restore();
      const message=copied?'Adresse kopiert.':select()?'Adresse markiert. Bitte kopieren.':'Bitte die Adresse im Feld kopieren.';
      if (current()) feedback.textContent=message;
    } finally {
      clearTimeout(timer);
      abort();
      if (pending===request) pending=null;
    }
  }
  return {copy,invalidate};
}
