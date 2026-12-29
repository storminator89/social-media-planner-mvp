import {escapeText as esc} from './html.js';
import {actionIcon as icon, channelIconName} from './takt-icons.js';
import {addDays, dateKey} from './model.js';
import {createDeliveryStatus} from './week-release-model.js';

const states = {
  waiting: ['Freigabe offen', 'clock'],
  loading: ['Prüfung', 'refresh'],
  ready: ['Bereit', 'check-circle'],
  choose: ['Ziel wählen', 'link'],
  draft: ['Entwurf', 'file'],
  manual: ['Manuell', 'edit'],
  saving: ['Wird freigegeben', 'clock'],
  scheduled: ['Freigegeben', 'check-circle'],
  published: ['Veröffentlicht', 'check'],
  skipped: ['Ausgelassen', 'pause'],
  blocked: ['Blockiert', 'alert'],
  pending: ['Status offen', 'help'],
  cancelled: ['Storniert', 'x']
};
const actions = {
  edit: 'Bearbeiten',
  queue: 'Queue',
  connections: 'Verbinden',
  refresh: 'Neu prüfen',
  choose: 'Auswählen'
};
const longDay = new Intl.DateTimeFormat('de-DE', {weekday: 'long', day: 'numeric', month: 'long'});
const compact = new Intl.DateTimeFormat('de-DE', {day: 'numeric', month: 'short', year: 'numeric'});
const shortDay = new Intl.DateTimeFormat('de-DE', {weekday: 'short'});
const count = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const rowTitle = row =>
  [row.name, row.local.slice(11, 16), row.title || row.text.slice(0, 66)].filter(Boolean).join(' · ');
const validMedia = file =>
  /^[A-Za-z0-9_-]{1,100}$/.test(file?.id || '') && file.url === '/api/planner/media/' + file.id;

export function weekReviewButton(full = false) {
  return `<button type="button" class="button week-trigger" data-review-week aria-haspopup="dialog" aria-controls="week-release">
    ${icon('check-circle')}${full ? 'Ganze Woche prüfen' : 'Woche prüfen'}</button>`;
}

export function calendarDeliveryBadges(plan, snapshot, channel) {
  if (snapshot?.phase !== 'ready' || snapshot.plannerState !== plan) return;
  const status = createDeliveryStatus(plan, snapshot);
  return post => {
    const ids = (post.calendarChannels ?? post.channels).filter(id => channel === 'all' || channel === id);
    const entries = ids.map(id => status(post, id));
    const same = entries.length > 0 && entries.every(entry => entry.state === entries[0].state);
    const badges = (same ? entries.slice(0, 1) : entries).map(entry => {
      const [label, symbol] = states[entry.state];
      const title = (same ? entries : [entry])
        .map(e => [e.name, label, e.message].filter(Boolean).join(' · '))
        .join(' / ');
      return `<span data-week-state="${entry.state}" title="${esc(title)}" aria-label="${esc(title)}">
        ${same ? icon(symbol) + '<span>' + label + '</span>' : icon(channelIconName(entry.provider)) + icon(symbol)}</span>`;
    });
    return {
      html: `<span class="week-deliveries">${badges.join('')}</span>`,
      description: entries.map(entry => entry.name + ' · ' + states[entry.state][0]).join(', ')
    };
  };
}

function mediaBody(file) {
  const media =
    file.type === 'video/mp4'
      ? `<video controls playsinline preload="none" aria-label="${esc(file.name)}" src="${esc(file.url)}"></video>`
      : `<img loading="lazy" src="${esc(file.url)}" alt="${esc(file.alt)}">`;
  return `<figure>${media}<figcaption><bdi>${esc(file.name)}</bdi>${file.alt ? ' · ' + esc(file.alt) : ''}</figcaption></figure>`;
}

