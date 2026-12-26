import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { createStudioDraftStore, studioVideoCaptionOptional } from '../../public/studio-drafts.js';
import { createPlannerClient, PlannerClientError } from '../../public/data-client/client.mjs';
import { handlePlannerRequest } from '../../modules/data/api.mjs';
import { D1TestAdapter, R2TestAdapter } from '../data/support.mjs';

const clock = () => Date.parse('2026-12-02T12:00:00Z');

function fixture(t) {
  const DB = new D1TestAdapter();
  const BUCKET = new R2TestAdapter();
  t.after(() => DB.sql.close());
  const client = createPlannerClient({
    fetcher(path, options) {
      const headers = new Headers(options.headers);
      headers.set('oai-authenticated-user-id', 'studio-owner');
      return handlePlannerRequest(new Request('https://planner.example' + path, { ...options, headers }), { DB, BUCKET }, { clock });
    }
  });
  return { client, DB, BUCKET };
}

function draft(overrides = {}) {
  return {
    id: 'studio-sample', title: 'Aus dem Studio', caption: 'Unsere erste Szene',
    channels: ['instagram', 'facebook'], channelTexts: { instagram: 'Ein eigener Kanaltext' },
    tags: ['Produktion', 'Short'], ...overrides
  };
}

function video() {
  return new File([Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3, 0x01)], 'studio.webm', { type: 'video/webm' });
}

test('Studio saves title, labels, channel copy and video as an ordinary editable draft', async t => {
  const { client } = fixture(t);
  const studio = createStudioDraftStore({ client, clock });
  const channels = await studio.loadStudioChannels();
  assert.ok(channels.some(({ id, enabled }) => id === 'instagram' && enabled));
  for (const target of ['youtube','x']) assert.ok(channels.some(({ id, enabled }) => id === target && enabled));
  const input = draft({ file: video(), altText: 'Zwei Szenen aus der Werkstatt' });
  assert.deepEqual(await studio.saveStudioDraft(input), { id: input.id });
  assert.deepEqual(await studio.saveStudioDraft(input), { id: input.id });

  const snapshot = await client.load();
  assert.equal(snapshot.revision, 1);
  assert.equal(snapshot.posts.length, 1);
  assert.equal(snapshot.media.length, 1);
  const [stored] = snapshot.posts;
  assert.equal(stored.title, input.title);
  assert.equal(stored.stage, 'draft');
  assert.equal(stored.scheduledAt, null);
  assert.deepEqual(stored.tags, input.tags);
  assert.equal(stored.body, input.caption);
  assert.equal(snapshot.media[0].altText, input.altText);
  for (const variant of stored.variants) {
    const channelText = input.channelTexts[variant.channelId];
    assert.equal(variant.format, 'post');
    assert.equal(variant.status, 'draft');
    assert.equal(variant.body, channelText ?? input.caption);
    assert.equal(variant.inheritsBody, channelText === undefined);
    assert.deepEqual(variant.mediaIds, [snapshot.media[0].id]);
  }
});

test('a TikTok Short can be saved without caption or title, including a titled YouTube cross-post',async t=>{
  const {client}=fixture(t);
  const studio=createStudioDraftStore({client,clock});
  const input=draft({title:'',caption:'',channels:['tiktok'],channelTexts:{},file:video(),altText:'Stadtpark im Schnee'});
  const mixed={...input,id:'two',title:'Im Stadtpark',channels:['youtube','tiktok']};
  for (const draft of [input,mixed]) {
    assert.equal(studioVideoCaptionOptional(draft.channels,draft.title),true);
    assert.deepEqual(await studio.saveStudioDraft(draft),{id:draft.id});
    assert.deepEqual(await studio.saveStudioDraft(draft),{id:draft.id});
  }
  const snapshot=await client.load();
  assert.equal(snapshot.posts.length,2);
  assert.equal(snapshot.media.length,2);
  assert.equal(snapshot.posts.find(post=>post.id===input.id).title,'');
  for (const post of snapshot.posts) {
    assert.equal(post.stage,'draft');
    assert.equal(post.body,'');
    assert.ok(post.variants.some(variant=>variant.channelId==='tiktok'));
    for (const variant of post.variants) {
      assert.equal(variant.body,'');
      assert.equal(variant.mediaIds.length,1);
      assert.equal(snapshot.media.find(asset=>asset.id===variant.mediaIds[0]).altText,input.altText);
    }
  }
});

