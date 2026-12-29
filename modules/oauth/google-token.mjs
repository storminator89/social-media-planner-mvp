import {createWebVerification} from './web-verification.mjs';
import {GOOGLE_ISSUER, GOOGLE_JWKS_ENDPOINT} from './google-endpoints.mjs';

const encoder = new TextEncoder();
const own = (object, key) => Object.hasOwn(object, key);

// Google has one signing authority. Application login and YouTube consent each
// supply their own client, nonce and token, and consume only the claims they need.
// Never use untrusted JWT fields to select a key server, issuer or algorithm.
export function googleTokenVerifier(Rejected) {
  function reject(code) {
    throw new Rejected(code);
  }
  const {now, base64url, decodeBase64url, decodeJWTObject, equalASCII, requestJSON, sha256} =
    createWebVerification(Rejected, () => reject('INVALID_WEB_CONFIGURATION'), {jwks: 65536});

  return async function verifyGoogleToken({token, clientId, nonceFingerprint, transport, clock, deadline}) {
    const segments = token.idToken.split('.');
    if (segments.length !== 3) reject('ID_TOKEN_INVALID');
    const header = decodeJWTObject(segments[0], 2048),
      claims = decodeJWTObject(segments[1], 12000);
    if (
      header.alg !== 'RS256' ||
      typeof header.kid !== 'string' ||
      !/^[\x21-\x7e]{1,128}$/.test(header.kid) ||
      Object.keys(header).some(key => !['alg', 'kid', 'typ'].includes(key)) ||
      (own(header, 'typ') && header.typ !== 'JWT')
    )
      reject('ID_TOKEN_HEADER_INVALID');
    const signature = decodeBase64url(segments[2], 512);
    const {status, body} = await requestJSON(
      transport,
      GOOGLE_JWKS_ENDPOINT,
      {method: 'GET', headers: {Accept: 'application/json'}},
      'jwks',
      deadline
    );
    if (status !== 200 || !Array.isArray(body.keys) || body.keys.length < 1 || body.keys.length > 16)
      reject('JWKS_INVALID');
    const ids = new Set();
    let selected;
    for (const key of body.keys) {
      if (
        !key ||
        typeof key !== 'object' ||
        Array.isArray(key) ||
        typeof key.kid !== 'string' ||
        !/^[\x21-\x7e]{1,128}$/.test(key.kid) ||
        ids.has(key.kid)
      )
        reject('JWKS_INVALID');
      ids.add(key.kid);
      if (key.kid === header.kid) selected = key;
    }
    if (
      !selected ||
      selected.kty !== 'RSA' ||
      (own(selected, 'alg') && selected.alg !== 'RS256') ||
      (own(selected, 'use') && selected.use !== 'sig') ||
      (own(selected, 'key_ops') &&
        (!Array.isArray(selected.key_ops) || selected.key_ops.length !== 1 || selected.key_ops[0] !== 'verify')) ||
      ['d', 'p', 'q', 'dp', 'dq', 'qi', 'oth'].some(key => own(selected, key))
    )
      reject('JWKS_INVALID');
    const modulus = decodeBase64url(selected.n, 512),
      exponent = decodeBase64url(selected.e, 4);
    if (modulus.length < 256 || modulus[0] < 128 || signature.length !== modulus.length || exponent[0] === 0)
      reject('JWKS_INVALID');
    let exponentValue = 0;
    for (const byte of exponent) exponentValue = exponentValue * 256 + byte;
    if (exponentValue < 3 || exponentValue % 2 !== 1) reject('JWKS_INVALID');
    let key, verified;
    try {
      key = await deadline.run(
        crypto.subtle.importKey(
          'jwk',
          {kty: 'RSA', n: selected.n, e: selected.e, alg: 'RS256', key_ops: ['verify'], ext: false},
          {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'},
          false,
          ['verify']
        )
      );
      verified = await deadline.run(
        crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, encoder.encode(segments[0] + '.' + segments[1]))
      );
    } catch (error) {
      if (error instanceof Rejected) throw error;
      reject('ID_TOKEN_SIGNATURE_INVALID');
    }
    if (!verified) reject('ID_TOKEN_SIGNATURE_INVALID');
    if (![GOOGLE_ISSUER, 'accounts.google.com'].includes(claims.iss)) reject('ID_TOKEN_ISSUER_INVALID');
    const audiences = typeof claims.aud === 'string' ? [claims.aud] : claims.aud;
    if (
      !Array.isArray(audiences) ||
      audiences.length !== 1 ||
      audiences[0] !== clientId ||
      (own(claims, 'azp') && claims.azp !== clientId)
    )
      reject('ID_TOKEN_AUDIENCE_INVALID');
    const seconds = Math.floor(now(clock) / 1000);
    if (
      !Number.isSafeInteger(claims.exp) ||
      !Number.isSafeInteger(claims.iat) ||
      claims.iat < 0 ||
      claims.exp <= seconds ||
      claims.exp <= claims.iat ||
      claims.iat > seconds + 30 ||
      claims.iat < seconds - 600 ||
      (own(claims, 'nbf') && (!Number.isSafeInteger(claims.nbf) || claims.nbf < 0 || claims.nbf > seconds + 30))
    )
      reject('ID_TOKEN_TIME_INVALID');
    if (typeof claims.sub !== 'string' || !/^[\x21-\x7e]{1,255}$/.test(claims.sub))
      reject('ID_TOKEN_SUBJECT_INVALID');
    if (typeof claims.nonce !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(claims.nonce))
      reject('ID_TOKEN_NONCE_INVALID');
    const nonceHash = Array.from(await sha256(claims.nonce, deadline), byte =>
      byte.toString(16).padStart(2, '0')
    ).join('');
    if (!equalASCII(nonceHash, nonceFingerprint)) reject('ID_TOKEN_NONCE_INVALID');
    if (own(claims, 'at_hash')) {
      const hash = base64url((await sha256(token.accessToken, deadline)).slice(0, 16));
      if (!equalASCII(claims.at_hash, hash)) reject('ID_TOKEN_ACCESS_HASH_INVALID');
    }
    return Object.freeze(claims);
  };
}
