import {scheduleTooSoon} from './schedule-feedback.js';
import {publicationRecordHref} from './publication-journal.js';
import {solePinBoard} from './pinterest-publish.js';
import {isTimeZone} from './model.js';

const providers=['facebook','instagram','linkedin','threads','pinterest'];
const stale='Beitrag oder Konto geändert. Bitte erneut prüfen.';
const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(value);

// Both the entry point and every saved variant have to agree on the operation.
// In particular, a missing or invalid schedule never implies immediate delivery.
export function validBatchItems(items,mode){
  if(!Array.isArray(items)||items.length<2||items.length>providers.length)return false;
  const first=items[0];
  if(!validId(first?.postId)||!Number.isSafeInteger(first.revision)||first.revision<0)return false;
  if(mode==='immediate'){
    if(first.scheduledAt!==null||first.timezone!==null)return false;
  }else if(mode!=='schedule'||typeof first.scheduledAt!=='string'||
    new Date(first.scheduledAt).toJSON()!==first.scheduledAt||!isTimeZone(first.timezone))return false;
  const seen=new Set(),channels=new Set();
  for(const item of items){
    if(!providers.includes(item?.provider)||seen.has(item.provider)||!validId(item.channelId)||channels.has(item.channelId)||
      item.postId!==first.postId||item.revision!==first.revision||item.scheduledAt!==first.scheduledAt||
      item.timezone!==first.timezone||item.mode!==(mode==='immediate'?'immediate':undefined))return false;
    seen.add(item.provider);
    channels.add(item.channelId);
  }
  return true;
}

function receiptLink(provider,mode,id){
  const source=['facebook','instagram'].includes(provider)?(mode==='immediate'?'meta':'schedule'):'social';
  return publicationRecordHref({provider,source,id});
}

