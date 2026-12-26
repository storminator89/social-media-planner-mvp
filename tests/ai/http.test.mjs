import {readFileSync} from 'node:fs';
import {D1TestAdapter} from '../data/support.mjs';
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
  const withoutBrand=!headers['X-Takt-Brand']?{'X-Takt-Knowledge':'off'}:{};
  const resolvedHeaders = new Headers({'Content-Type':'application/json','X-Planner-Request':'1',Origin:origin,...withoutBrand,...headers});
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

const accountPath='/api/ai/openai';
const mockKey='sk-proj-'+crypto.randomUUID();
const defaultModels=['gpt-6-luna','gpt-image-2.6-flare','gpt-4o-mini-tts','gpt-transcribe'];
function accountTest(models=defaultModels,expectedRedirect='error') {
  const DB=new D1TestAdapter();
  for(const {tag} of JSON.parse(readFileSync(new URL('../../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8))
    DB.sql.exec(readFileSync(new URL('../../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const config={DB,TAKT_AI_VAULT_KEY:Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64')};
  const get=async(owner='alice')=>(await handleAIRequest(request(accountPath,{method:'GET',owner}),config)).json();
  const post=async(body,transport=blockedTransport)=>handleAIRequest(request(accountPath,{body}),config,{transport});
  const connect=async()=>{
    const {version}=await get();
    const res=await post({version,action:'connect',key:mockKey},req=>{
      assert.equal(req.method,'GET');
      assert.equal(req.url,'https://api.openai.com/v1/models');
      assert.equal(req.redirect,expectedRedirect);
      assert.equal(req.headers.get('authorization'),'Bearer '+mockKey);
      return Response.json({data:models.map(id=>({id}))});
    });
    assert.equal(res.status,200);
    assert.ok(res.headers.get('cache-control').includes('no-store'));
    return res.json();
  };
  return {config,get,post,connect};
}

test('personal OpenAI credentials require verified identity, origin, CSRF header, vault and model access',async()=>{
  const {config,get,post}=accountTest();
  const {version}=await get();
  const body={action:'connect',key:mockKey,version};
  for(const [options,status] of [[{owner:null},401],[{headers:{Origin:'https://other.example'}},403],[{headers:{'X-Planner-Request':'0'}},403]]){
    assert.equal((await handleAIRequest(request(accountPath,{...options,body}),config)).status,status);
  }
  assert.equal((await handleAIRequest(request(accountPath,{body}),{})).status,503);
  assert.equal((await post({...body,url:'https://other.example'})).status,400);
  for(const response of [new Response(mockKey,{status:401}),Response.redirect('https://other.example'),Response.json({data:[{id:'unknown'}]})]){
    const res=await post(body,()=>response);
    assert.equal(res.status,403);
    assert.ok(!(await res.text()).includes(mockKey));
    assert.equal((await get()).connected,false);
  }
});

test('personal AI settings isolate owners, prevent stale writes and forget encrypted credentials',async()=>{
  const {config,connect,get,post}=accountTest([...defaultModels,'other']);
  const before=await get();
  const state=await connect();
  assert.ok(state.connected);
  assert.deepEqual(state.choices.text,['gpt-6-luna']);
  assert.ok(!JSON.stringify(state).includes(mockKey));
  assert.deepEqual(await get(),state);
  assert.equal((await get('bob')).connected,false);
  assert.equal((await post({action:'remove',version:before.version})).status,409);
  const brand='Markenstil für unsere Redaktion';
  const save={action:'preferences',version:state.version,selected:state.selected,brand};
  assert.equal((await post({...save,selected:{...state.selected,image:'other'}})).status,400);
  const results=await Promise.all([post(save),post(save)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const next=await get();
  assert.equal(next.brand,brand);
  const row=()=>config.DB.sql.prepare('SELECT * FROM openai_profiles WHERE owner_id=?').get('alice');
  assert.ok(row().sealed&&!row().sealed.includes(mockKey)&&!row().sealed.includes(brand));
  config.DB.sql.exec("INSERT INTO openai_profiles SELECT 'bob',version,sealed FROM openai_profiles WHERE owner_id='alice'");
  assert.equal((await handleAIRequest(request(accountPath,{method:'GET',owner:'bob'}),config)).status,503);
  assert.equal((await post({action:'remove',version:next.version})).status,200);
  assert.equal(row().sealed,null);
  assert.equal((await get()).connected,false);
  assert.equal((await post(save)).status,409);
});

test('personal text and vision use Responses, exclude legacy account hints and reject incomplete or sensitive results',async()=>{
  const {config,connect,post}=accountTest();
  const {version,selected}=await connect();
  await post({action:'preferences',version,selected,brand:'Markenstil'});
  const data='data:image/png;base64,'+png(4,4).toString('base64');
  for(const visual of [true,false]){
    const req=visual?request('/api/ai/describe',{body:{image:data}}):request();
    const result=visual?{text:'Dunkle Fläche'}:short;
    const res=await handleAIRequest(req,config,{async transport(out){
      assert.equal(out.url,'https://api.openai.com/v1/responses');
      assert.equal(out.headers.get('authorization'),'Bearer '+mockKey);
      const body=await out.json();
      assert.equal(body.store,false);
      assert.equal(body.model,selected.text);
      if(visual)assert.equal(body.input[0].content[1].image_url,data);
      assert.doesNotMatch(JSON.stringify(body),/Markenstil/);
      return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(result)}]}]});
    }});
    assert.equal(res.status,200);
    assert.deepEqual((await res.json()).result,result);
  }
  for(const status of ['completed','incomplete']){
    const res=await handleAIRequest(request('/api/ai/generate',{body:{kind:'caption',prompt:'Hallo'}}),config,{transport:()=>Response.json({
      status,output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({text:status==='completed'?mockKey:'Hallo'})}]}]
    })});
    assert.equal(res.status,502);
    assert.ok(!(await res.text()).includes(mockKey));
  }
  assert.equal((await handleAIRequest(request('/api/ai/describe',{body:{image:'https://other.example'}}),config)).status,400);
});

