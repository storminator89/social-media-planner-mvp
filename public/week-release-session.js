import {publicationRecordHref, publicationRecords} from './publication-records.js';
import {scheduleTooSoon, scheduleIssueMessage} from './schedule-feedback.js';

const stale = 'Plan oder Konto geändert. Bitte neu laden.';
const expired = 'Vorschau abgelaufen. Bitte erneut prüfen.';
const receipt = (row, id) =>
  publicationRecordHref({
    provider: row.provider,
    id,
    source: ['facebook', 'instagram'].includes(row.provider) ? 'schedule' : 'social'
  });

async function limited(rows, operation, signal) {
  let index = 0;
  async function next() {
    while (!signal.aborted && index < rows.length) await operation(rows[index++]);
  }
  await Promise.all(Array.from({length: Math.min(rows.length, 3)}, next));
}

export function releaseCounts(rows) {
  const count = fn => rows.filter(fn).length;
  return {
    total: rows.length,
    posts: new Set(rows.map(row => row.postId)).size,
    ready: count(row => row.state === 'ready'),
    selected: count(row => row.state === 'ready' && row.selected),
    approved: count(row => row.state === 'scheduled'),
    published: count(row => row.state === 'published'),
    manual: count(row => row.state === 'manual'),
    waiting: count(row => row.state === 'loading'),
    issues: count(row => ['blocked', 'pending', 'choose', 'cancelled', 'draft'].includes(row.state)),
    attempted: count(row => row.attempted),
    accepted: count(row => row.attempted && ['scheduled', 'published'].includes(row.state)),
    unknown: count(row => row.attempted && row.state === 'pending'),
    saving: count(row => row.state === 'saving')
  };
}

// Reconcile a lost HTTP response by exact receipt, never by title, destination
// alone or a fresh write. Another tab may have reserved a different job.
function reconcile(rows, snapshot) {
  if (snapshot?.phase !== 'ready') return;
  const records = publicationRecords(snapshot);
  for (const row of rows) {
    if (row.state !== 'pending' || !row.attempted) continue;
    const match = records.find(
      r =>
        r.id === row.review.id &&
        r.provider === row.provider &&
        r.postId === row.postId &&
        r.channelId === row.channelId &&
        r.scheduledAt === row.item.scheduledAt &&
        r.timezone === row.item.timezone &&
        r.targetLabel === row.review.targetLabel &&
        r.sourceMatches !== false
    );
    if (match && ['scheduled', 'published'].includes(match.state))
      Object.assign(row, {state: match.state, message: ''});
  }
}

function timeProblem(row, time) {
  if (!Number.isSafeInteger(time) || time < 0 || row.review.expiresAtMs <= time) return expired;
  const native = row.review.nativeFacebook === true;
  if (scheduleTooSoon(row.item.scheduledAt, time, native))
    return scheduleIssueMessage(native ? 'facebook_too_soon' : 'too_soon');
}

function block(row, message, action = 'queue') {
  Object.assign(row, {state: 'blocked', selected: false, message, action});
}

