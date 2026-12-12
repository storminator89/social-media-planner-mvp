import {journalRows,publicationRecordHref,publicationVariantKey} from './publication-journal.js';
import {latestDeliveries} from './queue-delivery.js';

function order(a,b) {
  if (a.kind!==b.kind) return a.kind==='attention'?-1:1;
  if (!a.recordedAt || !b.recordedAt) return Number(!a.recordedAt)-Number(!b.recordedAt);
  const delta=Date.parse(a.recordedAt)-Date.parse(b.recordedAt);
  return a.kind==='attention'?-delta:delta;
}

// The dashboard only links to existing receipts or an active planner variant.
// Never infer that a handoff is missing without coverage for that channel.
export function homeDeliveries(state,journal,now=Date.now()) {
  if (journal?.phase!=='ready' || journal.plannerState!==state) return [];
  const {visible,matches}=journalRows(state,{
    ...journal,youtube:journal.youtube??[],channel:'all',tag:'',query:'',now,
    dueAvailable:journal.historyCoverage?.manual===true && Number.isFinite(Number(now))
  });
  const channels=new Map(state.channels.map(channel=>[channel.id,channel]));
  const latest=latestDeliveries(journal);
  const tasks=new Map(),completed=new Set();
  // journalRows is newest first. Even a formerly uncertain attempt can be
  // superseded by a later confirmed delivery of the current variant.
  for (const row of visible) {
    const {post,postId,channelId,channelName,title}=row;
    const channel=channels.get(channelId);
    if (!channel || channel.enabled===false || !['draft','scheduled'].includes(post?.status) ||
        !post.channels.includes(channelId) || post.planningStatus?.kind==='review') continue;
    const provider=channel.platform??channelId;
    if (row.provider && row.provider!==provider) continue;
    const key=publicationVariantKey(postId,channelId);
    if (['published','uploaded'].includes(row.state) && row.sourceMatches!==false) completed.add(key);
    if (completed.has(key)) continue;
    const kind=matches('attention',row)?'attention':matches('waiting',row)?'waiting':null;
    if (!kind) continue;
    const due=row.source==='planner';
    if (due) {
      if (tasks.has(key)) continue;
    } else {
      const current=latest.get(key)?.row;
      if (!current || current.id!==row.id || current.source!==row.source || current.state!==row.state ||
          current.recordedAt!==row.recordedAt) continue;
      // Closed errors refer to the old text or media. Unresolved uploads and
      // uncertain outcomes still need checking before another send.
      if (row.sourceMatches===false && row.source!=='youtube' && !['inbox','unconfirmed'].includes(row.state)) continue;
    }
    tasks.set(key,{kind,postId,channelId,provider,title,channelName,state:row.state,
      recordedAt:row.recordedAt??row.scheduledAt??null,href:due?null:publicationRecordHref(row)});
  }
  return [...tasks.values()].sort(order);
}
