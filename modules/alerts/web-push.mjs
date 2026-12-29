import {decode, encode, joinBytes, utf8} from './keys.mjs';
import {providerRequest} from '../oauth/provider-request.mjs';

// Push subscriptions arrive from a browser. Treat endpoints as untrusted,
// including when reloaded from storage. No arbitrary webhook, URL credentials,
// redirects, alternate ports, path traversal or custom request metadata.
export function validPushEndpoint(value) {
  if (typeof value !== 'string' || value.length > 3072 || /[\s\\#]/.test(value)) return false;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.href !== value || url.username || url.password || url.port) return false;
    const {hostname, pathname: path, search} = url;
    if (/^[a-z0-9-]{1,63}\.notify\.windows\.com$/.test(hostname)) {
      return path === '/w/' && /^\?token=[\w%+/=.-]{16,}$/.test(search);
    }
    if (search || url.href.includes('?')) return false;
    switch (hostname) {
      case 'fcm.googleapis.com':
        return /^\/(?:fcm\/send|wp)\/[\w:.-]{16,}$/.test(path);
      case 'updates.push.services.mozilla.com':
        return /^\/wpush\/v[12]\/[\w=-]{16,}$/.test(path);
      case 'web.push.apple.com':
        return /^\/[\w-]{16,}$/.test(path);
      default:
        return false;
    }
  } catch {
    return false;
  }
}

export async function receiver(subscription) {
  if (!validPushEndpoint(subscription?.endpoint)) throw Error('ALERT_ENDPOINT');
  const publicBytes = decode(subscription?.keys?.p256dh, 65);
  if (publicBytes[0] !== 4) throw Error('ALERT_SUBSCRIPTION');
  const publicKey = await crypto.subtle.importKey(
    'raw',
    publicBytes,
    {name: 'ECDH', namedCurve: 'P-256'},
    false,
    []
  );
  return {publicKey, publicBytes, auth: decode(subscription.keys.auth, 16)};
}

async function derive(secret, salt, info, length) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(
    await crypto.subtle.deriveBits({name: 'HKDF', hash: 'SHA-256', salt, info}, key, length * 8)
  );
}

// RFC 8291 section 3 with RFC 8188's single aes128gcm record. Use an ephemeral
// ECDH key per message, distinct from the stable VAPID signing key.
async function encrypt(subscription, payload) {
  const {publicKey, publicBytes, auth} = await receiver(subscription);
  const local = await crypto.subtle.generateKey({name: 'ECDH', namedCurve: 'P-256'}, false, ['deriveBits']);
  const sender = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const shared = await crypto.subtle.deriveBits({name: 'ECDH', public: publicKey}, local.privateKey, 256);
  const info = joinBytes(utf8.encode('WebPush: info\0'), publicBytes, sender);
  const ikm = await derive(shared, auth, info, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const [cek, iv] = await Promise.all([
    derive(ikm, salt, utf8.encode('Content-Encoding: aes128gcm\0'), 16),
    derive(ikm, salt, utf8.encode('Content-Encoding: nonce\0'), 12)
  ]);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const plaintext = joinBytes(utf8.encode(JSON.stringify(payload)), Uint8Array.of(2));
  if (plaintext.length > 3994) throw Error('ALERT_TOO_LARGE');
  const record = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, key, plaintext);
  return joinBytes(salt, Uint8Array.of(0, 0, 16, 0, sender.length), sender, new Uint8Array(record));
}

// RFC 8292. The public key is also used as applicationServerKey in subscribe().
async function authorization(keys, audience, now) {
  const serialize = value => encode(utf8.encode(JSON.stringify(value)));
  const claims = {aud: audience, exp: Math.floor(now / 1000) + 3600, sub: keys.origin + '/'};
  const input = serialize({typ: 'JWT', alg: 'ES256'}) + '.' + serialize(claims);
  const signature = await crypto.subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, keys.signer, utf8.encode(input));
  return 'vapid t=' + input + '.' + encode(signature) + ', k=' + keys.publicKey;
}

export async function sendPush(
  keys,
  subscription,
  payload,
  now,
  transport = request => globalThis.fetch(request)
) {
  const body = await encrypt(subscription, payload);
  const auth = await authorization(keys, new URL(subscription.endpoint).origin, now);
  const test = payload.type === 'test';
  const request = providerRequest(subscription.endpoint, {
    method: 'POST',
    redirect: 'error',
    credentials: 'omit',
    headers: {
      Authorization: auth,
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'aes128gcm',
      TTL: test ? '120' : '3600',
      Urgency: test || !payload.urgent ? 'normal' : 'high',
      Topic: test ? 'takt-test' : 'takt-delivery'
    },
    body,
    signal: AbortSignal.timeout(6000)
  });
  const result = await transport(request);
  void result.body?.cancel().catch(() => {});
  if (result.redirected || (result.url && result.url !== request.url)) return 'failed';
  if (result.status === 404 || result.status === 410) return 'expired';
  if (result.ok) return 'accepted';
  return 'failed';
}
