import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {createLocalHandler} from '../../server/handler.mjs';
import {createSitesHandler} from '../../worker/handler.mjs';
import {createAutomationHandler} from '../../modules/automation/http.mjs';

const config = {TAKT_AI_BASE_URL:'https://model.example/v1',TAKT_AI_MODEL:'editorial-test',TAKT_AI_API_KEY:'synthetic-fixture'};
const content = {kind:'short',prompt:'Eine Werkstatt vorstellen',channels:['instagram'],duration:2};
const story = {
  title:'Ein Blick ins Studio',caption:'Werkstatt im Detail',
  scenes:[{heading:'Ein Detail',text:'Heute geht es um präzises Handwerk.',seconds:2}]
};
const page = 'https://planner.example';

function generate(origin,headers={}) {
  return new Request(origin+'/api/ai/generate',{
    method:'POST',headers:{'Content-Type':'application/json','X-Planner-Request':'1',Origin:origin,...headers},
    body:JSON.stringify(content)
  });
}

test('hosted Studio uses its signed-in perimeter and the HTTP-only automation build has no AI surface', async () => {
  const env = {...config,DB:{prepare(){},batch(){}}};
  let upstreamCalls = 0;
  const handler = createSitesHandler({aiTransport:async request=>{
    upstreamCalls++;
    assert.equal(request.url,'https://model.example/v1/chat/completions');
    assert.equal(request.headers.get('Authorization'),'Bearer synthetic-fixture');
    assert.equal(request.headers.has('oai-authenticated-user-id'),false);
    return Response.json({choices:[{message:{content:JSON.stringify(story)},finish_reason:'stop'}]});
  }});
  assert.equal((await handler.fetch(new Request(page+'/api/ai/status'),env)).status,401);
  assert.equal((await handler.fetch(generate(page,{'oai-authenticated-user-id':'alice',Origin:'https://another.example'}),env)).status,403);
  assert.equal(upstreamCalls,0);
  const response = await handler.fetch(generate(page,{'oai-authenticated-user-id':'alice'}),env);
  assert.equal(response.status,200);
  assert.match(response.headers.get('Cache-Control'),/no-store/);
  assert.equal((await response.json()).result.title,story.title);
  assert.equal(upstreamCalls,1);
  assert.equal((await createAutomationHandler().fetch(generate(page),env)).status,404);
});

test('local Studio is available without a model and may use an explicitly configured loopback LLM', async t => {
  const directory = await mkdtemp(join(tmpdir(),'takt-studio-runtime-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const origin = 'http://127.0.0.1:4141';
  const browser = createLocalHandler({directory,siteOrigin:origin,
    aiConfig:{TAKT_AI_BASE_URL:'http://127.0.0.1:11434/v1',TAKT_AI_MODEL:'editorial-test'},
    aiTransport:async request=>{
      assert.equal(request.url,'http://127.0.0.1:11434/v1/chat/completions');
      assert.equal(request.headers.has('Authorization'),false);
      return Response.json({choices:[{message:{content:JSON.stringify(story)}}]});
    }});
  try {
    const studio = await browser.fetch(new Request(origin+'/studio.html'));
    assert.equal(studio.status,200);
    assert.match(await studio.text(),/Studio/);
    assert.deepEqual(await (await browser.fetch(new Request(origin+'/api/ai/status'))).json(),{enabled:true});
    assert.equal((await browser.fetch(generate(origin))).status,200);
    assert.equal((await browser.fetch(generate('http://127.0.0.1:9999'))).status,421);
  } finally { browser.close(); }
});
