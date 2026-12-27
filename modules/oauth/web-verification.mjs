import {createDeadline as providerDeadline} from './deadline.mjs';
import {providerRequest, sendOnce} from './provider-request.mjs';
import {readProviderJSON, parseProviderJSON} from './provider-json.mjs';

const encoder = new TextEncoder();
const own = (object, key) => Object.hasOwn(object, key);

// Share only the mechanics of the confidential web exchanges. Each provider
// retains its private exception type, endpoint budgets and claim validation.
export function createWebVerification(Rejected, configurationError, limits) {
  const reject = code => {
    throw new Rejected(code);
  };
  const createDeadline = milliseconds => providerDeadline(milliseconds, Rejected);
  function snapshot(source, required, optional = []) {
    if (!source || Object.getPrototypeOf(source) !== Object.prototype) configurationError();
    const descriptors = Object.getOwnPropertyDescriptors(source),
      result = {};
    for (const key of Reflect.ownKeys(descriptors)) {
      if (typeof key !== 'string' || ![...required, ...optional].includes(key)) configurationError();
      const d = descriptors[key];
      if (!d.enumerable || !own(d, 'value')) configurationError();
      result[key] = d.value;
    }
    for (const key of required) if (!own(result, key)) configurationError();
    return Object.freeze(result);
  }

  function now(clock) {
    let time;
    try {
      time = clock();
    } catch {
      reject('CLOCK_INVALID');
    }
    if (!Number.isSafeInteger(time) || time < 0 || time > Number.MAX_SAFE_INTEGER - 31536000000)
      reject('CLOCK_INVALID');
    return time;
  }

  async function requestJSON(transport, url, init, kind, deadline) {
    deadline.check();
    const request = providerRequest(url, {
      ...init,
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: deadline.signal
    });

    const limit = limits[kind];
    if (!Number.isSafeInteger(limit) || limit <= 0) configurationError();
    const response = await sendOnce(transport, request, deadline, Rejected);
    const body = await readProviderJSON(response, url, deadline, {limit, Failure: Rejected});
    return {status: response.status, body};
  }

  function base64url(bytes) {
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  }
  function decodeBase64url(text, maximum) {
    if (
      typeof text !== 'string' ||
      text.length === 0 ||
      text.length > (maximum * 4) / 3 + 4 ||
      !/^[A-Za-z0-9_-]+$/.test(text)
    )
      reject('ID_TOKEN_INVALID');
    let binary;
    try {
      binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
    } catch {
      reject('ID_TOKEN_INVALID');
    }
    const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
    if (bytes.length > maximum || base64url(bytes) !== text) reject('ID_TOKEN_INVALID');
    return bytes;
  }
  function decodeJWTObject(text, maximum) {
    let decoded;
    try {
      decoded = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(decodeBase64url(text, maximum));
    } catch {
      reject('ID_TOKEN_INVALID');
    }
    try {
      return parseProviderJSON(decoded);
    } catch {
      reject('ID_TOKEN_INVALID');
    }
  }
  function equalASCII(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    let difference = 0;
    for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return difference === 0;
  }
  async function sha256(text, deadline) {
    return new Uint8Array(await deadline.run(crypto.subtle.digest('SHA-256', encoder.encode(text))));
  }

  return {
    createDeadline,
    now,
    snapshot,
    base64url,
    decodeBase64url,
    decodeJWTObject,
    equalASCII,
    requestJSON,
    sha256
  };
}
