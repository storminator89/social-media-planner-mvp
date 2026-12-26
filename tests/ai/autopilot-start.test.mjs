import test from 'node:test';
import assert from 'node:assert/strict';
import {autopilotEntry,previewConfig} from '../../public/autopilot-start.js';
import {publicSource} from '../../modules/ai/web-source.mjs';
import {validObjective} from '../../modules/ai/strategy.mjs';

const prefix='#autopilot?';
const detail='website=Atelier.de&projekt=atelier/kurse.git&themen=Druck%2C+B%C3%BCcher&anfragen=5&zielgruppe=Teams';
const {proposal}=autopilotEntry(prefix+detail);

test('starter fragments only suggest public sources, a bounded monthly objective and human-readable text',()=>{
  assert.equal(autopilotEntry('#home'),null);
  assert.deepEqual(autopilotEntry('#autopilot'),{});
  assert.equal(proposal.goal,'Expertise für Druck und Bücher zeigen und qualifizierte Anfragen gewinnen.');
  assert.equal(proposal.topics,'Druck, Bücher');
  assert.equal(proposal.audience,'Teams');
  assert.deepEqual(proposal.objective,{metric:'leads',target:5,adapt:false});
  assert.ok(validObjective(proposal.objective));
  assert.deepEqual(proposal.sources.map(s=>s.url),['https://atelier.de/','https://github.com/atelier/kurse/releases/latest']);
  for(const s of proposal.sources)assert.equal(publicSource(s.url).link,s.url);
  const added=previewConfig(null,proposal);
  assert.equal(added.config.brandId,null);
  assert.equal(added.config.auto,false);
  assert.equal(added.extra.length,2);
  for(const [key,metric] of [['besuche','visits'],['anmeldungen','signups'],['verkaeufe','sales']]){
    const {proposal:p}=autopilotEntry(prefix+'website=atelier.de&'+key+'=10');
    assert.equal(p.objective.metric,metric);
    assert.ok(validObjective(p.objective));
  }
});

test('reject invalid links as a whole, including addresses with credentials, paths, alternate origins and hidden options',()=>{
  for(const value of ['','localhost','10.0.0.1','127.0.0.1.nip.io','[::1]','example.com:443','atelier.de?key','atelier.de/#abc',
    'www.github.com','user:password@atelier.de','atelier.test','a.b.local','xn--bcher-kva.de','https://atelier.de','atelier.de%00'])
    assert.deepEqual(autopilotEntry(prefix+'website='+value),{invalid:true},value);
  for(const value of ['user','company/..','../repo','name/repo?x','user/repo%2Fmore','name/..%2Frepo','name/repo#frag','company/repo/','user/.git'])
    assert.deepEqual(autopilotEntry(prefix+'projekt='+value),{invalid:true},value);
  for(const field of ['auto=1','brandId=other','model=test','themen=a%0Ab','themen=%3Cimg%3E','themen=1,2,3,4,5,6',
    'website=b.de','anfragen=0','anfragen=+1','anfragen=-3','anfragen=9&besuche=20','anfragen=1e3','anfragen=NaN',
    'zielgruppe='+('a'.repeat(1201)),'__proto__=x','action=prepare','constructor=x'])
    assert.deepEqual(autopilotEntry(prefix+'website=atelier.de&'+field),{invalid:true},field);
});

test('preview never overwrites existing data, treats a known project case-insensitively and respects capacity',()=>{
  const existing={auto:true,goal:'Eigenes Ziel',audience:'Eigenes Publikum',topics:'Illustration',brandId:'private-id',
    objective:{metric:'sales',target:9,adapt:true},sources:[{url:'https://github.com/ATELIER/Kurse/releases/latest',kind:'release'}]};
  const before=structuredClone(existing);
  const next=previewConfig(existing,proposal);
  assert.deepEqual(next.extra,[proposal.sources[0]]);
  assert.deepEqual(next.config,{...before,sources:[...before.sources,proposal.sources[0]]});
  assert.deepEqual(existing,before);
  assert.equal(previewConfig(next.config,proposal).changed,false);
  const full={...existing,sources:Array.from({length:8},(_,i)=>({kind:'industry',url:'https://news'+i+'.de/'}))};
  const result=previewConfig(full,proposal);
  assert.equal(result.full,true);
  assert.equal(result.changed,false);
  assert.deepEqual(result.config,full);
});
