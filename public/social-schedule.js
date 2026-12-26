import {scheduleIssueMessage,scheduleTooSoon,watchScheduleDeadline} from './schedule-feedback.js';

// Older previews have no reason code. A reason is never valid on a receipt,
// a standalone post, or a preview that permits scheduling.
export function readScheduleIssue(data) {
  if (!Object.hasOwn(data,'scheduleIssue')) return data.hourly===true && data.canSchedule===true?{hourly:true}:{};
  const {scheduleIssue,state,scheduledAt,canSchedule} = data;
  if (state !== 'review' || !scheduledAt || canSchedule !== false || !scheduleIssueMessage(scheduleIssue)) {
    throw Error('SOCIAL_UNAVAILABLE');
  }
  return {scheduleIssue};
}

export function showSocialTime(element,value,timeZone) {
  element.hidden = !value;
  if (!value) return;
  const time = element.querySelector('time');
  time.dateTime = value;
  time.textContent = new Intl.DateTimeFormat('de-DE',{day:'2-digit',month:'short',year:'numeric',
    hour:'2-digit',minute:'2-digit',timeZone,timeZoneName:'short'}).format(new Date(value));
  if (element.id === 'slot') time.textContent += ' · '+timeZone;
}

export function createSocialSchedule(get,postId) {
  const publish = get('publish'), schedule = get('schedule'), queue = get('schedule-queue');
  const confirmation = get('publish-confirmation'), hint = get('unavailable');
  const queueHref = typeof postId === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(postId) ? '/#queue?post='+postId : null;
  let current,stopWatching,disabled = true,blocked = false,confirming = false;

  function setDisabled(value) {
    disabled = value;
    publish.disabled = get('publish-confirm').disabled = disabled || !current;
    schedule.disabled = disabled || !current?.canSchedule || blocked;
  }
  function feedback(code) {
    const focused = schedule.ownerDocument.activeElement === schedule;
    blocked = !!code;
    hint.textContent = scheduleIssueMessage(code);
    hint.hidden = !code;
    get('slot').classList.toggle('has-issue',!!code);
    schedule.hidden = !current.canSchedule || blocked;
    queue.hidden = !code || !queueHref;
    if (!queue.hidden) queue.href = queueHref;
    get('queue').hidden = !queue.hidden && !confirming;
    setDisabled(disabled);
    if (focused && blocked) (queue.hidden ? get('queue') : queue).focus();
  }
  function clear() {
    stopWatching?.();
    stopWatching = current = null;
    confirming = false;
    get('queue').hidden = get('review-actions').hidden = false;
    queue.hidden = confirmation.hidden = true;
    queue.removeAttribute('href');
    setDisabled(true);
  }
  function review(data) {
    clear();
    current = data;
    showSocialTime(get('slot'),data.scheduledAt,data.timezone);
    if (data.hourly && data.canSchedule) get('slot').querySelector('time').textContent += ' · Cloud-Versand zur ersten vollen Stunde ab diesem Termin';
    publish.classList.toggle('primary',!data.scheduledAt);
    feedback(data.scheduledAt && !data.canSchedule ? data.scheduleIssue ?? 'unavailable' : undefined);
    if (data.canSchedule) stopWatching = watchScheduleDeadline(data.scheduledAt,() => feedback('too_soon'));
  }
  function confirm(open) {
    confirming = open;
    confirmation.hidden = !open;
    get('review-actions').hidden = open;
    get('queue').hidden = !queue.hidden && !open;
    get(open ? 'publish-back' : 'publish').focus();
  }
  function back() {
    if (confirming) confirm(false);
  }
  get('publish-back').addEventListener('click',back);

  // A sleeping tab can delay the timer. Recheck on focus and before every approval.
  function recheck() {
    if (current?.canSchedule && !blocked && scheduleTooSoon(current.scheduledAt)) feedback('too_soon');
  }
  function approve(action,confirmed) {
    if (disabled || !current) return false;
    recheck();
    if (action === 'schedule') return current.canSchedule && !blocked && !confirming;
    if (action !== 'publish') return false;
    if (!current.scheduledAt) return !confirmed;
    if (confirmed) return confirming;
    if (!confirming) confirm(true);
    return false;
  }
  // Only for a definitive refusal before scheduling. Never offer another
  // dispatch when the outcome of an earlier request is unknown.
  function refused() {
    const error = get('error');
    error.append(get('slot').querySelector('time').cloneNode(true));
    if (!queueHref) return;
    const link = queue.cloneNode(true);
    link.removeAttribute('id');
    link.href = queueHref;
    link.hidden = false;
    get('queue').hidden = true;
    error.append(link);
    link.focus();
  }
  return {review,clear,setDisabled,approve,back,recheck,refused};
}
