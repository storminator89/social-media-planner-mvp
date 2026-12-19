// Single-key actions only belong to the planner behind dialogs. The search
// field is not present on every view, and input methods must keep their keys.
export function plannerKey(event,doc,view,openComposer,openIdea){
  if(event.defaultPrevented||event.isComposing||event.ctrlKey||event.metaKey||event.altKey||
     doc.querySelector('dialog[open]')||doc.activeElement?.isContentEditable||
     doc.activeElement?.closest('input, textarea, select'))return;
  if(event.key.toLowerCase()==='n'){
    event.preventDefault();
    if(view==='ideas')openIdea();else openComposer();
  }
  if(event.key==='/'){
    const search=doc.querySelector('#search');
    if(!search?.getClientRects().length)return;
    event.preventDefault();
    search.focus();
  }
}
