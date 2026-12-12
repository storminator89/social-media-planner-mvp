import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handlePlannerRequest} from '../../modules/data/api.mjs';
import {D1TestAdapter,request} from './support.mjs';

const pad={text:'Text',variantTexts:{linkedin:'Kanaltext'},channels:['linkedin','instagram'],day:'2026-12-12',minute:945,zone:'Europe/Berlin',setId:'demo'};
const item={id:'demo',name:'Produktnews',channels:pad.channels,time:'15:45',signature:'Gruß'};
const sets={items:[item],favorite:item.id};
function setup(){
  const DB=new D1TestAdapter();
  DB.sql.exec(readFileSync(new URL('../../drizzle/0036_planner_desk.sql',import.meta.url),'utf8'));
  const api=(section,options)=>handlePlannerRequest(request('/desk/'+section,options),{DB});
  async function get(section='pad',owner='alice'){
    const response=await api(section,{owner});
    assert.equal(response.status,200);
    assert.match(response.headers.get('Cache-Control'),/no-store/);
    return response.json();
  }
  const put=(section,version,data,owner='alice')=>api(section,{method:'PUT',body:{version,data},owner});
  const revision=async()=>await (await handlePlannerRequest(request('/revision'),{DB})).json();
  return {api,get,put,revision};
}

test('pad and presets belong to the authenticated user and leave reviewed planner revisions intact',async()=>{
  const {get,put,revision}=setup();
  const before=await revision();
  assert.equal(before.revision,0);
  const a=await get(),b=await get('pad','bob'),s=await get('sets');
  assert.equal(a.data,null);
  assert.notEqual(a.version,b.version);
  assert.notEqual(a.version,s.version);
  assert.equal((await put('pad',a.version,pad,'bob')).status,409);
  assert.equal((await put('sets',a.version,sets)).status,409);
  assert.equal((await put('pad',a.version,pad)).status,200);
  assert.equal((await put('sets',s.version,sets)).status,200);
  assert.deepEqual((await get()).data,pad);
  assert.deepEqual((await get('sets')).data,sets);
  assert.deepEqual(await get('pad','bob'),b);
  assert.deepEqual((await get('sets','bob')).data,{items:[],favorite:''});
  assert.deepEqual(await revision(),before);
});

test('first write, updates and clearing are conditional, including a stale tab after clear',async()=>{
  const {get,put}=setup();
  const initial=await get();
  const results=await Promise.all([put('pad',initial.version,pad),put('pad',initial.version,pad)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const saved=await get();
  assert.equal(saved.scope,initial.scope);
  assert.equal((await put('pad',saved.version,null)).status,200);
  for(const stale of [saved,initial])assert.equal((await put('pad',stale.version,pad)).status,409);
  assert.equal((await get()).data,null);
});

test('desk rejects unsigned, cross-site, oversized and ambiguous requests',async()=>{
  const {api,get}=setup();
  const body={version:(await get()).version,data:pad};
  for(const [options,status] of [
    [{owner:null},401],[{headers:{Origin:'https://other.example'}},403],
    [{method:'PUT',body,headers:{'X-Planner-Request':''}},403],
    [{method:'PUT',body,headers:{'Sec-Fetch-Site':'cross-site'}},403],
    [{method:'PUT',body,headers:{'Content-Type':'text/plain'}},415],
    [{method:'PUT',body,headers:{'Content-Length':'1048577'}},413],
    [{method:'DELETE'},405],[{method:'PUT',body:{...body,owner:'bob'}},400]
  ])assert.equal((await api('pad',options)).status,status);
  assert.equal((await api('pad?owner=bob')).status,400);
  assert.equal((await get()).data,null);
});

test('desk checks shape, calendar day, channel ownership of variants and set invariants',async()=>{
  const {put,get}=setup();
  const a=await get(),s=await get('sets');
  for(const patch of [{channels:['instagram']},{channels:['linkedin','linkedin']},{channels:['other']},{minute:1440},{minute:-1},{day:'2026-02-29'},{zone:'bad zone'},{text:'a'.repeat(20001)},{extra:1}]){
    assert.equal((await put('pad',a.version,{...pad,...patch})).status,400);
  }
  for(const data of [{...sets,favorite:'missing'},{...sets,items:[item,{...item,id:'2',name:' PRODUKTNEWS '}]},...[{channels:[]},{time:'24:00'},{signature:'a'.repeat(1201)},{id:'/'},{name:''}].map(patch=>({...sets,items:[{...item,...patch}]}))]){
    assert.equal((await put('sets',s.version,data)).status,400);
  }
  assert.deepEqual(await get(),a);
  assert.deepEqual(await get('sets'),s);
});
