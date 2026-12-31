import {BROWSER_HEADERS} from '../security/http-policy.mjs';
import {opaquePattern, plannerEntries, stockFormats} from './policy.mjs';

export const sessionCookie = '__Host-takt-account';
export const flowCookie = '__Host-takt-login';
const htmlEscape = value =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
const baseHeaders = {
  ...BROWSER_HEADERS,
  'Strict-Transport-Security': 'max-age=31536000',
  Vary: 'Cookie',
  'X-Robots-Tag': 'noindex, nofollow'
};

export function cookie(name, value = '', seconds = 0) {
  return `${name}=${value}; Path=/; Max-Age=${seconds}; Secure; HttpOnly; SameSite=Lax`;
}
export function readCookie(request, name) {
  const values = (request.headers.get('Cookie') || '')
    .split(';')
    .map(v => v.trim())
    .filter(v => v.startsWith(name + '='));
  const value = values.length === 1 ? values[0].slice(name.length + 1) : null;
  return value && opaquePattern.test(value) ? value : null;
}

export function redirect(location, cookies = [], reset = false) {
  const headers = new Headers(baseHeaders);
  headers.set('Location', location);
  for (const entry of cookies) headers.append('Set-Cookie', entry);
  // Clearing cookies via this header would also affect sibling subdomains.
  if (reset) headers.set('Clear-Site-Data', '"cache", "storage"');
  return new Response(null, {status: 303, headers});
}

function page(config, title, content, {allowGoogle = false, status = 200, session} = {}) {
  const link = (href, label) => (href ? `<a href="${htmlEscape(href)}" rel="noreferrer">${label}</a>` : '');
  const headers = new Headers(baseHeaders);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  // Browsers need to retain Origin on the same-origin form POST. The
  // following cross-origin redirect to Google still carries no referrer.
  headers.set('Referrer-Policy', 'same-origin');
  if (allowGoogle)
    headers.set(
      'Content-Security-Policy',
      headers
        .get('Content-Security-Policy')
        .replace("form-action 'self'", "form-action 'self' https://accounts.google.com")
    );
  const body = `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="theme-color" content="#131530">
  <meta name="robots" content="noindex,nofollow">
  <title>${htmlEscape(title)} · Takt</title>
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  <link rel="stylesheet" href="/auth/zugang.css">
  ${session ? windowBinding(session) : ''}
  <script type="module" src="/auth/zugang.js"></script>
</head>
<body>
  <canvas aria-hidden="true"></canvas>
  <header><a class="brand" href="/" aria-label="Takt">takt<span>.</span></a></header>
  <main>
    <section aria-labelledby="heading">
      <div class="workspace">${htmlEscape(config.name)}</div>
      ${content}
    </section>
  </main>
  <footer>
    <span>${htmlEscape(config.host)}</span>
    ${link(config.privacy, 'Datenschutz')}${link(config.legal, 'Impressum')}
  </footer>
</body></html>`;
  return new Response(body, {status, headers});
}

const loginMessages = Object.freeze({
  cancel: 'Anmeldung abgebrochen.',
  denied:
    'Dieser Zugang ist nicht freigeschaltet. Öffne deine persönliche Einladung oder wähle ein anderes Google-Konto.',
  invalid: 'Anmeldung nicht bestätigt. Bitte starte sie erneut.',
  later: 'Zu viele Anmeldungen. Warte bitte ein paar Minuten.',
  timeout: 'Deine Sitzung ist abgelaufen. Melde dich erneut an.',
  signedout: 'Du bist abgemeldet.'
});
const googleLogo = `<svg viewBox="0 0 18 18" width="20" height="20" aria-hidden="true">
  <path fill="#4285F4" d="M17.64 9.205c0-.639-.057-1.252-.164-1.841H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.258h2.909C16.66 14.25 17.64 11.94 17.64 9.205Z"/>
  <path fill="#34A853" d="M9 18c2.43 0 4.468-.806 5.957-2.181l-2.909-2.258c-.806.54-1.837.86-3.048.86-2.345 0-4.33-1.585-5.04-3.71H.954v2.331A9 9 0 0 0 9 18Z"/>
  <path fill="#FBBC05" d="M3.96 10.71A5.41 5.41 0 0 1 3.677 9c0-.593.102-1.17.283-1.71V4.958H.954A8.99 8.99 0 0 0 0 9c0 1.453.348 2.828.954 4.042Z"/>
  <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.453 3.44 1.344l2.581-2.58C13.464.892 11.427 0 9 0A9 9 0 0 0 .954 4.958L3.96 7.29C4.67 5.164 6.655 3.58 9 3.58Z"/>
</svg>`;

