import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {automationBoards,automationExample} from '../../public/automation.js';
import {AUTOMATION_PUBLISHERS,normalizeAutomationPostInput} from '../../modules/automation/post-service.mjs';
import {CHANNELS} from '../../modules/data/planner-targets.mjs';
import {validSocialText,socialTextLimits} from '../../public/social-text.js';

const instant = Date.parse('2026-12-12T10:13:52.012Z');
const boardId = '12345678901234567890123456789012';
const html = readFileSync(new URL('../../public/automation.html',import.meta.url),'utf8');
const channels = [...html.matchAll(/data-channel="([a-z]+)"/g)].map(match=>match[1]);
const modes = [...html.matchAll(/name="mode" value="([a-z]+)"/g)].map(match=>match[1]);

test('the API page offers every planner target and separates the five API publishers',()=>{
  assert.deepEqual(channels.toSorted(),CHANNELS.map(channel=>channel.id).toSorted());
  assert.deepEqual(channels.slice(0,5),AUTOMATION_PUBLISHERS);
  const extra=html.match(/<details class="api-workspace" id="api-more-targets">([\s\S]*?)<\/details>/)?.[1];
  assert.match(extra,/Weitere Kanäle/);
  assert.deepEqual([...extra.matchAll(/data-channel="([a-z]+)" aria-pressed="false"/g)].map(match=>match[1]),
    ['bluesky','mastodon','reddit','tiktok','x','youtube']);
  assert.deepEqual(modes,['draft','plan','schedule','publish']);
  assert.match(html,/value="draft" checked/);
  assert.match(html,/canPublish: true/);
  assert.match(html,/\/api\/v1\/channels/);
  assert.match(html,/\/api\/v1\/media/);
  for(const flag of ['AUTOMATION_PUBLISH','SOCIAL_AUTOMATION','SOCIAL_SCHEDULING',
    'LINKEDIN_PUBLISHING','THREADS_PUBLISHING','PINTEREST_AUTOMATION','PINTEREST_PUBLISHING',
    'META_PUBLISHING','META_SCHEDULING','META_INSTAGRAM_MEDIA_PUBLIC']){
    assert.ok(html.includes('TAKT_'+flag+'_ENABLED=true'));
  }
  assert.doesNotMatch(html,/type="password"|TAKT_[A-Z_]*_SECRET/);
});

test('the board lookup is a local copyable example, and long decimal IDs cannot be silently rounded or clipped',()=>{
  const field = html.match(/<input id="api-board-id"[^>]+>/)?.[0];
  assert.match(field,/type="text"/);
  assert.match(field,/inputmode="numeric"/);
  assert.doesNotMatch(field,/maxlength/);
  assert.match(html,/for="api-board-id">Pinnwand-ID/);
  assert.ok(html.indexOf('id="api-choose-board"')>html.indexOf('id="api-board-id"'));
  assert.match(html,/<details[^>]+id="api-media"[^>]*>\s*<summary>[^<]+<\/summary>\s*<p[^>]+id="api-pin-limits"[^>]*>[^<]*2 MiB[^<]*100[^<]*800[^<]*500/);
  const command = html.match(/<code id="api-boards-code">([\s\S]*?)<\/code>/)?.[1];
  assert.equal(command,'curl --fail-with-body "$TAKT_API_URL/api/v1/pinterest/boards" \\\n  -H "Authorization: Bearer $TAKT_API_TOKEN"');
  assert.match(html,/data-copy="api-boards-code"/);
  assert.match(html,/boards\[\]\.id/);
  assert.match(html,/\?bookmark=/);
});

