import {parseHandoff,savedMastodonText,boundedPlannerRead} from '../../public/mastodon-handoff.js';
import {readMastodonReceipt,mastodonVisibility} from '../../public/mastodon-receipt.js';
import {takeMastodonReview} from '../../public/mastodon-review-intent.js';
import test from 'node:test';import assert from 'node:assert/strict';import{readFileSync}from'node:fs';import{runInNewContext}from'node:vm';
const source=readFileSync(new URL('../../public/mastodon-publish.js',import.meta.url),'utf8').replace(/^import .*;$/gm,''),flush=()=>new Promise(setImmediate);
const markup=readFileSync(new URL('../../public/mastodon-publish.html',import.meta.url),'utf8');
const receiptId='c'.repeat(64),base='/api/providers/mastodon/publishing/';
async function harness({uncertain=false,readiness={},lifecycleFail=false,hash='',plannerState=null,preview,submit,receipt}={}){
 const nodes=Object.fromEntries([...markup.matchAll(/<[^>]+ id="([^"]+)"[^>]*>/g)].map(([tag,id])=>[id,{
  hidden:/\bhidden\b/.test(tag),disabled:false,value:'',checked:false,focus(){},events:{},dataset:{},
  addEventListener(k,v){this.events[k]=v;}
 }]));
 nodes.visibility.value='private';
 nodes.text.value=hash?'':'Hallo';
 const calls=[];
 let plannerReads=0;
 runInNewContext(source,{
  createTaktStore:()=>({load:async()=>{plannerReads++;return plannerState;}}),createPlannerClient:()=>({}),CHANNELS:[],
  parseHandoff,savedMastodonText,boundedPlannerRead,readMastodonReceipt,mastodonVisibility,URL,takeMastodonReview,
  location:new URL('https://planner.example/mastodon-publish.html'+hash),history:{replaceState(){}},
  document:{getElementById:id=>nodes[id],addEventListener(){}},window:{addEventListener(){}},
  boundedMastodonRequest:async(path,options)=>{
   calls.push([path,options.method,options.body]);
   return {response:Response.json(receipt),value:receipt};
  },
  fetch:async(path,init)=>{
   const body=init.body&&JSON.parse(init.body);
   calls.push([path,body]);
   if(path.endsWith('readiness'))return Response.json({canStart:false,canPublish:true,phase:'linked',account:'test',...readiness});
   if(path.endsWith('revoke')||path.endsWith('recover')){
    if(lifecycleFail)throw Error();
    return Response.json({phase:path.endsWith('revoke')?'revoked':readiness.recoveryPending?'recovered':'recovery_pending'});
   }
   if(path.endsWith('preview')){
    const result={reviewId:'a'.repeat(64),subject:'123',...body,...preview};
    return Response.json(result,{status:result.error?409:200});
   }
   if(path.endsWith('submit')&&uncertain)throw Error();
   return Response.json(submit??{state:'published',providerId:'456'},{status:submit?.error?409:200});
  }
 });
 await flush();
 return{nodes,calls,plannerReads:()=>plannerReads};
}
test('manual preview, editing invalidation, and duplicate clicks',async()=>{const{nodes:n,calls:c}=await harness();await n.composer.onsubmit({preventDefault(){}});assert.equal(n.review.hidden,false);assert.equal(c.filter(([p])=>p.endsWith('submit')).length,0);n.text.events.input();assert.equal(n.review.hidden,true);await n.publish.onclick();assert.equal(c.filter(([p])=>p.endsWith('submit')).length,0);await n.composer.onsubmit({preventDefault(){}});await Promise.all([n.publish.onclick(),n.publish.onclick()]);assert.equal(c.filter(([p])=>p.endsWith('submit')).length,1);assert.match(n.status.textContent,/veröffentlicht/i);});
test('uncertain outcome blocks replay, refresh and new previews',async()=>{const{nodes:n,calls:c}=await harness({uncertain:true});await n.composer.onsubmit({preventDefault(){}});await n.publish.onclick();assert.match(n.status.textContent,/Ausgang unklar/);n.refresh.onclick();await flush();await n.composer.onsubmit({preventDefault(){}});await n.publish.onclick();assert.equal(c.filter(([p])=>p.endsWith('submit')).length,1);assert.equal(c.filter(([p])=>p.endsWith('preview')).length,1);assert.equal(n.composer.hidden,true);});
test('cancel consumes review and never publishes',async()=>{const{nodes:n,calls:c}=await harness();await n.composer.onsubmit({preventDefault(){}});await n['cancel-review'].onclick();await n.publish.onclick();assert.equal(c.filter(([p])=>p.endsWith('cancel')).length,1);assert.equal(c.filter(([p])=>p.endsWith('submit')).length,0);});

