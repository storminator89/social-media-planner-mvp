import {PlannerRepository} from '../data/repository.mjs';
import {PlannerError,LIMITS,instant,timezone,validId,validateState} from '../data/domain.mjs';
import {ADDITIONAL_BUILT_IN_CHANNELS,CHANNELS,blueskyCaptionOptionalMedia,metaCaptionOptionalMedia,
  PINTEREST_MAX_IMAGE_BYTES,pinterestCaptionOptionalMedia,pinterestImageType,tiktokCaptionOptionalMedia,youtubeCaptionOptionalMedia} from '../data/planner-targets.mjs';
import {redditTitleOnlyAllowed} from '../data/reddit-rules.mjs';
import {validPinField} from '../social/pinterest.mjs';
import {normalizeIdeaTags} from '../workflows/ideas.mjs';
import {normalizeMediaItems} from '../workflows/media-items.mjs';

const modes = new Set(['draft','plan','schedule','publish']);
export const AUTOMATION_PUBLISHERS = Object.freeze(['facebook','instagram','linkedin','threads','pinterest']);
const inputFields = new Set(['mode','text','title','tags','timezone','scheduledAt','channels']);
const channelFields = new Set(['id','text','mediaIds']);
const pinFields = new Set([...channelFields,'boardId']);
const supportedChannels = new Map(CHANNELS.map(channel => [channel.id,channel]));
const encoder = new TextEncoder();
const postColumns = ['owner_id','id','title','body','stage','tags_json','cover','scheduled_at','timezone','created_at','updated_at','schedule_binding_json'];
const variantColumns = ['owner_id','id','post_id','channel_id','body','inherits_body','format','status','scheduled_at','timezone','published_at','published_url','status_note','media_ids_json'];
const ledgerColumns = ['owner_id','key_hash','request_digest','post_id','post_digest','mode','created_at','scheduled_at','targets_json'];

function error(status,code,message) { throw new PlannerError(status,code,message); }

function plainRecord(record,fields) {
  return record && typeof record === 'object' && !Array.isArray(record) && Object.keys(record).every(key => fields.has(key));
}

function checkText(value,{max=LIMITS.body,label='Beitragstext'}={}) {
  if(typeof value !== 'string' || value.length > max) error(400,'INVALID_TEXT',`${label}: höchstens ${max} Zeichen sind erlaubt.`);
  return value;
}

function checkMediaIds(mediaIds) {
  if(!Array.isArray(mediaIds) || mediaIds.length > LIMITS.mediaPerVariant || new Set(mediaIds).size !== mediaIds.length) {
    error(400,'INVALID_MEDIA','Erwarte eine Liste unterschiedlicher Medien-IDs.');
  }
  return mediaIds.map(id => validId(id,'Medien-ID'));
}

