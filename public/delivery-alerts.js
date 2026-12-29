import {
  alertSnapshot,
  activatePush,
  describeAlertError,
  removeDevice,
  savePush,
  testPush,
  workerPath
} from './delivery-alert-client.js';
import {alertAction, alertFrame, alertTime, alertView} from './delivery-alert-view.js';

export function mountDeliveryAlerts({button, dialog, read, onOpen, initial = false}) {
  let model,
    busy = false,
    sequence = 0,
    limit = 20,
    lastRead = 0,
    waiting = false,
    arrived = false;
  const one = selector => dialog.querySelector(selector);
  const badge = button.querySelector('[data-da-count]');
  const trigger = 'Versandwarnungen';
  const route = '#versandwarnungen';
  dialog.innerHTML = alertFrame();
  button.hidden = false;

  function note(message = '', problem = false) {
    one('.da-note').textContent = message;
    one('.da-note').classList.toggle('is-error', problem);
  }

  function showModel(focus) {
    const {plan, zone} = read();
    const expanded = !!one('.da-preferences[open]');
    one('.da-content').innerHTML = alertView(model, plan, zone, limit);
    one('[data-da-time]').textContent = alertTime(model.report, zone);
    const settings = one('.da-preferences');
    if (settings && (expanded || focus)) settings.open = true;
    if (focus) one(focus)?.focus({preventScroll: true});
  }

  function updateBadge() {
    const {report, active, registered} = model;
    const count = report.alerts.length;
    const danger = report.incomplete || (active && registered.failed);
    badge.textContent = count ? (count > 99 ? '99+' : String(count)) : danger ? '!' : '';
    badge.hidden = !count && !danger;
    button.classList.toggle('da-active', active);
    button.setAttribute(
      'aria-label',
      trigger + (count ? ', ' + count + ' offen' : danger ? ', Status prüfen' : '')
    );
  }

  async function refresh({interactive = false, focus} = {}) {
    const id = ++sequence;
    lastRead = Date.now();
    if (interactive) {
      note();
      dialog.setAttribute('aria-busy', 'true');
      one('[data-da-time]').textContent = 'Prüfe Versand …';
    }
    try {
      const latest = await alertSnapshot();
      if (id !== sequence) return false;
      lastRead = Date.now();
      model = latest;
      updateBadge();
      if (dialog.open) showModel(focus);
      return true;
    } catch (error) {
      if (id !== sequence) return false;
      badge.hidden = false;
      badge.textContent = '!';
      button.setAttribute('aria-label', trigger + ', Status nicht verfügbar');
      if (dialog.open) {
        model = null;
        one('[data-da-time]').textContent = 'Status nicht verfügbar';
        one('.da-content').innerHTML =
          '<button class="da-more" type="button" data-da="reload">Erneut versuchen</button>';
        note(describeAlertError(error), true);
      }
      return false;
    } finally {
      if (id === sequence) dialog.removeAttribute('aria-busy');
    }
  }

  function open() {
    if (dialog.open) return;
    if (document.querySelector('dialog[open]')) {
      waiting = true;
      return;
    }
    waiting = false;
    limit = 20;
    one('.da-scroll').scrollTop = 0;
    one('.da-content').replaceChildren();
    dialog.showModal();
    if (busy) {
      note('Änderung wird gespeichert …');
      return;
    }
    void refresh({interactive: true});
  }

  async function change(action, id) {
    if (!model || busy) return;
    const {report, device} = model;
    busy = true;
    sequence++;
    dialog.setAttribute('aria-busy', 'true');
    one('.da-content').inert = true;
    note(action === 'test' ? 'Sende Test …' : '');
    let message;
    try {
      if (action === 'test') {
        arrived = false;
        await testPush(device.subscription);
        message = 'Test vom Push-Dienst angenommen.';
      } else if (action === 'enable') {
        await activatePush(report.publicKey, one('[data-da-approvals]').checked);
        message = '';
      } else if (action === 'reminder') {
        await savePush(device.subscription, one('[data-da-approvals]').checked);
        message = 'Erinnerung gespeichert.';
      } else if (action === 'remove') {
        await removeDevice(id, device.subscription);
        message = 'Browser abgemeldet.';
      } else return;
    } catch (error) {
      message = describeAlertError(error);
      if (await refresh()) note(message, true);
      return;
    } finally {
      busy = false;
      one('.da-content').inert = false;
      dialog.removeAttribute('aria-busy');
    }
    const focus =
      action === 'reminder'
        ? '[data-da-approvals]'
        : action === 'remove'
          ? '[data-da="enable"]'
          : '[data-da="test"]';
    if (await refresh({focus})) note(action === 'test' && arrived ? 'Test in diesem Browser empfangen.' : message);
  }

  dialog.addEventListener('change', event => {
    if (event.target.matches('[data-da-approvals]') && model?.active) void change('reminder');
  });

  dialog.addEventListener('click', event => {
    const target = event.target.closest('button[data-da]');
    if (!target) return;
    const {da, device, index} = target.dataset;
    if (da === 'close') {
      dialog.close();
      return;
    }
    if (busy || dialog.hasAttribute('aria-busy')) return;
    if (da === 'reload') {
      void refresh({interactive: true});
      return;
    }
    if (da === 'journal' || da === 'open') {
      const task = da === 'journal' ? {kind: 'journal'} : alertAction(model?.report.alerts[Number(index)]);
      if (task) {
        dialog.close();
        onOpen(task);
      }
      return;
    }
    if (da === 'more') {
      const last = one('.da-content').querySelectorAll('.da-item').length;
      limit += 20;
      showModel();
      one('.da-content').querySelectorAll('.da-item')[last]?.focus();
      return;
    }
    if (da === 'remove' && !target.hasAttribute('data-confirmed')) {
      target.setAttribute('data-confirmed', '');
      target.textContent = 'Abmelden?';
      target.addEventListener(
        'blur',
        () => {
          target.removeAttribute('data-confirmed');
          target.textContent = 'Entfernen';
        },
        {once: true}
      );
      return;
    }
    void change(da, device);
  });

  function check() {
    if (!busy && !document.hidden && !dialog.open && Date.now() - lastRead > 60000) void refresh();
  }
  function followLink() {
    if (location.hash !== route) return;
    history.replaceState(history.state, '', location.pathname + location.search);
    open();
  }
  function onPush(event) {
    if (!event.source?.scriptURL || event.source.scriptURL !== new URL(workerPath, location.origin).href) return;
    switch (event.data?.type) {
      case 'takt-push-open':
        open();
        break;
      case 'takt-push-tested':
        arrived = true;
        if (dialog.open) note('Test in diesem Browser empfangen.');
        break;
      case 'takt-push-received':
        if (!busy) void refresh();
        break;
    }
  }
  button.addEventListener('click', open);
  document.addEventListener(
    'close',
    () => {
      if (waiting) queueMicrotask(open);
    },
    true
  );
  window.addEventListener('hashchange', followLink);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('pageshow', check);
  // Keep the bell current on long editing sessions, even without an opt-in.
  // Closing or hiding the tab leaves all monitoring to the server.
  window.setInterval(check, 300000);
  try {
    navigator.serviceWorker?.addEventListener('message', onPush);
  } catch {
    /* Browser policy. */
  }
  if (location.hash === route) followLink();
  else if (initial) open();
  else check();
  return {
    open,
    refresh: () => {
      if (!busy && !dialog.open) void refresh();
    }
  };
}