test('post images support square, portrait and landscape with exact size checks and no arbitrary provider options',async()=>{
  const {config,connect}=accountTest();
  await connect();
  const make=body=>imageRequest({body:{prompt:'Werkbank',...body}});
  for(const size of ['1024x1024','1024x1536','1536x1024']){
    const image=png(...size.split('x').map(Number));
    const res=await handleAIRequest(make({size,quality:'low'}),config,{async transport(out){
      assert.equal(out.url,'https://api.openai.com/v1/images/generations');
      const body=await out.json();
      assert.deepEqual(body,{prompt:'Werkbank',model:'gpt-image-2.6-flare',quality:'low',size,n:1,output_format:'png'});
      return Response.json({data:[{b64_json:image.toString('base64')}]});
    }});
    assert.equal(res.headers.get('content-type'),'image/png');
    assert.deepEqual(Buffer.from(await res.arrayBuffer()),image);
  }
  for(const body of [{n:4},{size:'4000x4000'},{quality:'test'}]){
    assert.equal((await handleAIRequest(make(body),config,{transport:blockedTransport})).status,400);
  }
});

const speechRequest=()=>request('/api/ai/speech',{body:{text:'Willkommen',voice:'marin',style:'calm'}});
test('personal audio generates a preview, transcribes only allowed audio and uses fixed model and filename',async()=>{
  const {config,connect}=accountTest();
  await connect();
  const sound=await handleAIRequest(speechRequest(),config,{async transport(req){
    assert.equal(req.url,'https://api.openai.com/v1/audio/speech');
    assert.equal((await req.json()).input,'Willkommen');
    return new Response('sample',{headers:{'content-type':'audio/mpeg'}});
  }});
  assert.equal(sound.headers.get('content-type'),'audio/mpeg');
  const upload=mime=>new Request(origin+'/api/ai/transcribe',{method:'POST',headers:{Origin:origin,
    'X-Planner-Request':'1','X-Takt-Knowledge':'off','oai-authenticated-user-id':'alice','Content-Type':mime},body:'sample'});
  assert.equal((await handleAIRequest(upload('text/plain'),config)).status,415);
  const transcript=await handleAIRequest(upload('audio/mpeg'),config,{async transport(req){
    assert.equal(req.url,'https://api.openai.com/v1/audio/transcriptions');
    const form=await req.formData();
    assert.equal(form.get('model'),'gpt-transcribe');
    assert.equal(form.get('file').name,'ton.mp3');
    assert.equal(await form.get('file').text(),'sample');
    return Response.json({text:'Willkommen'});
  }});
  assert.deepEqual(await transcript.json(),{result:{text:'Willkommen'}});
});

