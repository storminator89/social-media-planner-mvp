import {boundedJSON,OAuthHttpError,trustedRequestOwner} from '../oauth/http-primitives.mjs';
import {createDeadline} from '../oauth/x/http.mjs';
import {buildAIMessages,normalizeAIImageInput,normalizeAIInput,parseAIResult} from './contracts.mjs';

const statusPath = '/api/ai/status';
const generatePath = '/api/ai/generate';
const imagePath = '/api/ai/image';
const contentType = /^application\/json(?:\s*;\s*charset\s*=\s*"?utf-8"?)?\s*$/i;
const headers = {
  'Cache-Control':'private, no-store',
  'Vary':'oai-authenticated-user-id',
  'X-Content-Type-Options':'nosniff'
};
const requestLimit = 128*1024;
const responseLimit = 128*1024;
const providerTimeout = 30_000;
const imageTimeout = 90_000;
const imageLimit = 8*1024*1024;
const imageBase64Limit = Math.ceil(imageLimit/3)*4;
const modelPattern = /^[a-zA-Z0-9._:/-]{1,160}$/;
const pngSignature = [137,80,78,71,13,10,26,10];

function json(body,status=200,extraHeaders={}) {
  return Response.json(body,{status,headers:{...headers,...extraHeaders}});
}

function error(status,code,message,extraHeaders) {
  return json({error:{code,message}},status,extraHeaders);
}

function readAIConfig(env,allowLoopbackHttp) {
  const {TAKT_AI_BASE_URL:base,TAKT_AI_MODEL:model,TAKT_AI_API_KEY:key,TAKT_AI_IMAGE_MODEL:imageModel} = env;
  if(typeof base !== 'string' || base.length > 1024 || base.trim() !== base ||
     typeof model !== 'string' || !modelPattern.test(model)) return null;
  try {
    const url = new URL(base);
    if(url.username || url.password || url.search || url.hash) return null;
    const local = allowLoopbackHttp && url.protocol === 'http:' && url.hostname === '127.0.0.1';
    if(url.protocol !== 'https:' && !local) return null;
    const hasKey = typeof key === 'string' && /^[\x21-\x7e]{1,1024}$/.test(key);
    if(!hasKey && !(local && (key === undefined || key === ''))) return null;
    const root = url.pathname.replace(/\/+$/, '');
    const maxTokensField = url.origin === 'https://api.openai.com' ? 'max_completion_tokens' : 'max_tokens';
    url.pathname = root+'/chat/completions';
    const config = {url:url.href,model,key:hasKey ? key : null,maxTokensField};
    if(typeof imageModel === 'string' && modelPattern.test(imageModel)) {
      url.pathname = root+'/images/generations';
      config.image = {url:url.href,model:imageModel,key:config.key};
    }
    return config;
  } catch {
    return null;
  }
}

function cancelBody(body) {
  try {
    void body?.cancel().catch(()=>{});
  } catch {
    // Transport may not expose a cancellable body.
  }
}

function isProviderResponse(response,config) {
  return response instanceof Response && !response.redirected &&
    response.type !== 'opaque' && response.type !== 'opaqueredirect' &&
    (!response.url || response.url === config.url);
}

