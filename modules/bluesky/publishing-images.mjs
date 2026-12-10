import {PlannerRepository} from '../data/repository.mjs';
import {validMediaSignature} from '../data/api.mjs';
import {BLUESKY_MAX_IMAGES,BLUESKY_MAX_IMAGE_BYTES,blueskyImageType} from '../data/planner-targets.mjs';

const idPattern = /^[A-Za-z0-9_-]{1,100}$/;
const alphabet = 'abcdefghijklmnopqrstuvwxyz234567';
const digest = async bytes => new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));

export function validBlueskyImageIds(ids) {
  return Array.isArray(ids) && ids.length <= BLUESKY_MAX_IMAGES && new Set(ids).size === ids.length &&
    ids.every(id => typeof id === 'string' && idPattern.test(id));
}

// AT Protocol blobs use CIDv1, the raw codec and a SHA-256 multihash.
async function imageCid(bytes) {
  const hash = await digest(bytes);
  let encoded = 'b', buffer = 0, bits = 0;
  for (const byte of [0x01,0x55,0x12,0x20,...hash]) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      encoded += alphabet[(buffer >>> bits) & 31];
    }
  }
  return bits ? encoded + alphabet[(buffer << (5 - bits)) & 31] : encoded;
}

async function readImage(repository,bucket,owner,id) {
  const entry = await repository.getMedia(owner,id);
  if (!entry || !blueskyImageType(entry.mime_type) || !Number.isSafeInteger(entry.byte_size) ||
      entry.byte_size < 1 || entry.byte_size > BLUESKY_MAX_IMAGE_BYTES || typeof entry.alt_text !== 'string' ||
      !entry.alt_text.trim() || !entry.alt_text.isWellFormed() || entry.alt_text.length > 2000) return null;
  const object = await bucket.get(entry.object_key);
  if (!object || object.size !== entry.byte_size) return null;
  const bytes = new Uint8Array(await new Response(object.body).arrayBuffer());
  if (bytes.length !== entry.byte_size || !validMediaSignature(bytes,entry.mime_type)) return null;
  return {image:{id,name:entry.filename,alt:entry.alt_text,type:entry.mime_type,size:entry.byte_size,cid:await imageCid(bytes)},bytes};
}

export async function readBlueskyImages(env,owner,ids) {
  if (!validBlueskyImageIds(ids)) return null;
  if (!ids.length) return [];
  if (!env.BUCKET?.get) return null;
  const repository = new PlannerRepository(env.DB);
  const photos = await Promise.all(ids.map(id => readImage(repository,env.BUCKET,owner,id)));
  return photos.every(Boolean) ? photos : null;
}

export async function blueskyImagesDigest(images) {
  if (!images.length) return '';
  const content = JSON.stringify(images.map(({cid,alt,type}) => [cid,alt,type]));
  return Array.from(await digest(new TextEncoder().encode(content)),byte => byte.toString(16).padStart(2,'0')).join('');
}

export function blueskyBlob({cid,type,size}) {
  return {$type:'blob',ref:{$link:cid},mimeType:type,size};
}

export function matchesBlueskyBlob(blob,{cid,type,size}) {
  return blob?.$type === 'blob' && blob.ref?.$link === cid && blob.mimeType === type && blob.size === size;
}