test('TikTok captionless drafts still require video, alt text and compatible channels before any I/O',async()=>{
  const client={load:()=>assert.fail('unexpected read'),uploadMedia:()=>assert.fail('unexpected upload')};
  const studio=createStudioDraftStore({client,clock});
  const input=draft({title:'',caption:'',channels:['tiktok'],channelTexts:{},file:video(),altText:'Schnee'});
  for (const patch of [{file:null},{altText:' '},{channels:[]},{channels:['tiktok','youtube']},{channels:['tiktok','x']}]) {
    await assert.rejects(studio.saveStudioDraft({...input,...patch}),{code:'INVALID_STUDIO_DRAFT'});
  }
});

test('Studio links only the confirmed TikTok video revision, never media bytes or copy', async t => {
  const {client} = fixture(t);
  const studio = createStudioDraftStore({client,clock});
  const input = draft({title:'',caption:'',channels:['tiktok'],channelTexts:{},file:video(),altText:'Stadtpark im Schnee'});
  const ready = {readyProviders:['tiktok'], hasMore:false, receipts:[]};
  const options = {loadHistory:async () => ready, listManual:async () => []};
  assert.equal(await studio.studioTikTokHandoff(input.id,options),null);
  await studio.saveStudioDraft(input);
  const snapshot = await client.load();
  assert.equal(await studio.studioTikTokHandoff(input.id,options),
    '/tiktok-upload.html#planner=studio-sample&channel=tiktok&revision=' + snapshot.revision);
  for (const patch of [{readyProviders:[]},{hasMore:true},{readyProviders:['reddit']}]) {
    assert.equal(await studio.studioTikTokHandoff(input.id,{...options,loadHistory:async () => ({...ready,...patch})}),null);
  }
  const receipt = {id:'a'.repeat(43),provider:'tiktok',postId:input.id,channelId:'tiktok',sourceMatches:true};
  for (const state of ['processing','inbox','unconfirmed','published']) {
    const loadHistory = async () => ({...ready,receipts:[{...receipt,state}]});
    assert.equal(await studio.studioTikTokHandoff(input.id,{...options,loadHistory}),null);
  }
  assert.equal(await studio.studioTikTokHandoff(input.id,{...options,listManual: async () => [receipt]}),null);
  for (const field of ['listManual','loadHistory']) {
    assert.equal(await studio.studioTikTokHandoff(input.id,{...options,[field]:async () => {throw Error('offline');}}),null);
  }
  assert.deepEqual(await client.load(),snapshot);
  await client.save({...snapshot,settings:{...snapshot.settings,locale:'en-GB'}});
  assert.equal(await studio.studioTikTokHandoff(input.id,options),null);
});

test('Studio skips the provider lookup for other destinations, unsaved media and files over the TikTok limit',async t => {
  const {client} = fixture(t);
  const studio = createStudioDraftStore({client,clock});
  const file = new File([await video().arrayBuffer(),new Uint8Array(8 * 1024 * 1024)],'large.webm',{type:'video/webm'});
  let requests = 0;
  const options = {loadHistory:async () => {requests++;return {readyProviders:['tiktok'],hasMore:false,receipts:[]};}};
  for (const input of [
    draft({id:'other',file:video(),altText:'Abend im Park'}),
    draft({id:'text',channels:['tiktok']}),
    draft({id:'large',channels:['tiktok'],file,altText:'Stadtpark im Schnee'})
  ]) {
    await studio.saveStudioDraft(input);
    assert.equal(await studio.studioTikTokHandoff(input.id,options),null);
  }
  assert.equal(requests,0);
});

test('Studio hides the review link on return and discards stale checks after editing or switching tabs', async () => {
  const script = readFileSync(new URL('../../public/studio.js',import.meta.url),'utf8');
  const source = script.slice(script.indexOf('async function refreshTikTokReview()'),script.indexOf('function clearRendered()'));
  const link = {hidden:true,removeAttribute(name) {delete this[name];}};
  const href = '/tiktok-upload.html#planner=studio-sample&channel=tiktok&revision=1';
  const requests = [];
  const ui = vm.createContext({
    byId:id => id === 'studio-tiktok-upload' ? link : {},savedId:'studio-sample',draftId:'studio-sample',
    document:{hidden:false},selected:new Set(['tiktok']),rendered:{},reviewVersion:0,updateControls(){},
    studioTikTokHandoff:() => new Promise(resolve => requests.push(resolve))
  });
  vm.runInContext(source,ui);
  const first = ui.refreshTikTokReview();
  requests.shift()(href);
  await first;
  assert.equal(link.href,href);
  assert.equal(link.hidden,false);
  const before = ui.refreshTikTokReview();
  ui.document.hidden = true;
  await ui.refreshTikTokReview();
  assert.equal(link.hidden,true);
  assert.equal(link.href,undefined);
  ui.document.hidden = false;
  const after = ui.refreshTikTokReview();
  requests.pop()(null);
  requests.shift()(href);
  await Promise.all([before,after]);
  assert.equal(link.hidden,true);
  const stale = ui.refreshTikTokReview();
  ui.invalidateSave();
  requests.shift()(href);
  await stale;
  assert.equal(link.hidden,true);
  assert.equal(link.href,undefined);
});

