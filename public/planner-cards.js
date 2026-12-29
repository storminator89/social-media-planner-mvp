import {escapeText as esc} from './html.js';
import {renderActivity} from './calendar-activity.js';
import {actionIcon as icon} from './takt-icons.js';
import {renderPlanningHint} from './planning-guidance.js';
import {renderQueueDeliveryGroup, queueCalendarDay, queuePriorityAvailable} from './channel-queue.js';
import {calendarTime, planningStatus} from './calendar-model.js';
import {effectiveText, hasTextVariant, variantCount} from './variants.js';
import {displayTitle} from './model.js';
import {byLocalDay, channelName, dateLabel, platform, postLabels, stack} from './planner-presentation.js';

function proposalCard(post) {
  const names = post.channels.map(channelName).join(' · ');
  return `<button type="button" data-proposal="${esc(post.id)}"><small>${esc(post.calendarTime.local.slice(11, 16))} · Entwurf</small>
    <strong>${esc(post.title || displayTitle(post))}</strong><small>${esc(names)}</small></button>`;
}

// Each render captures a single channel, zone and filter selection. Rendering
// a calendar, a queue or a draft list never changes the active editor.
export function createPostCards({
  state,
  view,
  zone,
  channel = 'all',
  query = '',
  postTag = '',
  calendarStatus = 'all',
  cover,
  deliveryBadges,
  held,
  emptyState,
  isPreservedOriginalCopy = () => false,
  scheduleNeedsReview
}) {
  const isQueue = view === 'queue';
  const isCalendar = view === 'calendar';
  function badge(post, delivery) {
    if (delivery) return delivery.html;
    const status = planningStatus(post, {needsReview: scheduleNeedsReview(post)});
    return `<span class="status ${status.kind}" title="Planungsstatus · kein Veröffentlichungsnachweis">${status.label}</span>`;
  }
  function shownTime(post) {
    return post.calendarTime || calendarTime(post, zone);
  }

  function dragAttributes(post) {
    return held?.has(post.id) ? '' : `draggable="true" data-calendar-post="${esc(post.id)}"`;
  }
  function deliveryInfo(post) {
    return !isQueue && post.status === 'scheduled' && deliveryBadges?.(post);
  }
  function appointmentAction(post) {
    const title = esc(post.calendarTitle ?? displayTitle(post));
    if (held?.has(post.id)) {
      return `<button type="button" class="calendar-reschedule" title="Versand ansehen" data-week-receipt="${esc(post.id)}" data-week-day="${esc(shownTime(post).local.slice(0,10))}" aria-haspopup="dialog" aria-controls="week-release" aria-label="Versand für ${title} ansehen">${icon('eye')}Versand ansehen</button>`;
    }
    return `<button type="button" class="calendar-reschedule" title="Termin verschieben" data-reschedule-post="${esc(post.id)}" aria-label="${title} verschieben">${icon('calendar')}Verschieben</button>`;
  }
  function calendarContext(post) {
    const t = shownTime(post);
    return t && t.sourceZone !== zone
      ? `<span class="calendar-source-time">Original: ${esc(t.sourceLocal.slice(0, 10))} · ${esc(t.sourceLocal.slice(11))} ${esc(t.sourceZone)}</span>`
      : '';
  }

  function postLabelDescription(post, needsReview = scheduleNeedsReview(post)) {
    return `${needsReview ? ', Termin prüfen' : ''}${post.tags?.length ? `, Labels: ${post.tags.join(', ')}` : ''}`;
  }

  function postCard(post, occurrence = null, editedAt = null) {
    if (post.suggested) return proposalCard(post);
    if (post.status === 'activity') return renderActivity(post);
    const draft = post.status === 'draft',
      original = draft && isPreservedOriginalCopy(post.id),
      title = draft && post.title?.trim();
    const clock = draft ? '' : shownTime(post)?.local.slice(11, 16);
    const updated =
      draft && editedAt?.format && Number.isFinite(Date.parse(post.updatedAt))
        ? editedAt.format(new Date(post.updatedAt))
        : '';
    const targets = post.calendarChannels ?? post.channels;
    const selected = isCalendar && channel === 'all' && targets.length === 1 ? targets[0] : channel;
    const content = post.calendarText ?? (selected === 'all' ? post.text : effectiveText(post, selected));
    const variants = post.calendarChannels
      ? post.calendarChannels.filter(id => hasTextVariant(post, id)).length
      : variantCount(post);
    const preview = content || (!title ? (post.calendarTitle ?? displayTitle(post)) : '');
    const deliveryStatus = deliveryInfo(post);
    const footer = `<div class="post-card-footer">
      ${draft ? '' : badge(post, deliveryStatus)}
      ${variants && (!isCalendar || targets.length > 1) ? `<span class="variant-count" title="${variants} individuelle Kanaltexte">${icon('layers')}${variants}</span>` : ''}
      ${draft ? `<span class="draft-continue">${icon('edit')} Bearbeiten</span>` : ''}
    </div>`;
    const editor = `<button class="post-card" data-post-id="${esc(post.id)}" ${typeof occurrence === 'string' ? `data-draft-occurrence="${esc(occurrence)}" ` : ''}${isCalendar ? dragAttributes(post) : ''} ${(deliveryStatus ? `aria-description="${esc(deliveryStatus.description)}"` : '')} aria-label="${title ? esc(title) + ', ' : ''}${original ? 'Original-Entwurf, ' : ''}${esc(post.calendarTitle ?? displayTitle(post))}, ${draft ? 'Entwurf' + (updated ? ', bearbeitet ' + esc(updated) : '') : `geplant ${esc(clock)} Uhr, ${esc(zone)}`}${esc(postLabelDescription(post))}">
    <div class="post-card-head">
      <span class="post-time" title="${draft ? 'Zuletzt bearbeitet · ' : ''}${esc(zone)}">${icon(draft ? 'edit' : 'clock')}${updated ? `<time datetime="${esc(post.updatedAt)}">${esc(updated)}</time>` : draft ? 'Entwurf' : esc(clock)}</span>
      ${post.status === 'draft' && !post.channels.length ? '<span class="draft-continue">Ohne Kanal</span>' : stack(post.calendarChannels ?? post.channels)}
    </div>
    ${cover(post)}${title ? `<strong class="post-card-title">${esc(title)}</strong>` : ''}${original ? '<span class="original-draft-badge">Original-Entwurf</span>' : ''}
    ${preview ? `<p class="post-card-text">${esc(preview)}</p>` : ''}${calendarContext(post)}${postLabels(post)}
    ${isCalendar ? '' : footer}
  </button>`;
    if (!isCalendar) return editor;
    return `<div class="calendar-post-wrap appointment">${editor}
      <div class="appointment-actions">${footer}${appointmentAction(post)}</div>
    </div>`;
  }

  function monthCard(p) {
    if (p.suggested) return proposalCard(p);
    if (p.status === 'activity') return renderActivity(p, 'month');
    const title = esc(p.calendarTitle ?? displayTitle(p));
    const time = esc(p.calendarTime.local.slice(11, 16));
    const needsReview = scheduleNeedsReview(p);
    const status = planningStatus(p, {needsReview});
    return `<div class="calendar-post-wrap month-post-wrap"><button class="month-post" ${dragAttributes(p)} data-post-id="${esc(p.id)}" aria-label="${title}, ${time} Uhr ${esc(zone)}, ${status.label}${esc(postLabelDescription(p, needsReview))}" title="${title} · ${status.label}">${needsReview ? '<span class="schedule-review-badge" aria-label="Termin prüfen">!</span>' : ''}${platform((p.calendarChannels ?? p.channels)[0], 'tiny')}<span>${time} ${title}</span></button>${appointmentAction(p)}</div>`;
  }

  function agendaRow(post, renderDelivery) {
    if (post.suggested) return proposalCard(post);
    if (post.status === 'activity') return renderActivity(post, 'list');
    const delivery = isQueue ? renderDelivery(post) : '';
    const context = delivery
      ? ''
      : (post.calendarChannels ?? post.channels).map(channelName).filter(Boolean).join(' · ');
    const descriptionId = esc('planning-hint-' + post.id);
    const deliveryStatus = deliveryInfo(post);
    const time = post.calendarTime.local.slice(11, 16);
    const title = (isQueue && post.title?.trim()) || post.calendarTitle || displayTitle(post);
    const editor = `<button class="agenda-post" data-post-id="${esc(post.id)}" ${isQueue ? `aria-describedby="${descriptionId}"` : (deliveryStatus ? `aria-description="${esc(deliveryStatus.description)}"` : '')} aria-label="${esc(title)}, ${esc(time)} Uhr, ${esc(zone)}${esc(postLabelDescription(post))}"><span class="agenda-time">${esc(time)}</span>${cover(post, 'agenda-cover')}<div class="agenda-body"><strong>${esc(title)}</strong>${context ? `<p>${esc(context)}</p>` : ''}${calendarContext(post)}${postLabels(post)}${isQueue ? renderPlanningHint(post, state.channels, {compact: true}) : ''}</div>${delivery ? '' : stack(post.calendarChannels ?? post.channels)}${badge(post, deliveryStatus)}${icon('chevron-right')}</button>`;
    if (isQueue) {
      const priority = queuePriorityAvailable(state, post, channel)
        ? `<button type="button" class="button subtle queue-priority-action" data-queue-priority="${esc(post.id)}" aria-label="${esc(title)} priorisieren">Priorisieren</button>`
        : '';
      if (!delivery && !priority) return editor;
      const actions = delivery ? renderQueueDeliveryGroup(post, delivery) : '';
      return `<article class="queue-planned-card">${editor}<div class="queue-planned-actions">${actions}${priority}</div></article>`;
    }
    if (!isCalendar) return editor;
    return `<div class="calendar-post-wrap">${editor}${appointmentAction(post)}</div>`;
  }

  function renderAgenda(posts, {renderDelivery = () => ''} = {}) {
    if (!posts.length) {
      const filtered =
        query ||
        channel !== 'all' ||
        postTag !== '' ||
        ((isCalendar || view === 'list') && calendarStatus !== 'all');
      return emptyState(
        filtered ? 'Keine passenden Beiträge' : 'Keine geplanten Beiträge',
        filtered ? 'clear-filters' : 'new-post',
        filtered ? 'Filter zurücksetzen' : 'Beitrag erstellen'
      );
    }

    const grouped = byLocalDay(posts);
    return `<div class="agenda-list">${[...grouped]
      .map(([key, entries]) => {
        const date = new Date(`${key}T12:00`);
        const dayLabel = dateLabel(date, {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          ...(isQueue ? {year: 'numeric'} : {})
        });
        const dayTitle =
          view === 'list'
            ? `<button type="button" class="agenda-open-day" data-open-day="${esc(key)}" aria-label="${esc(dayLabel)} im Kalender öffnen">${icon('calendar')}${esc(dayLabel)}${icon('chevron-right')}</button>`
            : esc(dayLabel);
        const heading = `<h3 class="agenda-day">${dayTitle}<span>${entries.length} ${entries.length === 1 ? 'Beitrag' : 'Beiträge'}</span></h3>`;
        const jump =
          isQueue && queueCalendarDay(key)
            ? `<button type="button" class="button subtle queue-calendar-jump" data-action="queue-calendar" data-queue-day="${esc(key)}" aria-label="${esc(dateLabel(date, {day: 'numeric', month: 'long', year: 'numeric'}))} im Kalender öffnen">${icon('calendar')}Im Kalender</button>`
            : '';

        const rows = entries.map(post => agendaRow(post, renderDelivery)).join('');
        return (isQueue ? `<div class="queue-day-heading">${heading}${jump}</div>` : heading) + rows;
      })
      .join('')}</div>`;
  }

  return {postCard, monthCard, renderAgenda};
}