test('Realtime voice receives bounded PCM and returns a playable 24 kHz mono WAV, closing the socket',async()=>{
  const {config,connect}=accountTest(['gpt-realtime-2.1-mini']);
  await connect();
  const socket=new EventTarget();
  let closed=false;
  const emit=event=>socket.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(event)}));
  socket.accept=()=>queueMicrotask(()=>emit({type:'session.created'}));
  socket.close=()=>{closed=true};
  socket.send=value=>{
    const {response}=JSON.parse(value);
    assert.equal(response.audio.output.voice,'marin');
    assert.equal(response.input[0].content[0].text,'Willkommen');
    emit({type:'response.output_audio.delta',delta:'AAAAAA=='});
    emit({type:'response.done',response:{status:'completed'}});
  };
  const res=await handleAIRequest(speechRequest(),config,{timeoutMs:1000,transport(req){
    assert.equal(req.headers.get('Upgrade'),'websocket');
    assert.equal(req.url,'https://api.openai.com/v1/realtime?model=gpt-realtime-2.1-mini');
    return {status:101,webSocket:socket};
  }});
  assert.equal(res.headers.get('content-type'),'audio/wav');
  const wav=Buffer.from(await res.arrayBuffer());
  assert.equal(wav.toString('ascii',0,4),'RIFF');
  assert.equal(wav.readUInt32LE(24),24000);
  assert.equal(wav.length,48);
  assert.ok(closed);
});

test('Workers without redirect:error verify credentials and generate without following redirects or retrying',async t=>{
  const NativeRequest=globalThis.Request;
  t.after(()=>{globalThis.Request=NativeRequest});
  globalThis.Request=class extends NativeRequest {
    constructor(url,init){
      if(init?.redirect==='error')throw new TypeError('Invalid redirect value');
      super(url,init);
    }
  };
  const {config,connect,get,post}=accountTest(defaultModels,'manual');
  const account=await connect();
  assert.ok(account.connected);
  const routes=[];
  const redirect=req=>{
    assert.equal(req.redirect,'manual');
    assert.match(req.headers.get('Cache-Control'),/no-store/);
    assert.equal(req.headers.get('authorization'),'Bearer '+mockKey);
    routes.push(req.url);
    return Response.redirect('https://other.example');
  };
  const replacement=await post({version:account.version,action:'connect',key:mockKey},redirect);
  assert.equal(replacement.status,403);
  assert.deepEqual(await get(),account);
  const audio=new Request(origin+'/api/ai/transcribe',{method:'POST',headers:{Origin:origin,
    'X-Planner-Request':'1','X-Takt-Knowledge':'off','oai-authenticated-user-id':'alice','Content-Type':'audio/mpeg'},body:'sample'});
  for(const req of [request(),imageRequest(),speechRequest(),audio]){
    const res=await handleAIRequest(req,config,{transport:redirect});
    assert.equal(res.status,502);
  }
  assert.deepEqual(routes,['models','responses','images/generations','audio/speech','audio/transcriptions']
    .map(path=>'https://api.openai.com/v1/'+path));
});

test('OpenAI model checks distinguish failures without exposing errors or changing existing credentials',async()=>{
  const {connect,get,post}=accountTest();
  const account=await connect();
  const data={version:account.version,action:'connect',key:mockKey};
  for(const [status,code] of [[401,'AI_KEY_REJECTED'],[403,'AI_ACCESS_DENIED'],[429,'AI_PROVIDER_LIMIT'],
    [503,'AI_VERIFY_SERVICE'],[200,'AI_VERIFY_RESPONSE'],[0,'AI_VERIFY_NETWORK'],[-1,'AI_VERIFY_TIMEOUT']]){
    const response=await post(data,()=>{
      if(status<1)throw Object.assign(Error(mockKey),{code:status<0?'DEADLINE_EXCEEDED':'NETWORK'});
      return new Response(mockKey,{status});
    });
    const error=(await response.json()).error;
    assert.equal(error.code,code);
    assert.ok(!error.message.includes(mockKey));
    assert.deepEqual(await get(),account);
  }
});

