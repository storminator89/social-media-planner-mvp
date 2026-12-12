import assert from 'node:assert/strict';
import test from 'node:test';
import {accountGuideButton,createAccountGuide,guideDetails} from '../../public/account-guide.js';
import {guideAddresses} from '../../public/account-guide-addresses.js';
import {guideContent} from '../../public/account-guide-content.js';
import {CHANNELS} from '../../public/data-client/planner-targets.mjs';
import {renderConnections} from '../../public/connections.js';

const origin='https://planner.example';

test('Connections exposes one accessible guide entry only on a public hosted site',()=>{
  const entry=accountGuideButton(origin);
  assert.match(entry,/aria-haspopup="dialog" aria-controls="account-guide"/);
  assert.match(entry,/aria-label="Konten einrichten"/);
  assert.equal((renderConnections({siteOrigin:origin}).match(/data-account-guide/g)||[]).length,1);
  assert.equal(createAccountGuide({siteOrigin:origin,dialog:null}),null);
  for(const siteOrigin of [undefined,null,'https://takt.local','http://localhost:3000','https://a.example/path','https://u@takt.example']){
    assert.equal(accountGuideButton(siteOrigin),'');
    assert.doesNotMatch(renderConnections({siteOrigin}),/data-account-guide/);
    assert.equal(createAccountGuide({siteOrigin,dialog:{showModal(){assert.fail();}}}),null);
    assert.equal(guideDetails('threads',siteOrigin),'');
  }
});

test('each guide shows only public return addresses, variable names and one official help link',()=>{
  for(const {id,name} of CHANNELS){
    for(const route of id==='instagram'?['direct','facebook']:['direct']){
      const html=guideDetails(id,origin,route),content=guideContent(id,route);
      const urls=guideAddresses(id,origin,route);
      assert.ok(html.includes('tabindex="-1">'+name+'</h3>'));
      assert.deepEqual([...html.matchAll(/<textarea [^>]+ readonly [^>]*>([^<]+)<\/textarea>/g)].map(([,value])=>value),urls);
      assert.deepEqual([...html.matchAll(/<code>([^<]+)<\/code>/g)].map(([,key])=>key),content.keys);
      assert.deepEqual([...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map(([,href])=>href),[content.help]);
      assert.match(html,/target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"/);
      assert.doesNotMatch(html,/<input|<form|<script|\/oauth\/start|access_token|client_secret=/i);
      assert.equal((html.match(/data-guide-copy=/g)||[]).length,urls.length);
      assert.equal((html.match(/data-guide-feedback=/g)||[]).length,urls.length);
      assert.equal((html.match(/data-guide-account/g)||[]).length,1);
      assert.equal((html.match(/data-guide-route=/g)||[]).length,id==='instagram'?2:0);
    }
  }
});

test('Instagram has an explicit initial route and never combines login instructions',()=>{
  const initial=guideDetails('instagram',origin);
  assert.equal(initial,guideDetails('instagram',origin,'direct'));
  assert.match(initial,/data-guide-route="direct"\s+aria-pressed="true"/);
  assert.doesNotMatch(initial,/TAKT_META_APP_SECRET|\/meta\/oauth\/callback/);
  const facebook=guideDetails('instagram',origin,'facebook');
  assert.match(facebook,/data-guide-route="facebook"\s+aria-pressed="true"/);
  assert.doesNotMatch(facebook,/TAKT_INSTAGRAM_CLIENT_SECRET|\/instagram\/oauth\/callback/);
  for(const [id,route] of [['__proto__','direct'],['meta','direct'],['youtube','facebook'],['instagram','invalid']]){
    assert.equal(guideDetails(id,origin,route),'');
  }
});

test('an inactive controller never requests data, opens a modal or keeps listeners after teardown',()=>{
  const listeners=new Map();
  const dialog={
    ownerDocument:{hidden:false,querySelector(){return null;}},
    addEventListener(type,fn){listeners.set(type,fn);},
    removeEventListener(type,fn){assert.equal(listeners.get(type),fn);listeners.delete(type);},
    showModal(){assert.fail('Unexpected modal');},
    close(){this.open=false;}
  };
  const controller=createAccountGuide({dialog,siteOrigin:origin,active:()=>false,read:assert.fail,onClose:assert.fail});
  assert.equal(listeners.size,2);
  controller.show();
  controller.sync();
  dialog.open=true;
  listeners.get('click')({});
  controller.hide();
  assert.equal(dialog.open,false);
  controller.destroy();
  assert.equal(listeners.size,0);
  controller.show();
  controller.sync();
});