/** Normalize only explicit input, before applying owner defaults or checking the clock. */
export function normalizeAutomationPostInput(input) {
  if(!plainRecord(input,inputFields) || !modes.has(input.mode)) error(400,'INVALID_POST','Erwarte einen Beitrag mit Modus draft, plan, schedule oder publish.');
  const {mode} = input;
  const text = checkText(input.text);
  const title = checkText(input.title === undefined ? '' : input.title,{max:200,label:'Titel'});
  let tags;
  try { tags = normalizeIdeaTags(input.tags); }
  catch (cause) { error(400,'INVALID_TAGS',cause.message); }
  const timeZone = Object.hasOwn(input,'timezone') ? timezone(input.timezone) : undefined;
  const dated = mode === 'plan' || mode === 'schedule';
  const scheduledAt = dated ? instant(input.scheduledAt,'Termin') : undefined;
  if((dated && (!scheduledAt || !/^\d{4}-.*:00\.000Z$/.test(scheduledAt))) || (!dated && Object.hasOwn(input,'scheduledAt'))) {
    error(400,'INVALID_SCHEDULE',dated ? 'Erwarte einen Termin mit UTC- oder Offset-Angabe auf die volle Minute.' : 'Dieser Modus akzeptiert keinen Termin.');
  }
  if(!Array.isArray(input.channels) || input.channels.length > supportedChannels.size || (mode !== 'draft' && !input.channels.length)) {
    error(400,'INVALID_CHANNELS','Wähle die Zielkanäle für diesen Beitrag.');
  }
  const sending = mode==='schedule' || mode==='publish';
  const channels = input.channels.map(channel => {
    const pin = sending && channel?.id==='pinterest';
    if(!plainRecord(channel,pin ? pinFields : channelFields) || !supportedChannels.has(channel.id)) error(400,'INVALID_CHANNELS','Ein Zielkanal wird nicht unterstützt.');
    const mediaIds = checkMediaIds(Object.hasOwn(channel,'mediaIds') ? channel.mediaIds : []);
    const normalized = {id:channel.id,...(Object.hasOwn(channel,'text') ? {text:checkText(channel.text,{label:'Kanaltext'})} : {}),mediaIds};
    if(pin) {
      const {boardId} = channel;
      if(!Object.hasOwn(channel,'boardId') || typeof boardId!=='string' || !/^[1-9][0-9]{0,31}$/.test(boardId)) {
        error(400,'PIN_BOARD_INVALID','Gib die Pinterest-Pinnwand-ID als Zeichenfolge mit 1 bis 32 Ziffern an.');
      }
      if(mediaIds.length!==1) error(422,'INVALID_PIN_POST','Wähle für Pinterest genau ein Bild.');
      if(!validPinField(title,100) || !validPinField(normalized.text ?? text,800)) {
        error(422,'INVALID_PIN_POST','Pinterest erlaubt bis zu 100 Zeichen im Titel und 800 in der Beschreibung.');
      }
      // Include the exact destination in the idempotency digest, never a rounded JS number.
      normalized.boardId = boardId;
    }
    return normalized;
  });
  if(new Set(channels.map(channel => channel.id)).size !== channels.length) error(400,'INVALID_CHANNELS','Ein Zielkanal ist doppelt angegeben.');
  if(sending && channels.some(channel=>!AUTOMATION_PUBLISHERS.includes(channel.id))) {
    error(422,'PUBLISH_CHANNEL_UNSUPPORTED','Automatischer Versand über diese API ist für Facebook, Instagram, LinkedIn, Threads und Pinterest verfügbar.');
  }
  return {mode,text,title,tags,...(timeZone !== undefined ? {timezone:timeZone} : {}),...(dated ? {scheduledAt} : {}),channels};
}

function plannerChannels(snapshot) {
  const present = new Set(snapshot.channels.map(channel => channel.id));
  const additional = CHANNELS
    .filter(channel => !present.has(channel.id) && (!snapshot.channels.length || ADDITIONAL_BUILT_IN_CHANNELS.includes(channel.id)))
    .slice(0, Math.max(0, LIMITS.channels - snapshot.channels.length))
    .map(({id,name,color}) => ({id,platform:id,name,handle:'',color,enabled:true,connectionStatus:'manual',postingSchedule:null}));
  return {channels:[...snapshot.channels,...additional],additional};
}

export async function listAutomationChannels(env,{owner}) {
  const snapshot = await new PlannerRepository(env.DB,{activeOnly:true}).load(owner);
  return plannerChannels(snapshot).channels
    .filter(channel => supportedChannels.has(channel.id) && channel.platform === channel.id)
    .map(({id,name,platform,enabled}) => ({id,name,provider:platform,enabled}));
}

async function hash(value) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value))), byte => byte.toString(16).padStart(2,'0')).join('');
}

function fingerprint(post) {
  // Repository saves update every row's timestamp. That bookkeeping change must
  // not block a replay against a genuinely unchanged contribution.
  const variants = post.variants.map(variant => [
    variant.id,variant.channelId,variant.body,variant.inheritsBody,variant.format,variant.status,
    variant.scheduledAt,variant.timezone,variant.publishedAt,variant.publishedUrl,variant.statusNote,variant.mediaIds
  ]);
  return hash(JSON.stringify([
    post.id,post.title,post.body,post.stage,post.tags,post.cover,post.scheduledAt,post.timezone,post.createdAt,
    post.scheduleBinding,variants
  ]));
}

