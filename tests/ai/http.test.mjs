import assert from 'node:assert/strict';
import test from 'node:test';
import {crc32,deflateSync} from 'node:zlib';
import {handleAIRequest} from '../../modules/ai/http.mjs';

const origin = 'https://planner.example.test';
const env = {TAKT_AI_BASE_URL:'https://models.example.test/v1',TAKT_AI_MODEL:'editor-small',TAKT_AI_API_KEY:'synthetic-api-key'};
const secret = env.TAKT_AI_API_KEY;
const prompt = {kind:'short',prompt:'Ein Morgen in der Werkstatt',channels:['instagram','bluesky'],duration:22};
const short = {
  title:'Morgen in der Werkstatt',
  scenes:[
    {heading:'Ein erster Blick',text:'Licht an. Der Tag beginnt.',seconds:8},
    {heading:'Am Werkzeug',text:'Die konzentrierte erste Arbeit.',seconds:7},
    {heading:'Der letzte Schliff',text:'So sieht das Ergebnis aus.',seconds:7}
  ],
  caption:'Ein kurzer Rundgang durch unsere Werkstatt.',
  channelTexts:{bluesky:'Morgen in der Werkstatt',instagram:'Ein Blick hinter die Kulissen.'},
  tags:['Werkstatt']
};
const blockedTransport = () => assert.fail('Unexpected provider request');

function request(path='/api/ai/generate',{body=prompt,owner='alice',method='POST',headers={}}={}) {
  const resolvedHeaders = new Headers({'Content-Type':'application/json','X-Planner-Request':'1',Origin:origin,...headers});
  if(owner !== null) resolvedHeaders.set('oai-authenticated-user-id',owner);
  return new Request(origin+path,{
    method,headers:resolvedHeaders,body:['GET','HEAD'].includes(method) ? undefined : JSON.stringify(body)
  });
}

function provider(result,finishReason='stop') {
  return Response.json({choices:[{finish_reason:finishReason,message:{content:JSON.stringify(result)}}]});
}

test('AI is off until configured and status exposes no model details or provider credentials',async () => {
  const status = () => request('/api/ai/status',{method:'GET'});
  const transport = blockedTransport;
  for(const config of [{},{...env,TAKT_AI_API_KEY:undefined},{...env,TAKT_AI_BASE_URL:'https://admin:pass@example.test/v1'},
    {...env,TAKT_AI_BASE_URL:'https://models.example.test/v1?secret=yes'},{...env,TAKT_AI_MODEL:'invalid model'},
    {...env,TAKT_AI_BASE_URL:'file:///tmp'}]) {
    assert.deepEqual(await (await handleAIRequest(status(),config,{transport})).json(),{enabled:false});
    assert.equal((await handleAIRequest(request(),config,{transport})).status,503);
  }
  const configured = await handleAIRequest(status(),env,{transport});
  assert.match(configured.headers.get('Cache-Control'),/no-store/);
  assert.deepEqual(await configured.json(),{enabled:true});
  assert.equal(await handleAIRequest(request('/api/ai/unknown'),env,{transport}),null);
});

test('AI checks trusted identity, method and origin before provider requests',async () => {
  const off = {transport:blockedTransport};
  assert.equal((await handleAIRequest(request(undefined,{owner:null}),env,off)).status,401);
  assert.equal((await handleAIRequest(request('/api/ai/status'),env,off)).status,405);
  assert.equal((await handleAIRequest(request(undefined,{headers:{Origin:'https://foreign.example.test'}}),env,off)).status,403);
  assert.equal((await handleAIRequest(request(undefined,{headers:{'Sec-Fetch-Site':'cross-site'}}),env,off)).status,403);
  assert.equal((await handleAIRequest(request(undefined,{headers:{'X-Planner-Request':'0'}}),env,off)).status,403);
  assert.equal((await handleAIRequest(request('/api/ai/status?origin=foreign',{method:'GET'}),env,off)).status,400);
});

test('only explicit local IPv4 loopback can use HTTP without a key',async () => {
  const config = {TAKT_AI_BASE_URL:'http://127.0.0.1:11434/v1/',TAKT_AI_MODEL:'local:latest'};
  const status = () => request('/api/ai/status',{method:'GET'});
  assert.deepEqual(await (await handleAIRequest(status(),config)).json(),{enabled:false});
  assert.deepEqual(await (await handleAIRequest(status(),{...config,TAKT_AI_BASE_URL:'http://localhost:11434/v1'},{allowLoopbackHttp:true})).json(),{enabled:false});
  const response = await handleAIRequest(request(undefined,{body:{kind:'caption',prompt:'Lokales Modell testen'}}),config,{
    allowLoopbackHttp:true,
    transport(outbound) {
      assert.equal(outbound.url,'http://127.0.0.1:11434/v1/chat/completions');
      assert.equal(outbound.headers.has('Authorization'),false);
      return provider({text:'Ein lokaler Vorschlag.'});
    }
  });
  assert.deepEqual(await response.json(),{result:{text:'Ein lokaler Vorschlag.'}});
});