async function readProviderJSON(response,deadline,limit) {
  const length = response.headers.get('Content-Length');
  if(!contentType.test(response.headers.get('Content-Type') ?? '') ||
     length !== null && (!/^\d+$/.test(length) || Number(length) > limit) || !response.body) {
    cancelBody(response.body);
    return null;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8',{fatal:true});
  let bytes = 0;
  let text = '';
  let complete = false;
  try {
    for(;;) {
      const {value,done} = await deadline.run(reader.read());
      if(done) {
        complete = true;
        return JSON.parse(text+decoder.decode());
      }
      bytes += value.byteLength;
      if(bytes > limit) return null;
      text += decoder.decode(value,{stream:true});
    }
  } catch(cause) {
    if(cause?.code === 'DEADLINE_EXCEEDED') throw cause;
    return null;
  } finally {
    if(!complete) cancelBody(reader);
    reader.releaseLock();
  }
}

async function requestProvider(payload,config,transport,timeoutMs,limit,respond) {
  const deadline = createDeadline(timeoutMs);
  try {
    const outboundHeaders = {'Content-Type':'application/json','Accept':'application/json'};
    if(config.key) outboundHeaders.Authorization = 'Bearer '+config.key;
    const outbound = new Request(config.url,{
      method:'POST',headers:outboundHeaders,redirect:'error',signal:deadline.signal,
      body:JSON.stringify({model:config.model,...payload})
    });
    const response = await deadline.run(transport(outbound));
    if(!isProviderResponse(response,config) || !response.ok) {
      cancelBody(response?.body);
      if(response instanceof Response && response.status === 429) return error(429,'AI_PROVIDER_LIMIT','Dein KI-Anbieter hat gerade ein Nutzungslimit erreicht.');
      return error(502,'AI_PROVIDER_UNAVAILABLE','Der KI-Anbieter konnte die Anfrage gerade nicht verarbeiten.');
    }
    const body = await readProviderJSON(response,deadline,limit);
    const result = respond(body);
    deadline.check();
    return result;
  } catch(cause) {
    if(cause?.code === 'DEADLINE_EXCEEDED') return error(504,'AI_TIMEOUT','Der KI-Anbieter hat zu lange gebraucht.');
    return error(502,'AI_PROVIDER_UNAVAILABLE','Der KI-Anbieter konnte die Anfrage gerade nicht verarbeiten.');
  } finally {
    deadline.close();
  }
}

function generate(input,config,transport,timeoutMs) {
  return requestProvider({messages:buildAIMessages(input),stream:false,[config.maxTokensField]:2400},
    config,transport,timeoutMs,responseLimit,body=>{
    const choice = body?.choices?.[0];
    if(choice?.message?.refusal || choice?.finish_reason === 'content_filter') {
      return error(422,'AI_PROVIDER_REFUSED','Der KI-Anbieter hat für diese Anfrage keinen Vorschlag erstellt.');
    }
    const result = choice?.finish_reason !== 'length' && !choice?.message?.tool_calls?.length
      ? parseAIResult(choice?.message?.content,input) : null;
    if(!result) return error(502,'AI_OUTPUT_INVALID','Der KI-Vorschlag war unvollständig. Bitte erneut versuchen.');
    return json({result});
  });
}

function validScenePNG(bytes) {
  if(bytes.length < 57 || !pngSignature.every((value,index)=>bytes[index] === value)) return false;
  const view = new DataView(bytes.buffer);
  if(view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452 ||
     view.getUint32(16) !== 1024 || view.getUint32(20) !== 1536) return false;
  let hasPixels = false;
  for(let offset=33;offset+12<=bytes.length;) {
    const size = view.getUint32(offset);
    const type = view.getUint32(offset+4);
    const end = offset+size+12;
    if(end > bytes.length) return false;
    if(type === 0x49444154 && size > 0) hasPixels = true;
    if(type === 0x49454e44) return hasPixels && size === 0 && end === bytes.length;
    offset = end;
  }
  return false;
}

function sceneImage(body) {
  if(!Array.isArray(body?.data) || body.data.length !== 1) return null;
  const encoded = body.data[0]?.b64_json;
  if(typeof encoded !== 'string' || encoded.length > imageBase64Limit || encoded.length % 4 !== 0 ||
     !/^[a-zA-Z0-9+/]+={0,2}$/.test(encoded)) return null;
  try {
    const decoded = atob(encoded);
    if(decoded.length > imageLimit) return null;
    const bytes = new Uint8Array(decoded.length);
    for(let i=0;i<bytes.length;i++) bytes[i] = decoded.charCodeAt(i);
    return validScenePNG(bytes) ? bytes : null;
  } catch {
    return null;
  }
}

function generateImage(prompt,config,transport,timeoutMs) {
  return requestProvider({prompt,n:1,size:'1024x1536',quality:'medium',output_format:'png'},
    config,transport,timeoutMs,imageBase64Limit+responseLimit,body=>{
    const image = sceneImage(body);
    return image ? new Response(image,{headers:{...headers,'Content-Type':'image/png'}})
      : error(502,'AI_IMAGE_INVALID','Der KI-Anbieter hat kein gültiges PNG in der vorgesehenen Größe geliefert.');
  });
}

export async function handleAIRequest(request,env={},options={}) {
  const {transport = outbound=>globalThis.fetch(outbound),allowLoopbackHttp = false,timeoutMs} = options;
  const url = new URL(request.url);
  const status = url.pathname === statusPath;
  const image = url.pathname === imagePath;
  if(!status && !image && url.pathname !== generatePath) return null;
  try {
    trustedRequestOwner(request);
  } catch {
    return error(401,'SIGN_IN_REQUIRED','Bitte mit ChatGPT anmelden.');
  }
  const method = status ? 'GET' : 'POST';
  if(request.method !== method) return error(405,'METHOD_NOT_ALLOWED','Methode nicht erlaubt.',{Allow:method});
  const origin = request.headers.get('Origin');
  if(origin !== null && origin !== url.origin || request.headers.get('Sec-Fetch-Site') === 'cross-site' ||
     !status && request.headers.get('X-Planner-Request') !== '1') {
    return error(403,'CROSS_ORIGIN_REQUEST','Diese Anfrage ist nicht erlaubt.');
  }
  if(url.search) return error(400,'INVALID_REQUEST','Dieser Endpunkt erwartet keine URL-Parameter.');
  const config = readAIConfig(env,allowLoopbackHttp);
  if(status) return json({enabled:Boolean(config),...(config?.image ? {imageEnabled:true} : {})});
  if(!config) return error(503,'AI_NOT_CONFIGURED','Die KI ist noch nicht eingerichtet.');
  if(image && !config.image) return error(503,'AI_IMAGE_NOT_CONFIGURED','Die Bilderzeugung ist noch nicht eingerichtet.');
  if(!contentType.test(request.headers.get('Content-Type') ?? '')) {
    return error(415,'JSON_REQUIRED','Erwarte JSON als Anfrageinhalt.');
  }
  try {
    const body = await boundedJSON(request,image ? 16*1024 : requestLimit,5000);
    const input = image ? normalizeAIImageInput(body) : normalizeAIInput(body);
    if(!input) return error(400,'INVALID_AI_INPUT','Bitte prüfe Deinen KI-Auftrag und die Textlängen.');
    return image ? await generateImage(input,config.image,transport,timeoutMs ?? imageTimeout)
      : await generate(input,config,transport,timeoutMs ?? providerTimeout);
  } catch(cause) {
    if(cause instanceof OAuthHttpError) return error(cause.status,cause.code,'Der KI-Auftrag konnte nicht gelesen werden.');
    return error(400,'INVALID_AI_INPUT','Der KI-Auftrag konnte nicht gelesen werden.');
  }
}
