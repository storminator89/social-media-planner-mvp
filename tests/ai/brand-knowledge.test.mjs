// Real Sites dispatch / D1 queries / provider serialization, synthetic data only.
// This transport has no network fallback; check bytes sent, never mock the filter.
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {crc32,deflateSync} from 'node:zlib';
import {createSitesHandler} from '../../worker/handler.mjs';
import {encryptedRecord} from '../../modules/ai/openai-account.mjs';
import {D1TestAdapter} from '../data/support.mjs';
import {brandHeaders,withoutBrand} from '../../public/ai-brands.js';

const origin='https://planner.example.test';
const name='owner';
const disabled=withoutBrand();
const unscopedNotes={company:'UNASSIGNED',personal:'',style:'',terms:'LEGACY_AUDIO',history:true};
const sample={kind:'caption',prompt:'Workshop'};
const site='site-unit-a';
const plan='knowledge/brands';

function png(){
  const u32=n=>{const out=Buffer.alloc(4);out.writeUInt32BE(n);return out};
  const chunk=(tag,body=Buffer.alloc(0))=>{
    const bytes=Buffer.concat([Buffer.from(tag),body]);
    return Buffer.concat([u32(body.length),bytes,u32(crc32(bytes))]);
  };
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),
    chunk('IHDR',Buffer.concat([u32(1024),u32(1536),Buffer.from([8,2,0,0,0])])),
    chunk('IDAT',deflateSync(Buffer.alloc(3073*1536))),chunk('IEND')]).toString('base64');
}
const pixels=png();

