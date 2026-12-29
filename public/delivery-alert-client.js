const base = '/api/planner/delivery-alerts';
const scope = '/versandwarnungen/';
export const workerPath = '/delivery-push.js';
const toBase64 = bytes =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
const decode = value =>
  Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));

class AlertError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}
const messages = {
  DEVICE_LIMIT: 'Bitte entferne zuerst eine alte Registrierung oder nutze ein anderes Browserprofil.',
  DEVICE_UNKNOWN: 'Diese Registrierung fehlt. Bitte aktiviere die Hinweise erneut.',
  DEVICE_EXPIRED: 'Die Registrierung ist abgelaufen. Bitte erneut aktivieren.',
  PUSH_FAILED: 'Der Push-Dienst hat die Testnachricht nicht bestätigt.',
  TEST_COOLDOWN: 'Bitte warte eine Minute bis zum nächsten Test.',
  UNSUPPORTED_SERVICE: 'Dieser Push-Dienst wird noch nicht unterstützt.',
  PUSH_DISABLED: 'Web Push ist auf dieser Site nicht eingerichtet.',
  SIGN_IN_REQUIRED: 'Bitte melde dich erneut an.'
};

export function describeAlertError(error) {
  if (error instanceof AlertError) return error.message;
  if (error?.name === 'NotAllowedError')
    return 'Erlaube Benachrichtigungen in den Website-Einstellungen deines Browsers.';
  if (error?.name === 'AbortError')
    return 'Zeitüberschreitung. Bitte prüfe die Verbindung und lade den Status neu.';
  return 'Einrichtung fehlgeschlagen. Öffne Takt direkt im Browser und versuche es erneut.';
}

async function request(method = 'GET', body, suffix = '') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(base + suffix, {
      method,
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
      signal: controller.signal,
      headers: body ? {'Content-Type': 'application/json', 'X-Planner-Request': '1'} : {},
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await response.json();
    if (!response.ok) {
      const code = data?.error?.code;
      throw new AlertError(
        Object.hasOwn(messages, code) ? messages[code] : 'Status nicht bestätigt. Bitte erneut prüfen.',
        code
      );
    }
    return data;
  } catch (error) {
    if (error instanceof AlertError || error.name === 'AbortError') throw error;
    throw new AlertError('Keine Verbindung zu Takt. Bitte erneut prüfen.');
  } finally {
    clearTimeout(timer);
  }
}

function supported() {
  return (
    window.isSecureContext &&
    !!window.Notification &&
    !!window.PushManager &&
    typeof navigator.serviceWorker?.register === 'function' &&
    !!window.crypto?.subtle &&
    window.top === window
  );
}

function waitForActive(registration) {
  if (registration.active?.state === 'activated') return Promise.resolve();
  const worker = registration.installing || registration.waiting || registration.active;
  if (!worker) throw new AlertError('Der Push-Dienst des Browsers ist nicht bereit.');
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(false), 12000);
    function done(ok) {
      clearTimeout(timer);
      worker.removeEventListener('statechange', changed);
      if (ok) resolve();
      else reject(new AlertError('Der Browser konnte den Hintergrunddienst nicht starten.'));
    }
    function changed() {
      if (worker.state === 'activated' || worker.state === 'redundant') done(worker.state === 'activated');
    }
    worker.addEventListener('statechange', changed);
    changed();
  });
}

async function identity(subscription) {
  if (!subscription) return null;
  const bytes = new TextEncoder().encode(subscription.endpoint);
  return toBase64(await crypto.subtle.digest('SHA-256', bytes));
}

async function currentBrowser() {
  if (!supported()) return {supported: false};
  const registration = await navigator.serviceWorker.getRegistration(scope);
  const own =
    registration?.scope === new URL(scope, location.origin).href &&
    registration.active?.scriptURL === new URL(workerPath, location.origin).href;
  const subscription = own ? await registration.pushManager.getSubscription() : null;
  return {supported: true, subscription, id: await identity(subscription), permission: Notification.permission};
}

export async function alertSnapshot() {
  const [report, device] = await Promise.all([request(), currentBrowser().catch(() => ({supported: false}))]);
  if (
    !Array.isArray(report?.devices) ||
    !Array.isArray(report.alerts) ||
    !Number.isSafeInteger(report.checkedAt) ||
    typeof report.incomplete !== 'boolean' ||
    (report.publicKey !== null && !/^[\w-]{87}$/.test(report.publicKey))
  ) {
    throw new AlertError('Versandstatus unvollständig. Bitte erneut prüfen.');
  }
  const registered = report.devices.find(item => item.id === device.id);
  const currentKey = device.subscription?.options?.applicationServerKey;
  const matches = !currentKey || toBase64(currentKey) === report.publicKey;
  const active = !!(report.publicKey && registered && matches && device.permission === 'granted');
  return {report, device, registered, active};
}

export async function activatePush(publicKey, approvals) {
  if (!publicKey || !supported()) throw new AlertError('Web Push ist hier nicht verfügbar.');
  // Request permission only within the user's explicit activation gesture.
  const permission =
    Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (permission !== 'granted')
    throw new AlertError(
      permission === 'denied'
        ? 'Mitteilungen sind blockiert. Erlaube sie in den Website-Einstellungen.'
        : 'Die Freigabe wurde abgebrochen.'
    );
  const registration = await navigator.serviceWorker.register(workerPath, {scope, updateViaCache: 'none'});
  await waitForActive(registration);
  let current = await registration.pushManager.getSubscription();
  const previousKey = current?.options?.applicationServerKey;
  if (previousKey && toBase64(previousKey) !== publicKey) {
    await removeDevice(await identity(current), current);
    current = null;
  }
  const subscription =
    current ??
    (await registration.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: decode(publicKey)}));
  await savePush(subscription, approvals);
  // Retire only the older, foreground-only preference after server confirmation.
  try {
    localStorage.removeItem('takt.delivery.alerts.v1');
  } catch {
    /* Optional preference. */
  }
}

export async function savePush(subscription, approvals) {
  const {endpoint, keys} = subscription.toJSON();
  const result = await request('PUT', {subscription: {endpoint, keys}, approvals});
  if (result?.id !== (await identity(subscription)) || result?.approvals !== approvals) {
    throw new AlertError('Aktivierung nicht bestätigt. Bitte Status erneut prüfen.');
  }
}

export async function removeDevice(id, subscription) {
  const result = await request('DELETE', {id});
  if (result?.removed !== true) throw new AlertError('Abmeldung nicht bestätigt. Bitte erneut prüfen.');
  if (subscription && id === (await identity(subscription))) {
    try {
      await subscription.unsubscribe();
    } catch {
      /* Server subscription has been removed. */
    }
  }
}

export async function testPush(subscription) {
  try {
    const result = await request('POST', {endpoint: subscription.endpoint}, '/test');
    if (result?.accepted !== true) throw new AlertError('Test nicht bestätigt. Bitte erneut prüfen.');
  } catch (error) {
    if (error instanceof AlertError && error.code === 'DEVICE_EXPIRED') {
      // The service rejected this endpoint permanently. Request a fresh one
      // on reactivation instead of resaving the browser's stale subscription.
      try {
        await subscription.unsubscribe();
      } catch {
        /* The server already removed it. */
      }
    }
    throw error;
  }
}
