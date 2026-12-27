import {CHANNELS} from './model.js';
import {createTaktStore} from './data-client/takt-adapter.mjs';
import {createManualPublicationClient} from './manual-publication.js';
import {journalRows, publicationRecordHref} from './publication-records.js';
import {readPublicationSnapshot} from './publication-history.js';

const states = {
  published: ['published', 'Veröffentlicht'],
  uploaded: ['open', 'Hochgeladen'],
  inbox: ['open', 'Im Postfach'],
  processing: ['open', 'In Verarbeitung'],
  unconfirmed: ['open', 'Unbestätigt'],
  blocked: ['failed', 'Blockiert'],
  rejected: ['failed', 'Abgelehnt'],
  expired: ['failed', 'Abgelaufen'],
  cancelled: ['failed', 'Storniert']
};

export function deliveryRows(plan, snapshot, channel, days, now = Date.now()) {
  const {visible} = journalRows(plan, {...snapshot, channel, dueAvailable: false});
  return visible
    .filter(
      row =>
        Object.hasOwn(states, row.state) &&
        row.recordedAt &&
        Date.parse(row.recordedAt) >= now - days * 86400000 &&
        Date.parse(row.recordedAt) <= now
    )
    .map(row => {
      const [group, status] = states[row.state];
      const manual = row.source === 'manual';
      const title = row.sourceMatches === false ? 'Frühere Fassung' : row.title || row.channelName;
      const link = manual ? row.url : publicationRecordHref(row);
      return {
        group,
        status: manual ? 'Manuell bestätigt' : status,
        title,
        date: row.recordedAt,
        channel: row.channelId,
        target: row.targetLabel === title ? '' : row.targetLabel,
        link: link?.startsWith('#') ? '/' + link : link
      };
    });
}

export async function readDeliveries(channel, days) {
  // The statistics view only needs recent receipts. Fetch the plan and all
  // requested histories concurrently, keeping successful sources on errors.
  const [planner, snapshot] = await Promise.all([
    createTaktStore({timezone: 'Europe/Berlin', channels: CHANNELS})
      .load()
      .catch(() => null),
    readPublicationSnapshot(null, {
      hosted: true,
      manual: createManualPublicationClient(),
      providers: channel === 'all' ? null : [channel]
    })
  ]);
  const partial =
    !planner || snapshot.errors.length > 0 || snapshot.historyPartial || !!snapshot.schedule?.hasMore;
  return {rows: deliveryRows(planner ?? {posts: [], channels: CHANNELS}, snapshot, channel, days), partial};
}
