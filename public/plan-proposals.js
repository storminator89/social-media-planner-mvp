import {CHANNELS, addDays, dateKey, zonedInstant, validatePost, characterCount} from './model.js';
import {scheduleLocalTime, findNextPostingSlots} from './workflows/posting-schedules.mjs';
import {withCivilTimeCache} from './workflows/workflows.mjs';

import {freePlanSlots, proposedLocal, proposalTag} from './workflows/ai-week.mjs';

export function proposalTime(post, zone) {
  if (post?.status !== 'draft') return null;
  const local = proposedLocal(post.tags);
  if (!local) return null;
  try {
    const instant = zonedInstant(local, post.timeZone).toISOString();
    return {instant, local: scheduleLocalTime(instant, zone)};
  } catch {
    return null;
  }
}

// Use the channel's own zone but keep the approved editorial day in the
// planner. Do not shift untouched dates to a different week or channel.
export function channelAppointments({rows, targets, posts, channels, zone, now = Date.now()}) {
  return withCivilTimeCache(() => {
    const pool = posts.slice();
    const available = new Map(channels.map(c => [c.id, c]));
    return rows.map(({local, selected}) => {
      const day = local.slice(0, 10),
        times = {};
      const found = /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day + 'T12:00Z'));
      for (const id of targets) {
        const configured = !!available.get(id)?.postingSchedule?.slots.length;
        let matched = null;
        if (configured && found && available.get(id).enabled !== false) {
          const after = new Date(Date.parse(day + 'T00:00Z') - 24 * 3600000).toISOString();
          const slots = findNextPostingSlots(
            {posts: pool, channels, revision: 0},
            {
              channelIds: [id],
              postId: crypto.randomUUID(),
              after,
              displayTimezone: zone,
              limit: 64,
              horizonDays: 5
            }
          );
          // Exclude other unscheduled suggestions as well as firm bookings.
          const dates = slots.suggestions.filter(s => s.local.slice(0, 10) === day).map(s => s.local);
          matched = freePlanSlots({posts: pool, channels, targets: [id], zone, dates, now}).find(
            s => !s.reason
          )?.local;
        }
        const value = matched || local;
        times[id] = {value, source: matched ? 'slot' : configured ? 'unavailable' : 'original'};
        if (selected && value)
          pool.push({status: 'draft', channels: [id], timeZone: zone, tags: [proposalTag(value)]});
      }
      return times;
    });
  });
}

export function validateAppointments({rows, targets, posts, channels, zone, now = Date.now()}) {
  const dates = rows.filter(r => r.selected).map(r => r.local);
  for (const local of dates) zonedInstant(local, zone);
  const blocked = freePlanSlots({posts, channels, zone, targets, dates, now}).find(r => r.reason);
  if (blocked) {
    const name = CHANNELS.find(c => c.id === blocked.id)?.name;
    throw Error([name, blocked.local.replace('T', ' '), blocked.reason].filter(Boolean).join(' · '));
  }
}

export function planDates(start, weeks, days, time) {
  const first = new Date(start + 'T12:00');
  return Array.from({length: weeks * 7}, (_, i) => addDays(first, i))
    .filter(date => days.includes(date.getDay()))
    .map(date => dateKey(date) + 'T' + time);
}

export function channelBatches(rows, targets) {
  const tasks = [];
  for (const id of targets) {
    const missing = rows.filter(r => r.selected && !Object.hasOwn(r.variantTexts ?? {}, id));
    while (missing.length) tasks.push({id, batch: missing.splice(0, 5)});
  }
  return tasks;
}

export function planDrafts(rows, channels, zone, posts, now = new Date()) {
  const occupied = new Map(),
    texts = new Set();
  const byId = new Map(CHANNELS.map(channel => [channel.id, channel]));
  for (const p of posts) {
    const instant =
      proposalTime(p, zone)?.instant ||
      (p.status === 'scheduled'
        ? p.scheduledInstant || zonedInstant(p.scheduledAt, p.timeZone).toISOString()
        : null);
    if (instant) {
      const at = Date.parse(instant);
      if (!occupied.has(at)) occupied.set(at, []);
      occupied.get(at).push(...p.channels);
    }
  }

  return rows
    .filter(r => r.selected)
    .map(row => {
      const {local, title, text, media} = row,
        i = rows.indexOf(row);
      const variantTexts = {};
      const instant = zonedInstant(local, zone).getTime(),
        stamp = now.toISOString();
      const fail = reason => {
        throw Error('Beitrag ' + (i + 1) + ' · ' + reason);
      };
      if (instant <= now.getTime()) fail('Wähle einen zukünftigen Termin.');
      if (occupied.get(instant)?.some(id => channels.includes(id)))
        fail('Termin auf diesem Kanal bereits belegt.');
      occupied.set(instant, channels);
      if (!title.trim() || !text.trim()) fail('Titel und Text ergänzen.');
      for (const id of channels) {
        const target = byId.get(id);
        if (!target) fail('Kanal fehlt.');
        const own = Object.hasOwn(row.variantTexts ?? {}, id);
        const value = (own ? row.variantTexts[id] : text).trim();
        if (!value) fail(target.name + ' · Text ergänzen.');
        if (characterCount(value) > target.limit) fail(target.name + ' · maximal ' + target.limit + ' Zeichen.');
        if (own) variantTexts[id] = value;
      }
      const alt = row.alt?.trim();
      if (!media && row.wantsImage) fail('Bitte Bild erstellen oder Auswahl aufheben.');
      if (media && !alt) fail('Bitte den Alternativtext ergänzen.');
      if (texts.has(text.trim())) fail('Doppelter Beitrag.');
      texts.add(text.trim());
      const draft = {
        id: crypto.randomUUID(),
        title: title.trim(),
        text: text.trim(),
        channels: [...channels],
        status: 'draft',
        tags: [
          proposalTag(local),
          ...(row.evidence?.phase && row.evidence.topic && row.evidence.topic.length <= 52
            ? ['Thema · ' + row.evidence.topic]
            : [])
        ],
        variantTexts,
        mediaItems: media ? [{...media, alt}] : [],
        cover: null,
        scheduledAt: null,
        scheduledInstant: null,
        scheduleBinding: null,
        timeZone: zone,
        createdAt: stamp,
        updatedAt: stamp
      };
      const errors = validatePost(draft);
      if (errors.length) fail(errors[0]);
      return draft;
    });
}

export function reviewDrafts({rows, targets, zone, posts, channels, separate, now = new Date()}) {
  const selected = rows.filter(row => row.selected);
  const items = [];
  for (const ids of separate ? targets.map(id => [id]) : [targets]) {
    const id = ids[0];
    const prepared = separate
      ? rows.map(row => ({
          ...row,
          local: row.appointments?.[id]?.value,
          text: row.variantTexts?.[id] ?? row.text,
          variantTexts: {}
        }))
      : rows;
    try {
      validateAppointments({rows: prepared, targets: ids, posts, channels, zone, now: now.getTime()});
      const drafts = planDrafts(prepared, ids, zone, posts, now);
      drafts.forEach((draft, i) => items.push({draft, source: selected[i]}));
    } catch (error) {
      const name = separate ? CHANNELS.find(c => c.id === id)?.name : null;
      throw Error(name && !error.message.startsWith(name) ? name + ' · ' + error.message : error.message);
    }
  }
  return items;
}