test('short is structured and passes only the selected writing brief to the provider',async () => {
  const body = {...prompt,source:'Nur morgens geöffnet.',brand:'Ruhig und direkt.'};
  const response = await handleAIRequest(request(undefined,{body,headers:{Cookie:'session=example'}}),env,{
    async transport(outbound) {
      assert.equal(outbound.url,'https://models.example.test/v1/chat/completions');
      assert.equal(outbound.method,'POST');
      assert.equal(outbound.headers.get('Authorization'),'Bearer '+secret);
      assert.equal(outbound.headers.has('Cookie'),false);
      assert.equal(outbound.headers.has('oai-authenticated-user-id'),false);
      assert.equal(outbound.redirect,'error');
      assert.equal(outbound.signal.aborted,false);
      const sent = await outbound.json();
      assert.equal(sent.model,env.TAKT_AI_MODEL);
      assert.equal(sent.stream,false);
      assert.equal(sent.max_tokens,2400);
      assert.equal(Object.hasOwn(sent,'tools'),false);
      assert.match(sent.messages[0].content,/about 22 seconds/);
      assert.deepEqual(JSON.parse(sent.messages[1].content),body);
      return provider(short);
    }
  });
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{result:short});
});

test('all text kinds accept one bounded draft and OpenAI uses the current token limit field',async () => {
  for(const kind of ['caption','improve','hashtags','first_comment','reply','insights']) {
    const body = {kind,prompt:'Schreibe einen Vorschlag.',source:'21 Aufrufe am Dienstag',channels:[]};
    const result = await handleAIRequest(request(undefined,{body}),{...env,TAKT_AI_BASE_URL:'https://api.openai.com/v1'},{
      async transport(outbound) {
        const sent = await outbound.json();
        assert.equal(sent.max_completion_tokens,2400);
        assert.equal(Object.hasOwn(sent,'max_tokens'),false);
        if(kind === 'insights') assert.match(sent.messages[0].content,/figures actually supplied/);
        return Response.json({choices:[{message:{content:'\x60\x60\x60json\n{"text":"  Ein Vorschlag.  "}\n\x60\x60\x60'}}]});
      }
    });
    assert.deepEqual(await result.json(),{result:{text:'Ein Vorschlag.'}});
  }
});

test('invalid input, provider overrides, large bodies and binary attachments never reach the provider',async () => {
  for(const body of [
    {kind:'shell',prompt:'Example'},{...prompt,baseUrl:'https://foreign.example.test/v1'},
    {...prompt,files:['base64']},{...prompt,prompt:' '},{...prompt,prompt:'a'.repeat(2001)},
    {...prompt,channels:['youtube','youtube']},{...prompt,channels:['__proto__']},
    {...prompt,duration:61},{...prompt,source:'\ud800'}
  ]) {
    assert.equal((await handleAIRequest(request(undefined,{body}),env,{transport:blockedTransport})).status,400);
  }
  assert.equal((await handleAIRequest(request(undefined,{body:{...prompt,source:'a'.repeat(150000)}}),env,{transport:blockedTransport})).status,413);
  assert.equal((await handleAIRequest(request(undefined,{headers:{'Content-Type':'multipart/form-data'}}),env,{transport:blockedTransport})).status,415);
});

test('short schema fences duration, requested channels and platform caption lengths',async () => {
  for(const invalid of [
    {...short,title:''},{...short,hidden:'unexpected'},
    {...short,scenes:[{...short.scenes[0],seconds:16}]},
    {...short,scenes:Array.from({length:5},()=>({...short.scenes[0],seconds:13}))},
    {...short,channelTexts:{facebook:'Unrequested'}},
    {...short,channelTexts:{bluesky:'ü'.repeat(301)}},
    {...short,scenes:[{...short.scenes[0],text:'x'.repeat(241)}]}
  ]) {
    const response = await handleAIRequest(request(),env,{transport:()=>provider(invalid)});
    assert.equal(response.status,502);
    assert.equal((await response.json()).error.code,'AI_OUTPUT_INVALID');
  }
  const basic = {...short};
  delete basic.channelTexts;
  delete basic.tags;
  const response = await handleAIRequest(request(),env,{transport:()=>provider(basic)});
  assert.deepEqual(await response.json(),{result:{...basic,channelTexts:{},tags:[]}});
});

test('provider failures and refusals redact all upstream data',async () => {
  const cases = [
    [new Response(secret,{status:500}),502,'AI_PROVIDER_UNAVAILABLE'],
    [new Response(secret,{status:429}),429,'AI_PROVIDER_LIMIT'],
    [Response.redirect('https://foreign.example.test'),502,'AI_PROVIDER_UNAVAILABLE'],
    [Response.json({choices:[{message:{refusal:secret}}]}),422,'AI_PROVIDER_REFUSED'],
    [provider(short,'length'),502,'AI_OUTPUT_INVALID'],
    [new Response(secret,{headers:{'Content-Type':'application/json'}}),502,'AI_OUTPUT_INVALID']
  ];
  for(const [upstream,status,code] of cases) {
    const response = await handleAIRequest(request(),env,{transport:()=>upstream});
    assert.equal(response.status,status);
    const text = await response.text();
    assert.equal(JSON.parse(text).error.code,code);
    assert.equal(text.includes(secret),false);
  }
});