function rowMarkup(row, index) {
  const files = row.media.filter(validMedia);
  const title = row.provider === 'pinterest' ? row.title : '';
  const thumbnail = files[0]?.type.startsWith('image/')
    ? `<img class="wr-thumb" loading="lazy" src="${esc(files[0].url)}" alt="">`
    : files.length
      ? `<span class="wr-thumb">${icon('video')}</span>`
      : '';
  const caption = title || row.text || files[0]?.name || row.title || 'Medienbeitrag';
  return `<li class="wr-row" data-week-row="${index}">
    <div class="wr-mark">
      <input type="checkbox" data-week-pick="${index}" aria-label="${esc(rowTitle(row))}" disabled>
      <span class="wr-result" aria-hidden="true"></span>
    </div>
    <div class="wr-main">
      <div class="wr-channel">${icon(channelIconName(row.provider))}<strong>${esc(row.name)}</strong>
        <time datetime="${esc(row.instant)}">${esc(row.local.slice(11, 16))}</time>
        <bdi class="wr-target"></bdi></div>
      <details class="wr-preview">
        <summary>${thumbnail}<bdi>${esc(caption)}</bdi>${icon('chevron-down')}</summary>
        <div>${title ? '<strong>' + esc(title) + '</strong>' : ''}<p dir="auto">${esc(row.text)}</p>${files.map(mediaBody).join('')}</div>
      </details>
      <div class="wr-note"></div>
    </div>
    <div class="wr-side"><span class="wr-state"></span><span class="wr-route"></span></div>
  </li>`;
}

function groupMarkup(rows) {
  let html = '',
    day;
  for (const [index, row] of rows.entries()) {
    if (row.day !== day) {
      if (day) html += '</ul></section>';
      day = row.day;
      const title = longDay.format(new Date(day + 'T12:00'));
      html += `<section class="wr-group" data-week-day="${esc(day)}"><h3 tabindex="-1">${esc(title)}</h3><ul>`;
    }
    html += rowMarkup(row, index);
  }
  return html
    ? html + '</ul></section>'
    : '<div class="wr-empty">' +
        icon('calendar') +
        '<strong>Keine Termine in dieser Woche</strong><button class="button subtle" type="button" data-week-plan>Zum Kalender</button></div>';
}

function dayStrip(week, entries) {
  const counts = new Map();
  for (const {day} of entries) counts.set(day, (counts.get(day) || 0) + 1);
  return Array.from({length: 7}, (_, i) => {
    const date = addDays(week.first, i),
      day = dateKey(date),
      n = counts.get(day) ?? 0;
    return `<button type="button" data-week-jump="${day}" ${n ? '' : 'disabled'}
      aria-label="${longDay.format(date)} · ${count(n, 'Beitrag', 'Beiträge')}">
      <span>${shortDay.format(date).replace('.', '')}</span><strong>${date.getDate()}</strong>
      ${n ? '<small>' + n + '</small>' : ''}</button>`;
  }).join('');
}

function pickerMarkup(picker) {
  return `<label class="wr-picker">${icon(channelIconName(picker.provider))}
    <span class="sr-only">${esc(picker.label)} für alle Varianten</span>
    <select aria-label="${esc(picker.label)} für alle Varianten" data-week-target="${picker.provider}">
      <option value="">${esc(picker.label)} wählen</option>
      ${picker.options.map(option => `<option value="${esc(option.id)}"${option.id === picker.value ? ' selected' : ''}>${esc(option.name)}</option>`).join('')}
    </select></label>${picker.more ? '<button type="button" class="button quiet" data-week-more>Weitere Pinnwände</button>' : ''}
    ${picker.hint ? '<small>' + esc(picker.hint) + '</small>' : ''}`;
}

function proposalsMarkup(proposals) {
  if (!proposals) return '';
  return `<div class="wr-proposals">${icon('calendar')}
    ${
      proposals.message
        ? `<span>${esc(proposals.message)}</span>`
        : `<span>Terminvorschläge · ohne Versand</span>
      <button type="button" class="button subtle" disabled data-week-drafts>${count(proposals.ids.length, 'Entwurf', 'Entwürfe')} einplanen</button>`
    }
    </div>`;
}