export function signInPage(config, destination, notice = '', status = 200) {
  const text =
    config.registration === 'open'
      ? 'Beim ersten Mal erstellen wir dein Konto.'
      : config.registration === 'invite'
        ? 'Neue Konten nur mit Einladung.'
        : 'Nur für bestehende Konten.';
  const message = Object.hasOwn(loginMessages, notice) ? loginMessages[notice] : '';
  return page(
    config,
    'Anmelden',
    `
    <h1 id="heading">Willkommen</h1>
    <p id="registration">${text}</p>
    ${message ? `<p role="status">${message}</p>` : ''}
    <form method="post" action="/auth/google" target="_top" id="login" data-views="${plannerEntries.join(' ')}" data-formats="${htmlEscape(stockFormats.join(' '))}">
      <input type="hidden" name="destination" value="${htmlEscape(destination)}">
      <input type="hidden" name="invite" value="" autocomplete="off">
      <button class="google">${googleLogo}Mit Google fortfahren</button>
    </form>`,
    {allowGoogle: true, status}
  );
}

export function windowBinding(session) {
  return `<script src="/auth/sitzung.js" data-window="${session.proof}" data-scope="${session.scope}"></script>`;
}

export function accountPage(config, session, access) {
  const proof = `<input type="hidden" name="proof" value="${session.proof}">`;
  const actions = access
    ? `<details id="access">
    <summary>Zugänge verwalten</summary>
    <p>${config.registration === 'open' ? 'Die Registrierung ist offen.' : config.registration === 'invite' ? 'Neue Konten benötigen eine Einladung.' : 'Die Registrierung ist geschlossen.'} Jeder Zugang hat eigene Inhalte.</p>
    ${
      config.registration === 'invite'
        ? `<form method="post" action="/auth/invite" id="invite">${proof}
      <button class="secondary">Einladungslink erstellen</button></form>
      <div id="link" hidden>
        <label for="invitation">Einmal gültig · 48 Stunden</label>
        <input type="text" id="invitation" readonly autocomplete="off">
        <button type="button" class="secondary" id="copy">Link kopieren</button>
      </div>
      <form method="post" action="/auth/revoke-invites" id="revoke" ${!access.pending ? 'hidden' : ''}>${proof}
        <button class="quiet">Offene Einladungen widerrufen</button>
      </form>`
        : ''
    }
    <p role="status" id="result"></p>
    <div id="members"></div>
    <button class="quiet" id="more" type="button" hidden>Weitere anzeigen</button>
    <p role="status" id="member-result"></p>
    <dialog aria-labelledby="change-label" aria-describedby="change-detail">
      <form method="dialog" id="access-form">
        <h2 id="change-label">Zugang sperren?</h2>
        <strong id="change-email"></strong>
        <p id="change-detail"></p>
        <button class="primary" value="confirm">Sperren</button>
        <button class="secondary" value="cancel" autofocus>Abbrechen</button>
      </form>
    </dialog>
  </details>`
    : '';
  return page(
    config,
    'Dein Konto',
    `
    <h1 id="heading">Dein Konto</h1>
    <p>${htmlEscape(session.email)}</p>
    <a class="primary" href="/">Zum Planer</a>
    <form method="post" action="/auth/logout" id="logout">
      ${proof}<input type="hidden" name="device" value="">
      <button class="secondary">Abmelden</button>
    </form>
    <details><summary>Sicherheit</summary>
      <p>Du beendest alle Sitzungen und entfernst die Versandwarnungen auf deinen Geräten.</p>
      <form method="post" action="/auth/logout-all">
        ${proof}<button class="secondary">Überall abmelden</button>
      </form>
    </details>
    ${actions}`,
    {session}
  );
}
