import {createHash,randomUUID} from 'node:crypto';
import {constants} from 'node:fs';
import {link,mkdir,open,realpath,stat,unlink,writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {basename,extname,isAbsolute,join,relative,resolve,sep} from 'node:path';
import {LIMITS} from '../modules/data/domain.mjs';
import {normalizeIdeaTags} from '../modules/workflows/ideas.mjs';

const fileTypes = new Map([
  ['.jpg','image/jpeg'],['.jpeg','image/jpeg'],['.png','image/png'],['.webp','image/webp'],
  ['.mp4','video/mp4'],['.webm','video/webm'],
]);
const idPattern = /^[A-Za-z0-9_-]{1,100}$/;
const loopback = new Set(['localhost','127.0.0.1','[::1]']);
const fields = new Set(['caption','channels','assets','title','tags','channelTexts']);
const controlCharacters = /[\u0000-\u001f\u007f]/;
const maxResponse = 256 * 1024;
const readFlags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);

function hash(value) {
  return createHash('sha256').update(value).digest('hex');
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isText(value,max) {
  return typeof value === 'string' && value.length <= max && value.isWellFormed();
}

function parseOrigin(value) {
  let url;
  try { url = new URL(value); } catch { throw Error('Setze TAKT_API_URL auf den Origin deiner Takt-API.'); }
  if(!(url.protocol === 'https:' || url.protocol === 'http:' && loopback.has(url.hostname)) ||
     url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw Error('TAKT_API_URL braucht einen HTTPS-Origin oder einen lokalen Loopback-Origin.');
  }
  return url.origin;
}

function inside(root,target) {
  const fragment = relative(root,target);
  return fragment && fragment !== '..' && !fragment.startsWith('..'+sep) && !isAbsolute(fragment);
}

function matchesType(bytes,type) {
  if(type === 'image/jpeg') return bytes.subarray(0,3).equals(Buffer.from([0xff,0xd8,0xff]));
  if(type === 'image/png') return bytes.subarray(0,8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]));
  if(type === 'image/webp') return bytes.toString('latin1',0,4) === 'RIFF' && bytes.toString('latin1',8,12) === 'WEBP';
  if(type === 'video/mp4') return bytes.toString('latin1',4,8) === 'ftyp';
  return bytes.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3]));
}

async function boundedFile(path,max,verifyPath) {
  const handle = await open(path,readFlags);
  try {
    const before = await handle.stat({bigint:true});
    if(!before.isFile() || before.size < 1n || before.size > BigInt(max)) {
      throw Error('Datei ist leer, zu groß oder kein reguläres Medium.');
    }
    if(verifyPath) await verifyPath(before);
    const bytes = Buffer.alloc(Number(before.size));
    let offset = 0;
    while(offset < bytes.length) {
      const {bytesRead} = await handle.read(bytes,offset,bytes.length-offset,offset);
      if(!bytesRead) throw Error('Die Datei hat sich beim Lesen geändert.');
      offset += bytesRead;
    }
    const after = await handle.stat({bigint:true});
    if(after.size !== before.size || after.mtimeNs !== before.mtimeNs || after.ctimeNs !== before.ctimeNs) {
      throw Error('Die Datei hat sich beim Lesen geändert.');
    }
    return bytes;
  } finally {
    await handle.close();
  }
}

async function readAsset(root,path,type) {
  const candidate = resolve(root,path);
  if(!inside(root,candidate)) throw Error('Wähle eine Datei im Studio-Ordner.');
  try {
    const file = await realpath(candidate);
    if(!inside(root,file)) throw Error('Wähle eine Datei im Studio-Ordner.');
    const bytes = await boundedFile(file,LIMITS.uploadBytes,async handle => {
      const verified = await realpath(file);
      if(!inside(root,verified)) throw Error('Die Mediendatei wurde beim Öffnen ersetzt.');
      const current = await stat(verified,{bigint:true});
      if(current.dev !== handle.dev || current.ino !== handle.ino) {
        throw Error('Die Mediendatei wurde beim Öffnen ersetzt.');
      }
    });
    if(!matchesType(bytes,type)) throw Error('Dateiinhalt und Dateityp passen nicht zusammen.');
    return bytes;
  } catch(error) {
    if(error.code) throw Error('Die Mediendatei ist nicht erreichbar.');
    throw error;
  }
}

