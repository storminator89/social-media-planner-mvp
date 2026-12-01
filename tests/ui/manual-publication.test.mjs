import assert from 'node:assert/strict';
import test from 'node:test';
import {createManualPublicationClient,manualPublicationURL,readManualPublicationList} from '../../public/manual-publication.js';

const details = {postId:'p_saved',channelId:'facebook'};
const receipt = {...details,id:'df51333b-bd96-4bb5-b166-553701ac580d',variantId:'v_saved',
  confirmedAt:'2026-12-01T22:42:19.000Z',url:'https://example.com/post'};
const json = (value,status=200) => Response.json(value,{status});

test('original URLs are canonical HTTPS without credentials and cannot contain spaces or control characters',() => {
  assert.equal(manualPublicationURL('https://EXAMPLE.com:443/post'),'https://example.com/post');
  for (const value of ['javascript:alert(1)','http://example.com','https://alice:secret@example.com','//example.com',
    'https://example.com/a b','https://exa\nmple.com','https://example.com/\u00a0','https://example.com/\\path','https:example.com']) {
    assert.throws(() => manualPublicationURL(value),/HTTPS/);
  }
});

test('receipt list keeps distinct per-channel acknowledgements without leaking unexpected provider or planner metadata',() => {
  const second = {...receipt,id:'8d8a107e-5826-4d86-b1ec-6ee326eaeaa6',channelId:'instagram',url:null};
  assert.deepEqual(readManualPublicationList({receipts:[{...receipt,raw:'SECRET'},second]}),[receipt,second]);
  for (const entries of [[receipt,receipt],[receipt,{...second,channelId:'facebook'}],[{...receipt,id:'arbitrary'}],
    [{...receipt,confirmedAt:'2026-02-31T12:15:00.000Z'}],[{...receipt,url:'https://example.com'}],
    [{...receipt,url:'javascript:alert(1)'}]]) assert.throws(() => readManualPublicationList({receipts:entries}));
});

test('manual publication client uses same-origin authenticated request settings and compare-and-swap fields',async () => {
  const requests = [];
  const client = createManualPublicationClient({fetcher:async (path,options) => {
    requests.push({path,options});
    if (options.method === 'GET') return json({receipts:[receipt]});
    if (options.method === 'POST') return json({receipt},201);
    return new Response(null,{status:204});
  }});
  assert.deepEqual(await client.list(),[receipt]);
  const confirmation = {...details,expectedPlannerRevision:6,url:receipt.url};
  assert.deepEqual(await client.confirm(confirmation),receipt);
  await client.remove({...details,receiptId:receipt.id});
  for (const {path,options} of requests) {
    assert.equal(path,'/api/planner/publications/manual');
    assert.equal(options.credentials,'same-origin');
    assert.equal(options.cache,'no-store');
    assert.equal(options.redirect,'error');
    assert.equal(options.headers['X-Planner-Request'],'1');
  }
  assert.deepEqual(requests.map(({options}) => [options.method,options.body && JSON.parse(options.body)]),[
    ['GET',undefined],['POST',confirmation],['DELETE',{...details,receiptId:receipt.id}]
  ]);
});

test('changed acknowledgements and unrelated or malformed readback fail closed',async () => {
  const client = createManualPublicationClient({fetcher:async () => json({error:{code:'MANUAL_RECEIPT_CONFLICT',message:'raw server detail'}},409)});
  await assert.rejects(() => client.remove({...details,receiptId:receipt.id}),error => error.status === 409 &&
    error.code === 'MANUAL_RECEIPT_CONFLICT' && !error.message.includes('raw server detail'));
  for (const value of [{...receipt,channelId:'bluesky'},{...receipt,postId:'different'},{...receipt,url:null}]) {
    const mismatch = createManualPublicationClient({fetcher:async () => json({receipt:value},201)});
    await assert.rejects(() => mismatch.confirm({...details,expectedPlannerRevision:6,url:receipt.url}),/Ungültige Serverantwort/);
  }
});

test('deadline aborts a blocked request and never retries a write',async () => {
  let calls = 0, signal;
  const client = createManualPublicationClient({timeoutMs:2,fetcher:async (_,options) => {
    calls++;
    signal = options.signal;
    return new Promise(() => {});
  }});
  await assert.rejects(() => client.confirm({...details,expectedPlannerRevision:6,url:null}),/Zeitlimit/);
  assert.equal(signal.aborted,true);
  assert.equal(calls,1);
});
