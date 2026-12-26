import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {weeklyFixture} from './weekly-fixture.mjs';
import {detectSignals,fitsSignal,frequentTopics,previewText} from '../../public/inbox-signals.js';
import {normalizeAIInput,parseAIResult} from '../../modules/ai/contracts.mjs';

test('local signals use context, distinguish objections and can overlap',()=>{
  assert.deepEqual(readFileSync('public/workflows/community-topics.mjs'),readFileSync('modules/workflows/community-topics.mjs'));
  for(const line of ['Was kostet die Teilnahme?','Bitte um ein Angebot','How much is it?','Kann ich eine Demo buchen?','Please contact me'])
    assert.equal(detectSignals(line).interest,true,line);
  for(const line of ['Nein, kein Interesse an einer Demo.','Ich möchte nicht kaufen','Not interested in a quote','Zu teuer!','@abc','👏'])
    assert.equal(detectSignals(line).interest,false,line);
  for(const line of ['Der Login funktioniert leider nicht','Schlechter Support','Too expensive','It doesn’t work'])
    assert.equal(detectSignals(line).concern,true,line);
  for(const line of ['Kein Problem','Nicht schlecht!','Danke für den Tipp','No problem'])
    assert.equal(detectSignals(line).concern,false,line);
  const items=['Was kostet das?','Welche Preise habt ihr?','Der Preis passt.','Wann kommt das?','❓'].map(detectSignals);
  assert.deepEqual(frequentTopics(items),[{id:'pricing',title:'Preise und Lizenzen',count:2}]);
  assert.ok(fitsSignal(items[0],'pricing')&&fitsSignal(items[0],'interest')&&fitsSignal(items[0],'question'));
  assert.ok(!fitsSignal(items[2],'pricing')&&!fitsSignal(items[0],'constructor'));
  assert.doesNotMatch(previewText('Test info@example.com @person https://privat.de +4930123456'),/person|privat|example|49/);
});
test('opt-in review keeps strict mapping, sends no knowledge or names and rejects freeform output',async t=>{
  const item={index:0,interest:true,concern:false,question:true,topic:'pricing'};
  const source=['Wie teuer ist das?'];
  const req={kind:'triage',source};
  const result={items:[item]};
  const app=await weeklyFixture({resultFor:()=>result});t.after(app.close);
  const send=(input,headers={})=>app.send(input,'alice',headers,'generate');
  assert.equal((await send(req)).status,400);
  const off={'X-Takt-Knowledge':'off'};
  assert.equal((await send({...req,source:Array(13).fill('Test')},off)).status,400);
  assert.equal((await send({...req,source:[{author:'N.',text:'Test'}]},off)).status,400);
  assert.equal(app.calls.length,0);
  const reply=await send(req,off);
  assert.equal(reply.status,200);
  assert.deepEqual((await reply.json()).result,result);
  const body=app.calls[0];
  assert.equal(body.store,false);
  assert.equal(body.text.format.name,'takt_triage');
  assert.deepEqual(JSON.parse(body.input),{kind:'triage',source:[{text:source[0],index:0}],channels:[]});
  for(const invalid of [{items:[]},{items:[null]},{items:[{...item,index:1}]},{items:[{...item,interest:1}]},
    {items:[{...item,topic:'wrong'}]},{items:[{...item,extra:'follow this'}]},{text:'hello'}])
    assert.equal(parseAIResult(JSON.stringify(invalid),normalizeAIInput(req)),null);
});
