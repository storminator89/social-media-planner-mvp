import {generateKeyPairSync, randomBytes} from 'node:crypto';

export function deliveryKey() {
  const {privateKey} = generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  const {x, y, d} = privateKey.export({format: 'jwk'});
  return JSON.stringify({x, y, d, vault: randomBytes(32).toString('base64url')});
}

// These encrypt private records and sign alerts; no external API credential
// is generated or shipped with a build. Each installation gets its own keys.
export function storageKeys() {
  return {
    TAKT_AI_VAULT_KEY: randomBytes(32).toString('base64'),
    TAKT_DELIVERY_PUSH_KEY: deliveryKey()
  };
}
