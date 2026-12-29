// Pipe directly into your hosting secret manager as TAKT_DELIVERY_PUSH_KEY.
// Generate once per site. The same application key is needed after redeploys.
import {deliveryKey} from './domain/keys.mjs';

if (process.stdout.isTTY) {
  console.error('Bitte die Ausgabe direkt in den Secret-Speicher umleiten.');
  process.exitCode = 1;
} else {
  process.stdout.write(deliveryKey());
}
