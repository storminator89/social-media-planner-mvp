// Loaded synchronously before every planner module in the standalone build.
// The random session itself stays in a Secure HttpOnly host-only cookie.
(() => {
  const script = document.currentScript;
  const {window: proof, scope} = script.dataset;
  const marker = 'takt.domain.active.v1';
  const nativeFetch = window.fetch.bind(window);
  let leaving = false;
  delete script.dataset.window;
  delete script.dataset.scope;
  document.documentElement.dataset.domainAccount = 'true';

  // Takt runs on its own origin. Keep preferences when the same person signs
  // in again but remove the previous account's local and tab-only handoffs.
  for (const name of ['localStorage', 'sessionStorage']) {
    try {
      const storage = window[name];
      if (storage.getItem(marker) !== scope) {
        storage.clear();
        storage.setItem(marker, scope);
      }
    } catch {
      /* Optional browser storage is unavailable. */
    }
  }

  function expire() {
    if (leaving) return;
    leaving = true;
    document.documentElement.hidden = true;
    try {
      sessionStorage.clear();
    } catch {
      /* storage blocked */
    }
    const alerts = document.querySelector('#delivery-alerts[open]');
    location.replace('/anmelden?notice=timeout' + (alerts ? '#versandwarnungen' : ''));
  }

  // A stale tab must never read or write as a different signed-in user.
  // Bind all first-party API requests to the session that served this document.
  window.fetch = async (input, init) => {
    const original = input instanceof Request;
    const url = new URL(original ? input.url : input, document.baseURI);
    if (url.origin !== location.origin || !(/^\/(?:api|auth)\//.test(url.pathname) || url.pathname === '/mcp')) {
      return nativeFetch(input, init);
    }
    const headers = new Headers(init?.headers ?? (original ? input.headers : undefined));
    headers.set('X-Takt-Window', proof);
    const response = await nativeFetch(input, {
      ...init,
      headers,
      mode: 'same-origin',
      referrerPolicy: 'same-origin'
    });
    if (response.status === 401 && response.headers.get('X-Takt-Access') === 'expired') expire();
    return response;
  };
  window.addEventListener('storage', event => {
    if (event.key === null || (event.key === marker && event.newValue !== scope)) expire();
  });
  // The sign-out response clears this origin's storage. Only other tabs
  // should navigate away in response to that particular storage event.
  document.addEventListener('submit', event => {
    if (['/auth/logout', '/auth/logout-all'].includes(event.target.getAttribute('action'))) leaving = true;
  });
  async function checkSession() {
    try {
      const response = await nativeFetch('/auth/status', {cache: 'no-store', headers: {'X-Takt-Window': proof}});
      if (response.status === 401) expire();
    } catch {
      /* Recheck when connectivity returns. */
    }
  }
  window.addEventListener('online', checkSession);
  window.addEventListener('pagehide', event => {
    if (event.persisted) document.documentElement.hidden = true;
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void checkSession();
  });
})();
