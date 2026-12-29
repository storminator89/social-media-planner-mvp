import {GOOGLE_AUTHORIZATION_ENDPOINT, GOOGLE_ISSUER, GOOGLE_TOKEN_ENDPOINT} from '../oauth/google-endpoints.mjs';
import {googleTokenVerifier} from '../oauth/google-token.mjs';
import {createWebVerification} from '../oauth/web-verification.mjs';
import {hashOAuthState} from '../oauth/http-primitives.mjs';
import {generateSecret, digest, opaquePattern, loginAge} from './policy.mjs';

class InvalidLogin extends Error {
  constructor() {
    super('Google verification failed');
  }
}
const reject = () => {
  throw new InvalidLogin();
};
const {requestJSON, createDeadline} = createWebVerification(InvalidLogin, reject, {token: 32768});
const verify = googleTokenVerifier(InvalidLogin);

// Keep the PKCE verifier exclusively in a short-lived HttpOnly host cookie.
// A database reader cannot exchange an intercepted code.
export async function beginGoogle(db, config, {now, invite, destination}) {
  const state = generateSecret(),
    verifier = generateSecret(),
    nonce = generateSecret();
  const challenge = await digest(verifier);
  const target = new URL(GOOGLE_AUTHORIZATION_ENDPOINT);
  target.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirect,
    response_type: 'code',
    scope: 'openid email',
    access_type: 'online',
    prompt: 'select_account',
    state,
    nonce,
    code_challenge_method: 'S256',
    code_challenge: challenge
  }).toString();
  const result = await db
    .prepare(
      `INSERT INTO domain_authorizations
    (state_hash,verifier_hash,client_id,nonce_hash,invite_hash,destination,expires_ms)
    VALUES (?,?,?,?,?,?,?)`
    )
    .bind(
      await digest(state),
      challenge,
      config.clientId,
      await hashOAuthState(nonce),
      invite ? await digest(invite) : null,
      destination,
      now + loginAge
    )
    .run();
  if (result.meta?.changes !== 1) reject();
  return {location: target.href, verifier};
}

export async function finishGoogle(db, config, {url, verifier, clientSecret, clock, transport}) {
  const params = url.searchParams;
  if (
    url.search.length > 8192 ||
    !verifier ||
    !opaquePattern.test(verifier) ||
    params.getAll('state').length !== 1 ||
    !opaquePattern.test(params.get('state'))
  )
    reject();
  // One transaction consumes a matching challenge before any token exchange.
  const ticket = await db
    .prepare(
      `DELETE FROM domain_authorizations
    WHERE state_hash=? AND verifier_hash=? AND client_id=? AND expires_ms>?
    RETURNING nonce_hash,invite_hash,destination,expires_ms`
    )
    .bind(await digest(params.get('state')), await digest(verifier), config.clientId, clock())
    .first();
  if (
    !ticket ||
    params.getAll('iss').length > 1 ||
    (params.has('iss') && params.get('iss') !== GOOGLE_ISSUER) ||
    params.has('id_token') ||
    params.has('access_token')
  )
    reject();
  if (params.has('error') && !params.has('code')) return {cancelled: true};
  if (
    params.has('error') ||
    params.getAll('code').length !== 1 ||
    !/^[\x21-\x7e]{1,2048}$/.test(params.get('code'))
  )
    reject();
  const form = new URLSearchParams({
    client_id: config.clientId,
    client_secret: clientSecret,
    redirect_uri: config.redirect,
    grant_type: 'authorization_code',
    code: params.get('code'),
    code_verifier: verifier
  });
  const deadline = createDeadline(12000);
  try {
    const {status, body} = await requestJSON(
      transport,
      GOOGLE_TOKEN_ENDPOINT,
      {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json'},
        body: form.toString()
      },
      'token',
      deadline
    );
    if (
      status !== 200 ||
      !body ||
      Object.hasOwn(body, 'error') ||
      typeof body.id_token !== 'string' ||
      body.id_token.length > 16384 ||
      typeof body.access_token !== 'string' ||
      !/^[\x21-\x7e]{1,8192}$/.test(body.access_token) ||
      typeof body.token_type !== 'string' ||
      body.token_type.toLowerCase() !== 'bearer' ||
      !Number.isSafeInteger(body.expires_in) ||
      body.expires_in <= 0
    )
      reject();
    const claims = await verify({
      token: {idToken: body.id_token, accessToken: body.access_token},
      clientId: config.clientId,
      nonceFingerprint: ticket.nonce_hash,
      transport,
      clock,
      deadline
    });
    if (
      claims.email_verified !== true ||
      typeof claims.email !== 'string' ||
      claims.email.length > 254 ||
      !/^[^\s@\p{C}]+@[^\s@\p{C}]+$/u.test(claims.email) ||
      ticket.expires_ms <= clock()
    )
      reject();
    // Email is a display field only. Account ownership follows the Google
    // issuer and subject within this particular installation.
    return {
      subjectHash: await digest(JSON.stringify([config.origin, GOOGLE_ISSUER, claims.sub])),
      email: claims.email,
      inviteHash: ticket.invite_hash,
      destination: ticket.destination
    };
  } finally {
    deadline.close();
  }
}
