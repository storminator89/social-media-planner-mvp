import {PlannerError} from '../data/domain.mjs';
import {deliverToDevice} from './dispatch.mjs';
import {findDevice, listDevices, subscribe, unsubscribe} from './devices.mjs';
import {alertKeys, endpointId} from './keys.mjs';
import {inspectDeliveries} from './report.mjs';
import {receiver, validPushEndpoint} from './web-push.mjs';

function exact(obj, keys) {
  return !!obj && typeof obj === 'object' && !Array.isArray(obj) && Object.keys(obj).sort().join(',') === keys;
}
function invalid() {
  throw new PlannerError(400, 'INVALID_ALERT_REQUEST', 'Bitte die Benachrichtigung erneut einrichten.');
}

export async function alertRequest(request, env, {owner, origin, path, clock, pushTransport, read}) {
  const test = path === '/delivery-alerts/test';
  if (test ? request.method !== 'POST' : !['GET', 'PUT', 'DELETE'].includes(request.method)) {
    throw new PlannerError(405, 'METHOD_NOT_ALLOWED', 'Diese Aktion ist nicht verfügbar.');
  }
  if (new URL(request.url).search) invalid();
  if (env.TAKT_SITE_ORIGIN !== origin || !env.TAKT_SITE_ID || !origin.startsWith('https://')) {
    throw new PlannerError(503, 'ALERTS_DISABLED', 'Versandwarnungen sind für diese Adresse nicht eingerichtet.');
  }
  const db = env.DB;
  const context = {owner, origin, siteId: env.TAKT_SITE_ID, now: clock()};
  if (request.method === 'DELETE') {
    const input = await read();
    if (!exact(input, 'id') || typeof input.id !== 'string' || !/^[\w-]{43}$/.test(input.id)) invalid();
    await unsubscribe(db, context, input.id);
    return {removed: true};
  }
  const keys = await alertKeys(env, origin, owner);
  if (request.method === 'GET') {
    const [report, devices] = await Promise.all([inspectDeliveries(env, context), listDevices(db, context)]);
    return {...report, devices, publicKey: keys?.publicKey ?? null};
  }
  if (!keys) throw new PlannerError(503, 'PUSH_DISABLED', 'Web Push ist auf dieser Site nicht eingerichtet.');
  const input = await read();
  if (test) {
    if (!exact(input, 'endpoint') || !validPushEndpoint(input.endpoint)) invalid();
    const id = await endpointId(input.endpoint);
    const device = await findDevice(db, context, id);
    if (!device) throw new PlannerError(404, 'DEVICE_UNKNOWN', 'Bitte Benachrichtigungen hier erneut aktivieren.');
    const result = await deliverToDevice(db, context, keys, device, pushTransport, {v: 1, type: 'test'});
    if (result === 'busy') throw new PlannerError(429, 'TEST_COOLDOWN', 'Ein Test pro Minute ist möglich.');
    if (result === 'expired')
      throw new PlannerError(410, 'DEVICE_EXPIRED', 'Die Registrierung ist abgelaufen. Bitte erneut aktivieren.');
    if (result !== 'accepted')
      throw new PlannerError(
        503,
        'PUSH_FAILED',
        'Der Push-Dienst hat den Test nicht bestätigt. Bitte später erneut versuchen.'
      );
    return {accepted: true};
  }
  if (
    !exact(input, 'approvals,subscription') ||
    typeof input.approvals !== 'boolean' ||
    !exact(input.subscription, 'endpoint,keys') ||
    !exact(input.subscription.keys, 'auth,p256dh')
  )
    invalid();
  const subscription = input.subscription;
  if (!validPushEndpoint(subscription.endpoint)) {
    throw new PlannerError(400, 'UNSUPPORTED_SERVICE', 'Diesen Push-Dienst unterstützt Takt noch nicht.');
  }
  try {
    await receiver(subscription);
  } catch {
    invalid();
  }
  const id = await subscribe(db, context, keys, subscription, input.approvals);
  if (!id)
    throw new PlannerError(
      409,
      'DEVICE_LIMIT',
      'Bitte eine alte Registrierung entfernen oder ein anderes Browserprofil verwenden.'
    );
  return {id, approvals: input.approvals};
}
