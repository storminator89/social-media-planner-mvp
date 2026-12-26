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
  assert.match(grid,/<h2><button[^>]+data-post-id="draft"[^>]+>[^<]+<\/button><\/h2>/);
  assert.match(grid,/<details class="backlog-actions backlog-disclosure">\s*<summary[^>]+aria-label="Weitere Aktionen: &lt;script&gt;redaktion&lt;\/script&gt;"/);
  assert.match(grid,/data-backlog-plan="draft"><svg[^>]*aria-hidden="true"[^>]*>[^\n]*<\/svg>Termin wählen/);
  assert.match(grid,/data-backlog-handoff="draft"/);
  assert.match(grid,/data-backlog-layout="grid" aria-pressed="true"><svg[^>]*aria-hidden="true"[^>]*>[^\n]*<\/svg>Karten/);
  assert.match(grid,/data-backlog-layout="list" aria-pressed="false"/);
  assert.match(grid,/href=|src="\/api\/planner\/media\/media-a"/);
  assert.doesNotMatch(grid,/<script\b/i);
  assert.match(renderBacklog(state,{stage:'archived'}),/data-action="copy-archive"/);
  assert.doesNotMatch(renderBacklog(state,{available:false}),/data-post-id/);
});

test('empty backlog distinguishes first use from a filter with no results',()=>{
  const state={...fixture(),posts:[]};
  assert.match(renderBacklog(state),/class="editorial-empty editorial-empty--backlog">/);
  assert.match(renderBacklog(state),/data-action="new-idea"><svg[^>]*aria-hidden="true"[^>]*>[^\n]*<\/svg>Idee festhalten/);
  assert.match(renderBacklog(state,{stage:'draft'}),/Noch keine Entwürfe/);
  const filtered=renderBacklog(state,{query:'Redaktion'});
  assert.match(filtered,/Keine passenden Inhalte/);
  assert.match(filtered,/data-action="clear-filters"><svg[^>]*aria-hidden="true"[^>]*>[^\n]*<\/svg>Filter zurücksetzen/);
  assert.match(filtered,/editorial-empty-filtered/);
});

test('a generated title does not repeat the opening line as the excerpt',()=>{
  const state={...fixture(),posts:[make('draft',{title:'',text:'Titel aus dem Text\nDer zweite Satz'})]};
  const html=renderBacklog(state);
  assert.match(html,/<h2><button[^>]+aria-label="Weiterbearbeiten: Titel aus dem Text">Titel aus dem Text<\/button><\/h2>\s*<p>Der zweite Satz<\/p>/);
});

test('search previews the matching channel text and leaves ordinary browsing concise',()=>{
  const state=fixture();
  state.posts[1].variantTexts.instagram='I\u0307 '.repeat(130) + 'Eigener Frühsport <Script> im Park';
  const matches=renderBacklog(state,{query:'fruhsport instagram'});
  assert.match(matches,/<p class="editorial-match"><strong>Instagram<\/strong> · …[^<]*Eigener Frühsport &lt;Script&gt; im Park<\/p>/);
  assert.doesNotMatch(matches,/<Script>|(?:I\u0307 ){16}/);
  assert.doesNotMatch(renderBacklog(state),/editorial-match|Frühsport/);
  assert.doesNotMatch(renderBacklog(state,{query:'Fenster',stage:'draft'}),/editorial-match/);
});

test('search quotes the relevant part of a long base text',()=>{
  const text='Einführungsabschnitt '.repeat(12)+'Der gesuchte Novembertermin steht hier.';
  const html=renderBacklog({...fixture(),posts:[make('draft',{text})]},{query:'Novembertermin'});
  assert.match(html,/<p class="editorial-match"><strong>Beitragstext<\/strong> · …[^<]*Novembertermin steht hier\.<\/p>/);
  assert.doesNotMatch(html,/Einführungsabschnitt Einführungsabschnitt Einführungsabschnitt/);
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

test('manual channel handoff keeps the copy separate from trusted public destinations',()=>{
  const state = fixture();
  const post = state.posts[1];
  post.channels = ['threads','tiktok','pinterest','reddit'];
  state.channels = post.channels.map(id=>({id,platform:id,name:id}));
  post.title = '';
  post.variantTexts = {reddit:'Erste Zeile <redaktion>\r\nZweite Zeile',pinterest:'🌿'.repeat(101)};
  const handoff = editorialHandoff(state,post.id,{metaEnabled:true});
  assert.deepEqual(handoff.map(channel=>channel.external.url),[
    'https://www.threads.com/intent/post',
    'https://www.tiktok.com/tiktokstudio/upload',
    'https://help.pinterest.com/de/article/create-a-pin-from-an-image-or-video',
    'https://www.reddit.com/submit',
  ]);
  assert.ok(handoff.every(channel=>!channel.metaHref));
  assert.equal(handoff[2].title,'🌿'.repeat(100));
  assert.equal(handoff[3].title,'Erste Zeile <redaktion>');
  assert.equal(handoff[3].text,post.variantTexts.reddit);
});

test('Bluesky handoff keeps the saved revision for native text and approved image formats',()=>{
  const state = {...fixture(),revision:8,channels:[{id:'bluesky',name:'Bluesky'}]};
  const post = state.posts[1];
  post.channels = ['bluesky'];
  delete post.cover;
  post.mediaItems = [];
  const handoff = () => editorialHandoff(state,post.id,{blueskyEnabled:true})[0];
  assert.equal(editorialHandoff(state,post.id)[0].blueskyHref,undefined);
  assert.equal(handoff().blueskyHref,`/bluesky-publish.html#planner=${post.id}&channel=bluesky&revision=8`);
  post.cover = 'studio';
  assert.equal(handoff().blueskyHref,undefined);
  delete post.cover;
  post.mediaItems = [image];
  assert.equal(handoff().blueskyHref,`/bluesky-publish.html#planner=${post.id}&channel=bluesky&revision=8`);
  post.mediaItems = [{...image,alt:''}];
  assert.equal(handoff().blueskyHref,undefined);
  post.mediaItems = [{...image,type:'video/mp4'}];
  assert.equal(handoff().blueskyHref,undefined);
});

test('first use hides empty controls but each populated filter state keeps an appropriate next action',()=>{
  const state={...fixture(),posts:[]};
  assert.match(renderBacklog(state),/class="backlog-toolbar" hidden/);
  assert.match(renderBacklog(state,{stage:'draft'}),/data-action="new-draft"/);
  assert.match(renderBacklog(state,{stage:'scheduled'}),/data-action="new-post"/);
  assert.doesNotMatch(renderBacklog(state,{stage:'archived'}),/data-action="new-idea"/);
  assert.match(renderBacklog(state,{stage:'draft',query:'test'}),/data-action="clear-filters"/);
});
