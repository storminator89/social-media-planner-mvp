import {scheduleTooSoon} from './schedule-feedback.js';
import {publicationRecordHref} from './publication-journal.js';

const providers=['facebook','instagram','linkedin','threads'];
const outcomes=['scheduled','blocked','unconfirmed'];
const stale='Beitrag oder Konto geändert. Bitte erneut prüfen.';

// The UI never serializes a review or reconstructs one from a checkbox.
// The adapters keep their own per-review bindings and verify the server replies.
export function createBatchSession(items,{preview,approve,current,onChange,now=Date.now}){
  if(!Array.isArray(items)||items.length<2||items.length>providers.length||
     new Set(items.map(item=>item.provider)).size!==items.length||
     items.some(item=>!providers.includes(item.provider)||item.postId!==items[0].postId||
       item.revision!==items[0].revision||item.scheduledAt!==items[0].scheduledAt||
       item.timezone!==items[0].timezone))throw Error('Kanalwahl ungültig.');
  const rows=items.map(item=>({item,state:'loading',selected:false}));
  const controller=new AbortController();
  const {signal}=controller;
  let phase='idle',timer;
  const draw=()=>onChange({phase,rows:rows.map(({item,state,selected,review,message,href})=>({
    provider:item.provider,state,selected,targetLabel:review?.targetLabel,message,href
  }))});
  const block=(row,message)=>Object.assign(row,{state:'blocked',selected:false,message});

  function recheck(){
    if(phase!=='ready')return false;
    clearTimeout(timer);
    const time=now();
    const reason=scheduleTooSoon(items[0].scheduledAt,time)?'Weniger als eine Minute Vorlauf.':
      !current()?stale:null;
    let valid=true,next=Date.parse(items[0].scheduledAt)-60000+1;
    for(const row of rows){
      if(row.state!=='ready')continue;
      if(reason||row.review.expiresAtMs<=time){
        block(row,reason||'Vorschau abgelaufen. Bitte erneut prüfen.');
        valid=false;
      }else next=Math.min(next,row.review.expiresAtMs);
    }
    if(rows.some(row=>row.state==='ready'))timer=setTimeout(recheck,Math.min(2147483647,next-time));
    if(!valid)draw();
    return valid;
  }

  async function start(){
    if(phase!=='idle')return;
    phase='loading';
    draw();
    await Promise.all(rows.map(async row=>{
      try{
        const review=await preview(row.item,{signal,now});
        if(signal.aborted)return;
        if(!review?.targetLabel||!Number.isSafeInteger(review.expiresAtMs))throw Error();
        row.review=review;
        if(review.issue)block(row,review.issue);
        else Object.assign(row,{state:'ready',selected:true});
      }catch(error){
        // Only the adapters' fixed, localized errors reach the dialog.
        if(!signal.aborted)block(row,error?.message||'Prüfung nicht verfügbar.');
      }
      if(!signal.aborted)draw();
    }));
    if(signal.aborted)return;
    phase='ready';
    recheck();
    draw();
  }

  function choose(provider,selected){
    if(phase!=='ready'||typeof selected!=='boolean')return;
    const row=rows.find(entry=>entry.item.provider===provider);
    if(row?.state!=='ready')return;
    row.selected=selected;
    draw();
  }

  async function confirm(){
    // Recheck synchronously before taking a snapshot. If any selection just
    // expired, the operator must see the changed list before approving it.
    if(!recheck())return;
    const selected=rows.filter(row=>row.selected&&row.state==='ready');
    if(!selected.length)return;
    clearTimeout(timer);
    phase='saving';
    for(const row of rows){
      if(row.state==='ready')row.state=row.selected?'saving':'skipped';
    }
    draw();
    await Promise.all(selected.map(async row=>{
      const {provider}=row.item;
      const source=['facebook','instagram'].includes(provider)?'schedule':'social';
      // A receipt URL remains available if an accepted write loses its response.
      const href=publicationRecordHref({provider,source,id:row.review.id});
      let result;
      try{result=await approve(row.item,row.review,{now});}catch{/* Do not repeat an ambiguous request. */}
      row.state=outcomes.includes(result?.state)?result.state:'unconfirmed';
      if(row.state==='blocked')row.message=result.message||'Termin nicht freigegeben.';
      else row.href=href;
      draw();
    }));
    phase='done';
    draw();
  }

  function close(){
    if(phase==='saving')return false;
    clearTimeout(timer);
    phase='closed';
    controller.abort();
    return true;
  }
  return {start,choose,recheck,confirm,close};
}