export function weekFrame(week, zone, entries, proposals) {
  return `<header class="wr-head">
    <div class="wr-title"><div><h2 tabindex="-1" id="week-release-title" autofocus>Wochenfreigabe</h2>
      <p>${compact.formatRange(week.first, week.last)} · ${esc(zone)}</p></div>
      <nav aria-label="Woche wählen">
        <button type="button" class="icon-button" data-week-step="-1" aria-label="Vorige Woche">${icon('chevron-left')}</button>
        <button type="button" class="icon-button" data-week-step="1" aria-label="Nächste Woche">${icon('chevron-right')}</button>
        <button type="button" class="icon-button" data-week-close aria-label="Schließen">${icon('x')}</button>
      </nav>
    </div>
    <div class="wr-days">${dayStrip(week, entries)}</div>
  </header>
  <div class="wr-scroll">
    ${proposalsMarkup(proposals)}
    <div class="wr-targets"></div>
    <div class="wr-overview" hidden><label><input type="checkbox" data-week-all>Alle auswählen</label>
      <span class="wr-totals"></span>
      <button type="button" class="wr-next" data-week-issue hidden></button></div>
    <div class="wr-list" aria-busy="true"><div class="wr-empty">${icon('refresh')}Konten und Termine werden geprüft …</div></div>
  </div>
  <footer>
    <div class="wr-footer-info"><strong role="status" aria-live="polite"></strong><small class="wr-detail"></small></div>
    <button class="icon-button" type="button" data-week-reload title="Neu prüfen" aria-label="Neu prüfen" hidden>${icon('refresh')}</button>
    <button class="button primary" type="button" data-week-confirm disabled>${icon('check-circle')}<span>Woche freigeben</span></button>
    <button class="button primary" type="button" data-week-finish hidden>${icon('check')}Fertig</button>
  </footer>`;
}

function updateRow(node, row, index, phase) {
  const editable = phase === 'ready' && row.state === 'ready';
  const check = node.querySelector('input');
  check.disabled = !editable;
  check.checked = row.selected;
  check.hidden = row.state !== 'ready';
  node.dataset.selected = String(row.selected);
  node.dataset.weekState = row.state;
  const [label, symbol] = states[row.state];
  const result = node.querySelector('.wr-result');
  result.hidden = !check.hidden;
  if (result.dataset.iconName !== symbol) {
    result.innerHTML = icon(symbol);
    result.dataset.iconName = symbol;
  }
  node.querySelector('.wr-state').textContent = label;
  const who = [
    row.targetLabel,
    row.board,
    row.native ? 'Direkt bei Facebook' : row.hourly ? 'Nächster Stundenlauf' : ''
  ].filter(Boolean);
  node.querySelector('.wr-target').textContent = who.join(' · ');
  const note = node.querySelector('.wr-note');
  note.textContent = row.message ?? '';
  const action = node.querySelector('.wr-route');
  const route =
    phase === 'saving' || row.state === 'skipped'
      ? ''
      : phase === 'done' && row.action === 'choose'
        ? `<button type="button" data-week-reload>${actions.refresh}${icon('refresh')}</button>`
        : row.href
          ? `<a href="${esc(row.href)}" aria-label="Beleg für ${esc(rowTitle(row))}">Beleg ${icon('arrow-right')}</a>`
          : actions[row.action]
            ? `<button type="button" data-week-action="${index}">${actions[row.action]}${icon('chevron-right')}</button>`
            : '';
  if (action.dataset.route !== route) {
    action.innerHTML = route;
    action.dataset.route = route;
  }
}

