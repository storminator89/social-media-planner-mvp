import assert from 'node:assert/strict';
import test from 'node:test';
import {searchPlanner} from '../../public/planner-search.js';

const post = (id, title, fields = {}) => ({
  id, title, status:'draft', text:'Redaktionsnotiz', tags:[], channels:['studio'], ...fields
});
const state = posts => ({posts, channels:[{id:'studio', name:'Facebook Studio'}]});

test('exact titles stay visible when older contextual matches exceed the result limit', () => {
  const broad = Array.from({length:10},(_,i) => post('draft-'+i,'Redaktionsnotiz '+i,{text:'Stadtfest im Juni'}));
  const data = state([...broad, post('prefix','Stadtfest Doku'),post('exact','Stadtfest')]);
  const before = structuredClone(data);
  const results = searchPlanner(data,'Stadtfest');
  assert.deepEqual(results.filter(item => item.kind === 'post').map(item => item.id),[
    'exact','prefix','draft-0','draft-1','draft-2','draft-3','draft-4','draft-5'
  ]);
  assert.deepEqual(data,before);
});

test('title relevance recognizes German accents and normalized spaces without losing cross-field hits', () => {
  const results = searchPlanner(state([
    post('context','Redaktionsnotiz',{tags:['Aktion'],variantTexts:{studio:'Frühling'}}),
    post('reordered','Aktion für den Frühling'),post('phrase','Kampagne Frühling Aktion'),
    post('prefix','Frühling Aktion 2027'),post('exact','Frühling  Aktion')
  ]),' FRUHLING   AKTION ');
  assert.deepEqual(results.slice(0,5).map(item => item.id),['exact','prefix','phrase','reordered','context']);
});

test('exact post titles outrank command aliases while named views still open directly', () => {
  const data = state([post('title','Inhalte',{status:'idea'}),post('context','Übersicht fürs Team',{text:'Kalender'})]);
  const title = searchPlanner(data,'Inhalte');
  assert.equal(title[0].kind,'idea');
  assert.equal(title[0].id,'title');
  const view = searchPlanner(data,'Kalender');
  assert.equal(view[0].kind,'view');
  assert.equal(view[0].view,'calendar');
  assert.deepEqual(view.slice(-3).map(item => [item.kind,item.view,item.query]),[
    ['filter','backlog','Kalender'],['filter','queue','Kalender'],['filter','media','Kalender']
  ]);
  assert.ok(searchPlanner(data,'Inhalte',{available:false}).every(item => !Object.hasOwn(item,'id')));
});