test('OpenAI model overrides are account and task scoped and never change defaults',async()=>{
  const {config,connect,post,get}=accountTest();
  const account=await connect();
  const refreshed=await post({action:'refresh',version:account.version},req=>{
    assert.equal(req.headers.get('authorization'),'Bearer '+mockKey);
    return Response.json({data:[...defaultModels,'gpt-4.1-mini','gpt-image-2'].map(id=>({id}))});
  });
  assert.equal(refreshed.status,200);
  const generate=model=>request('/api/ai/generate',{body:{kind:'caption',prompt:'Sprechtext'},headers:{'X-Takt-AI-Model':model}});
  for(const id of ['gpt-image-2','unknown']){
    assert.equal((await handleAIRequest(generate(id),config,{transport:blockedTransport})).status,400);
  }
  const response=await handleAIRequest(generate('gpt-4.1-mini'),config,{async transport(req){
    const body=await req.json();
    assert.equal(body.model,'gpt-4.1-mini');
    assert.equal(body.text.format.type,'json_schema');
    return Response.json({error:{param:'text.format',message:mockKey}},{status:400});
  }});
  assert.equal(response.status,422);
  const reason=await response.text();
  assert.ok(reason.includes('text.format')&&!reason.includes(mockKey));
  assert.deepEqual((await get()).selected,account.selected);
});

const knowledgePath='/api/ai/knowledge';
const notes={company:'Beispielfirma',personal:'Gründerin',style:'Kurze Sätze',terms:'Takt',history:true};
function knowledgeFixture(config){
  const read=async(owner='alice')=>(await handleAIRequest(request(knowledgePath,{owner,method:'GET'}),config)).json();
  const write=(version,value=notes)=>handleAIRequest(request(knowledgePath,{body:{version,notes:value}}),config);
  const add=(id,text,owner='alice',status='published',site=origin)=>{
    config.DB.sql.prepare(`INSERT INTO meta_publications
      (id,owner_id,site_origin,provider,connection_id,connection_revision,target_id,target_label,post_text,fingerprint,expires_at_ms,status,recorded_at_ms)
      VALUES (?,?,?,'facebook','c',1,'p','Test',?,?,9999999999999,?,?)`).run(String(id),owner,site,text,String(id),status,id);
  };
  const copyToBrand=async()=>{
    const result=await handleAIRequest(request(knowledgePath+'/brands',{body:{
      action:'create',name:'Beispiel',copyLegacy:true,version:(await read()).version}}),config);
    assert.equal(result.status,200);
    return {'X-Takt-Brand':(await result.json()).brandId};
  };
  return {read,write,add,copyToBrand};
}

test('knowledge is sealed by owner, independent of credentials and rejects stale or invalid writes',async()=>{
  const {config,connect,post}=accountTest();
  const {read,write}=knowledgeFixture(config);
  const {version}=await read();
  assert.equal((await write(version,{...notes,terms:'x'.repeat(601)})).status,400);
  assert.equal((await write(version)).status,200);
  assert.equal((await write(version)).status,409);
  assert.equal((await read('bob')).notes.company,'');
  assert.equal(config.DB.sql.prepare('SELECT sealed FROM ai_knowledge').get().sealed.includes(notes.company),false);
  const connected=await connect();
  assert.equal((await post({version:connected.version,action:'remove'})).status,200);
  assert.deepEqual((await read()).notes,notes);
  assert.equal((await handleAIRequest(request(knowledgePath,{method:'GET',owner:null}),config)).status,401);
  assert.equal((await handleAIRequest(request(knowledgePath,{headers:{Origin:'https://elsewhere.test'}}),config)).status,403);
});

