import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {automationExample} from '../../public/automation.js';
import {normalizeAutomationPostInput} from '../../modules/automation/post-service.mjs';
import {validSocialText,socialTextLimits} from '../../public/social-text.js';

const instant = Date.parse('2026-12-12T10:13:52.012Z');
const html = readFileSync(new URL('../../public/automation.html',import.meta.url),'utf8');
const channels = [...html.matchAll(/data-channel="([a-z]+)"/g)].map(match=>match[1]);
const modes = [...html.matchAll(/name="mode" value="([a-z]+)"/g)].map(match=>match[1]);

test('the API page offers all four publish targets and documents the gateway and worker settings',()=>{
  assert.deepEqual(channels,['facebook','instagram','linkedin','threads']);
  assert.deepEqual(modes,['draft','plan','schedule','publish']);
  assert.match(html,/value="draft" checked/);
  assert.match(html,/canPublish: true/);
  assert.match(html,/\/api\/v1\/channels/);
  assert.match(html,/\/api\/v1\/media/);
  for(const flag of ['AUTOMATION_PUBLISH','SOCIAL_AUTOMATION','SOCIAL_SCHEDULING',
    'LINKEDIN_PUBLISHING','THREADS_PUBLISHING','META_PUBLISHING','META_SCHEDULING','META_INSTAGRAM_MEDIA_PUBLIC']){
    assert.ok(html.includes('TAKT_'+flag+'_ENABLED=true'));
  }
  assert.doesNotMatch(html,/type="password"|TAKT_[A-Z_]*_SECRET/);
});

test('each mode and every nonempty channel mix produce a valid, stable curl payload',()=>{
  const keys = new Set();
  for(const mode of modes)for(let mask=1;mask<2**channels.length;mask++){
    const selected = channels.filter((_,index)=>mask & (1<<index));
    const example = automationExample(mode,selected,instant);
    assert.deepEqual(example,automationExample(mode,[...selected].reverse(),instant));
    assert.match(example.command,/^curl --include --fail-with-body "\$TAKT_API_URL\/api\/v1\/posts"/);
    assert.match(example.command,/Authorization: Bearer \$TAKT_API_TOKEN/);
    const key = example.command.match(/Idempotency-Key: ([a-z0-9._:-]{1,128})"/)?.[1];
    assert.ok(key && !keys.has(key));
    keys.add(key);
    const post = JSON.parse(example.command.match(/--data '([^']+)'$/)[1]);
    const normalized = normalizeAutomationPostInput(post);
    assert.equal(normalized.mode,mode);
    assert.equal(example.sending,['schedule','publish'].includes(mode));
    assert.deepEqual(normalized.channels.map(channel=>channel.id),selected);
    assert.equal(post.scheduledAt,['plan','schedule'].includes(mode)?'2026-12-12T12:14:00.000Z':undefined);
    assert.equal(post.timezone,post.scheduledAt?'Europe/Berlin':undefined);
    for(const channel of post.channels){
      if(channel.id==='instagram')assert.deepEqual(channel.mediaIds,['uploaded-media-id']);
      else assert.equal(Object.hasOwn(channel,'mediaIds'),false);
      if(example.sending && Object.hasOwn(socialTextLimits,channel.id)){
        assert.ok(validSocialText(channel.id,post.text));
        assert.ok(example.detail.includes(String(socialTextLimits[channel.id])));
      }
    }
  }
  assert.equal(keys.size,60);
});

test('empty, duplicate and unrecognized selections cannot produce a shell command',()=>{
  for(const targets of [[],['unknown'],['linkedin','linkedin'],['threads',"facebook'"],'linkedin']){
    assert.equal(automationExample('publish',targets,instant),null);
  }
  for(const mode of ['__proto__','send',['publish'],"draft'"]){
    assert.equal(automationExample(mode,['threads'],instant),null);
  }
});
