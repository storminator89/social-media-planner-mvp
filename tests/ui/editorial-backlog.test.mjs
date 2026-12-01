import {test} from 'node:test';
import assert from 'node:assert/strict';
import {backlogRecords, renderBacklog} from '../../public/editorial-backlog.js';
import {editorialHandoff} from '../../public/editorial-handoff.js';

const image = {
  id: 'media-a', url: '/api/planner/media/media-a', type: 'image/png',
  name: 'Redaktion.png', alt: 'Ein Blatt im Fenster'
};
const make = (id, fields = {}) => ({
  id, status: 'draft', title: 'Fenster', text: 'Notiz am Morgen', tags: ['Redaktion'],
  channels: ['instagram'], variantTexts: {}, mediaItems: [], updatedAt: '2027-01-01T10:00:00Z',
  scheduledAt: null, scheduledInstant: null, scheduleBinding: null, timeZone: 'Europe/Berlin',
  ...fields
});
const fixture = () => ({
  settings: {timezone:'Europe/Berlin'},
  channels: [{id:'instagram',name:'Instagram'},{id:'mastodon',name:'Mastodon'}],
  posts: [
    make('idea',{status:'idea',channels:[],title:'Redaktionstagebuch'}),
    make('draft',{variantTexts:{instagram:'Eigener Frühsport'},mediaItems:[image]}),
    make('plan',{status:'scheduled',scheduledAt:'2027-01-02T10:00',scheduledInstant:'2027-01-02T09:00:00Z'}),
    make('archive',{status:'archived'})
  ]
});
test('backlog stages and counts share channel, label and multi-term search',()=>{
  const state = fixture(), before = structuredClone(state);
  assert.deepEqual(backlogRecords(state).counts,{all:3,idea:1,draft:1,scheduled:1,archived:1});
  assert.deepEqual(backlogRecords(state,{query:'frühsport instagram',tag:'Redaktion'}).posts.map(post=>post.id),['draft']);
  assert.deepEqual(backlogRecords(state,{channel:'instagram',stage:'idea'}).posts,[]);
  assert.deepEqual(backlogRecords(state,{stage:'archived'}).posts.map(post=>post.id),['archive']);
  assert.deepEqual(state,before);
});

test('backlog exposes real edit and plan actions, and escapes media and content',()=>{
  const state = fixture();
  state.posts[1].title='<script>redaktion</script>';
  const grid=renderBacklog(state,{stage:'draft',layout:'grid'});
  assert.match(grid,/data-post-id="draft"/);
  assert.match(grid,/data-backlog-plan="draft"/);
  assert.match(grid,/href=|src="\/api\/planner\/media\/media-a"/);
  assert.doesNotMatch(grid,/<script>/);
  assert.match(renderBacklog(state,{stage:'archived'}),/data-action="copy-archive"/);
  assert.doesNotMatch(renderBacklog(state,{available:false}),/data-post-id/);
});

test('handoff selects real channel text and owned files and excludes archived data',()=>{
  const state=fixture();
  const post=state.posts[1];
  post.channels=['instagram','mastodon'];
  post.channelMediaItems={instagram:[image],mastodon:[]};
  const handoff=editorialHandoff(state,post.id);
  assert.deepEqual(handoff.map(channel=>[channel.name,channel.text,channel.files.length]),[
    ['Instagram','Eigener Frühsport',1], ['Mastodon','Notiz am Morgen',0]
  ]);
  assert.deepEqual(handoff[0].files[0],image);
  assert.deepEqual(editorialHandoff(state,'archive'),[]);
  assert.deepEqual(editorialHandoff(state,'unknown'),[]);
});
