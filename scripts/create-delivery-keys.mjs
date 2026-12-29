// Pipe directly into your hosting secret manager as TAKT_DELIVERY_PUSH_KEY.
// Generate once per site. The same application key is needed after redeploys.
import {generateKeyPairSync, randomBytes} from 'node:crypto';

if (process.stdout.isTTY) {
  console.error('Bitte die Ausgabe direkt in den Secret-Speicher umleiten.');
  process.exitCode = 1;
} else {
  const {privateKey} = generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  const {x, y, d} = privateKey.export({format: 'jwk'});
  process.stdout.write(JSON.stringify({x, y, d, vault: randomBytes(32).toString('base64url')}));
}
