import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {actionIcon,channelIconName} from '../../public/takt-icons.js';
import {CHANNELS} from '../../public/data-client/planner-targets.mjs';

const read = filename => readFileSync(new URL(`../../public/${filename}`,import.meta.url),'utf8');
const sprite = read('takt-icons.svg');
const entries = [...sprite.matchAll(/<symbol id="([a-z-]+)"[^>]*>/g)].map(match=>match[1]);

test('all sprite symbols are unique and have decorative same-origin references with stable geometry',()=>{
  assert.equal(new Set(entries).size,entries.length);
  for(const name of entries) {
    const icon=actionIcon(name);
    assert.match(icon,/viewBox="0 0 24 24"/);
    assert.match(icon,/aria-hidden="true" focusable="false"/);
    assert.ok(icon.includes(`href="./takt-icons.svg#${name}"`),name);
  }
  assert.match(actionIcon('" onclick="alert(1)'),/takt-icons\.svg#file"/);
  assert.doesNotMatch(actionIcon('" onclick="alert(1)'),/onclick/);
});

test('planner controls use registered icons and load the common button treatment',()=>{
  const html=read('index.html');
  for(const [,name] of html.matchAll(/data-icon="([a-z-]+)"/g)) assert.ok(entries.includes(name),name);
  assert.match(html,/href="\.\/takt-controls\.css"/);
  assert.doesNotMatch(html,/art-glyph/);
});

test('all planning channels have a logo distinct from the close action',()=>{
  assert.equal(channelIconName('x'),'x-brand');
  assert.match(actionIcon('x'),/takt-icons\.svg#x"/);
  for(const {id} of CHANNELS) {
    const symbol=channelIconName(id);
    assert.ok(entries.includes(symbol),id);
    assert.notEqual(symbol,'x');
    assert.ok(actionIcon(symbol).includes('#'+symbol+'"'));
  }
});