test('legacy history remains visible to its owner but is not automatically associated or sent',async()=>{
  const {config,connect}=accountTest();
  await connect();
  const {read,write,add,copyToBrand}=knowledgeFixture(config);
  for(let i=1;i<=7;i++)add(i,'Beitrag '+i);
  add(8,'Beitrag 7');add(9,'Geheim','bob');add(10,'Entwurf','alice','review');add(11,'Fremd','alice','published','https://other.example');
  const history=await handleAIRequest(request(knowledgePath+'/examples',{method:'GET'}),config);
  assert.deepEqual((await history.json()).examples.map(x=>x.excerpt),[7,6,5,4,3].map(i=>'Beitrag '+i));
  let scoped;
  const capture=async(req)=>{
    let body;
    if(scoped){req.headers.delete('X-Takt-Knowledge');req.headers.set('X-Takt-Brand',scoped['X-Takt-Brand'])}
    await handleAIRequest(req,config,{async transport(out){body=await out.json();return Response.json({},{status:503})}});
    return body;
  };
  assert.doesNotMatch((await capture(request())).input,/Beitrag 7/);
  await write((await read()).version);
  add(12,'Neu');
  assert.doesNotMatch((await capture(request())).input,/Beispielfirma|Neu/);
  scoped=await copyToBrand();
  const shortPayload=await capture(request());
  assert.match(shortPayload.input,/Beispielfirma/);
  assert.doesNotMatch(shortPayload.input,/Neu/);
  assert.doesNotMatch(shortPayload.input,/Geheim|Entwurf|Fremd/);
  const image=await capture(imageRequest());
  assert.match(image.prompt,/Beispielfirma/);assert.doesNotMatch(image.prompt,/Beitrag 7/);
  const speech=await capture(speechRequest());
  assert.match(speech.instructions,/Takt/);assert.doesNotMatch(speech.instructions,/Beispielfirma/);
  assert.equal(speech.input,'Willkommen');
  await write((await read()).version,{...notes,history:false});
  assert.doesNotMatch((await capture(request())).input,/Beitrag 7/);
});

test('knowledge loads and saves without publication access, and partial history keeps working',async()=>{
  const {config,connect}=accountTest();
  await connect();
  const {add,read,write}=knowledgeFixture(config);
  add(1,'Veröffentlicht');
  let calls=0;
  const prepare=config.DB.prepare.bind(config.DB);
  config.DB.prepare=sql=>{
    if(sql.includes('_publications'))calls++;
    if(sql.includes('pinterest_publications'))throw Error('Unavailable');
    return prepare(sql);
  };
  const initial=await read();
  assert.equal((await write(initial.version)).status,200);
  assert.deepEqual((await read()).notes,notes);
  assert.equal(calls,0);
  const path=knowledgePath+'/examples';
  assert.equal((await handleAIRequest(request(path),config)).status,405);
  const history=await handleAIRequest(request(path,{method:'GET'}),config);
  assert.deepEqual(await history.json(),{partial:true,examples:[{channel:'facebook',excerpt:'Veröffentlicht'}]});
  let input;
  await handleAIRequest(request(),config,{async transport(req){
    input=(await req.json()).input;return Response.json({},{status:503});
  }});
  assert.doesNotMatch(input,/Beispielfirma|Veröffentlicht/);
});

test('knowledge library keeps inactive notes private, supports large imports and one-off opt-out',async()=>{
  const {config,connect}=accountTest();
  await connect();
  const {read,write,copyToBrand}=knowledgeFixture(config);
  const documents=Array.from({length:12},(_,i)=>({title:'Notiz '+i,body:'Ä'.repeat(3990),active:i===0}));
  const {version}=await read();
  assert.equal((await write(version,{...notes,documents:[...documents,documents[1]]})).status,400);
  assert.equal((await write(version,{...notes,documents:documents.map(d=>({...d,body:'Ä'.repeat(4001),active:true}))})).status,400);
  assert.equal((await write(version,{...notes,documents})).status,200);
  assert.deepEqual((await read()).notes.documents,documents);
  assert.equal((await write((await read()).version,notes)).status,200);
  assert.deepEqual((await read()).notes.documents,documents);
  async function capture(headers){
    let input;
    await handleAIRequest(request('/api/ai/generate',{headers}),config,{async transport(req){
      input=(await req.json()).input;return Response.json({},{status:503});
    }});
    return input;
  }
  assert.doesNotMatch(await capture({'X-Takt-Knowledge':'off'}),/Notiz|Beispielfirma/);
  const input=await capture(await copyToBrand());
  assert.match(input,/Notiz 0/);
  assert.doesNotMatch(input,/Notiz 1/);
});

