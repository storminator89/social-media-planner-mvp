import {requestAI} from './ai-request.js';
import {totals} from './outcome-stats.js';
import {zonedInstant, validatePost} from './model.js';
import {proposedLocal, proposalTag, reviewPlanSlots} from './workflows/ai-week.mjs';

export const metrics = [
  ['planned', 'Geplante Beiträge'],
  ['visits', 'Websitebesuche'],
  ['leads', 'Anfragen'],
  ['signups', 'Anmeldungen'],
  ['sales', 'Verkäufe']
];
export const metricName = key => metrics.find(([id]) => id === key)?.[1] || '';
export function campaignRequest(state, action, id, data) {
  return api('campaigns', action ? {action, version: state.version, id, ...(data ? {data} : {})} : null);
}
export async function api(endpoint, payload) {
  return requestAI(endpoint, {data: payload, timeoutMs: 24000, fallback: 'Bitte erneut versuchen.'});
}
export function measures(campaign, posts, now = Date.now(), report = null) {
  const byId = new Map(posts.map(p => [p.id, p]));
  const rows = campaign.entries
    .map(entry => {
      const post = byId.get(entry.id);
      const local = post?.status === 'scheduled' ? post.scheduledAt : proposedLocal(post?.tags);
      let at;
      try {
        if (local) at = zonedInstant(local, post.timeZone).getTime();
      } catch {
        /* A draft may have a legacy label. */
      }
      return {...entry, post, local, at};
    })
    .sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
  const planned = rows.filter(r => r.post?.status === 'scheduled').length;
  const measured = campaign.metric !== 'planned' && report ? totals(report, {postIds: rows.map(r => r.id)}) : null;
  const count =
    campaign.metric === 'planned' ? planned : measured?.entries ? measured[campaign.metric] : campaign.count;
  const dated = rows.filter(r => r.at);
  const first = dated[0]?.at,
    last = dated.at(-1)?.at;
  const percent = Math.round((count * 100) / campaign.target);
  const expected = dated.length ? (100 * dated.filter(r => r.at <= now).length) / dated.length : 0;
  const status =
    count >= campaign.target
      ? 'Ziel erreicht'
      : last && now > last
        ? 'Auswerten'
        : percent < expected - 15
          ? 'Prüfen'
          : first && now < first
            ? 'Vorbereitung'
            : 'Läuft';
  return {rows, planned, percent, count, status, first, last, measured};
}

// Review all proposals against one immutable snapshot before allowing a
// single planner write. No social delivery or credential APIs are called.
export function calendarBatch(posts, channels, ids, now = new Date()) {
  if (!ids.length || new Set(ids).size !== ids.length) throw Error('Bitte eindeutige Entwürfe auswählen.');
  const positions = new Map(posts.map((post, index) => [post.id, index]));
  const enabled = new Set(channels.filter(channel => channel.enabled).map(channel => channel.id));
  const requests = ids.map(id => {
    const post = posts[positions.get(id)];
    const local = proposedLocal(post?.tags);
    if (
      !local ||
      post.status !== 'draft' ||
      !post.channels.length ||
      post.channels.some(target => !enabled.has(target))
    )
      throw Error('Bitte Entwurf, Kanäle und Termin prüfen.');
    return {post, zone: post.timeZone, targets: post.channels, local};
  });
  const slots = reviewPlanSlots({posts, channels, requests, now: now.getTime()});
  const result = [...posts];
  for (const [index, {post, local}] of requests.entries()) {
    if (slots[index].reason) throw Error((post.title || local) + ' · ' + slots[index].reason);
    const proposed = proposalTag(local);
    const next = {
      ...post,
      status: 'scheduled',
      scheduledAt: local,
      scheduledInstant: null,
      scheduleBinding: null,
      tags: post.tags.filter(t => t !== proposed),
      updatedAt: now.toISOString()
    };
    const errors = validatePost(next, now);
    if (errors.length) throw Error(errors[0]);
    result[positions.get(post.id)] = next;
  }
  return result;
}
