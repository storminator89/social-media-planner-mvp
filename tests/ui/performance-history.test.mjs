import test from 'node:test';
import assert from 'node:assert/strict';
import {deliveryRows} from '../../public/performance-history.js';
import {CHANNELS} from '../../public/model.js';

const plan={channels:CHANNELS,posts:[]};
const recordedAt='2026-12-12T11:00:00.000Z';
const now=Date.parse(recordedAt);
test('all channels include manual confirmations without promoting uploads or scheduled posts',()=>{
  const manual=CHANNELS.map(({id})=>({channelId:id,confirmedAt:recordedAt,postId:'deleted'}));
  const history={manual,youtube:[{provider:'youtube',state:'uploaded',recordedAt}],
    social:[{provider:'linkedin',state:'rejected',recordedAt},{provider:'threads',state:'scheduled',recordedAt}]};
  const rows=deliveryRows(plan,history,'all',7,now);
  assert.equal(rows.length,CHANNELS.length+2);
  assert.equal(rows.filter(row=>row.group==='published').length,CHANNELS.length);
  assert.equal(rows.find(row=>row.group==='open').channel,'youtube');
  assert.equal(rows.find(row=>row.group==='failed').channel,'linkedin');
  assert.equal(deliveryRows(plan,history,'x',7,now).length,1);
  assert.equal(deliveryRows(plan,history,'all',7,now+8*86400000).length,0);
});
test('a matching Meta receipt and scheduled delivery count once',()=>{
  const job={id:'a'.repeat(64),provider:'facebook',targetLabel:'Test',state:'processing',recordedAt};
  const rows=deliveryRows(plan,{meta:[{...job,state:'published'}],schedule:{jobs:[job]}},'facebook',30,now);
  assert.equal(rows.length,1);
  assert.equal(rows[0].group,'published');
  assert.equal(rows[0].link,'/meta.html#receipt='+job.id);
});
