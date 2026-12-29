import {cloudMinutes} from '../automation/cloud-config.mjs';

export const utf8 = new TextEncoder();
export function joinBytes(...parts) {
  const out = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function encode(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

export function decode(value, length) {
  if (typeof value !== 'string' || value.length > 16384 || !/^[\w-]+$/.test(value)) throw Error('ALERT_KEY');
  const bytes = Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
  if ((length && length !== bytes.length) || encode(bytes) !== value) throw Error('ALERT_KEY');
  return bytes;
}

// One deployment secret. Distinct keys for the Web Push sender and encrypted
// subscription storage. Nothing is signed with an OAuth or AI credential.
export async function alertKeys(env, origin, owner) {
  const source = env.TAKT_DELIVERY_PUSH_KEY;
  if (
    typeof source !== 'string' ||
    !source ||
    source.length > 1024 ||
    !env.TAKT_SITE_ID ||
    env.TAKT_SITE_ORIGIN !== origin ||
    !origin?.startsWith('https://') ||
    (cloudMinutes(env) && owner !== env.TAKT_LINKEDIN_SETUP_OWNER)
  )
    return null;
  try {
    if (new URL(origin).origin !== origin) return null;
    const {x, y, d, vault} = JSON.parse(source);
    const publicKey = encode(joinBytes(Uint8Array.of(4), decode(x, 32), decode(y, 32)));
    decode(d, 32);
    const [signer, storage] = await Promise.all([
      crypto.subtle.importKey(
        'jwk',
        {kty: 'EC', crv: 'P-256', x, y, d},
        {name: 'ECDSA', namedCurve: 'P-256'},
        false,
        ['sign']
      ),
      crypto.subtle.importKey('raw', decode(vault, 32), 'AES-GCM', false, ['encrypt', 'decrypt'])
    ]);
    return {signer, storage, publicKey, origin, siteId: env.TAKT_SITE_ID};
  } catch {
    return null;
  }
}

export async function endpointId(endpoint) {
  return encode(await crypto.subtle.digest('SHA-256', utf8.encode(endpoint)));
}

function binding(keys, owner, id, iv) {
  const additionalData = utf8.encode(JSON.stringify(['takt-alerts-v1', keys.origin, keys.siteId, owner, id]));
  return {name: 'AES-GCM', additionalData, iv};
}
export async function sealSubscription(keys, owner, id, subscription) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = utf8.encode(JSON.stringify(subscription));
  try {
    const sealed = await crypto.subtle.encrypt(binding(keys, owner, id, iv), keys.storage, bytes);
    return encode(iv) + '.' + encode(sealed);
  } finally {
    bytes.fill(0);
  }
}
export async function openSubscription(keys, device) {
  const [iv, body, ...extra] = device.sealed.split('.');
  if (extra.length) throw Error('ALERT_ENVELOPE');
  const bytes = new Uint8Array(
    await crypto.subtle.decrypt(
      binding(keys, device.owner_id, device.id, decode(iv, 12)),
      keys.storage,
      decode(body)
    )
  );
  try {
    return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
  } finally {
    bytes.fill(0);
  }
}