test('web previews are protected, isolated and never implicitly saved',async()=>{
  const {config,connect}=accountTest();
  await connect();
  const {read}=knowledgeFixture(config),before=await read();
  const url='https://forgeideas.de/';
  const preview=(source=url,owner='alice')=>handleAIRequest(request(knowledgePath+'/import',{owner,body:{url:source}}),config,{publicTransport:async out=>{
    assert.equal(out.url,url);
    assert.equal(out.redirect,'manual');
    assert.equal(out.headers.has('cookie')||out.headers.has('authorization'),false);
    return new Response('<title>Forge &amp; Ideas</title><main><nav>Menu</nav><h1>KI<br>lernen</h1><p>Hallo</p><script>hidden</script></main>',{headers:{'Content-Type':'text/html'}});
  }});
  assert.equal((await preview(url,null)).status,401);
  for(const bad of ['http://forgeideas.de/','https://127.0.0.1/','https://localhost/','https://user@forgeideas.de/','https://forgeideas.de/?key=123'])
    assert.equal((await preview(bad)).status,400);
  assert.deepEqual(await (await preview()).json(),{url,title:'Forge & Ideas',body:'## KI lernen\n\nHallo',truncated:false});
  assert.deepEqual(await read(),before);
});

test('GitHub previews request the README and mark truncation, cross-site redirects stop',async()=>{
  const {config,connect}=accountTest();
  await connect();
  const preview=(url,publicTransport)=>handleAIRequest(request(knowledgePath+'/import',{body:{url}}),config,{publicTransport});
  let calls=0;
  assert.equal((await preview('https://forgeideas.de/',async()=>{
    calls++;
    return Response.redirect('https://elsewhere.org/');
  })).status,422);
  assert.equal(calls,1);
  const url='https://github.com/acme/demo';
  const result=await preview(url,async out=>{
    assert.equal(out.url,'https://api.github.com/repos/acme/demo/readme');
    assert.match(out.headers.get('Accept'),/raw/);
    return new Response('A'.repeat(12001));
  });
  assert.deepEqual(await result.json(),{url,title:'acme/demo',body:'A'.repeat(12000),truncated:true});
});

test('editorial plans find late matches and exclude URLs and unapproved sources',async()=>{
  const {config,connect}=accountTest();
  await connect();
  const {read,write,copyToBrand}=knowledgeFixture(config);
  const documents=[
    {title:'Handbuch',body:'Intro '.repeat(1300)+'\n## Workshops\nPraxisbeispiel',active:true,url:'https://forgeideas.de/'},
    {title:'Intern',body:'Workshops vertraulich',active:false}
  ];
  assert.equal((await write((await read()).version,{...notes,documents})).status,200);
  assert.deepEqual((await read()).notes.documents,documents);
  let input;
  await handleAIRequest(request('/api/ai/generate',{headers:await copyToBrand(),body:{kind:'plan',channels:['linkedin'],count:1,prompt:'Workshops'}}),config,{async transport(req){
    input=(await req.json()).input;
    return Response.json({},{status:503});
  }});
  assert.match(input,/Praxisbeispiel/);
  assert.doesNotMatch(input,/forgeideas\.de|vertraulich/);
});

test('optional Whisper timestamps keep only bounded caption fields in chronological order',async()=>{
  const {config,connect}=accountTest([...defaultModels,'whisper-1']);
  await connect();
  const audio=new Request(origin+'/api/ai/transcribe',{method:'POST',headers:{Origin:origin,
    'X-Planner-Request':'1','X-Takt-Knowledge':'off','oai-authenticated-user-id':'alice',
    'X-Takt-AI-Model':'whisper-1','Content-Type':'audio/wav'},body:'sample'});
  const response=await handleAIRequest(audio,config,{async transport(req){
    const body=await req.formData();
    assert.equal(body.get('model'),'whisper-1');
    assert.equal(body.get('response_format'),'verbose_json');
    return Response.json({text:'Eins Zwei',segments:[{start:1,end:3,text:'Zwei',tokens:[1,9]},
      {start:-1,end:1,text:'Invalid'},{start:0,end:1,text:' Eins '}]});
  }});
  assert.deepEqual(await response.json(),{result:{text:'Eins Zwei',segments:[{start:0,end:1,text:'Eins'},{start:1,end:3,text:'Zwei'}]}});
});