test('revoke requires manual confirmation and works without profile publishing',async()=>{const{nodes:n,calls:c}=await harness({readiness:{canPublish:false,canRevoke:true,canRecover:true,accountMismatch:true}});assert.equal(n.access.hidden,false);assert.equal(n.composer.hidden,true);await n['confirm-revoke'].onclick();assert.equal(c.filter(([p])=>p.endsWith('revoke')).length,0);n.revoke.onclick();n['cancel-revoke'].onclick();await n['confirm-revoke'].onclick();assert.equal(c.filter(([p])=>p.endsWith('revoke')).length,0);n.revoke.onclick();await Promise.all([n['confirm-revoke'].onclick(),n['confirm-revoke'].onclick()]);assert.equal(c.filter(([p])=>p.endsWith('revoke')).length,1);assert.match(n.status.textContent,/widerrufen/);});
test('manual recovery is fenced by readiness, wait and checkbox',async()=>{for(const recoveryReady of [false,true]){const{nodes:n,calls:c}=await harness({readiness:{canPublish:false,canRecover:true,recoveryPending:true,recoveryReady}});await n.recover.onclick();assert.equal(c.filter(([p])=>p.endsWith('recover')).length,0);n['manual-revocation'].checked=true;n['manual-revocation'].events.change();await n.recover.onclick();assert.equal(c.filter(([p])=>p.endsWith('recover')).length,recoveryReady?1:0);}});
test('first recovery stage never auto completes or retries',async()=>{const{nodes:n,calls:c}=await harness({readiness:{canPublish:false,canRecover:true,recoveryPending:false}});await n.recover.onclick();await n.recover.onclick();assert.equal(c.filter(([p])=>p.endsWith('recover')).length,1);assert.match(n.status.textContent,/mindestens eine Minute/);});
test('failed revocation keeps publication locked with no retry',async()=>{const{nodes:n,calls:c}=await harness({uncertain:true,lifecycleFail:true,readiness:{canRevoke:true,canRecover:true}});await n.composer.onsubmit({preventDefault(){}});await n.publish.onclick();n.revoke.onclick();await n['confirm-revoke'].onclick();await n['confirm-revoke'].onclick();n.refresh.onclick();await flush();assert.equal(n.composer.hidden,true);assert.equal(c.filter(([p])=>p.endsWith('revoke')).length,1);assert.equal(c.filter(([p])=>p.endsWith('submit')).length,1);});

test('every content edit clears the ready status and requires a fresh preview',async()=>{for(const id of ['text','visibility','spoiler','sensitive']){const{nodes:n,calls:c}=await harness();await n.composer.onsubmit({preventDefault(){}});assert.match(n.status.textContent,/Vorschau bereit/);n[id].events.input();assert.equal(n.review.hidden,true);assert.equal(n.publish.disabled,true);assert.match(n.status.textContent,/Vorschau verworfen/);assert.doesNotMatch(n.status.textContent,/Vorschau bereit/);await n.publish.onclick();assert.equal(c.filter(([p])=>p.endsWith('submit')).length,0);await n.composer.onsubmit({preventDefault(){}});assert.match(n.status.textContent,/Vorschau bereit/);}});

