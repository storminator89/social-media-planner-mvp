import {profileRequest} from './profile-request.mjs';
import {afterEach, mock} from 'node:test';
afterEach(()=>mock.restoreAll());
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {describeMastodonFailure} from '../../public/mastodon-diagnostics.js';
const read=name=>readFileSync(new URL('../../public/'+name,import.meta.url),'utf8');
const flush=async()=>{await new Promise(setImmediate);await new Promise(setImmediate);};
const defer=()=>{let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j;});return{promise,resolve,reject};};
function runtime(fetch){
 let serial=0;const timers=new Map();
 const context=vm.createContext({URL,AbortController,Date,Error,Promise,fetch,setTimeout(fn,ms){const id=++serial;timers.set(id,{fn,ms});return id;},clearTimeout(id){timers.delete(id);}});
 mock.method(globalThis,'setTimeout',context.setTimeout);
 mock.method(globalThis,'clearTimeout',context.clearTimeout);
 context.boundedMastodonRequest=profileRequest(fetch);
 return{context,timers,request:context.boundedMastodonRequest,expire(){const next=timers.entries().next().value;assert.ok(next,'a deadline must be pending');timers.delete(next[0]);next[1].fn();}};
}
for(const stage of ['fetch','json'])test(`single request deadline settles a hanging ${stage}, aborts and ignores late success`,async()=>{
 const pending=defer();let signal,calls=0;const response={ok:true,json:()=>stage==='json'?pending.promise:Promise.resolve({late:true})};
 const r=runtime(async(_url,options)=>{calls++;signal=options.signal;return stage==='fetch'?pending.promise:response;});
 const outcome=r.request('/fixture',{}, {timeoutMs:20});const rejected=assert.rejects(outcome);await flush();assert.equal(r.timers.size,1);r.expire();await rejected;assert.equal(signal.aborted,true);assert.equal(calls,1);pending.resolve(stage==='fetch'?response:{late:true});await flush();assert.equal(calls,1);assert.equal(r.timers.size,0);
});
test('fetch and JSON share one deadline instead of restarting the budget',async()=>{const fetched=defer(),body=defer();const r=runtime(()=>fetched.promise);const p=r.request('/fixture',{}, {timeoutMs:20});const rejected=assert.rejects(p);await flush();const id=[...r.timers.keys()][0];fetched.resolve({ok:true,json:()=>body.promise});await flush();assert.deepEqual([...r.timers.keys()],[id]);r.expire();await rejected;body.resolve({late:true});await flush();});
const readiness=phase=>({recoveryVersion:9,provider:'mastodon',phase,canStart:['not_connected','revoked','recovered'].includes(phase),canPublish:false,scope:'profile',instance:'https://kanoa.de'});
async function ui({phase='linked',mutation='hang-fetch',read='ok',diagnostic='ok'}={}){
 const nodes=new Map(),events=new Map(),requests=[],navigations=[],late=defer();let reads=0;
 const get=id=>{if(!nodes.has(id))nodes.set(id,{hidden:id==='confirmation',disabled:false,textContent:'',focus(){},setAttribute(){},removeAttribute(){}});return nodes.get(id);};
 const r=runtime(async(url,options={})=>{requests.push({url,options});if(url.endsWith('/readiness')){reads++;if(read==='hang-fetch')return late.promise;if(read==='hang-json')return{ok:true,json:()=>late.promise};return{ok:true,json:async()=>readiness(phase)};}if(url.endsWith('/diagnostics')){if(diagnostic==='hang-fetch')return late.promise;if(diagnostic==='hang-json')return{ok:true,json:()=>late.promise};}if(options.method==='POST'){if(mutation==='hang-fetch')return late.promise;if(mutation==='hang-json')return{ok:true,json:()=>late.promise};if(mutation==='fail')return{ok:false,json:async()=>({})};return{ok:true,json:async()=>({})};}return{ok:true,json:async()=>({})};});
 Object.assign(r.context,{describeMastodonFailure,setProfileLinked(){},document:{getElementById:get,addEventListener(){}},window:{addEventListener(name,fn){events.set(name,fn);},confirm:()=>true},history:{replaceState(){}},location:{origin:'https://planner.example',href:'https://planner.example/mastodon.html',assign:url=>navigations.push(url)}});
 vm.runInContext(readSource(),r.context);await flush();return{...r,nodes,get,requests,navigations,events,late,get reads(){return reads;}};
}
function readSource(){return read('mastodon.js').replace(/^import[^\n]*\n/gm,'');}
for(const stage of ['hang-fetch','hang-json'])test(`profile readiness ${stage} releases to a neutral unavailable state without mutations`,async()=>{const h=await ui({read:stage});h.expire();await flush();assert.match(h.get('status').textContent,/nicht verfügbar|nicht rechtzeitig/);assert.equal(h.get('start').disabled,true);assert.equal(h.requests.filter(r=>r.options.method==='POST').length,0);h.late.resolve(stage==='hang-fetch'?{ok:true,json:async()=>readiness('linked')}:readiness('linked'));await flush();assert.match(h.get('status').textContent,/nicht verfügbar|nicht rechtzeitig/);});
for(const action of ['revoke','recover'])test(`${action} timeout remains explicitly unknown after status reload and is never retried`,async()=>{const h=await ui({phase:action==='recover'?'registration_outcome_unknown':'linked'});const pending=h.get(action).onclick();await flush();h.expire();await pending;await flush();const message=h.get('action-message').textContent;assert.match(message,/unklar|nicht bestätigt/i);h.get('refresh').onclick();await flush();assert.equal(h.get('action-message').textContent,message);assert.equal(h.requests.filter(r=>r.options.method==='POST').length,1);h.late.resolve({ok:true,json:async()=>({})});await flush();assert.equal(h.get('action-message').textContent,message);assert.deepEqual(h.navigations,[]);});
test('start JSON timeout cannot redirect or repeat even after late authorization response',async()=>{const h=await ui({phase:'not_connected',mutation:'hang-json'});h.get('start').onclick();const pending=h.get('confirm').onclick();await flush();h.expire();await pending;await flush();assert.match(h.get('action-message').textContent,/unklar/i);h.late.resolve({authorizationUrl:'https://kanoa.de/oauth/authorize?scope=profile&redirect_uri=https%3A%2F%2Fplanner.example%2Fapi%2Fproviders%2Fmastodon%2Foauth%2Fcallback&code_challenge_method=S256'});await flush();assert.equal(h.requests.filter(r=>r.options.method==='POST').length,1);assert.deepEqual(h.navigations,[]);});
test('recovery labels distinguish initial local lock from later manually confirmed recovery',async()=>{const first=await ui({phase:'registration_outcome_unknown'}),second=await ui({phase:'recovery_pending'});assert.match(first.get('recover').textContent,/sperren/i);assert.doesNotMatch(first.get('recover').textContent,/zurücksetzen/i);assert.match(second.get('recover').textContent,/Widerruf|Wiederherstellung|bestätigen|zurücksetzen/i);assert.notEqual(first.get('recover').textContent,second.get('recover').textContent);});
test('pagehide invalidates an in-flight start so a late response cannot redirect',async()=>{const h=await ui({phase:'not_connected',mutation:'hang-json'});h.get('start').onclick();const pending=h.get('confirm').onclick();await flush();h.events.get('pagehide')();h.late.resolve({authorizationUrl:'https://kanoa.de/oauth/authorize?scope=profile&redirect_uri=https%3A%2F%2Fplanner.example%2Fapi%2Fproviders%2Fmastodon%2Foauth%2Fcallback&code_challenge_method=S256'});await pending;await flush();assert.deepEqual(h.navigations,[]);assert.equal(h.requests.filter(r=>r.options.method==='POST').length,1);});
for(const stage of ['hang-fetch','hang-json'])test(`diagnostics ${stage} releases controls without registering or retrying`,async()=>{const h=await ui({diagnostic:stage});const pending=h.get('diagnose').onclick();await flush();h.expire();await pending;await flush();assert.match(h.get('status').textContent,/Diagnose nicht verfügbar/);assert.equal(h.get('refresh').disabled,false);assert.equal(h.get('diagnose').disabled,false);assert.equal(h.requests.filter(r=>r.options.method==='POST').length,0);h.late.resolve(stage==='hang-fetch'?{ok:true,json:async()=>({})}:{});await flush();assert.match(h.get('status').textContent,/Diagnose nicht verfügbar/);assert.equal(h.requests.filter(r=>r.url.endsWith('/diagnostics')).length,1);});
for(const stage of ['fetch','json'])test(`profile read ${stage} deadline clears data, unlocks retry and ignores late profile`,async()=>{
 const pending=defer(),nodes=new Map();let calls=0;
 const node=()=>({hidden:false,disabled:false,textContent:'',children:[],addEventListener(){},replaceChildren(){this.children=[];},append(...items){this.children.push(...items);}});
 const get=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
 const payload={provider:'mastodon',scope:'profile',canPublish:false,fetchedAtMs:1000,profile:{id:'synthetic',acct:'synthetic',display_name:'Late synthetic profile'}};
 const response={ok:true,json:()=>stage==='json'?pending.promise:Promise.resolve(payload)};
 const r=runtime(()=>{calls++;return stage==='fetch'?pending.promise:Promise.resolve(response);});
 Object.assign(r.context,{document:{getElementById:get,createElement:node},window:{addEventListener(){}}});
 vm.runInContext(read('mastodon-profile.js').replace(/^import[^\n]*\n/gm,'').replace(/^export /gm,'')+'\nsetProfileLinked(true);',r.context);
 const work=get('read-profile').onclick();await flush();r.expire();await work;assert.equal(get('read-profile').disabled,false);assert.equal(get('profile-result').hidden,true);assert.match(get('profile-status').textContent,/nicht abrufbar/);
 pending.resolve(stage==='fetch'?response:payload);await flush();assert.equal(get('profile-result').hidden,true);assert.equal(get('profile-result').children.length,0);assert.equal(calls,1);
});
test('already-aborted caller cannot start a request',async()=>{let calls=0;const r=runtime(()=>{calls++;return Promise.resolve({ok:true});});const controller=new AbortController();controller.abort();await assert.rejects(r.request('/fixture',{signal:controller.signal}));assert.equal(calls,0);assert.equal(r.timers.size,0);});
test('caller cancellation wins ignored abort during JSON and clears deadline',async()=>{const body=defer();let signal;const r=runtime(async(_url,opts)=>{signal=opts.signal;return{ok:true,json:()=>body.promise};});const controller=new AbortController();const work=r.request('/fixture',{signal:controller.signal});const rejected=assert.rejects(work);await flush();controller.abort();await rejected;assert.equal(signal.aborted,true);assert.equal(r.timers.size,0);body.resolve({late:true});await flush();});