function normalizeDelivery(payload) {
  const title = payload?.title === undefined ? '' : payload.title;
  if(!isRecord(payload) || Object.keys(payload).some(key=>!fields.has(key)) ||
     !isText(payload.caption,LIMITS.body) || !isText(title,200) ||
     !Array.isArray(payload.channels) || payload.channels.length > LIMITS.channels ||
     payload.channels.some(id=>typeof id !== 'string' || !idPattern.test(id)) ||
     new Set(payload.channels).size !== payload.channels.length) {
    throw Error('Erwarte eine Bildunterschrift, eindeutige Kanal-IDs und optional einen Titel.');
  }
  const variants = payload.channelTexts === undefined ? {} : payload.channelTexts;
  if(!isRecord(variants) || Object.keys(variants).some(id=>!payload.channels.includes(id)) ||
     Object.values(variants).some(value=>!isText(value,LIMITS.body))) {
    throw Error('Kanaltexte müssen den gewählten Kanälen zugeordnet sein.');
  }
  const supplied = payload.assets === undefined ? [] : payload.assets;
  if(!Array.isArray(supplied) || supplied.length > LIMITS.mediaPerVariant ||
     supplied.length && !payload.channels.length) {
    throw Error('Wähle für bis zu zehn Medien mindestens einen Zielkanal.');
  }
  const assets = supplied.map(item=>{
    if(!isRecord(item) || Object.keys(item).some(key=>!['path','alt'].includes(key)) ||
       !isText(item.path,4096) || !item.path || controlCharacters.test(item.path) ||
       !isText(item.alt,2000) || !item.alt.trim() || controlCharacters.test(item.alt)) {
      throw Error('Jedes Medium braucht einen Dateipfad und einen Alternativtext.');
    }
    const name = basename(item.path);
    const type = fileTypes.get(extname(name).toLowerCase());
    if(!type || name.length > 255) throw Error('Erlaubt sind JPEG, PNG, WebP, MP4 und WebM.');
    return {path:item.path,name,type,alt:item.alt.trim()};
  });
  if(assets.some(asset=>asset.type.startsWith('video/')) && assets.length !== 1) {
    throw Error('Ein Video wird einzeln als Entwurf übernommen.');
  }
  const hasText = payload.caption.trim() || Object.values(variants).some(value=>value.trim());
  if(!hasText && (!assets.length || assets[0].type.startsWith('video/'))) {
    throw Error('Ergänze eine Bildunterschrift oder einen Kanaltext.');
  }
  const channels = payload.channels.map(id=>Object.hasOwn(variants,id) ? {id,text:variants[id]} : {id});
  const post = {mode:'draft',text:payload.caption,title,tags:normalizeIdeaTags(payload.tags),channels};
  return {post,assets};
}

async function jsonResponse(response) {
  if(!response.body) throw Error('Takt hat keine API-Antwort gesendet.');
  const reader = response.body.getReader();
  const parts = [];
  let length = 0;
  try {
    for(;;) {
      const {done,value} = await reader.read();
      if(done) break;
      length += value.byteLength;
      if(length > maxResponse) throw Error('Die Takt-Antwort ist zu groß.');
      parts.push(Buffer.from(value));
    }
    const json = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts,length)));
    if(!isRecord(json)) throw Error('Ungültige Takt-Antwort.');
    return json;
  } finally {
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}

async function readReceipt(path) {
  try {
    const id = (await boundedFile(path,100)).toString('utf8');
    if(!idPattern.test(id)) throw Error('Der lokale Medienbeleg ist ungültig.');
    return id;
  } catch(error) {
    if(error.code === 'ENOENT') return null;
    throw error;
  }
}

async function recordMedia(path,id) {
  const temporary = path+'.'+randomUUID();
  await writeFile(temporary,id,{flag:'wx',mode:0o600});
  try {
    // Keep the first receipt so concurrent deliveries submit the same media ID.
    await link(temporary,path);
  } catch(error) {
    if(error.code !== 'EEXIST') throw error;
  } finally {
    await unlink(temporary);
  }
  return readReceipt(path);
}