test('saved variant requires deliberate transfer and fresh preview; never auto sends',async()=>{
 const h=await harness({hash:'#planner=saved-1&revision=4',plannerState:{revision:4,posts:[{id:'saved-1',mediaItems:[],status:'draft',channels:['mastodon'],text:'base',variantTexts:{mastodon:'stored variant'}}]}});
 assert.equal(h.plannerReads(),0);assert.equal(h.nodes['planner-transfer'].hidden,false);
 await Promise.all([h.nodes['planner-transfer-load'].onclick(),h.nodes['planner-transfer-load'].onclick()]);
 assert.equal(h.plannerReads(),1);assert.equal(h.nodes.text.value,'stored variant');assert.equal(h.nodes.visibility.value,'private');
 assert.equal(h.calls.filter(([p])=>/preview|submit/.test(p)).length,0);
 await h.nodes.composer.onsubmit({preventDefault(){}});assert.equal(h.nodes['review-text'].textContent,'stored variant');
 assert.equal(h.calls.filter(([p])=>p.endsWith('submit')).length,0);
});
test('transfer refuses stale source, unavailable access, and existing text',async()=>{
 for(const options of [{plannerState:{revision:5,posts:[]}},{readiness:{canPublish:false},plannerState:{revision:4,posts:[]}}]){
  const h=await harness({hash:'#planner=saved-1&revision=4',...options});await h.nodes['planner-transfer-load'].onclick();assert.equal(h.nodes.text.value,'');assert.equal(h.calls.filter(([p])=>/preview|submit/.test(p)).length,0);
 }
 const h=await harness({hash:'#planner=saved-1&revision=4'});h.nodes.text.value='unsaved';await h.nodes['planner-transfer-load'].onclick();assert.equal(h.nodes.text.value,'unsaved');assert.equal(h.plannerReads(),0);
});

const reference={postId:'saved-1',channelId:'mastodon',revision:4};
const planner={hash:'#planner=saved-1&revision=4',plannerState:{revision:4,posts:[{id:'saved-1',mediaItems:[],
 status:'draft',channels:['mastodon'],text:'Basistext',variantTexts:{mastodon:'Eigener Text'}}]}};
const openReview=n=>n.composer.onsubmit({preventDefault(){}});
const queueURL='/#queue?post=saved-1',receiptURL='/mastodon-publish.html#receipt='+receiptId;
test('only an exact transferred text binds the preview, independent of visibility or a warning',async()=>{
 const {nodes:n,calls}=await harness(planner);
 n.text.value='Eigener Text';
 await openReview(n);
 assert.equal(Object.hasOwn(calls.at(-1)[1],'source'),false,'typing identical text does not create a handoff');
 await n['cancel-review'].onclick();
 n.text.value='';
 await n['planner-transfer-load'].onclick();
 n.visibility.value='unlisted';
 n.visibility.events.change();
 n.spoiler.value='Hinweis';
 n.spoiler.events.input();
 await openReview(n);
 assert.deepEqual(calls.at(-1)[1].source,reference);
 assert.equal(n['review-source'].textContent,'Planerbeitrag');
 await n['cancel-review'].onclick();
 n.text.value+=' ';
 n.text.events.input();
 assert.match(n['planner-transfer-status'].textContent,/freier Beitrag/);
 await openReview(n);
 assert.equal(Object.hasOwn(calls.at(-1)[1],'source'),false);
 assert.match(n['review-source'].textContent,/ohne Planerbeleg/);
 await n['cancel-review'].onclick();
 n.text.value='Eigener Text';
 n.text.events.input();
 await openReview(n);
 assert.deepEqual(calls.at(-1)[1].source,reference);
 assert.equal(n['review-source'].textContent,'Planerbeitrag');
});

test('rejects missing, different or augmented preview sources and altered preview fields',async()=>{
 for(const preview of [{source:undefined},{source:null},{source:{...reference,postId:'other'}},
  {source:{...reference,revision:5}},{source:{...reference,extra:true}},{source:{...reference,channelId:'threads'}},
  {text:'Andere Variante'},{account:'other'},{visibility:'public'}]){
  const {nodes:n,calls}=await harness({...planner,preview});
  await n['planner-transfer-load'].onclick();
  await openReview(n);
  assert.equal(n.review.hidden,true);
  assert.equal(n.publish.disabled,true);
  await n.publish.onclick();
  assert.equal(calls.at(-1)[0],base+'preview');
 }
 const {nodes:n}=await harness({preview:{source:reference}});
 await openReview(n);
 assert.equal(n.review.hidden,true);
});

