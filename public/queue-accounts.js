import {queuedLogin, queuedLoginReview, queuedRenewal} from './queue-delivery.js';
import {
  forgetQueueLogin,
  queueLoginProviders,
  readQueueLogins,
  rememberQueueLogin,
  startQueueLogin
} from './queue-login.js';
import {renewSocialPublisher, socialIds} from './social-accounts.js';

export function createQueueAccounts({
  session,
  store,
  hosted,
  getReturn,
  clearReturn,
  openYoutubePlanner,
  notify,
  refresh,
  renderChange,
  browser = globalThis.window,
  document = browser?.document,
  location = browser?.location,
  read = readQueueLogins,
  renew = renewSocialPublisher,
  authorize = startQueueLogin
}) {
  let busy = false;
  const visible = () => session().view === 'queue' && session().queueMode === 'plan';
  const canOpen = () =>
    visible() && !document.hidden && !session().saving && !document.querySelector('dialog[open]');

  async function resume(snapshot, ref) {
    if (getReturn() !== ref) return false;
    clearReturn();
    if (!canOpen()) return false;
    const state = snapshot.plannerState;
    const href =
      !store.mutationRequiresReload && queuedLoginReview(state, snapshot, ref, store.getStoredMediaSize);
    if (!href) {
      notify(
        ref.revision === state.revision
          ? 'Prüfe Konto und Versandverlauf.'
          : 'Beitrag oder Plan geändert. Öffne den Beitrag erneut.'
      );
      return false;
    }
    if (ref.provider !== 'youtube') {
      location.replace(href);
      return true;
    }
    await openYoutubePlanner(href);
    // Closing an upload dialog already refreshes the complete journal.
    return !!document.querySelector('dialog.youtube-upload-dialog[open]');
  }

  // Check the account named on the login return first. The social endpoints
  // share one response. Reuse it if the user remains in the queue.
  async function loadRoutes(snapshot, signal) {
    const current = () =>
      !signal.aborted && snapshot === session().journal && snapshot.plannerState === session().state;
    if (!hosted || !current()) return;
    const ref = getReturn();
    const needed = () => queueLoginProviders(snapshot.plannerState, snapshot);
    const providers = ref ? (socialIds.includes(ref.provider) ? socialIds : [ref.provider]) : needed();
    const issues = {};
    const show = complete => {
      snapshot.batchLoaded = complete;
      if (!busy && visible()) renderChange();
    };
    const lookup = ids =>
      read(ids, {
        siteOrigin: location.origin,
        signal,
        onIssue: (id, issue) => {
          if (ids.includes(id)) issues[id] = issue;
        }
      });
    if (!providers.length) return show(true);
    const routes = await lookup(providers);
    if (!current()) return;
    snapshot.loginRoutes = routes;
    snapshot.accountIssues = {...issues};
    if (ref && (await resume(snapshot, ref))) return;
    if (!current()) return;
    const remaining = ref ? needed().filter(id => !providers.includes(id)) : [];
    show(!remaining.length);
    if (!remaining.length || !current()) return;
    const more = await lookup(remaining);
    if (!current()) return;
    snapshot.loginRoutes = {...routes, ...more};
    snapshot.accountIssues = issues;
    show(true);
  }

  async function renewQueueAccount(button) {
    const {state, journal} = session();
    if (!hosted || busy || !canOpen() || journal.phase !== 'ready' || journal.plannerState !== state) return;
    const connect = !!button.dataset.queueConnect;
    const select = connect ? queuedLogin : queuedRenewal;
    const selection = select(state, journal, button, store.getStoredMediaSize);
    if (!selection) return;
    const {href} = selection;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    let left = false,
      opening = false;
    const visibility = () => {
      if (document.hidden) left = true;
    };
    const current = () =>
      !left &&
      !controller.signal.aborted &&
      canOpen() &&
      button.isConnected &&
      session().journal === journal &&
      session().state === state;
    const label = button.querySelector('small');
    const previous = label.textContent;
    busy = true;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    label.textContent = connect ? 'Anmeldung startet …' : 'Wird erneuert …';
    browser.addEventListener('pagehide', cancel, {once: true});
    document.addEventListener('visibilitychange', visibility);
    try {
      if (connect) {
        if (store.mutationRequiresReload) return notify('Bitte lade die Queue neu.');
        const {provider, route} = selection;
        const authorization = await authorize(selection, {signal: controller.signal, siteOrigin: location.origin});
        if (!current() || store.mutationRequiresReload) return;
        const rechecked = queuedLogin(state, journal, button, store.getStoredMediaSize);
        if (rechecked?.provider !== provider || rechecked.route !== route || rechecked.href !== href) return;
        rememberQueueLogin(browser, {
          provider,
          route,
          postId: button.dataset.queueConnect,
          channelId: button.dataset.queueDeliveryChannel,
          revision: state.revision
        });
        browser.top.location.href = authorization;
        opening = true;
        return;
      }
      const {provider, connectionId, revision} = selection.grant;
      const {publisher} = await renew(provider, {connectionId, revision}, {signal: controller.signal});
      if (
        current() &&
        publisher &&
        href.startsWith(publisher + '#') &&
        queuedRenewal(state, journal, button, store.getStoredMediaSize)?.href === href
      ) {
        location.assign(href);
        opening = true;
        return;
      }
      if (current()) notify('Zugriff nicht bestätigt. Prüfe das Konto unter Verbindungen.');
    } catch {
      if (connect) forgetQueueLogin(browser);
      if (current())
        notify(
          connect
            ? 'Anmeldung nicht gestartet. Prüfe das Konto unter Verbindungen.'
            : 'Kontostatus unklar. Prüfe das Konto unter Verbindungen.'
        );
    } finally {
      browser.removeEventListener('pagehide', cancel);
      document.removeEventListener('visibilitychange', visibility);
      busy = false;
      button.disabled = false;
      button.removeAttribute('aria-busy');
      label.textContent = previous;
      if (!opening && !controller.signal.aborted && session().journal === journal && session().view === 'queue')
        void refresh({keepKnown: true});
    }
  }

  return {
    loadRoutes,
    renewQueueAccount,
    get busy() {
      return busy;
    }
  };
}
