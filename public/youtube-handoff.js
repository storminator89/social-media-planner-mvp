import {youtubePlannerReference, loadYoutubePlannerVideo} from './youtube-planner.js';
import {createYouTubeConnectionClient} from './youtube-connection.js';
import {withinRequestDeadline} from './request-deadline.js';

export function youtubeReceiptId(hash) {
  return /^#youtube-upload=([A-Za-z0-9_-]{43})$/.exec(hash)?.[1];
}

// Queue rows, the handoff dialog and deep links share one active, read-only
// transfer. Publishing still requires the separate YouTube confirmation.
export function createYouTubeHandoff({
  read,
  query: $,
  connectionsPanel,
  goView,
  notify,
  showInfo,
  refreshJournal,
  browser = window,
  documentTarget = document,
  loadVideo = loadYoutubePlannerVideo,
  loadConnection = options => createYouTubeConnectionClient().load(options)
}) {
  let active;
  const dialogOpen = () => documentTarget.querySelector('dialog[open]');
  function begin(info) {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    active = controller;
    info?.addEventListener('close', cancel, {once: true});
    browser.addEventListener('pagehide', cancel, {once: true});
    browser.addEventListener('hashchange', cancel, {once: true});
    return {
      signal: controller.signal,
      detachDialog() {
        info?.removeEventListener('close', cancel);
      },
      end() {
        info?.removeEventListener('close', cancel);
        browser.removeEventListener('pagehide', cancel);
        browser.removeEventListener('hashchange', cancel);
        if (active === controller) active = null;
      }
    };
  }
  async function openYoutubeReceipt(id) {
    const {plannerLoaded, saving, hosted, view} = read();
    if (!id || !plannerLoaded || saving || active || !hosted || view !== 'queue' || dialogOpen()) return;
    const task = begin();
    try {
      const readiness = await withinRequestDeadline(signal => loadConnection({signal}), {
        signal: task.signal,
        timeoutMs: 30000
      });
      const latest = read();
      if (task.signal.aborted || documentTarget.hidden || latest.view !== 'queue' || latest.saving || dialogOpen())
        return;
      if (!(await connectionsPanel.showYoutubeReceipt(readiness, id)) && !dialogOpen()) throw Error();
    } catch {
      if (read().view === 'queue' && !task.signal.aborted) notify('YouTube-Upload nicht verfügbar.');
    } finally {
      task.end();
    }
  }
  // An upload may be durable even if its final response was lost. Only reload the ledger.
  documentTarget.addEventListener(
    'close',
    event => {
      const {view, plannerLoaded, hosted} = read();
      if (
        view === 'queue' &&
        event.target.matches?.('dialog.youtube-upload-dialog') &&
        !event.target.open &&
        plannerLoaded &&
        hosted
      )
        void refreshJournal({keepKnown: true});
    },
    true
  );

  async function openYoutubePlanner(hash) {
    const {plannerLoaded, saving, hosted, state: snapshot, requiresReload} = read();
    const info = $('#info-dialog');
    if (
      !plannerLoaded ||
      saving ||
      active ||
      !hosted ||
      documentTarget.querySelector('dialog[open]:not(#info-dialog)')
    )
      return;
    const ref = youtubePlannerReference(hash);
    showInfo('YouTube', '<p role="status">Video wird geladen …</p>');
    const task = begin(info);
    try {
      if (!ref || ref.revision !== snapshot.revision || requiresReload) throw Error();
      const {readiness, draft} = await withinRequestDeadline(signal => loadVideo(ref, {signal}), {
        signal: task.signal,
        timeoutMs: 30000
      });
      task.signal.throwIfAborted();
      const latest = read();
      if (!info.open || latest.state !== snapshot || latest.saving || latest.requiresReload) throw Error();
      task.detachDialog();
      info.close();
      const opened = await connectionsPanel.showPlannerUpload(readiness, draft);
      if (!opened && !task.signal.aborted && !dialogOpen()) notify('Video konnte nicht übernommen werden.');
    } catch (error) {
      if (task.signal.aborted) return;
      if (error?.message === 'YOUTUBE_NOT_READY') {
        showInfo(
          'YouTube verbinden',
          '<p>Prüfe den Kanal und die Upload-Freigabe.</p><a class="button primary" href="#connections" data-youtube-setup>Zu den Konten</a>'
        );
        $('[data-youtube-setup]').addEventListener('click', () => info.close(), {once: true});
      } else if (info.open)
        showInfo('Video nicht verfügbar', '<p>Lade die Queue neu und prüfe das gespeicherte Video.</p>');
      else notify('Video konnte nicht übernommen werden.');
    } finally {
      task.end();
    }
  }
  function activateYoutubePlanner(event) {
    const link = event.target.closest('a[data-youtube-planner],a[href^="#youtube-upload="]');
    if (
      !link ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    const id = youtubeReceiptId(link.hash);
    if (id && read().view === 'home') goView('queue');
    if (id) return void openYoutubeReceipt(id);
    void openYoutubePlanner(link.hash);
  }

  function openYoutubeReference() {
    const {location, history} = browser;
    const {plannerLoaded, hosted, view} = read();
    const id = youtubeReceiptId(location.hash);
    if (
      (!id && !location.hash.startsWith('#youtube-planner=')) ||
      location.search ||
      !plannerLoaded ||
      !hosted ||
      dialogOpen()
    )
      return;
    const hash = location.hash;
    history.replaceState(history.state, '', '#queue');
    if (view !== 'queue') goView('queue');
    if (id) return void openYoutubeReceipt(id);
    void openYoutubePlanner(hash);
  }

  return {openYoutubeReceipt, openYoutubePlanner, activateYoutubePlanner, openYoutubeReference};
}