function canonicalMedia(input,snapshot) {
  const owned = new Map(snapshot.media.map(media => [media.id,media]));
  // Each variant owns an ordered list. A text-only target never inherits a sibling's video.
  return input.channels.map(channel => {
    const items = channel.mediaIds.map(id => {
      const media = owned.get(id);
      if(!media) error(400,'UNKNOWN_MEDIA','Mindestens ein Medium gehört nicht zu diesem Planer.');
      if(channel.boardId) {
        if(!pinterestImageType(media.mimeType) || !Number.isSafeInteger(media.size) || media.size<1 || media.size>PINTEREST_MAX_IMAGE_BYTES) {
          error(422,'INVALID_PIN_POST','Pinterest braucht ein JPG oder PNG mit höchstens 2 MiB.');
        }
        if(!validPinField(media.altText,500) || !media.altText.trim()) {
          error(422,'INVALID_PIN_POST','Das Pinterest-Bild braucht einen Alternativtext mit höchstens 500 Zeichen.');
        }
      }
      if(!media.altText.trim()) error(400,'INVALID_MEDIA','Jedes Medium braucht eine Beschreibung.');
      return {id,url:media.url,alt:media.altText,name:media.filename,type:media.mimeType};
    });
    try { return normalizeMediaItems(items); }
    catch (cause) { error(400,'INVALID_MEDIA',supportedChannels.get(channel.id).name+' · '+cause.message); }
  });
}

function canonicalPost(id,input,snapshot,channels,at) {
  const now = new Date(at).toISOString();
  const zone = input.timezone ?? snapshot.settings.timezone;
  const planned = input.mode !== 'draft';
  const scheduledAt = input.mode === 'publish' ? new Date(Math.floor(at/60000)*60000).toISOString() : input.scheduledAt ?? null;
  if((input.mode === 'plan' || input.mode === 'schedule') && Date.parse(scheduledAt) <= at) {
    error(400,'PAST_TIME','Wähle einen Termin in der Zukunft.');
  }
  const byId = new Map(channels.map(channel => [channel.id,channel]));
  const lists = canonicalMedia(input,snapshot);
  const maySend = input.mode === 'schedule' || input.mode === 'publish';
  const captionOptional = (channel,items) => maySend && metaCaptionOptionalMedia(channel.id,items) ||
    channel.id === 'bluesky' && blueskyCaptionOptionalMedia(items) ||
    channel.id === 'pinterest' && pinterestCaptionOptionalMedia(items) ||
    channel.id === 'reddit' && redditTitleOnlyAllowed(items,input.title) ||
    channel.id === 'tiktok' && tiktokCaptionOptionalMedia(items) ||
    channel.id === 'youtube' && youtubeCaptionOptionalMedia(items,input.title) ||
    channel.id === 'mastodon' && items.length > 0 && items.every(item => item.type.startsWith('image/'));
  if(!input.text.trim() && !input.channels.some(channel => channel.text?.trim()) &&
     !(lists.length && lists.every((items,index) => captionOptional(input.channels[index],items) ||
       !planned && items.length > 0 && items.every(item => item.type.startsWith('image/'))))) {
    error(400,'POST_TEXT_REQUIRED','Ergänze einen Beitragstext.');
  }
  const variants = input.channels.map((channel,index) => {
    const target = byId.get(channel.id);
    if(!target || target.platform !== channel.id) error(400,'INVALID_CHANNELS','Ein Zielkanal ist für diesen Planer nicht verfügbar.');
    if(planned && !target.enabled) error(409,'CHANNEL_DISABLED',`${target.name} ist als Planungsziel deaktiviert.`);
    const body = channel.text ?? input.text;
    if(planned && !body.trim() && !captionOptional(channel,lists[index])) error(400,'CHANNEL_TEXT_REQUIRED',`${target.name} braucht einen Beitragstext.`);
    const limit = supportedChannels.get(channel.id).limit;
    if(planned && Array.from(body).length > limit) error(400,'CHANNEL_TEXT_LIMIT',`${target.name} erlaubt höchstens ${limit} Zeichen.`);
    // Repository reads sort by variant ID. Keep the eleventh target after the tenth so
    // a reload preserves channel order and the original publication fingerprint.
    return {id:`${id}-${String(index).padStart(2,'0')}`,channelId:channel.id,body,inheritsBody:!Object.hasOwn(channel,'text'),format:'post',
      status:planned?'planned':'draft',scheduledAt,timezone:zone,mediaIds:channel.mediaIds};
  });
  if(snapshot.posts.length >= LIMITS.posts || snapshot.posts.reduce((count,post) => count + post.variants.length,0) + variants.length > LIMITS.variants) {
    error(413,'POST_LIMIT','Das Beitrags- oder Kanallimit dieses Planers ist erreicht.');
  }
  const candidate = {id,title:input.title,body:input.text,stage:planned?'planned':'draft',tags:input.tags,cover:null,
    scheduledAt,timezone:zone,createdAt:now,updatedAt:now,scheduleBinding:null,variants};
  // Canonical stage, format and identical per-channel timing are necessary for the Takt composer.
  return validateState({...snapshot,channels,posts:[candidate]},now).posts[0];
}

