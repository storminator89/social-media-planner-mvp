import {JOURNAL_FILTERS} from './publication-records.js';

export function createQueueRefresh({
  session,
  query: $,
  queryAll: $$,
  currentQueueDeliveryRenderer,
  render,
  documentTarget = document
}) {
  function renderQueueDeliveryChange() {
    const {journal, state, query} = session();
    if (journal.phase !== 'ready' || journal.plannerState !== state) return;
    const active = documentTarget.activeElement;
    // An arriving board or community can change the matching rows and counters.
    if (query.trim()) {
      render();
      if (active?.id === 'queue-status') $('#queue-status')?.focus();
      return;
    }
    const posts = new Map(state.posts.map(post => [post.id, post]));
    const renderDelivery = currentQueueDeliveryRenderer();
    for (const group of $$('[data-queue-delivery-post]')) {
      const post = posts.get(group.dataset.queueDeliveryPost);
      if (!post) continue;
      const html = renderDelivery(post);
      if (group.innerHTML === html) continue;
      const focusChannel = group.contains(active) ? active.dataset.queueDeliveryChannel : null;
      const batch =
        group.contains(active) &&
        (active.dataset.queueBatch || active.dataset.queueAccounts || active.dataset.queueNow);
      const accounts = group.contains(active) && active.dataset.queueAccounts;
      const manual = focusChannel && active.hasAttribute('data-queue-manual');
      group.innerHTML = html;
      if (batch)
        (
          group.querySelector(
            accounts
              ? '[data-queue-accounts]'
              : active.dataset.queueNow
                ? '[data-queue-now]'
                : '[data-queue-batch]'
          ) ??
          group.querySelector('[data-queue-accounts],[data-queue-batch],[data-queue-now],.queue-delivery-action')
        )?.focus({preventScroll: true});
      if (focusChannel) {
        const choices = [...group.querySelectorAll('[data-queue-delivery-channel]')].filter(
          item => item.dataset.queueDeliveryChannel === focusChannel
        );
        (choices.find(item => item.hasAttribute('data-queue-manual') === manual) ?? choices[0])?.focus();
      }
    }
  }

  function renderJournalChange() {
    const {view, queueMode} = session();
    if (view !== 'queue') return;
    if (queueMode !== 'journal') {
      renderQueueDeliveryChange();
      return;
    }
    const active = documentTarget.activeElement;
    const {queueMode: mode, journalFilter: filter} = active?.dataset ?? {};
    render();
    if (active?.id === 'journal-filter') $('#journal-filter')?.focus();
    else if (active?.hasAttribute('data-journal-refresh')) $('[data-journal-refresh]')?.focus();
    else if (mode === 'journal') $('[data-queue-mode="journal"]')?.focus();
    else if (Object.hasOwn(JOURNAL_FILTERS, filter)) $(`[data-journal-filter="${filter}"]`)?.focus();
  }

  return {renderQueueDeliveryChange, renderJournalChange};
}