test('a Short keeps distinct X and YouTube copy with a single saved video', async t => {
  const {client} = fixture(t);
  const studio = createStudioDraftStore({client,clock});
  const channels = ['x','youtube'];
  const channelTexts = {x:'Im Studio',youtube:'Ein Blick hinter die Kulissen'};
  await studio.saveStudioDraft(draft({channels,channelTexts,file:video(),altText:'Werkstatt'}));
  const snapshot = await client.load();
  assert.equal(snapshot.media.length,1);
  assert.equal(snapshot.posts[0].stage,'draft');
  const variants = snapshot.posts[0].variants;
  assert.deepEqual(variants.map(item=>item.channelId).sort(),channels);
  for (const variant of variants) {
    assert.equal(variant.body,channelTexts[variant.channelId]);
    assert.deepEqual(variant.mediaIds,[snapshot.media[0].id]);
    assert.equal(variant.inheritsBody,false);
  }
});

test('a concurrent planner edit is preserved by a revision reload and the video is uploaded once', async t => {
  const { client } = fixture(t);
  let writes = 0, uploads = 0;
  const studio = createStudioDraftStore({ clock, client: {
    ...client,
    async save(snapshot) {
      if (++writes === 1) {
        const latest = await client.load();
        await client.save({ ...latest, settings: { ...latest.settings, locale: 'en-GB' } });
      }
      return client.save(snapshot);
    },
    async uploadMedia(file, alt) {
      uploads++;
      return client.uploadMedia(file, alt);
    }
  } });
  await studio.saveStudioDraft(draft({ file: video(), altText: 'Ein kurzer Clip' }));
  const snapshot = await client.load();
  assert.equal(writes, 2);
  assert.equal(uploads, 1);
  assert.equal(snapshot.posts.length, 1);
  assert.equal(snapshot.revision, 2);
  assert.equal(snapshot.settings.locale, 'en-GB');
});

test('a lost commit response is recovered only by matching the saved draft and its media', async t => {
  const { client } = fixture(t);
  let writes = 0;
  const studio = createStudioDraftStore({ clock, client: {
    ...client,
    async save(snapshot) {
      writes++;
      await client.save(snapshot);
      throw Error('Verbindung verloren.');
    }
  } });
  const input = draft({ file: video(), altText: 'Beschreibung' });
  assert.deepEqual(await studio.saveStudioDraft(input), { id: input.id });
  assert.deepEqual(await studio.saveStudioDraft(input), { id: input.id });
  assert.equal(writes, 1);

  const latest = await client.load();
  await client.save({ ...latest, posts: latest.posts.map(post => ({ ...post, title: 'Manuell geändert' })) });
  await assert.rejects(studio.saveStudioDraft(input), { code: 'STUDIO_DRAFT_CHANGED' });
  assert.equal(writes, 1);
  assert.equal((await client.load()).posts[0].title, 'Manuell geändert');
});

test('unconfirmed write and upload outcomes do not submit a second mutation for the same operation', async t => {
  const { client } = fixture(t);
  let writes = 0, uploads = 0;
  const studio = createStudioDraftStore({ clock, client: {
    ...client,
    async save() { writes++; throw Error('Zeitüberschreitung.'); },
    async uploadMedia() { uploads++; throw Error('Upload nicht bestätigt.'); }
  } });
  const input = draft();
  const clip = draft({ id: 'studio-video', file: video(), altText: 'Aus der Produktion' });
  for (let attempt = 0; attempt < 2; attempt++) {
    await assert.rejects(studio.saveStudioDraft(input), { code: 'STUDIO_SAVE_UNCONFIRMED' });
    await assert.rejects(studio.saveStudioDraft(clip), { code: 'STUDIO_UPLOAD_UNCONFIRMED' });
  }
  assert.equal(writes, 1);
  assert.equal(uploads, 1);
});