test('linked submit offers only validated receipt URLs and never replays conflicting or uncertain attempts',async()=>{
 for(const [stage,response,message,linked] of [
  ['submit',{state:'published',providerId:'427',receiptId},/Veröffentlicht/,true],
  ['submit',{state:'published',providerId:'427',receiptId:'../wrong'},/unklar/,false],
  ['submit',{error:'PUBLICATION_UNCONFIRMED',receiptId},/Versand unklar/,true],
  ['submit',{error:'ALREADY_ATTEMPTED',receiptId},/bereits erfasst/,true],
  ['preview',{error:'ALREADY_ATTEMPTED',receiptId},/bereits erfasst/,true],
  ['preview',{error:'ALREADY_ATTEMPTED',receiptId:'D'.repeat(64)},/bereits erfasst/,false],
  ['preview',{error:'SOURCE_CHANGED'},/geändert/,false],
  ['submit',{error:'SOURCE_CHANGED'},/geändert/,false]
 ]){
  const {nodes:n,calls}=await harness({...planner,[stage]:response});
  await n['planner-transfer-load'].onclick();
  await openReview(n);
  await n.publish.onclick();
  const count=calls.length;
  assert.match(n.status.textContent,message);
  assert.equal(calls.at(-1)[0],base+stage);
  assert.equal(n['queue-link'].href,queueURL);
  assert.equal(n['receipt-link'].hidden,!linked);
  assert.equal(n['receipt-link'].href,linked?receiptURL:undefined);
  assert.equal(n.composer.hidden,true);
  assert.equal(n.publish.disabled,true);
  await openReview(n);
  await n.publish.onclick();
  assert.equal(calls.length,count);
 }
 const {nodes:n}=await harness({submit:{state:'published',providerId:'427',receiptId}});
 await openReview(n);
 await n.publish.onclick();
 assert.equal(n['outcome-links'].hidden,true);
});

const receipt={id:receiptId,provider:'mastodon',postId:reference.postId,channelId:'mastodon',sourceMatches:true,
 state:'published',account:'demo',visibility:'private',recordedAt:'2026-03-26T14:00:00.000Z',remoteUrl:'https://kanoa.de/@demo/427'};
test('receipt reads its single local record, with no login, composer or write even after disconnect',async()=>{
 for(const published of [true,false]){
  const value=published?receipt:{...receipt,state:'unconfirmed',remoteUrl:null,sourceMatches:false};
  const {nodes:n,calls,plannerReads}=await harness({hash:'#receipt='+receiptId,receipt:value});
  assert.deepEqual(calls,[[base+'receipt/'+receiptId,'GET',undefined]]);
  assert.equal(plannerReads(),0);
  assert.equal(n.publisher.hidden,true);
  assert.equal(n.composer.onsubmit,undefined);
  assert.equal(n.publish.onclick,undefined);
  assert.equal(n.start.onclick,undefined);
  assert.equal(n.receipt.hidden,false);
  assert.match(n['receipt-status'].textContent,published?/Veröffentlicht/:/Versand unklar/);
  assert.equal(n['receipt-earlier'].hidden,published);
  assert.match(n['receipt-account'].textContent,/@demo/);
  assert.equal(n['receipt-visibility'].textContent,'Nur Follower');
  assert.equal(n['receipt-time'].dateTime,receipt.recordedAt);
  assert.equal(n['receipt-queue'].href,queueURL);
  assert.equal(n['receipt-original'].hidden,!published);
  assert.equal(n['receipt-original'].href,published?receipt.remoteUrl:undefined);
 }
});

test('invalid receipt hashes and responses never expose a post, external link or publishing controls',async()=>{
 for(const hash of ['#receipt=invalid','#receipt='+receiptId+'&postId=other','?outcome=linked#receipt='+receiptId]){
  const {nodes:n,calls}=await harness({hash,receipt});
  assert.deepEqual(calls,[]);
  assert.equal(n.publisher.hidden,true);
  assert.equal(n['receipt-meta'].hidden,true);
 }
 for(const patch of [{id:'b'.repeat(64)},{remoteUrl:'https://elsewhere.example/'},{state:'unconfirmed'},{extra:'secret'}]){
  const {nodes:n,calls}=await harness({hash:'#receipt='+receiptId,receipt:{...receipt,...patch}});
  assert.equal(calls.length,1);
  assert.equal(n.publisher.hidden,true);
  assert.equal(n['receipt-meta'].hidden,true);
  assert.equal(n['receipt-original'].href,undefined);
  assert.match(n['receipt-status'].textContent,/nicht verfügbar/);
 }
});
