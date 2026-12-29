import {escapeText as esc} from './html.js';
import {actionIcon as icon, channelIconName} from './takt-icons.js';
import {displayTitle} from './model.js';
import {publicationRecordHref} from './publication-records.js';

const names = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  linkedin: 'LinkedIn',
  threads: 'Threads',
  pinterest: 'Pinterest'
};
const copy = {
  approval: ['Freigabe fehlt', 'Zur Freigabe'],
  disabled: ['Automatischer Versand aus', 'Zur Queue'],
  offline: ['Zeitdienst nicht erreichbar', 'Termin prüfen'],
  late: ['Versand überfällig', 'Status prüfen'],
  delayed: ['Versand verzögert', 'Status prüfen'],
  connection: ['Verbindung nicht mehr gültig', 'Konto prüfen'],
  expiring: ['Zugang läuft vor dem Versand ab', 'Erneuern'],
  changed: ['Freigabe passt nicht mehr zum Beitrag', 'Beitrag prüfen'],
  expired: ['Versandfrist verpasst', 'Zum Verlauf'],
  rejected: ['Versand abgelehnt', 'Zum Beleg'],
  blocked: ['Versand blockiert', 'Zum Beleg'],
  unconfirmed: ['Veröffentlichung unklar', 'Status prüfen']
};
const receipts = new Set(['late', 'delayed', 'expired', 'rejected', 'blocked', 'unconfirmed']);
const idPattern = /^[\w-]{43}$/;
const time = n => Number.isSafeInteger(n) && n >= 0 && n < 8640000000000000;
const isDevice = d => d && typeof d.id === 'string' && idPattern.test(d.id) && time(d.joined);
export const validAlert = a =>
  a &&
  typeof a.provider === 'string' &&
  typeof a.reason === 'string' &&
  Object.hasOwn(names, a.provider) &&
  Object.hasOwn(copy, a.reason) &&
  time(a.due);