test('input and stay-with-draft validation runs before uploading or saving', async () => {
  const studio = createStudioDraftStore({ clock, client: {
    load() { assert.fail('Unexpected planner read'); },
    save() { assert.fail('Unexpected planner write'); },
    uploadMedia() { assert.fail('Unexpected upload'); }
  } });
  for (const input of [
    draft({ channels: ['unknown-provider'], channelTexts: {} }),
    draft({ caption: ' ', channelTexts: {} }),
    draft({ file: video(), altText: ' ' }),
    draft({ file: video(), altText: 'Beschreibung', channels: [] }),
    draft({ file: new File([Uint8Array.of(0)], 'input.txt', { type: 'text/plain' }), altText: 'Beschreibung' })
  ]) {
    await assert.rejects(studio.saveStudioDraft(input), error =>
      error instanceof PlannerClientError && error.code === 'INVALID_STUDIO_DRAFT');
  }
});

test('Studio switches to a usable manual workspace when text AI is unavailable, retaining notes',async()=>{
  const script=readFileSync(new URL('../../public/studio.js',import.meta.url),'utf8');
  const probe=script.slice(script.indexOf('async function probeAI()'),script.indexOf('function totalSeconds()'));
  for(const enabled of [false,true]){
    const nodes=new Map();
    function byId(id){
      if(!nodes.has(id)) nodes.set(id,{classList:{toggle(){}},parent:{hidden:false},closest(){return this.parent;}});
      return nodes.get(id);
    }
    byId('studio-text-source').value='Bestehende Notizen';
    const ui=vm.createContext({
      byId,aiEnabled:false,imageEnabled:false,location:{hash:'#analysis'},writingTask:null,
      updateTask(){byId('studio-text-source-label').textContent='Kennzahlen';},
      fetch:async path=>{assert.equal(path,'/api/ai/status');return Response.json({enabled});},
      updateControls(){}
    });
    vm.runInContext(probe,ui);
    await ui.probeAI();
    assert.equal(byId('studio-generate').hidden,!enabled);
    assert.equal(byId('studio-text-source').value,'Bestehende Notizen');
    assert.equal(byId('studio-text-mode').parent.hidden,!enabled);
    assert.equal(byId('studio-text-generate').parent.hidden,!enabled);
    assert.equal(ui.writingTask,enabled?null:'caption');
    if(!enabled)assert.equal(byId('studio-text-source-label').textContent,'Kennzahlen');
  }
});

test('scenario tiles retain an accessible scene number, literal heading, and duration after changes',()=>{
  const script=readFileSync(new URL('../../public/studio.js',import.meta.url),'utf8');
  const scene=script.slice(script.indexOf('function sceneButton('),script.indexOf('function showAssetNames('));
  const ui=vm.createContext({
    scenes:[{heading:'<em>Start</em>',seconds:3},{heading:'',seconds:10}],sceneIndex:0,
    document:{createElement:()=>({dataset:{},setAttribute(name,value){this[name]=value;},append(...nodes){this.children=nodes;}})}
  });
  vm.runInContext(scene,ui);
  const tile=ui.sceneButton(0);
  assert.equal(tile.children[0].textContent,'<em>Start</em>');
  assert.equal(tile.children[1].textContent,'3 s');
  assert.equal(tile['aria-pressed'],'true');
  assert.equal(tile['aria-label'],'Szene 1, <em>Start</em>, 3 s');
  ui.scenes[1].seconds=4;
  assert.equal(ui.sceneButton(1)['aria-label'],'Szene 2, 4 s');
});

test('idea handoff keeps the title once without dropping a distinct first line or overwriting new typing',async()=>{
  const script=readFileSync(new URL('../../public/studio.js',import.meta.url),'utf8');
  const refresh=script.slice(script.indexOf('async function refreshChannels('),script.indexOf('function showChannelTexts('));
  for (const [title,text,expected,initial=''] of [
    ['Start','Start\nHeute','Start\nHeute'],
    ['Start','Start\r\nHeute','Start\r\nHeute'],
    ['Start','Start heute','Start\n\nStart heute'],
    ['Start','','Start'],
    ['','Heute','Heute'],
    ['Start','Start\nHeute','Schon getippt','Schon getippt']
  ]) {
    const post={id:'a',status:'idea',title,text};
    const prompt={value:initial};
    const ui=vm.createContext({
      URLSearchParams,location:{search:'?idea=a'},CHANNELS:[],
      createTaktStore:()=>({load:async()=>({channels:[],posts:[post]})}),
      byId:()=>({hidden:false}),value:()=>prompt.value,
      setValue:(_,next)=>{prompt.value=next;},channelList(){},updateControls(){}
    });
    vm.runInContext(refresh,ui);
    await ui.refreshChannels();
    assert.equal(prompt.value,expected);
  }
});
