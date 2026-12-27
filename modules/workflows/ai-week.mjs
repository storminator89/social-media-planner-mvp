import {dateKeyAt, resolveLocalTime, withCivilTimeCache} from './workflows.mjs';

const dayMs = 86400000;
const dayAt = stamp => new Date(stamp).toISOString().slice(0, 10);
const stamp = day => Date.parse(day + 'T00:00:00Z');
const localInstant = (local, zone) =>
  Date.parse(resolveLocalTime(local.slice(0, 10), local.slice(11), zone, 'reject').instant);

// Older drafts encode a calendar suggestion as a label. Reserve only the
// exact machine format, so ordinary user labels survive planning unchanged.
const labelPattern = /^Vorschlag (\d{4}-\d\d-\d\d) (\d\d:\d\d)$/;
export const proposalLabel = value => typeof value === 'string' && labelPattern.test(value);
export const proposalTag = local => 'Vorschlag ' + local.replace('T', ' ');
export function proposedLocal(tags) {
  const match = tags?.find(proposalLabel)?.match(labelPattern);
  if (match) return match[1] + 'T' + match[2];
}

export function nextMonday(now, zone) {
  const day = stamp(dateKeyAt(now, zone));
  return dayAt(day + (7 - ((new Date(day).getUTCDay() + 6) % 7)) * dayMs);
}

// A persisted booking must resolve. A malformed draft suggestion is just
// a label and must not hide an otherwise available slot.
function bookingTime(post) {
  const zone = post.timeZone ?? post.timezone;
  if (post.status === 'scheduled' || post.stage === 'planned') {
    const value = post.scheduledInstant || post.scheduledAt;
    const at = value?.length === 16 ? localInstant(value, zone) : Date.parse(value);
    if (!Number.isFinite(at)) throw Error('Vorhandenen Termin prüfen.');
    return at;
  }
  if (post.status === 'draft' || post.stage === 'draft') {
    const local = proposedLocal(post.tags);
    if (local)
      try {
        return localInstant(local, zone);
      } catch {
        return null;
      }
  }
  return null;
}

function calendarBookings(posts, targets) {
  const busy = new Map(targets.map(id => [id, []]));
  for (const post of posts) {
    const ids = (post.channels ?? post.variants.map(v => v.channelId)).filter(id => busy.has(id));
    if (!ids.length) continue;
    const at = bookingTime(post);
    if (at !== null) for (const id of ids) busy.get(id).push({post, at});
  }
  return busy;
}

// Resolve existing bookings once for the whole review. An existing draft
// holds its own proposed time. Ignore that exact object only, so two drafts
// proposed for the same channel and instant still conflict. New candidates
// reserve a slot for later rows only after every target has accepted it.
export function reviewPlanSlots({posts, channels, requests, now = Date.now()}) {
  return withCivilTimeCache(() => {
    const rules = new Map(channels.map(channel => [channel.id, channel]));
    const targets = [...new Set(requests.flatMap(row => row.targets))];
    const busy = calendarBookings(posts, targets);
    return requests.map(({local, zone, targets, post}) => {
      let at;
      try {
        at = localInstant(local, zone);
      } catch {
        return {local, reason: 'Zeitumstellung'};
      }
      if (at <= now) return {local, reason: 'Vergangen'};
      for (const id of targets) {
        const channel = rules.get(id);
        const rule = channel?.postingSchedule;
        if (channel?.enabled === false || rule?.paused) return {local, reason: 'Kanal pausiert', id};
        const gap = (rule?.minimumGapMinutes ?? 0) * 60000;
        const times = busy.get(id);
        if (times.some(t => (!post || t.post !== post) && t.at === at)) return {local, reason: 'Belegt', id};
        if (gap && times.some(t => (!post || t.post !== post) && Math.abs(t.at - at) < gap))
          return {local, reason: 'Mindestabstand', id};
      }
      if (!post) for (const id of targets) busy.get(id).push({post: null, at});
      return {local, reason: null};
    });
  });
}

export function freePlanSlots({posts, channels, zone, targets, dates, now = Date.now()}) {
  return reviewPlanSlots({posts, channels, now, requests: dates.map(local => ({local, zone, targets}))});
}

export function weekDates(start, days, time) {
  const first = stamp(start);
  const dates = [];
  for (let i = 0; i < 7; i++) {
    const current = first + i * dayMs;
    if (days.includes(new Date(current).getUTCDay())) dates.push(dayAt(current) + 'T' + time);
  }
  return dates;
}