// The UI never serializes a review or reconstructs one from a checkbox.
// The adapters keep their own per-review bindings and verify the server replies.
export function createBatchSession(items,{mode='schedule',preview,approve,readBoards,current,onChange,now=Date.now}){
  if(!validBatchItems(items,mode))throw Error('Kanalwahl ungültig.');
  const immediate=mode==='immediate', {scheduledAt}=items[0];
  const rows=items.map(item=>({item,state:'loading',selected:false}));
  const controller=new AbortController();
  const {signal}=controller;
  let phase='idle',timer;
  const pin=rows.find(row=>row.item.provider==='pinterest');
  const picker=pin?{boards:[],boardId:'',hasMore:false,loading:false,error:'',targetLabel:''}:null;
  let lastPage,checkingBoard;
  const draw=()=>onChange({
    phase,
    picker:picker&&{...picker,boards:picker.boards.map(({id,name})=>({id,name}))},
    rows:rows.map(({item,state,selected,review,message,href})=>({
      provider:item.provider,state,selected,targetLabel:review?.targetLabel,message,href,
      ...(review?.board&&{boardName:review.board.name})
    }))
  });
  const block=(row,message)=>Object.assign(row,{state:'blocked',selected:false,message});

  function invalidReason(time){
    if(!Number.isSafeInteger(time)||time<0||!validBatchItems(items,mode)||!current())return stale;
    if(!immediate&&scheduleTooSoon(scheduledAt,time))return 'Weniger als eine Minute Vorlauf.';
    return null;
  }

  function recheck(){
    if(phase!=='ready')return false;
    clearTimeout(timer);
    const time=now();
    const reason=invalidReason(time);
    let valid=true,next=immediate?Infinity:Date.parse(scheduledAt)-60000+1;
    for(const row of rows){
      if(row.state!=='ready'&&!(reason&&row===pin&&['loading','choose'].includes(row.state)))continue;
      if(reason||row.review.expiresAtMs<=time){
        if(row===pin&&reason){
          checkingBoard?.abort();
          picker.error=reason;
        }
        block(row,reason||'Vorschau abgelaufen. Bitte erneut prüfen.');
        valid=false;
      }else next=Math.min(next,row.review.expiresAtMs);
    }
    if(rows.some(row=>row.state==='ready'))timer=setTimeout(recheck,Math.min(2147483647,next-time));
    if(!valid)draw();
    return valid;
  }

  async function checkRow(row,board=null,requestSignal=signal){
    try{
      const review=await preview(row.item,{signal:requestSignal,now,...(board&&{board})});
      if(requestSignal.aborted)return;
      if(!review?.targetLabel||!Number.isSafeInteger(review.expiresAtMs)||
        !receiptLink(row.item.provider,mode,review.id))throw Error();
      if(board&&(review.targetLabel!==picker.targetLabel||review.board?.id!==board.id||review.board.name!==board.name))
        throw Error('Konto oder Pinnwand geändert. Bitte erneut prüfen.');
      row.review=review;
      if(review.issue)block(row,review.issue);
      else Object.assign(row,{state:'ready',selected:true});
    }catch(error){
      // Only the adapters' fixed, localized errors reach the dialog.
      if(!requestSignal.aborted)block(row,error?.message||'Prüfung nicht verfügbar.');
    }
    if(!requestSignal.aborted){
      recheck();
      draw();
    }
  }

  async function checkBoard(board){
    // Drop the previous receipt synchronously. An old request can still resolve
    // after an abort, even if the user selected the same board a second time.
    checkingBoard?.abort();
    picker.boardId=board?.id??'';
    Object.assign(pin,{review:null,selected:false,state:board?'loading':'choose',message:undefined});
    draw();
    if(!board)return;
    checkingBoard=new AbortController();
    await checkRow(pin,board,checkingBoard.signal);
  }

  async function loadBoards(){
    picker.loading=true;
    draw();
    try{
      // Keep original pages and board objects. The adapter binds both to the
      // account revision and cursor that produced them, never to a DOM value.
      const page=await readBoards(lastPage?.bookmark??null,{signal,now,previousPage:lastPage});
      if(signal.aborted||picker.error)return;
      if(!page.targetLabel||lastPage&&page.targetLabel!==picker.targetLabel)throw Error();
      const only=!lastPage&&solePinBoard(page);
      lastPage=page;
      Object.assign(picker,{loading:false,boards:[...picker.boards,...page.boards],
        targetLabel:page.targetLabel,hasMore:page.bookmark!==null});
      if(!picker.boards.length&&!picker.hasMore)throw Error('Keine eigene öffentliche Pinnwand gefunden.');
      if(only)return checkBoard(only);
      if(pin.state==='loading')pin.state='choose';
    }catch(error){
      if(signal.aborted)return;
      // Pagination may have crossed a grant change. A review from the earlier
      // page must not remain selected if the list can no longer be trusted.
      checkingBoard?.abort();
      Object.assign(picker,{boards:[],hasMore:false,boardId:'',targetLabel:'',
        error:error?.message||'Pinnwände nicht verfügbar.'});
      pin.review=null;
      block(pin,picker.error);
    }finally{
      picker.loading=false;
      if(!signal.aborted)draw();
    }
  }

  async function selectBoard(id){
    if(!pin||phase!=='ready'||picker.loading||picker.error||id===picker.boardId)return;
    recheck();
    if(picker.error||invalidReason(now()))return;
    await checkBoard(picker.boards.find(board=>board.id===id));
  }

  async function moreBoards(){
    if(!pin||phase!=='ready'||picker.loading||picker.error||!picker.hasMore||pin.state==='loading')return;
    recheck();
    if(!picker.error&&!invalidReason(now()))await loadBoards();
  }

  async function start(){
    if(phase!=='idle')return;
    phase='loading';
    draw();
    await Promise.all(rows.map(row=>row===pin?loadBoards():checkRow(row)));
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
    if(!recheck()||picker?.loading||pin?.state==='loading')return;
    const selected=rows.filter(row=>row.selected&&row.state==='ready');
    if(!selected.length)return;
    clearTimeout(timer);
    phase='saving';
    for(const row of rows){
      if(row.state==='ready'||row.state==='choose')row.state=row.selected?'saving':'skipped';
    }
    draw();
    await Promise.all(selected.map(async row=>{
      const {provider}=row.item;
      // A receipt URL remains available if an accepted write loses its response.
      const href=receiptLink(provider,mode,row.review.id);
      let result;
      try{result=await approve(row.item,row.review,{now});}catch{/* Do not repeat an ambiguous request. */}
      const state=result?.state;
      const accepted=immediate?state==='published'||provider==='instagram'&&state==='processing':state==='scheduled';
      row.state=accepted||state==='blocked'?state:'unconfirmed';
      if(row.state==='blocked')row.message=result.message||(immediate?'Versand blockiert.':'Termin nicht freigegeben.');
      else {
        row.href=href;
        if(row.state==='published'&&result.message)row.message=result.message;
      }
      draw();
    }));
    phase='done';
    draw();
  }

  function close(){
    if(phase==='saving')return false;
    clearTimeout(timer);
    phase='closed';
    checkingBoard?.abort();
    controller.abort();
    return true;
  }
  return {start,choose,selectBoard,moreBoards,recheck,confirm,close};
}