function updateFooter(dialog, phase, c, rows) {
  const done = phase === 'done',
    saving = phase === 'saving',
    checking = phase === 'checking';
  const info = dialog.querySelector('.wr-footer-info strong');
  const description = dialog.querySelector('.wr-detail');
  const primary = dialog.querySelector('[data-week-confirm]');
  const total = count(c.posts, 'Beitrag', 'Beiträge') + ' · ' + count(c.total, 'Kanalvariante', 'Kanalvarianten');
  const selected = rows.filter(r => r.state === 'ready' && r.selected);
  const hourly = selected.some(r => r.hourly);
  info.textContent = done
    ? c.accepted + ' von ' + c.attempted + ' freigegeben'
    : saving
      ? c.attempted - c.saving + ' von ' + c.attempted + ' geprüft'
      : checking
        ? 'Prüfe ' + (c.total - c.waiting) + ' von ' + c.total
        : c.ready
          ? c.selected + ' von ' + c.total + ' ausgewählt'
          : c.total
            ? total
            : 'Keine Beiträge';
  description.textContent = done
    ? c.unknown
      ? c.unknown + ' ohne Bestätigung. Belege prüfen.'
      : c.accepted === c.attempted
        ? 'Freigaben gespeichert.'
        : 'Offene Ziele einzeln prüfen.'
    : saving
      ? 'Bitte geöffnet lassen.'
      : checking
        ? total
        : hourly
          ? 'Einmaliger Versand beim ersten Stundenlauf ab Termin.'
          : c.selected
            ? 'Automatischer Versand zum Termin.'
            : c.ready
              ? 'Wähle mindestens eine Variante.'
              : c.issues
                ? 'Offene Ziele prüfen.'
                : c.approved
                  ? 'Versand bereits freigegeben.'
                  : '';
  const finished = done || !c.total || (phase === 'ready' && !c.ready);
  primary.hidden = finished;
  primary.disabled = phase !== 'ready' || !c.selected;
  primary.querySelector('span').textContent = saving
    ? 'Wird freigegeben …'
    : c.selected === c.total
      ? 'Woche freigeben'
      : 'Auswahl freigeben';
  dialog.querySelector('[data-week-finish]').hidden = !finished;
  dialog.querySelector('footer [data-week-reload]').hidden = !c.total || done || checking || saving;
}

export function weekRenderer(dialog) {
  const find = s => dialog.querySelector(s);
  let nodes, oldPickers;
  return ({phase, rows, counts: c, pickers}) => {
    if (!dialog.open) return;
    const saving = phase === 'saving';
    dialog.dataset.phase = phase;
    if (!nodes) {
      find('.wr-list').innerHTML = groupMarkup(rows);
      nodes = [...dialog.querySelectorAll('[data-week-row]')];
      find('.wr-list').setAttribute('aria-busy', 'false');
    }
    const key = JSON.stringify(pickers);
    find('.wr-targets').hidden = phase === 'done';
    const proposals = find('.wr-proposals');
    if (proposals) {
      proposals.hidden = phase === 'done';
      const plan = find('[data-week-drafts]');
      if (plan) plan.disabled = phase !== 'ready';
    }
    if (key !== oldPickers) {
      const focused = document.activeElement?.dataset.weekTarget;
      find('.wr-targets').innerHTML = pickers.map(pickerMarkup).join('');
      if (focused) find('[data-week-target="' + focused + '"]')?.focus({preventScroll: true});
      oldPickers = key;
    }
    const disable = phase !== 'ready';
    for (const node of dialog.querySelectorAll('[data-week-target],[data-week-more]')) node.disabled = disable;
    for (const node of dialog.querySelectorAll('[data-week-close],[data-week-step]')) node.disabled = saving;
    find('.wr-overview').hidden = !rows.length;
    const all = find('[data-week-all]');
    all.parentElement.hidden = phase === 'done' || !c.ready;
    all.disabled = disable;
    all.indeterminate = c.selected > 0 && c.selected < c.ready;
    all.checked = !!c.ready && c.ready === c.selected;
    find('.wr-totals').textContent = [
      c.ready && c.ready + ' bereit',
      c.approved && c.approved + ' freigegeben',
      c.published && c.published + ' veröffentlicht',
      c.manual && c.manual + ' manuell'
    ]
      .filter(Boolean)
      .join(' · ');
    const jump = find('[data-week-issue]');
    jump.hidden = !c.issues || saving || phase === 'checking';
    jump.textContent = c.issues + ' offen ↓';
    rows.forEach((row, index) => updateRow(nodes[index], row, index, phase));
    updateFooter(dialog, phase, c, rows);
  };
}