function dateFormats(zone) {
  const short = new Intl.DateTimeFormat('de-DE', {
    timeZone: zone,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
  const clock = new Intl.DateTimeFormat('de-DE', {timeZone: zone, hour: '2-digit', minute: '2-digit'});
  return {
    date: value => (time(value) ? short.format(value) : '–'),
    hour: value => (time(value) ? clock.format(value) : '–')
  };
}

function monitoring(model, formats) {
  const {report, device, registered, active} = model;
  const minutes = report.minutes;
  const frequency =
    minutes === 60
      ? 'Stündliche Prüfung'
      : minutes === 1
        ? 'Minütliche Prüfung'
        : minutes
          ? 'Prüfung alle ' + minutes + ' Minuten'
          : 'Prüfung beim Hintergrundlauf';
  const stale =
    active && report.checkedAt - (registered.checked ?? registered.joined) > ((minutes || 1) * 2 + 5) * 60000;
  const blocked = !report.publicKey
    ? 'Web Push ist auf dieser Site nicht eingerichtet.'
    : !device.supported
      ? 'Öffne Takt direkt in einem Browser mit Web Push.'
      : device.permission === 'denied'
        ? 'Erlaube Benachrichtigungen in den Website-Einstellungen deines Browsers.'
        : '';
  const warning =
    active && registered.failed
      ? 'Letzte Zustellung nicht bestätigt. Bitte teste den Empfang.'
      : stale
        ? 'Hintergrundlauf überfällig. Warnungen können sich verspäten.'
        : '';
  const title = active
    ? 'Benachrichtigungen aktiv'
    : blocked
      ? 'Push nicht verfügbar'
      : 'Auch bei geschlossenem Tab';
  const sub =
    blocked ||
    warning ||
    (active && time(registered.checked) ? 'Letzter Lauf ' + formats.date(registered.checked) : frequency);
  const control = active
    ? `<button type="button" class="da-control" data-da="test">${icon('send')}Test senden</button>`
    : blocked
      ? ''
      : `<button type="button" class="da-control" data-da="enable">${icon('bell')}Aktivieren</button>`;
  const reminder = `<label class="da-reminder"><input type="checkbox" data-da-approvals ${(registered?.approvals ?? true) ? 'checked' : ''}>
      <span>24 Std. vorher an fehlende Freigaben erinnern</span></label>`;
  const devices = report.devices.filter(isDevice);
  const settings =
    devices.length === 0
      ? ''
      : `<details class="da-devices"><summary>${icon('settings')}Geräte (${devices.length})${icon('chevron-down')}</summary>
      <ul>${devices
        .map(
          item => `<li><span><b>${item.id === registered?.id ? 'Dieser Browser' : 'Weiterer Browser'}</b><small>Aktiviert am ${formats.date(item.joined)}</small></span>
       <button class="da-link" type="button" data-da="remove" data-device="${item.id}">Entfernen</button></li>`
        )
        .join('')}</ul></details>`;
  if (active) {
    return `<details class="da-monitor da-preferences" data-push="on">
      <summary class="${warning ? 'da-warning' : ''}">
        ${icon(warning ? 'alert' : 'check-circle')}
        <span><strong>${title}</strong><small>${esc(sub)}</small></span>${icon('chevron-down')}
      </summary>
      <div class="da-settings">${reminder}${control}</div>
      ${settings}
    </details>`;
  }
  return `<section class="da-monitor" aria-label="Browser-Benachrichtigungen" data-push="off">
    <div class="da-summary"><div><strong>${title}</strong><span>${esc(sub)}</span></div>${control}</div>
    ${blocked ? '' : reminder}
    ${settings}
  </section>`;
}

function item(alert, index, posts, formats) {
  const {id, provider, reason, postId, due} = alert;
  const [message, action] = copy[reason];
  const source = ['facebook', 'instagram'].includes(provider) ? 'schedule' : 'social';
  const href = receipts.has(reason) && publicationRecordHref({id, provider, source});
  const tag = href ? 'a' : 'button';
  const attrs = href ? `href="${esc(href)}"` : `type="button" data-da="open" data-index="${index}"`;
  const post = posts.get(postId);
  const title = post ? displayTitle(post) : null;
  const detail =
    reason === 'unconfirmed'
      ? 'Vor erneutem Versand im Kanal prüfen.'
      : ['expiring', 'connection'].includes(reason)
        ? 'Konto neu verbinden und erneut freigeben.'
        : null;
  const target =
    href && reason === 'expired' ? 'Zum Beleg' : !href && receipts.has(reason) ? 'Zum Verlauf' : action;
  return `<li><${tag} class="da-item" ${attrs}>
    <span class="da-provider" data-platform="${provider}">${icon(channelIconName(provider))}</span>
    <span class="da-body">
      <span class="da-meta">${names[provider]} · ${formats.date(due)}</span>
      <strong>${message}</strong>
      ${title ? `<span class="da-title">${esc(title)}</span>` : ''}
      ${detail ? `<small>${detail}</small>` : ''}
    </span>
    <span class="da-target">${target}${icon('chevron-right')}</span>
  </${tag}></li>`;
}

export function alertView(model, plan, zone, limit = 20) {
  const {report} = model;
  const formats = dateFormats(zone);
  const posts = new Map(plan.posts.map(p => [p.id, p]));
  const alerts = report.alerts;
  const incomplete = report.incomplete || alerts.some(a => !validAlert(a));
  const rows = alerts.flatMap((a, index) => (validAlert(a) ? [{a, index}] : []));
  const open = rows.filter(({a}) => a.reason === 'approval').length;
  const status =
    report.pending > 0
      ? `${report.pending} freigegeben · Nächster Termin ${formats.date(report.next)}`
      : 'Keine freigegebenen Termine in der Queue';
  const section = (approvals, title, count) => {
    const entries = rows.slice(0, limit).filter(({a}) => (a.reason === 'approval') === approvals);
    if (!entries.length) return '';
    return `<section class="da-group" aria-label="${title}"><h3>${title}<span>${count}</span></h3>
      <ul>${entries.map(({a, index}) => item(a, index, posts, formats)).join('')}</ul></section>`;
  };
  return `<div class="da-inbox">
      ${monitoring(model, formats)}
      ${incomplete ? `<div class="da-partial" role="status">${icon('alert')}Ein Teil der Termine konnte nicht geprüft werden.</div>` : ''}
      ${section(false, 'Versand prüfen', rows.length - open)}
      ${section(true, 'Freigabe in den nächsten 24 Std.', open)}
      ${rows.length > limit ? `<button type="button" class="da-more" data-da="more">Weitere anzeigen (${rows.length - limit})${icon('chevron-down')}</button>` : ''}
      ${
        !rows.length && !incomplete
          ? `<div class="da-empty"><img src="/art/send-state.svg" width="154" height="92" alt="">
        <strong>Keine offenen Warnungen</strong><span>${esc(status)}</span></div>`
          : ''
      }
    </div>`;
}

export function alertFrame() {
  return `<header class="da-head"><div><h2 id="da-title">Versandwarnungen</h2><p data-da-time></p></div>
      <button class="icon-button" type="button" data-da="reload" title="Aktualisieren" aria-label="Versandstatus aktualisieren">${icon('refresh')}</button>
      <button class="icon-button" type="button" data-da="close" aria-label="Versandwarnungen schließen" autofocus>${icon('x')}</button>
    </header>
    <div class="da-scroll"><div class="da-note" role="status" aria-live="polite"></div><div class="da-content"></div></div>
    <footer><span>${icon('lock')}Keine Beitragstexte im Push</span>
      <button class="da-link" type="button" data-da="journal">Verlauf ${icon('chevron-right')}</button>
    </footer>`;
}

export function alertTime(report, zone) {
  return 'Stand ' + dateFormats(zone).hour(report.checkedAt) + ' · ' + zone;
}

export function alertAction(a) {
  if (!validAlert(a)) return null;
  if (receipts.has(a.reason)) return {kind: 'journal'};
  if (a.reason === 'connection' || a.reason === 'expiring') return {kind: 'account', provider: a.provider};
  return {kind: 'queue', postId: a.postId, channelId: a.channelId};
}