// The only writable objects are the sealed provider reviews held in memory.
// Rows passed to the renderer never include a review ID or a target credential.
export function createWeekSession(
  rows,
  {pickers = [], preview, approve, current, readBack, onChange, now = Date.now}
) {
  let phase = 'idle',
    timer,
    changed = false;
  const controller = new AbortController();
  const {signal} = controller;
  const targets = new Map(pickers.map(p => [p.provider, p]));
  const draw = () =>
    onChange({
      phase,
      counts: releaseCounts(rows),
      pickers: pickers.map(({provider, label, value, options, more, hint}) => ({
        provider,
        label,
        value,
        hint,
        more: !!more,
        options: options.map(({id, name}) => ({id, name}))
      })),
      rows: rows.map(({review, item, ...row}) => ({
        ...row,
        hourly: review?.hourly === true,
        native: review?.nativeFacebook === true,
        board: review?.board?.name
      }))
    });

  function recheck() {
    if (phase !== 'ready') return false;
    clearTimeout(timer);
    let ok = true,
      next = Infinity;
    const time = now(),
      valid = current();
    for (const row of rows) {
      if (row.state !== 'ready') continue;
      const issue = valid ? timeProblem(row, time) : stale;
      if (issue) {
        block(row, issue, 'refresh');
        ok = false;
      } else
        next = Math.min(
          next,
          row.review.expiresAtMs,
          Date.parse(row.item.scheduledAt) - (row.review.nativeFacebook ? 11 : 1) * 60000 + 1
        );
    }
    if (Number.isFinite(next)) timer = setTimeout(recheck, Math.min(2147483647, next - time));
    if (!ok) draw();
    return ok && valid;
  }

  async function inspect(row) {
    const picker = targets.get(row.provider);
    const target = picker?.options.find(option => option.id === picker.value);
    if (picker && !target) {
      Object.assign(row, {state: 'choose', message: picker.label + ' wählen.', action: 'choose'});
      return;
    }
    try {
      const review = await preview(row.item, {signal, now, target});
      if (signal.aborted) return;
      if (!review?.targetLabel || !Number.isSafeInteger(review.expiresAtMs) || !receipt(row, review.id))
        throw Error('Vorschau nicht bestätigt.');
      if (rows.some(other => other !== row && other.review?.id === review.id)) {
        for (const other of rows)
          if (other.review?.id === review.id) block(other, 'Doppelter Beleg. Bitte neu prüfen.', 'refresh');
        throw Error('Doppelter Beleg. Bitte neu prüfen.');
      }
      row.review = review;
      row.targetLabel = review.targetLabel;
      const issue = review.issue || timeProblem(row, now());
      if (issue) block(row, issue);
      else Object.assign(row, {state: 'ready', selected: !row.excluded, action: 'edit'});
    } catch (error) {
      if (!signal.aborted) block(row, error?.message || 'Prüfung fehlgeschlagen.');
    }
    if (!signal.aborted) draw();
  }

  async function check(list) {
    phase = 'checking';
    clearTimeout(timer);
    for (const row of list)
      Object.assign(row, {
        review: null,
        state: 'loading',
        selected: false,
        action: null,
        message: '',
        targetLabel: ''
      });
    draw();
    await limited(list, inspect, signal);
    if (signal.aborted) return;
    phase = 'ready';
    recheck();
    draw();
  }

  async function start() {
    if (phase !== 'idle') return;
    await check(rows.filter(row => row.item));
  }

  async function chooseTarget(provider, value) {
    const picker = targets.get(provider);
    if (
      phase !== 'ready' ||
      !picker ||
      !current() ||
      value === picker.value ||
      (value !== '' && !picker.options.some(option => option.id === value))
    )
      return;
    picker.value = value;
    await check(rows.filter(row => row.item && row.provider === provider));
  }

  async function moreBoards() {
    const picker = targets.get('pinterest');
    if (phase !== 'ready' || !picker?.more || !current()) return;
    phase = 'checking';
    draw();
    try {
      await picker.more(signal);
    } catch {
      picker.more = null;
      picker.options = [];
      picker.value = '';
      picker.hint = 'Pinnwände erneut prüfen.';
      for (const row of rows) if (row.item && row.provider === 'pinterest') block(row, picker.hint, 'refresh');
    }
    if (signal.aborted) return;
    phase = 'ready';
    recheck();
    draw();
  }

  function select(index, selected) {
    if (phase !== 'ready' || typeof selected !== 'boolean' || !recheck()) return;
    for (const [i, row] of rows.entries()) {
      if (row.state === 'ready' && (index === null || i === index)) {
        row.selected = selected;
        row.excluded = !selected;
      }
    }
    draw();
  }

  async function confirm() {
    if (!recheck()) return;
    const selected = rows.filter(row => row.state === 'ready' && row.selected);
    if (!selected.length) return;
    clearTimeout(timer);
    phase = 'saving';
    changed = true;
    for (const row of rows) {
      if (row.state === 'ready') row.state = row.selected ? 'saving' : 'skipped';
      if (row.state === 'saving') row.attempted = true;
    }
    draw();
    await limited(
      selected,
      async row => {
        const issue = current() ? timeProblem(row, now()) : stale;
        if (issue) block(row, issue, 'refresh');
        else {
          let result;
          try {
            result = await approve(row.item, row.review, {now});
          } catch {
            /* A lost receipt is not a refusal. */
          }
          if (result?.state === 'blocked') block(row, result.message || 'Termin nicht freigegeben.');
          else {
            row.href = receipt(row, row.review.id);
            if (result?.state === 'scheduled') row.state = 'scheduled';
            else Object.assign(row, {state: 'pending', message: 'Bestätigung fehlt. Beleg prüfen.'});
          }
        }
        draw();
      },
      signal
    );
    if (rows.some(row => row.attempted && row.state === 'pending')) {
      try {
        reconcile(rows, await readBack?.(signal));
      } catch {
        /* Leave the original receipt open for inspection. */
      }
    }
    phase = 'done';
    draw();
  }

  function close() {
    if (phase === 'saving') return false;
    clearTimeout(timer);
    phase = 'closed';
    controller.abort();
    return true;
  }
  return {
    start,
    confirm,
    select,
    chooseTarget,
    moreBoards,
    close,
    recheck,
    get changed() {
      return changed;
    },
    get saving() {
      return phase === 'saving';
    }
  };
}