test('the MP4 upload can be copied independently and sends the video with its file name and description',()=>{
  const command=html.match(/<code id="api-video-code">([\s\S]*?)<\/code>/)?.[1];
  assert.match(html,/data-copy="api-video-code"/);
  assert.match(command,/^curl --fail-with-body "\$TAKT_API_URL\/api\/v1\/media"/);
  assert.match(command,/-H "Authorization: Bearer \$TAKT_API_TOKEN"/);
  assert.match(command,/-H "Content-Type: video\/mp4"/);
  assert.match(command,/-H "X-Planner-File-Name: studio\.mp4"/);
  assert.equal(decodeURIComponent(command.match(/-H "X-Planner-Alt-Text: ([^"]+)"/)[1]),'Rundgang durchs Studio');
  assert.match(command,/--data-binary @studio\.mp4$/);
});

test('every nonempty channel mix produces a stable valid payload or blocks the entire unsupported send',()=>{
  const keys = new Set();
  let blocked=0;
  const payload = example => JSON.parse(example.command.match(/--data '([^']+)'$/)[1]);
  for(const mode of modes)for(let mask=1;mask<2**channels.length;mask++){
    const selected = channels.filter((_,index)=>mask & (1<<index));
    const example = automationExample(mode,selected,instant,boardId);
    assert.deepEqual(example,automationExample(mode,[...selected].reverse(),instant,boardId));
    if(['publish','schedule'].includes(mode) && selected.some(id=>!AUTOMATION_PUBLISHERS.includes(id))){
      assert.equal(example,null);
      // Check the same mix against the real validator with all required fields present.
      const request=payload(automationExample(mode==='publish'?'draft':'plan',selected,instant));
      request.mode=mode;
      const pin=request.channels.find(channel=>channel.id==='pinterest');
      if(pin)pin.boardId=boardId;
      assert.throws(()=>normalizeAutomationPostInput(request),{code:'PUBLISH_CHANNEL_UNSUPPORTED'});
      blocked++;
      continue;
    }
    assert.match(example.command,/^curl --include --fail-with-body "\$TAKT_API_URL\/api\/v1\/posts"/);
    assert.match(example.command,/Authorization: Bearer \$TAKT_API_TOKEN/);
    const key = example.command.match(/Idempotency-Key: ([a-z0-9._:-]{1,128})"/)?.[1];
    assert.ok(key && !keys.has(key));
    keys.add(key);
    const post = payload(example);
    const normalized = normalizeAutomationPostInput(post);
    assert.equal(normalized.mode,mode);
    assert.equal(example.sending,['schedule','publish'].includes(mode));
    assert.deepEqual(normalized.channels.map(channel=>channel.id),selected);
    assert.equal(post.scheduledAt,['plan','schedule'].includes(mode)?'2026-12-12T12:14:00.000Z':undefined);
    assert.equal(post.timezone,post.scheduledAt?'Europe/Berlin':undefined);
    assert.equal(Object.hasOwn(post,'boardId'),false);
    assert.equal(Object.hasOwn(post,'link'),false);
    if(selected.some(id=>['pinterest','youtube','tiktok','reddit'].includes(id))){
      assert.ok(post.title.length && [...post.title].length<=100);
    }
    if(selected.includes('pinterest')){
      assert.ok([...post.text].length<=800);
      assert.doesNotMatch(example.detail,/2 MiB|Alt-Text/);
    }
    for(const channel of post.channels){
      const {id} = channel;
      const media = ['pinterest','instagram'].includes(id) ? {mediaIds:['uploaded-media-id']} :
        ['youtube','tiktok'].includes(id) ? {mediaIds:['uploaded-video-id']} : {};
      const board = id==='pinterest' && example.sending ? {boardId} : {};
      assert.deepEqual(channel,{id,...media,...board});
      if(example.sending && Object.hasOwn(socialTextLimits,channel.id)){
        assert.ok(validSocialText(channel.id,post.text));
        assert.ok(example.detail.includes(String(socialTextLimits[channel.id])));
      }
    }
  }
  assert.equal(keys.size,4156);
  assert.equal(blocked,4032);
});

const ready='/api/providers/social/readiness';
const boards='/api/providers/pinterest/publishing/boards';
const board={id:boardId,name:'Schaufenster'};

function pickerFixture() {
  const account={provider:'pinterest',stage:'linked',publishingEnabled:true,connection:{
    id:crypto.randomUUID(),label:'@atelier',revision:3,expiresAtMs:Date.now()+3600000
  }};
  const providers=[account,...['threads','tiktok','reddit'].map(provider=>({provider,connection:null,stage:'not_configured'}))];
  const calls=[],states=[],responses={
    [ready]:{providers},
    [boards]:{boards:[board],bookmark:null}
  };
  const picker=automationBoards({render:state=>states.push(state),fetcher:async(path,init)=>{
    calls.push({path,...init});
    const data=responses[path];
    return typeof data==='function' ? data(init) : Response.json(data);
  }});
  return {picker,account,calls,responses,latest:()=>states.at(-1),paths:()=>calls.map(call=>call.path)};
}

test('planner board reads are opt-in, paginated and read-only; only a chosen ID reaches curl',async()=>{
  const h=pickerFixture();
  const next=boards+'?bookmark=a%2Bb%2F%26';
  h.responses[boards].bookmark='a+b/&';
  h.responses[next]={boards:[{id:'12',name:'Frühling'}],bookmark:null};
  h.picker.reset();
  await h.picker.load(true);
  assert.deepEqual(h.calls,[]);
  await h.picker.load();
  assert.equal(h.latest().status,'@atelier · Öffentliche Pinnwände');
  assert.equal(h.latest().value,'');
  assert.ok(h.latest().more);
  await h.picker.load(true);
  await h.picker.load(true);
  assert.deepEqual(h.paths(),[ready,boards,ready,next]);
  assert.deepEqual(h.latest().boards.map(item=>item.id),[boardId,'12']);
  assert.ok(!h.latest().more);
  h.picker.choose(boardId);
  assert.equal(h.latest().status,'@atelier · Schaufenster');
  assert.equal(h.latest().value,boardId);
  h.picker.choose('12');
  assert.equal(h.latest().status,'@atelier · Frühling');
  const {command}=automationExample('schedule',['pinterest'],instant,h.latest().value);
  assert.match(command,/"boardId":"12"/);
  assert.doesNotMatch(command,/atelier|Frühling|Schaufenster/);
  for(const call of h.calls){
    assert.equal(call.method,'GET');
    assert.equal(call.credentials,'same-origin');
    assert.equal(call.redirect,'error');
    assert.equal(call.cache,'no-store');
    assert.equal(call.headers['X-Planner-Request'],'1');
    assert.equal(call.headers.Authorization,undefined);
    assert.equal(call.body,undefined);
  }
});

test('manual IDs survive offline or malformed responses and a single board never overwrites them automatically',async()=>{
  const h=pickerFixture();
  h.picker.reset('123');
  assert.deepEqual(h.calls,[]);
  await h.picker.load();
  assert.equal(h.latest().value,'123');
  assert.equal(h.latest().selectedId,'');
  for(const response of [()=>{throw Error('PRIVATE');},()=>Response.json({error:'PRIVATE'},{status:503}),
      {boards:[{id:'0001',name:'PRIVATE'}],bookmark:null}]){
    h.responses[boards]=response;
    await h.picker.load();
    assert.equal(h.latest().value,'123');
    assert.deepEqual(h.latest().boards,[]);
    assert.match(h.latest().status,/manuell/);
    assert.doesNotMatch(h.latest().status,/PRIVATE/);
    assert.ok(!h.latest().loading);
  }
});

test('account changes, a fresh lookup and leaving the send mode invalidate old picker IDs',async()=>{
  const h=pickerFixture();
  h.responses[boards].bookmark='next';
  await h.picker.load();
  h.picker.choose(boardId);
  h.account.connection.revision++;
  const pending=h.picker.load(true);
  assert.equal(h.latest().value,'');
  await pending;
  assert.deepEqual(h.paths(),[ready,boards,ready]);
  assert.equal(h.latest().value,'');
  assert.deepEqual(h.latest().boards,[]);
  await h.picker.load();
  h.picker.choose(boardId);
  await h.picker.load();
  assert.equal(h.latest().value,'');
  h.picker.choose(boardId);
  h.picker.reset();
  h.picker.choose(boardId);
  assert.equal(h.latest().value,'');
  assert.equal(h.latest().status,'');
});

test('a profile without publishing permission cannot fetch boards and does not block a manual example',async()=>{
  const h=pickerFixture();
  h.account.publishingEnabled=false;
  h.picker.reset(boardId);
  await h.picker.load();
  assert.deepEqual(h.paths(),[ready]);
  assert.ok(automationExample('publish',['pinterest'],instant,h.latest().value));
  assert.match(h.latest().status,/manuell/);
});

test('mode changes and typing abort a pending read, including a transport that ignores cancellation',async()=>{
  for(const manual of [undefined,'5678']){
    const h=pickerFixture();
    const started=Promise.withResolvers(),response=Promise.withResolvers();
    h.responses[boards]=({signal})=>{started.resolve(signal);return response.promise;};
    const pending=h.picker.load();
    const signal=await started.promise;
    assert.ok(h.latest().loading);
    await h.picker.load();
    h.picker.reset(manual);
    assert.ok(signal.aborted);
    response.resolve(Response.json({boards:[board],bookmark:null}));
    await pending;
    assert.deepEqual(h.paths(),[ready,boards]);
    assert.deepEqual(h.latest(),{value:manual??'',boards:[],selectedId:'',loading:false,more:false,status:''});
  }
});

test('Pinterest sends require one exact decimal string and a new key for a different destination',()=>{
  for(const mode of ['schedule','publish']){
    const make = value => automationExample(mode,['facebook','pinterest'],instant,value);
    for(const id of [undefined,null,123,['123'],{},'', '0','01','-1','1e2','1.2',' 1','1 ','1\n','１２',
      boardId+'3',"1'; exit 0 #",'$(echo 1)']){
      assert.equal(make(id),null);
    }
    const first = make('1');
    const second = make(boardId);
    const key = example => example.command.match(/Idempotency-Key: ([^"]+)/)[1];
    assert.notEqual(key(first),key(second));
    assert.deepEqual(make('1'),first);
    assert.equal(normalizeAutomationPostInput(JSON.parse(second.command.match(/--data '([^']+)'$/)[1])).channels[1].boardId,boardId);
  }
});

test('an unrelated or hidden board field never changes the command or its idempotency key',()=>{
  for(const mode of modes){
    const selected = ['plan','draft'].includes(mode) ? ['instagram','pinterest'] : ['instagram','threads'];
    const base = automationExample(mode,selected,instant);
    assert.ok(base);
    for(const id of [boardId, "1'; exit 0 #"]){
      assert.deepEqual(automationExample(mode,selected,instant,id),base);
    }
  }
});

test('empty, duplicate and unrecognized selections cannot produce a shell command',()=>{
  for(const targets of [[],['unknown'],['linkedin','linkedin'],['threads',"facebook'"],'linkedin']){
    assert.equal(automationExample('publish',targets,instant),null);
  }
  for(const mode of ['__proto__','send',['publish'],"draft'"]){
    assert.equal(automationExample(mode,['threads'],instant),null);
  }
});