test('max-size and deadline failures cancel provider work including a non-responding stream',async () => {
  let cancelled = false;
  const tooLarge = new Response(new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(131073)); },
    cancel() { cancelled = true; }
  }),{headers:{'Content-Type':'application/json'}});
  assert.equal((await handleAIRequest(request(),env,{transport:()=>tooLarge})).status,502);
  assert.equal(cancelled,true);
  let outboundSignal;
  const slow = await handleAIRequest(request(),env,{timeoutMs:20,transport(outbound) {
    outboundSignal = outbound.signal;
    return new Promise(()=>{});
  }});
  assert.equal(slow.status,504);
  assert.equal(outboundSignal.aborted,true);
  cancelled = false;
  const stream = new ReadableStream({cancel() { cancelled = true; }});
  const streamTimeout = await handleAIRequest(request(),env,{timeoutMs:20,
    transport:()=>new Response(stream,{headers:{'Content-Type':'application/json'}})
  });
  assert.equal(streamTimeout.status,504);
  assert.equal(cancelled,true);
});

function png(width=1024,height=1536) {
  const uint32 = value => {
    const bytes = Buffer.alloc(4);
    bytes.writeUInt32BE(value);
    return bytes;
  };
  const chunk = (type,data=Buffer.alloc(0)) => {
    const content = Buffer.concat([Buffer.from(type),data]);
    return Buffer.concat([uint32(data.length),content,uint32(crc32(content))]);
  };
  const format = Buffer.from([8,2,0,0,0]);
  const header = Buffer.concat([uint32(width),uint32(height),format]);
  const pixels = deflateSync(Buffer.alloc((width*3+1)*height));
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',pixels),chunk('IEND')]);
}

const imageEnv = {...env,TAKT_AI_IMAGE_MODEL:'image-model'};
const imageRequest = options => request('/api/ai/image',{body:{prompt:'Werkbank bei warmem Morgenlicht'},...options});

test('scene images enable only with a configured model and use the same request guards',async () => {
  const status = () => request('/api/ai/status',{method:'GET'});
  const noCall = {transport:blockedTransport};
  assert.deepEqual(await (await handleAIRequest(status(),imageEnv,noCall)).json(),{enabled:true,imageEnabled:true});
  assert.deepEqual(await (await handleAIRequest(status(),{...imageEnv,TAKT_AI_IMAGE_MODEL:'bad model'},noCall)).json(),{enabled:true});
  const disabled = await handleAIRequest(imageRequest(),env,noCall);
  assert.equal(disabled.status,503);
  assert.equal((await disabled.json()).error.code,'AI_IMAGE_NOT_CONFIGURED');
  assert.equal((await handleAIRequest(imageRequest({owner:null}),imageEnv,noCall)).status,401);
  assert.equal((await handleAIRequest(imageRequest({headers:{Origin:'https://foreign.example.test'}}),imageEnv,noCall)).status,403);
  assert.equal((await handleAIRequest(imageRequest({body:{prompt:'Motiv',size:'auto'}}),imageEnv,noCall)).status,400);
});

test('one image-generation call returns the validated scene PNG as private binary',async () => {
  const image = png();
  const result = await handleAIRequest(imageRequest(),imageEnv,{
    async transport(outbound) {
      assert.equal(outbound.url,'https://models.example.test/v1/images/generations');
      assert.equal(outbound.headers.get('Authorization'),'Bearer '+secret);
      assert.equal(outbound.redirect,'error');
      assert.deepEqual(await outbound.json(),{model:'image-model',prompt:'Werkbank bei warmem Morgenlicht',
        n:1,size:'1024x1536',quality:'medium',output_format:'png'});
      return Response.json({data:[{b64_json:image.toString('base64')}]});
    }
  });
  assert.equal(result.status,200);
  assert.equal(result.headers.get('Content-Type'),'image/png');
  assert.equal(result.headers.get('X-Content-Type-Options'),'nosniff');
  assert.match(result.headers.get('Cache-Control'),/no-store/);
  assert.deepEqual(Buffer.from(await result.arrayBuffer()),image);
});

test('image URL responses are never fetched and unreadable or oversized PNG payloads are rejected',async () => {
  const valid = png();
  for(const image of [
    {url:'https://untrusted.example.test/image.png'},
    {b64_json:'===='},
    {b64_json:Buffer.from('GIF89a').toString('base64')},
    {b64_json:valid.subarray(0,-12).toString('base64')},
    {b64_json:png(16,16).toString('base64')},
    {b64_json:Buffer.alloc(8*1024*1024+1).toString('base64')}
  ]) {
    let calls = 0;
    const result = await handleAIRequest(imageRequest(),imageEnv,{transport() {
      assert.equal(++calls,1);
      return Response.json({data:[image]});
    }});
    assert.equal(result.status,502);
    assert.equal((await result.json()).error.code,'AI_IMAGE_INVALID');
    assert.equal(calls,1);
  }
});