function receiptByKey(repo,owner,keyHash) {
  return repo.stmt('SELECT * FROM planner_automation_requests WHERE owner_id=? AND key_hash=?',owner,keyHash);
}

async function receiptResult(repo,owner,receipt) {
  const {post,revision} = await repo.loadPost(owner,receipt.post_id);
  return {postId:receipt.post_id,post,mode:receipt.mode,createdAt:receipt.created_at,scheduledAt:receipt.scheduled_at,
    targets:JSON.parse(receipt.targets_json),revision,sourceMatches:post !== null && await fingerprint(post) === receipt.post_digest};
}

function assertSameRequest(receipt,requestDigest) {
  if(receipt.request_digest !== requestDigest) error(409,'IDEMPOTENCY_CONFLICT','Dieser Idempotency-Key gehört bereits zu einer anderen Anfrage.');
}

function appendStatements(repo,{owner,keyHash,requestDigest,postDigest,post,mode,targets,additional,expectedRevision,jobs}) {
  const token = crypto.randomUUID();
  const guard = 'EXISTS (SELECT 1 FROM planner_profiles WHERE owner_id=? AND write_token=?)';
  const now = post.createdAt;
  const statements = [
    repo.stmt("INSERT INTO planner_profiles (owner_id,revision,timezone,locale,updated_at) VALUES (?,0,'UTC','de-DE',?) ON CONFLICT(owner_id) DO NOTHING",owner,now),
    repo.stmt('UPDATE planner_profiles SET revision=revision+1,write_token=?,updated_at=? WHERE owner_id=? AND revision=?' +
      ' AND NOT EXISTS (SELECT 1 FROM planner_automation_requests WHERE owner_id=? AND key_hash=?)',token,now,owner,expectedRevision,owner,keyHash)
  ];
  const insert = (table,columns,values) => {
    statements.push(repo.stmt(`INSERT INTO ${table} (${columns.join(',')}) SELECT ${columns.map(() => '?').join(',')} WHERE ${guard}`,...values,owner,token));
  };
  for(const channel of additional) {
    insert('planner_channels',['owner_id','id','platform','name','handle','color','enabled','connection_status','posting_schedule_json'],
      [owner,channel.id,channel.platform,channel.name,channel.handle,channel.color,1,'manual',null]);
  }
  insert('planner_posts',postColumns,[owner,post.id,post.title,post.body,post.stage,JSON.stringify(post.tags),post.cover,
    post.scheduledAt,post.timezone,now,now,null]);
  for(const variant of post.variants) {
    insert('planner_variants',variantColumns,[owner,variant.id,post.id,variant.channelId,variant.body,variant.inheritsBody ? 1 : 0,
      variant.format,variant.status,variant.scheduledAt,variant.timezone,null,null,'',JSON.stringify(variant.mediaIds)]);
  }
  // Server-only job builders use the same revision and owner guard as the planner inserts.
  for(const build of jobs) statements.push(build({repo,guard,token,sourceRevision:expectedRevision+1}));
  // The key is committed alongside the post. Its lifetime is that of the owner,
  // so an edited or deleted post cannot be recreated by replaying a request.
  insert('planner_automation_requests',ledgerColumns,[owner,keyHash,requestDigest,post.id,postDigest,mode,now,post.scheduledAt,JSON.stringify(targets)]);
  statements.push(receiptByKey(repo,owner,keyHash));
  return statements;
}

