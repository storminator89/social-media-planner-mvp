import assert from 'node:assert/strict';
import {createDecipheriv, createPublicKey, diffieHellman, hkdfSync, verify} from 'node:crypto';
import {origin} from './support.mjs';

const bytes = value => Buffer.from(value, 'base64url');
function point(raw) {
  const x = raw.subarray(1, 33).toString('base64url'),
    y = raw.subarray(33).toString('base64url');
  return createPublicKey({key: {kty: 'EC', crv: 'P-256', x, y}, format: 'jwk'});
}

// Independent browser-side interoperability check using our own freshly
// generated subscription. Verify both Web Push standards on the wire.
export async function receive(req, client, publicKey, stamp) {
  assert.equal(req.method, 'POST');
  assert.equal(req.url, client.subscription.endpoint);
  assert.equal(req.redirect, 'error');
  assert.equal(req.credentials, 'omit');
  assert.equal(req.headers.get('Content-Encoding'), 'aes128gcm');
  assert.equal(req.headers.get('Content-Type'), 'application/octet-stream');
  assert.ok(!req.headers.has('cookie'));
  const [, token, key] = /^vapid t=([\w.-]+), k=([\w-]+)$/.exec(req.headers.get('authorization'));
  assert.equal(key, publicKey);
  const [header, data, sig] = token.split('.');
  assert.deepEqual(JSON.parse(bytes(header)), {typ: 'JWT', alg: 'ES256'});
  assert.deepEqual(JSON.parse(bytes(data)), {
    aud: new URL(req.url).origin,
    sub: origin + '/',
    exp: Math.floor(stamp / 1000) + 3600
  });
  assert.ok(
    verify(
      'sha256',
      Buffer.from(header + '.' + data),
      {key: point(bytes(key)), dsaEncoding: 'ieee-p1363'},
      bytes(sig)
    )
  );

  const body = Buffer.from(await req.arrayBuffer());
  assert.equal(body.readUInt32BE(16), 4096);
  assert.equal(body[20], 65);
  const salt = body.subarray(0, 16),
    sender = body.subarray(21, 86);
  assert.notDeepEqual(sender, bytes(publicKey));
  const shared = diffieHellman({publicKey: point(sender), privateKey: client.privateKey});
  const {p256dh, auth} = client.subscription.keys;
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), bytes(p256dh), sender]);
  const ikm = hkdfSync('sha256', shared, bytes(auth), info, 32);
  const contentKey = hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16);
  const iv = hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12);
  const read = createDecipheriv('aes-128-gcm', contentKey, iv);
  read.setAuthTag(body.subarray(-16));
  const plain = Buffer.concat([read.update(body.subarray(86, -16)), read.final()]);
  assert.equal(plain.at(-1), 2);
  return JSON.parse(plain.subarray(0, -1).toString());
}