export async function createStudioDelivery(env=process.env,{fetchImpl=fetch,stateDir=join(homedir(),'.takt-studio','receipts')}={}) {
  const origin = parseOrigin(env.TAKT_API_URL);
  const token = env.TAKT_API_TOKEN;
  if(typeof token !== 'string' || !/^[a-f0-9]{64}$/i.test(token)) {
    throw Error('Setze TAKT_API_TOKEN auf deinen Takt-Automationsschlüssel.');
  }
  if(typeof env.TAKT_STUDIO_ROOT !== 'string' || !env.TAKT_STUDIO_ROOT.trim()) {
    throw Error('Setze TAKT_STUDIO_ROOT auf deinen Projektordner.');
  }
  let root;
  try {
    root = await realpath(env.TAKT_STUDIO_ROOT);
    if(!(await stat(root)).isDirectory()) throw Error();
  } catch {
    throw Error('Der Studio-Ordner ist nicht verfügbar.');
  }
  const receipts = join(stateDir,hash(JSON.stringify([origin,token])));

  async function request(path,options={}) {
    let response;
    try {
      response = await fetchImpl(origin+path,{
        ...options,
        headers:{Accept:'application/json',Authorization:'Bearer '+token,...options.headers},
        redirect:'error',signal:AbortSignal.timeout(45000),
      });
    } catch {
      throw Error('Takt-API nicht erreichbar oder Anfrage abgelaufen. Prüfe den Planer vor dem nächsten Versuch.');
    }
    let data;
    try { data = await jsonResponse(response); } catch {
      throw Error(`Takt hat keine gültige API-Antwort gesendet (HTTP ${response.status}).`);
    }
    if(!response.ok) {
      const code = data.error?.code;
      const label = typeof code === 'string' && /^[A-Z0-9_]{1,63}$/.test(code) ? ', '+code : '';
      throw Error(`Takt hat die Anfrage abgelehnt (HTTP ${response.status}${label}).`);
    }
    return data;
  }

  async function listChannels() {
    const result = await request('/api/v1/channels');
    if(!Array.isArray(result.channels) || result.channels.length > LIMITS.channels ||
       result.channels.some(channel=>!isRecord(channel) || typeof channel.id !== 'string' || !idPattern.test(channel.id))) {
      throw Error('Takt hat keine gültige Kanalliste gesendet.');
    }
    return result;
  }

  async function upload(asset) {
    const path = join(receipts,asset.key);
    const receipt = await readReceipt(path);
    if(receipt) return receipt;
    const body = await readAsset(root,asset.path,asset.type);
    if(hash(body) !== asset.digest) throw Error('Die Mediendatei hat sich vor dem Upload geändert.');
    const result = await request('/api/v1/media',{method:'POST',body,headers:{
      'Content-Type':asset.type,'X-Planner-File-Name':encodeURIComponent(asset.name),
      'X-Planner-Alt-Text':encodeURIComponent(asset.alt),
    }});
    if(typeof result.id !== 'string' || !idPattern.test(result.id)) throw Error('Takt hat keinen gültigen Medienbeleg gesendet.');
    return recordMedia(path,result.id);
  }

  async function prepare(assets) {
    const unique = new Set();
    for(const asset of assets) {
      asset.digest = hash(await readAsset(root,asset.path,asset.type));
      asset.key = hash(JSON.stringify([asset.digest,asset.name,asset.type,asset.alt]));
      if(unique.has(asset.key)) throw Error('Das gleiche Medium darf nur einmal im Beitrag vorkommen.');
      unique.add(asset.key);
    }
  }

  return {
    listChannels,
    async uploadFile(input) {
      const {assets}=normalizeDelivery({caption:'Upload',channels:['media'],assets:[input]});
      await prepare(assets);
      await mkdir(receipts,{recursive:true,mode:0o700});
      const id=await upload(assets[0]);
      return {id,filename:assets[0].name,mimeType:assets[0].type};
    },
    async mcpTool(name,args){
      if(!['list_media','create_post','import_posts'].includes(name)) throw Error('Unbekanntes Werkzeug.');
      const id=randomUUID();
      const rpc=await request('/mcp',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json, text/event-stream'},
        body:JSON.stringify({jsonrpc:'2.0',id,method:'tools/call',params:{name,arguments:args}})});
      if(rpc.id!==id || rpc.jsonrpc!=='2.0'||!Array.isArray(rpc.result?.content)) throw Error('Ungültige MCP-Antwort.');
      return rpc.result;
    },
    async deliverShort(payload) {
      const {post,assets} = normalizeDelivery(payload);
      await prepare(assets);
      if(post.channels.length) {
        const {channels} = await listChannels();
        const available = new Set(channels.map(channel=>channel.id));
        if(post.channels.some(channel=>!available.has(channel.id))) throw Error('Mindestens ein Zielkanal ist im Planer nicht verfügbar.');
      }
      const key = 'studio-'+hash(JSON.stringify([post,assets.map(asset=>asset.key)]));
      const mediaIds = [];
      if(assets.length) {
        await mkdir(receipts,{recursive:true,mode:0o700});
        for(const asset of assets) mediaIds.push(await upload(asset));
      }
      const body = {...post,channels:post.channels.map(channel=>({...channel,mediaIds}))};
      const result = await request('/api/v1/posts',{method:'POST',body:JSON.stringify(body),headers:{
        'Content-Type':'application/json','Idempotency-Key':key,
      }});
      if(result.mode !== 'draft' || typeof result.id !== 'string' || !idPattern.test(result.id)) {
        throw Error('Takt hat keinen gültigen Entwurfsbeleg gesendet.');
      }
      return result;
    },
    getPostStatus(id) {
      if(typeof id !== 'string' || !idPattern.test(id)) throw Error('Erwarte eine gültige Beitrags-ID.');
      return request('/api/v1/posts/'+id);
    },
  };
}
