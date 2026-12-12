import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {guideContent} from '../../public/account-guide-content.js';
import {CHANNELS} from '../../public/data-client/planner-targets.mjs';

const hosts={
  instagram:'developers.facebook.com',facebook:'developers.facebook.com',threads:'developers.facebook.com',
  linkedin:'learn.microsoft.com',youtube:'developers.google.com',bluesky:'atproto.com',
  mastodon:'docs.joinmastodon.org',tiktok:'developers.tiktok.com',pinterest:'developers.pinterest.com',
  reddit:'support.reddithelp.com',x:'docs.x.com'
};
const routes=[...CHANNELS.map(({id})=>[id,'direct']),['instagram','facebook']];

test('every planner target has short, immutable guidance and an official public help link',()=>{
  assert.deepEqual(CHANNELS.map(c=>c.id).sort(),Object.keys(hosts).sort());
  for(const [id,route] of routes){
    const guide=guideContent(id,route);
    if(route==='direct')assert.equal(guideContent(id),guide);
    assert.deepEqual(Object.keys(guide).sort(),['account','delivery','help','keys']);
    assert.ok(Object.isFrozen(guide)&&Object.isFrozen(guide.keys));
    for(const text of [guide.account,guide.delivery]){
      assert.ok(text.length>0&&text.length<=120&&text.trim()===text);
      assert.doesNotMatch(text,/TAKT_|https?:|[<>\r\n]/);
    }
    const url=new URL(guide.help);
    assert.equal(url.origin,'https://'+hosts[id]);
    assert.equal(guide.help,url.origin+url.pathname);
    assert.notEqual(url.pathname,'/');
  }
});

test('only Instagram can switch from direct login to Facebook, without mixing credentials',()=>{
  for(const id of [null,undefined,'','Instagram','instagram-direct','meta','__proto__','constructor',
      'toString','https://example.org',['x'],{toString(){throw Error();}}]){
    assert.equal(guideContent(id),null);
    assert.equal(guideContent(id,'facebook'),null);
  }
  for(const {id} of CHANNELS){
    if(id!=='instagram')assert.equal(guideContent(id,'facebook'),null);
    for(const route of [null,'','meta','Facebook','direct ','__proto__',['direct'],{}])assert.equal(guideContent(id,route),null);
  }
  const direct=guideContent('instagram'),facebook=guideContent('instagram','facebook');
  assert.match(direct.account,/Business.*Creator.*keine Facebook-Seite/);
  assert.match(facebook.account,/verknüpft.*Facebook-Seite/);
  assert.equal(direct.delivery,facebook.delivery);
  assert.match(direct.delivery,/JPG.*MP4.*Reel/);
  assert.notEqual(direct.help,facebook.help);
  assert.ok(direct.keys.includes('TAKT_INSTAGRAM_LOGIN_ENABLED'));
  assert.ok(!direct.keys.includes('TAKT_META_APP_SECRET'));
  assert.ok(!facebook.keys.some(key=>key.startsWith('TAKT_INSTAGRAM_')));
  assert.deepEqual(facebook.keys.filter(key=>key!=='TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED'),guideContent('facebook').keys);
});

test('technical names come from the corresponding operator guide and cover direct delivery only',()=>{
  const flags={instagram:'META_INSTAGRAM_MEDIA_PUBLIC_ENABLED',facebook:'META_PUBLISHING_ENABLED',
    bluesky:'BLUESKY_OAUTH_PUBLISHING_ENABLED',youtube:'YOUTUBE_PRIVATE_UPLOAD_ENABLED',tiktok:'TIKTOK_UPLOAD_ENABLED',
    x:'X_ACCESS_POLICY'};
  for(const [id,route] of routes){
    const {keys}=guideContent(id,route);
    const document=id==='facebook'||route==='facebook'?'README.md':
      id==='threads'?'docs/social-providers.md':'docs/'+id+'-login.md';
    const source=readFileSync(new URL('../../'+document,import.meta.url),'utf8');
    const documented=new Set(source.match(/\bTAKT_[A-Z0-9_]+\b/g));
    assert.equal(new Set(keys).size,keys.length);
    for(const key of keys){
      assert.ok(documented.has(key),key+' missing in '+document);
      assert.doesNotMatch(key,/SCHEDULING|AUTOMATION/);
    }
    assert.ok(keys.includes('TAKT_'+(flags[id]??id.toUpperCase()+'_PUBLISHING_ENABLED')),id);
    assert.ok(keys.some(key=>key.endsWith('_KEYRING_JSON')),id);
    if(id==='instagram')for(const key of ['TAKT_META_ENABLED','TAKT_META_PUBLISHING_ENABLED'])assert.ok(keys.includes(key));
    if(['threads','tiktok','pinterest','reddit'].includes(id)||id==='instagram'&&route==='direct'){
      const prefix='TAKT_'+id.toUpperCase();
      for(const key of ['TAKT_SITE_ID','TAKT_SITE_ORIGIN','TAKT_SOCIAL_KEYRING_JSON',prefix+'_CLIENT_ID',prefix+'_CLIENT_SECRET']){
        assert.ok(keys.includes(key),id+' missing '+key);
      }
    }
  }
});

test('the guide distinguishes profile costs, supported accounts and manual posting steps',()=>{
  assert.match(guideContent('x').account,/Profil.*API.*kostenpflichtig/);
  assert.match(guideContent('x').delivery,/kostenlos.*Textübergabe/i);
  assert.match(guideContent('bluesky').account,/gehostet.*bsky\.social/);
  assert.match(guideContent('mastodon').account,/kanoa\.de.*Profil.*Schreibzugriff/);
  assert.match(guideContent('linkedin').account,/Persönliches/);
  assert.match(guideContent('pinterest').account,/Eigene öffentliche Pinnwand/);
  assert.match(guideContent('reddit').account,/öffentlichen Community/);
  assert.match(guideContent('youtube').delivery,/MP4.*WebM.*zusätzliche Freigabe/);
  assert.match(guideContent('tiktok').delivery,/Postfach.*selbst/);
});
