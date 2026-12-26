import {PlannerRepository} from '../data/repository.mjs';
import {validMediaSignature} from '../data/api.mjs';
import {PINTEREST_MAX_IMAGE_BYTES,pinterestImageType} from '../data/planner-targets.mjs';
import {OAuthHttpError} from '../oauth/http-primitives.mjs';
import {validPinField,validPinLink} from './pinterest.mjs';

const changed=()=>new OAuthHttpError(409,'SOCIAL_SOURCE_CHANGED');

export async function readImage(env,owner,id,provider='pinterest') {
  const linkedin=provider==='linkedin';
  const invalidMedia=()=>new OAuthHttpError(409,linkedin?'LINKEDIN_IMAGE_INVALID':'PIN_MEDIA_INVALID');
  if (typeof env.BUCKET?.get!=='function' || typeof id!=='string' || !/^[A-Za-z0-9_-]{1,100}$/.test(id)) throw invalidMedia();
  const entry=await new PlannerRepository(env.DB).getMedia(owner,id);
  const pageVideo=linkedin && entry?.mime_type==='video/mp4' && entry.byte_size<=8*1024*1024;
  if (!entry || (!pageVideo && !pinterestImageType(entry.mime_type)) || !Number.isSafeInteger(entry.byte_size) ||
      entry.byte_size<1 || entry.byte_size>(linkedin?10000000:PINTEREST_MAX_IMAGE_BYTES)) throw invalidMedia();
  const file=await env.BUCKET.get(entry.object_key);
  if (!file || file.size!==entry.byte_size) throw invalidMedia();
  const bytes=new Uint8Array(await new Response(file.body).arrayBuffer());
  if (bytes.length!==entry.byte_size || !validMediaSignature(bytes,entry.mime_type)) throw invalidMedia();
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  const digest=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
  return {bytes,digest,image:{id,name:entry.filename,type:entry.mime_type,alt:entry.alt_text,size:entry.byte_size}};
}

export async function pinSource(env,owner,variant) {
  const {image}=await readImage(env,owner,JSON.parse(variant.media_ids_json)[0]);
  const planned=variant.stage==='planned' && variant.status==='planned';
  return {title:variant.title,description:variant.text,image,scheduledAt:planned?variant.scheduled_at:null,
    timezone:planned?variant.timezone:null};
}

export async function preparePin(env,owner,target,body,variant) {
  const {boardId,title,alt,link}=body;
  const description=variant?variant.text:body.description;
  if (typeof boardId!=='string' || !/^[1-9][0-9]{0,31}$/.test(boardId)) throw new OAuthHttpError(400,'PIN_BOARD_INVALID');
  if (!validPinField(title,100) || !validPinField(alt,500) || !validPinLink(link)) throw new OAuthHttpError(400,'PIN_FIELDS_INVALID');
  if (!validPinField(description,800)) throw new OAuthHttpError(400,'SOCIAL_TEXT_INVALID');
  const mediaId=variant?JSON.parse(variant.media_ids_json)[0]:body.mediaId;
  const {image,digest}=await readImage(env,owner,mediaId);
  const board=await target.board(boardId);
  if (!board || board.id!==boardId) throw new OAuthHttpError(409,'PIN_BOARD_INVALID');
  return {image,digest,boardId,boardName:board.name,title,description,alt,link};
}

export function reviewedPin(row) {
  return {boardId:row.board_id,boardName:row.board_name,title:row.pin_title,description:row.post_text,
    link:row.pin_link,alt:row.pin_alt,type:row.media_type,mediaId:row.media_id};
}

// Reload the private object for approval and again at dispatch. The immutable bytes passed to
// the transport must be those approved even if a storage key is reused after the preview.
export async function pinRequest(env,row) {
  const {bytes,digest,image}=await readImage(env,row.owner_id,row.media_id);
  if (digest!==row.media_digest || image.alt!==row.source_alt || image.type!==row.media_type ||
      image.size!==row.media_size) throw changed();
  const {mediaId,...pin}=reviewedPin(row);
  return {pin,bytes};
}
