import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {colorStudy,contrastInk,voiceStudy} from '../../public/brand-style.js';
import {styleDefaults,identityReference,validIdentity} from '../../public/workflows/brand-identity.mjs';

test('style analysis only proposes measurable traits, ignores transparency and selects contrasting ink',()=>{
  assert.deepEqual(readFileSync('public/workflows/brand-identity.mjs'),readFileSync('modules/workflows/brand-identity.mjs'));
  assert.ok(validIdentity(styleDefaults()));
  assert.equal(identityReference(styleDefaults()),null);
  const study=colorStudy([255,0,0,255,255,255,255,255,0,0,0,0,254,1,1,255,250,10,5,255]);
  assert.deepEqual(study.palette,['#fd0402','#ffffff']);
  assert.throws(()=>colorStudy([25,25,25,0]),/sichtbaren/);
  assert.equal(contrastInk('#ffffff'),'#000000');
  assert.equal(contrastInk('#000000'),'#ffffff');
  assert.equal(voiceStudy([]),null);
  const result=voiceStudy([{excerpt:'Du machst den ersten Schritt. Trau dich! 🎈'}, {excerpt:'Wir helfen dir gern.'}]);
  assert.equal(result.icons,1);
  assert.deepEqual(result.traits,{address:'du',rhythm:'short',icons:'few'});
});