async function fixture(t){
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  for(const {tag} of JSON.parse(readFileSync(new URL('../../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8))
    DB.sql.exec(readFileSync(new URL('../../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const env={DB,TAKT_SITE_ID:site,TAKT_SITE_ORIGIN:origin,
    TAKT_AI_VAULT_KEY:Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64'),
    TAKT_AI_BASE_URL:'https://synthetic.example/v1',TAKT_AI_MODEL:'test',TAKT_AI_API_KEY:'synthetic'};
  const selected={text:'gpt-5.4-mini',image:'gpt-image-1',voice:'gpt-4o-mini-tts',transcribe:'gpt-transcribe'};
  await (await encryptedRecord(env,name)).save({key:'sk-test-'+crypto.randomUUID(),selected,
    choices:Object.fromEntries(Object.entries(selected).map(([k,v])=>[k,[v]])),brand:'OLD_ACCOUNT_STYLE'});
  await (await encryptedRecord(env,name,true)).save(unscopedNotes);
  const calls=[];
  const handler=createSitesHandler({
    publicTransport:async()=>{throw Error('No web access')},
    oauthTransport:async()=>{throw Error('No accounts')},
    async aiTransport(req){
      const path=new URL(req.url).pathname;
      const body=path.endsWith('transcriptions')?{prompt:(await req.formData()).get('prompt')}:await req.json();
      calls.push({path,body,headers:req.headers});
      if(path.endsWith('transcriptions'))return Response.json({text:'Transkript'});
      if(path.endsWith('speech'))return new Response('audio',{headers:{'Content-Type':'audio/mpeg'}});
      if(path.endsWith('generations'))return Response.json({data:[{b64_json:pixels}]});
      if(path.endsWith('completions'))return Response.json({choices:[{message:{content:'{"text":"Fertig"}'}}]});
      return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"text":"Fertig"}'}]}]});
    }
  });
  async function send(path,body,headers={},extra={}){
    const isAudio=path==='transcribe';
    return handler.fetch(new Request(origin+'/api/ai/'+path,{method:body===undefined?'GET':'POST',
      headers:{'oai-authenticated-user-id':name,Origin:origin,'X-Planner-Request':'1',
        'Content-Type':isAudio?'audio/mpeg':'application/json',...headers},
      body:isAudio?body:JSON.stringify(body)}),{...env,...extra});
  }
  async function ok(...args){
    const result=await send(...args);
    assert.equal(result.status,200,JSON.stringify(await result.clone().json().catch(()=>null)));
    return result.json();
  }
  async function add(brand){
    const {version}=await ok(plan);
    const created=await ok(plan,{action:'create',version,name:brand});
    const id=created.brandId;
    const h=brandHeaders(id);
    const blank=await ok('knowledge',undefined,h);
    assert.equal(blank.notes.company,'');
    assert.equal(blank.notes.history,false);
    const notes={company:brand+'_CO',personal:brand+'_ME',style:brand+'_STYLE',terms:brand+'_TERM',history:true,
      documents:[{title:'Workshop',body:brand+'_DOC',active:true},{title:'Workshop',body:brand+'_HIDDEN',active:false}]};
    await ok('knowledge',{notes,version:blank.version},h);
    assert.deepEqual((await ok('knowledge',undefined,h)).notes,notes);
    return id;
  }
  function seed(){
    const sql=DB.sql;
    sql.exec("INSERT INTO planner_profiles(owner_id,updated_at) VALUES ('owner','2020-01-01');"+
      "INSERT INTO planner_channels(owner_id,id,platform,name) VALUES ('owner','linkedin','linkedin','LinkedIn')");
    for(const id of ['NORD','WEST','LEGACY','OLD','POST']){
      sql.prepare("INSERT INTO planner_posts(owner_id,id,title,body,stage,timezone,created_at,updated_at) VALUES('owner',?,'Titel',?,'draft','UTC','2020-01-01','2020-01-01')").run(id,id+'_HISTORY');
      sql.prepare("INSERT INTO planner_variants(owner_id,id,post_id,channel_id,inherits_body,status,timezone) VALUES('owner',?,?,'linkedin',1,'draft','UTC')").run(id,id);
    }
  }
  function publish(id,confirmed='2099-01-01'){
    DB.sql.prepare("INSERT INTO planner_manual_publications(owner_id,id,post_id,variant_id,channel_id,confirmed_at) VALUES('owner',?,?,?,'linkedin',?)").run(id,id,id,confirmed);
  }
  async function assign(brandId,...postIds){
    return ok(plan,{action:'assign',brandId,postIds,version:(await ok(plan)).version});
  }
  return {env,ok,send,add,seed,publish,assign,calls};
}

const modes=[
  ['Text','generate',sample],
  ['Bild','image',{prompt:'Workshop'}],
  ['Stil','generate',{kind:'style',prompt:'Workshop'}],
  ['Alt','describe',{image:'data:image/png;base64,AAAA'}],
  ['Stimme','speech',{text:'Workshop',voice:'marin',style:'natural'}],
  ['Transkript','transcribe','synthetic audio']
];
for(const [mode,path,data] of modes)test('Worker · '+mode+' · A/B/ohne: exakt begrenzte Eingabe am Transport',async t=>{
  const f=await fixture(t);
  const a=await f.add('NORD'),b=await f.add('WEST');
  f.seed();await f.assign(a,'NORD','OLD');await f.assign(b,'WEST');
  f.publish('NORD');f.publish('WEST');f.publish('LEGACY');f.publish('OLD','2020-02-01');
  for(const [id,own,other] of [[a,'NORD','WEST'],[b,'WEST','NORD'],[null,'','']]){
    const before=f.calls.length;
    const result=await f.send(path,data,brandHeaders(id));
    assert.equal(result.status,200,mode);
    assert.equal(f.calls.length,before+1);
    const {headers,body}=f.calls.at(-1),encoded=JSON.stringify(body);
    for(const key of ['X-Takt-Brand','X-Takt-Post','oai-authenticated-user-id'])assert.ok(!headers.has(key));
    assert.doesNotMatch(encoded,/HIDDEN|LEGACY|OLD_|UNASSIGNED/);
    if(!own||mode==='Alt'){assert.doesNotMatch(encoded,/NORD|WEST/);continue}
    assert.ok(!encoded.includes(other));
    assert.ok(encoded.includes(own+'_TERM'));
    for(const suffix of ['_CO','_DOC','_STYLE','_ME'])
      assert.equal(encoded.includes(own+suffix),!['Stimme','Transkript'].includes(mode),suffix);
    assert.equal(encoded.includes(own+'_HISTORY'),mode==='Text');
  }
});

test('Worker · geöffneter Beitrag, Markenwechsel, veralteter Tab, Rückkehr und Aufhebung',async t=>{
  const f=await fixture(t);
  const a=await f.add('NORD'),b=await f.add('WEST');
  f.seed();
  const post={'X-Takt-Post':'POST'};
  assert.equal((await f.ok(plan,undefined,post)).brandId,null);
  assert.equal((await f.send('generate',sample,brandHeaders(a,'POST'))).status,409);
  await f.assign(a,'POST');
  assert.equal((await f.ok(plan,undefined,post)).brandId,a);
  await f.ok('generate',sample,brandHeaders(a,'POST'));
  assert.match(JSON.stringify(f.calls.at(-1).body),/NORD_CO/);
  const stale=(await f.ok(plan)).version;
  await f.assign(b,'POST');
  assert.equal((await f.ok(plan,undefined,post)).brandId,b);
  assert.equal((await f.send(plan,{action:'assign',brandId:a,postIds:['POST'],version:stale})).status,409);
  assert.equal((await f.send('generate',sample,brandHeaders(a,'POST'))).status,409);
  await f.ok('generate',sample,brandHeaders(b,'POST'));
  const current=JSON.stringify(f.calls.at(-1).body);
  assert.match(current,/WEST_CO/);assert.doesNotMatch(current,/NORD/);
  await f.assign(null,'POST');
  assert.equal((await f.ok(plan,undefined,post)).brandId,null);
  assert.equal((await f.send('generate',sample,brandHeaders(b,'POST'))).status,409);
  assert.equal(f.calls.length,2);
});
test('Worker · keine KI bei fremder Marke, fehlendem Kontext, falscher Zuordnung oder Lesefehler',async t=>{
  const f=await fixture(t),id=await f.add('NORD');
  for(const [headers,extra] of [
    [{},{}],[brandHeaders(crypto.randomUUID()),{}],[brandHeaders(id,'MISSING'),{}],
    [{...brandHeaders(id),...disabled},{}],[{...brandHeaders(id),'oai-authenticated-user-id':'second'},{}],
    [brandHeaders(id),{TAKT_SITE_ID:'another-site'}],[brandHeaders(id),{TAKT_SITE_ORIGIN:'https://other.example.test'}]
  ]){
    const result=await f.send('generate',sample,headers,extra);
    if(extra.TAKT_SITE_ORIGIN)assert.equal(result.status,403);
    else assert.ok([400,409].includes(result.status));
    assert.equal(f.calls.length,0);
  }
  const prepare=f.env.DB.prepare.bind(f.env.DB);
  f.env.DB.prepare=sql=>{if(sql.includes('ai_knowledge'))throw Error('Unavailable');return prepare(sql)};
  assert.equal((await f.send('generate',sample,brandHeaders(id))).status,503);
  assert.equal(f.calls.length,0);
  await f.ok('generate',sample,disabled);
  assert.equal(f.calls.length,1);assert.doesNotMatch(JSON.stringify(f.calls[0].body),/NORD|UNASSIGNED|OLD_ACCOUNT/);
});
test('Worker · bestehende Daten nur bewusst übernehmen; Umbenennen behält ID und andere Marken',async t=>{
  const f=await fixture(t);
  const first=await f.ok('knowledge');
  assert.deepEqual(first.notes,unscopedNotes);
  const a=await f.add('NORD'),b=await f.add('WEST');
  const current=await f.ok(plan);
  assert.equal(JSON.stringify(current).includes('NORD_DOC'),false);
  assert.equal((await f.send(plan,{action:'create',name:'nord',version:current.version})).status,409);
  const next=await f.ok(plan,{action:'rename',name:'Nordlicht',brandId:a,version:current.version});
  assert.equal(next.brandId,a);
  assert.deepEqual(next.brands,[{id:a,name:'Nordlicht'},{id:b,name:'WEST'}]);
  const c=await f.ok(plan,{action:'create',name:'Archiv',version:next.version,copyLegacy:true});
  assert.deepEqual((await f.ok('knowledge',undefined,brandHeaders(c.brandId))).notes,{...unscopedNotes,history:false});
  assert.deepEqual((await f.ok('knowledge')).notes,unscopedNotes);
  assert.deepEqual((await f.ok(plan,undefined,{}, {TAKT_SITE_ID:'another-site'})).brands,[]);
  assert.equal((await f.ok('knowledge',undefined,{}, {TAKT_SITE_ID:'another-site'})).notes.company,'');
  const sealed=f.env.DB.sql.prepare("SELECT sealed FROM ai_knowledge WHERE owner_id='owner'").get().sealed;
  assert.doesNotMatch(sealed,/WEST_DOC|NORD_DOC|UNASSIGNED|Nordlicht/);
  assert.equal(f.calls.length,0);
});
test('Worker · leere Marke und deaktivierter Verlauf verwenden keine Ersatzquellen',async t=>{
  const f=await fixture(t),id=await f.add('NORD');f.seed();await f.assign(id,'NORD');f.publish('NORD');
  const k=await f.ok('knowledge',undefined,brandHeaders(id));
  await f.ok('knowledge',{notes:{...k.notes,history:false},version:k.version},brandHeaders(id));
  await f.ok('generate',sample,brandHeaders(id));
  assert.doesNotMatch(JSON.stringify(f.calls[0].body),/NORD_HISTORY/);
  const empty=await f.ok(plan,{action:'create',name:'Leer',version:(await f.ok(plan)).version});
  await f.ok('generate',sample,brandHeaders(empty.brandId));
  assert.doesNotMatch(JSON.stringify(f.calls[1].body),/NORD|LEGACY|UNASSIGNED|OLD_ACCOUNT/);
});

test('Worker · Stil ableiten übernimmt nur die gerade bestätigten Beispiele der Marke',async t=>{
  const f=await fixture(t),id=await f.add('NORD'),b=await f.add('WEST');
  f.seed();await f.assign(id,'NORD');f.publish('NORD');
  const scope=brandHeaders(id);
  const {version}=await f.ok('knowledge',undefined,scope);
  const {examples}=await f.ok('knowledge/examples',undefined,scope);
  assert.deepEqual(examples,[{channel:'linkedin',excerpt:'NORD_HISTORY'}]);
  const body={kind:'style',prompt:'Stil ableiten',source:JSON.stringify(examples)};
  const headers={...scope,'X-Takt-Style-Examples':version};
  await f.ok('generate',body,headers);
  const payload=JSON.stringify(f.calls[0].body);
  assert.match(payload,/NORD_HISTORY/);assert.doesNotMatch(payload,/WEST|LEGACY|UNASSIGNED/);
  await f.assign(b,'NORD');
  assert.equal((await f.send('generate',body,headers)).status,409);
  const fresh=(await f.ok('knowledge',undefined,scope)).version;
  assert.equal((await f.send('generate',body,{...scope,'X-Takt-Style-Examples':fresh})).status,409);
  assert.equal(f.calls.length,1);
});
test('Worker · auch ein konfiguriertes Servermodell erhält nur das bestätigte Markenwissen',async t=>{
  const f=await fixture(t),id=await f.add('NORD');await f.add('WEST');
  await (await encryptedRecord(f.env,name)).save(null);
  await f.ok('generate',sample,brandHeaders(id));
  assert.equal(f.calls.length,1);assert.match(f.calls[0].path,/chat\/completions$/);
  const body=JSON.stringify(f.calls[0].body);
  assert.match(body,/NORD_DOC/);assert.doesNotMatch(body,/WEST|UNASSIGNED|OLD_ACCOUNT|NORD_HIDDEN/);
});

test('Brand DNA is optional, isolated by account and limited to the chosen medium',async t=>{
  const f=await fixture(t),id=await f.add('NORD'),b=await f.add('WEST');
  const scope=brandHeaders(id);
  const {version,notes}=await f.ok('knowledge',undefined,scope);
  const identity={tone:'warm',address:'du',rhythm:'short',icons:'none',motif:'technical',light:'cool',palette:['#12678b','#ffea00'],
    visual:'Tiefblaue Linien',avoid:'Phrasen'};
  for(const bad of [{tone:'other'},{palette:['red']},{palette:Array(7).fill('#010101')},{visual:'x'.repeat(1001)},{image:'url()'}]){
    assert.equal((await f.send('knowledge',{notes:{...notes,identity:{...identity,...bad}},version},scope)).status,400);
  }
  await f.ok('knowledge',{notes:{...notes,identity},version},scope);
  assert.deepEqual((await f.ok('knowledge',undefined,scope)).notes.identity,identity);
  assert.deepEqual(await f.ok('knowledge/palette',undefined,scope),{colors:identity.palette});
  assert.deepEqual(await f.ok('knowledge/palette',undefined,brandHeaders(b)),{colors:[]});
  assert.equal((await f.send('knowledge/palette',{} ,scope)).status,405);
  for(const [mode,path,data] of modes){
    assert.equal((await f.send(path,data,scope)).status,200);
    const encoded=JSON.stringify(f.calls.at(-1).body);
    assert.equal(encoded.includes('Tiefblaue Linien'),mode==='Bild',mode);
    assert.equal(encoded.includes('#12678b'),mode==='Bild',mode);
    assert.equal(encoded.includes('Herzlich'),['Text','Stil','Stimme'].includes(mode),mode);
    assert.equal(encoded.includes('Kurze Sätze'),['Text','Stil'].includes(mode),mode);
  }
  const vision={purpose:'brand',image:'data:image/png;base64,AAAA'};
  assert.equal((await f.send('describe',vision,scope)).status,400);
  assert.equal((await f.send('describe',vision,disabled)).status,200);
  const content=JSON.stringify(f.calls.at(-1).body);
  assert.match(content,/visuelle Stilrichtung/);
  assert.doesNotMatch(content,/NORD|WEST|Herzlich|Tiefblaue/);
});
