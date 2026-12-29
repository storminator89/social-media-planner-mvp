import {readQueueMetaLogins} from './queue-login-meta.js';
import {loadMetaSchedule} from './publication-history.js';
import {previewMetaWeekSlot, approveMetaSlot} from './queue-batch-meta.js';
import {
  previewLinkedInPageSlot,
  readLinkedInPages,
  previewSocialSlot,
  approveSocialSlot
} from './queue-batch-social.js';
import {readBatchBoards, previewPinSlot, approvePinSlot} from './queue-batch-pinterest.js';
import {entryProviders, releaseRows} from './week-release-model.js';

function pinTarget(page, now) {
  const picker = {provider: 'pinterest', label: 'Pinnwand', options: [], value: '', hint: ''};
  let previousPage;
  function append(page) {
    previousPage = page;
    for (const board of page.boards) picker.options.push({id: board.id, name: board.name, board});
    picker.more =
      page.bookmark === null
        ? null
        : async signal => {
            const next = await readBatchBoards(page.bookmark, {previousPage, signal, now});
            if (!signal.aborted) append(next);
          };
  }
  append(page);
  if (!picker.options.length && !picker.more) throw Error();
  if (picker.options.length === 1 && !picker.more) picker.value = picker.options[0].id;
  return picker;
}

function linkedinTarget(info, companyOnly) {
  const options = info.pages.map(page => ({id: page.id, name: 'Unternehmensseite · ' + page.name, page}));
  if (!companyOnly) options.push({id: 'member', name: 'Persönliches Profil'});
  if (!options.length) throw Error();
  return {
    provider: 'linkedin',
    label: 'LinkedIn-Absender',
    options,
    // Never preselect a personal profile, including when a Page has disappeared.
    value: companyOnly && options.length === 1 ? options[0].id : '',
    hint: info.connected ? '' : 'Keine Unternehmensseite verbunden.'
  };
}

// A read is scoped to the week. Account selectors are loaded once for all
// applicable variants; the server still verifies every individual review.
export async function prepareWeek(
  plan,
  entries,
  {readHistory, siteOrigin, signal, getStoredMediaSize, now = Date.now}
) {
  const providers = entryProviders(entries, plan.channels);
  const meta = providers.filter(id => id === 'facebook' || id === 'instagram');
  const ids = entries.map(({post}) => post.id);
  const readBack = signal => readHistory(plan, providers, signal, ids);
  const [snapshot, loginRoutes, clock] = await Promise.all([
    readBack(signal),
    meta.length ? readQueueMetaLogins({siteOrigin, signal, now}, meta).catch(() => ({})) : {},
    !meta.length && providers.includes('linkedin') ? loadMetaSchedule({signal}).catch(() => null) : null
  ]);
  signal.throwIfAborted();
  const journal = {...snapshot, loginRoutes};
  const rows = releaseRows(plan, entries, journal, {getStoredMediaSize, now: now()});
  const pickers = await Promise.all(
    ['linkedin', 'pinterest'].map(async provider => {
      const candidates = rows.filter(row => row.item && row.provider === provider);
      if (!candidates.length) return;
      try {
        if (provider === 'linkedin') {
          const info = await readLinkedInPages({signal});
          return linkedinTarget(info, !!(journal.schedule ?? clock)?.cloudMinutes);
        }
        return pinTarget(await readBatchBoards(null, {signal, now}), now);
      } catch {
        for (const row of candidates)
          Object.assign(row, {
            item: null,
            state: 'blocked',
            action: 'connections',
            message: provider === 'linkedin' ? 'LinkedIn-Seitenzugriff prüfen.' : 'Öffentliche Pinnwand prüfen.'
          });
      }
    })
  );
  signal.throwIfAborted();
  return {rows, readBack, pickers: pickers.filter(Boolean)};
}

export function previewWeekItem(item, {target, signal, now}) {
  const options = {signal, now};
  switch (item.provider) {
    case 'facebook':
    case 'instagram':
      return previewMetaWeekSlot(item, options);
    case 'pinterest':
      return previewPinSlot(item, {...options, board: target?.board});
    case 'linkedin':
      if (target?.page) return previewLinkedInPageSlot(item, target.page, options);
      if (target?.id !== 'member' || item.media?.type === 'video/mp4')
        throw Error('Für ein Video eine Unternehmensseite wählen.');
      return previewSocialSlot(item, options);
    case 'threads':
      return previewSocialSlot(item, options);
    default:
      throw Error('Kein Terminversand.');
  }
}

// No immediate-publish adapter is reachable from a weekly approval.
export function approveWeekItem(item, review, options) {
  switch (item.provider) {
    case 'facebook':
    case 'instagram':
      return approveMetaSlot(item, review, options);
    case 'pinterest':
      return approvePinSlot(item, review, options);
    case 'linkedin':
    case 'threads':
      return approveSocialSlot(item, review, options);
    default:
      return {state: 'blocked', message: 'Kein Terminversand.'};
  }
}