export async function createAutomationPost(env,{owner,idempotencyKey,input,clock=Date.now,beforeCreate}) {
  if(typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9._:-]{1,128}$/.test(idempotencyKey)) {
    error(400,'IDEMPOTENCY_KEY_REQUIRED','Erwarte einen Idempotency-Key mit höchstens 128 ASCII-Zeichen.');
  }
  const normalized = normalizeAutomationPostInput(input);
  const [keyHash,requestDigest] = await Promise.all([hash(idempotencyKey),hash(JSON.stringify(normalized))]);
  const repo = new PlannerRepository(env.DB,{activeOnly:true,hasBucket:!!env.BUCKET});
  const prior = await receiptByKey(repo,owner,keyHash).first();
  if(prior) {
    assertSameRequest(prior,requestDigest);
    return {...await receiptResult(repo,owner,prior),replayed:true};
  }
  const id = `api-${normalized.mode}-${crypto.randomUUID()}`;
  for(let attempt=0;attempt<3;attempt++) {
    const snapshot = await repo.load(owner);
    const {channels,additional} = plannerChannels(snapshot);
    const post = canonicalPost(id,normalized,snapshot,channels,clock());
    const plan={schemaVersion:snapshot.schemaVersion,revision:snapshot.revision+1,settings:snapshot.settings,channels,posts:[...snapshot.posts,post]};
    if(new TextEncoder().encode(JSON.stringify(plan)).byteLength>LIMITS.planBytes)error(413,'POST_LIMIT','Aktive Planung voll. Bitte Beiträge archivieren.');
    const targets = normalized.channels.map(({id:channelId}) => ({channelId,provider:channelId}));
    let jobs=[];
    if(beforeCreate) {
      const mediaIds = new Set(post.variants.flatMap(variant => variant.mediaIds));
      const pinImageId = normalized.channels.find(channel=>channel.boardId)?.mediaIds[0];
      const media = snapshot.media.filter(asset => mediaIds.has(asset.id)).map(({id,mimeType,size,altText}) =>
        ({id,mimeType,size,...(id===pinImageId ? {altText} : {})}));
      const plans=await beforeCreate({input:structuredClone(normalized),targets:structuredClone(targets),scheduledAt:post.scheduledAt,media,post:structuredClone(post)});
      if(Array.isArray(plans)) jobs=plans;
    }
    const postDigest = await fingerprint(post);
    const statements = appendStatements(repo,{owner,keyHash,requestDigest,postDigest,post,mode:normalized.mode,targets,additional,
      expectedRevision:snapshot.revision,jobs});
    const result = await env.DB.batch(statements);
    const receipt = result.at(-1)?.results?.[0];
    if(!receipt) continue;
    assertSameRequest(receipt,requestDigest);
    if(result[1]?.meta?.changes === 1 && receipt.post_id === id) {
      return {postId:id,post,mode:normalized.mode,createdAt:post.createdAt,scheduledAt:post.scheduledAt,targets,
        revision:snapshot.revision+1,sourceMatches:true,replayed:false};
    }
    return {...await receiptResult(repo,owner,receipt),replayed:true};
  }
  error(409,'REVISION_CONFLICT','Der Planer wurde gleichzeitig geändert. Sende die Anfrage mit demselben Idempotency-Key erneut.');
}

export async function getAutomationPost(env,{owner,id}) {
  const repo = new PlannerRepository(env.DB,{activeOnly:true,hasBucket:!!env.BUCKET});
  const receipt = await repo.stmt('SELECT * FROM planner_automation_requests WHERE owner_id=? AND post_id=?',owner,validId(id,'Beitrags-ID')).first();
  return receipt ? receiptResult(repo,owner,receipt) : null;
}
