import {formatButton, pickFormat} from './formats.js';
import {templates, templateById, categories, newDesign} from './templates.js';
import {icon, small, btn, esc, decide, formatTitle, tabs, pixels} from './ui.js';
import {applyMarket, copyWeek, weeklyPage} from './market.js';
import {chooseSlides} from './series.js';
import {thumbnails} from './thumbnails.js';
import {uid} from './layers.js';
import {formatFor} from '../workflows/design-formats.mjs';

export const wordmark = `<span class="gd-word">takt<span>.</span></span>`;
export function templateCards(items, preview = false) {
  return items
    .map(t => {
      const n = t.slides?.length + 1;
      const label = n ? `${icon('layers')} ${n} Seiten` : '';
      const card = `<button type="button" class="gd-card" data-gd="template" data-value="${t.id}">
          <span class="gd-sheet"><canvas aria-hidden="true"></canvas>
          ${n && !preview ? `<span class="gd-page-count">${label}</span>` : ''}</span><b>${esc(t.name)}</b></button>`;
      return n && preview
        ? `<div class="gd-set-card">${card}
          <button type="button" class="gd-page-count" data-gd="preview-series" data-value="${t.id}"
            aria-label="${esc(t.name)} · ${n} Seiten ansehen">${label}</button></div>`
        : card;
    })
    .join('');
}
function tile(meta) {
  const summary = esc(meta.name);
  return `<article class="gd-saved">
    <button type="button" class="gd-card" data-gd="resume" data-value="${meta.id}">
      <span class="gd-sheet"><canvas aria-hidden="true"></canvas></span>
      <b>${summary}</b><small>${esc(pixels(meta.size))} · ${meta.count} ${meta.count === 1 ? 'Seite' : 'Seiten'}</small>
    </button>
    <div class="gd-card-actions">
      ${small('copy-design', 'copy', 'Als Vorlage nutzen', meta.id)}
      ${small('remove-design', 'trash', 'Design löschen', meta.id)}
    </div>
  </article>`;
}

const fold = value =>
  value
    .toLocaleLowerCase('de-DE')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');
export function gallery({root, settings, host, library, pictures, open, exit, task}) {
  const thumbs = thumbnails(pictures);
  const items = library.index;
  const get = id => library.get(id);
  const source = host.source;
  const linked = source && items.outputs.find(o => o.mediaId === source.id);
  const newer = linked && items.designs.some(d => d.id === linked.designId && d.version !== linked.version);
  const weekly = () => items.designs.find(d => settings.weekly.has(d.id));
  const copy = entry => ({
    ...entry,
    id: uid(),
    version: null,
    data: {...entry.data, name: entry.data.name.slice(0, 79).toWellFormed() + ' · Kopie'}
  });
  root.innerHTML = `<div class="gd-home">
    <header class="gd-bar">${wordmark}<span class="gd-bar-name">Designer</span>
      <div class="gd-home-tabs"></div>
      ${small('close', 'x', 'Designer schließen')}</header>
    <div class="gd-home-scroll"><main class="gd-home-body">
      <div class="gd-gallery-tools">
        <div class="gd-format-host"></div>
        <label class="gd-search">${icon('search')}<input type="search" aria-label="Designs durchsuchen" placeholder="Vorlage suchen"></label>
        <div class="gd-start-actions">${btn('weekly', 'shop', 'Wochenangebote', 'gd-outline')}
        ${btn('blank', 'plus', 'Leere Fläche', 'gd-primary')}</div>
      </div>
      <div class="gd-continue"></div><div class="gd-categories" aria-label="Kategorien"></div>
      <div class="gd-cards"></div>
    </main></div></div>`;
  const q = sel => root.querySelector(sel);
  const search = q('input[type=search]'),
    cards = q('.gd-cards');
  search.value = settings.query;
  function show() {
    const saved = settings.section === 'owned';
    q('.gd-home-tabs').innerHTML = tabs(
      [
        ['templates', 'Vorlagen', 'design'],
        ['owned', 'Meine Designs', 'folder']
      ],
      settings.section,
      'section'
    );
    q('.gd-format-host').innerHTML = formatButton(settings.size);
    q('.gd-format-host').hidden = saved;
    search.placeholder = saved ? 'Meine Designs suchen' : 'Vorlage suchen';
    const current = source ? null : weekly();
    q('.gd-continue').innerHTML = source
      ? `<div class="gd-source">
      <img alt="" src="/api/planner/media/${encodeURIComponent(source.id)}">
      <b>${esc(source.name)}</b>${linked ? btn('resume', 'edit', newer ? 'Neuere Fassung öffnen' : 'Design bearbeiten', 'gd-primary', linked.designId) : ''}
      ${btn('with-photo', 'image', 'Mit Foto starten', 'gd-soft')}</div>`
      : current
        ? `<div class="gd-source">${icon('shop')}<b>${esc(current.name)}</b>${btn('next-week', 'calendar', 'Für nächste Woche kopieren', 'gd-soft', current.id)}</div>`
        : '';
    q('.gd-categories').hidden = saved;
    q('.gd-categories').innerHTML = tabs(
      ['Alle', ...categories].map(id => [id, id]),
      settings.category,
      'category'
    );
    q('.gd-categories [aria-pressed=true]')?.scrollIntoView({block: 'nearest', inline: 'nearest'});
    showCards();
  }
  function showCards() {
    thumbs.clear();
    const saved = settings.section === 'owned',
      size = settings.size;
    const terms = fold(settings.query).split(/\s+/).filter(Boolean);
    const matches = words => terms.every(t => fold(words).includes(t));
    const format = formatFor(size);
    const searchItems = saved
      ? items.designs.filter(d => matches(d.name + ' ' + formatTitle(d.size)))
      : templates.filter(item => {
          if (
            settings.category !== 'Alle' &&
            settings.category !== item.category &&
            !(settings.category === 'Angebote' && item.id === 'shop-series')
          )
            return false;
          const market = item.id.startsWith('offers-') || item.category === 'Vorher & jetzt';
          const searchText = [
            item.name,
            item.category,
            item.tags || '',
            item.slides ? 'Karussell Carousel Serie Slides mehrseitig' : '',
            market
              ? 'supermarkt angebote lebensmittel wochenkatalog prospekt preise rabatt vorher jetzt supermarkt flyer'
              : '',
            item.category === 'Produkte' ? 'preis angebot shop verkauf' : '',
            formatTitle(size),
            ...item.create(size).layers.map(l => l.text)
          ].join(' ');
          return matches(searchText);
        });
    if (!saved && settings.category === 'Alle') {
      const feature =
        format.usage === 'avatar'
          ? 'Profil'
          : format.usage === 'banner'
            ? 'Profil'
            : format.platform === 'youtube'
              ? 'Tipps'
              : null;
      if (feature)
        searchItems.sort((a, b) => Number(b.category === feature) - Number(a.category === feature));
    }
    cards.classList.toggle('gd-mixed', saved);
    cards.classList.toggle('gd-wide', !saved && size.width / size.height > 1.3);
    cards.classList.toggle('gd-tall', !saved && size.height / size.width > 1.46);
    if (!searchItems.length) {
      cards.innerHTML = `<div class="gd-empty">${icon('folder')}<b>${saved && !items.designs.length ? 'Noch keine eigenen Designs' : 'Keine Treffer'}</b>
      ${btn('reset', 'design', 'Alle Vorlagen', 'gd-soft')}</div>`;
      return;
    }
    cards.innerHTML = saved ? searchItems.map(tile).join('') : templateCards(searchItems, true);
    [...cards.querySelectorAll('canvas')].forEach((canvas, i) => {
      const item = searchItems[i];
      thumbs.add(
        canvas,
        async () => {
          if (!saved) return applyMarket({pages: [item.create(size)], size}, items.market?.profile).pages[0];
          const {data} = await get(item.id);
          if (weeklyPage(data.pages[0])) {
            settings.weekly.add(item.id);
            const actions = canvas.closest('article')?.querySelector('.gd-card-actions');
            if (actions)
              actions.insertAdjacentHTML(
                'afterbegin',
                small('next-week', 'calendar', 'Für nächste Woche kopieren', item.id)
              );
          }
          return data.pages[0];
        },
        saved ? item.size : size,
        528
      );
    });
  }
  search.oninput = () => {
    settings.query = search.value;
    if (settings.query) settings.category = 'Alle';
    show();
  };
  function reset() {
    settings.category = 'Alle';
    settings.section = 'templates';
    settings.query = '';
    search.value = '';
    show();
  }
  function create(item, withPhoto) {
    const data = newDesign(item, settings.size, withPhoto ? source : null);
    if (item && weeklyPage(data.pages[0])) applyMarket(data, items.market?.profile);
    open({id: uid(), version: null, data});
  }
  async function act(key, id) {
    if (key === 'close') return exit();
    if (key === 'format') {
      const next = await pickFormat(root, settings.size);
      if (next) {
        settings.size = next.size;
        show();
      }
      return;
    }
    if (key === 'section') {
      settings.section = id;
      settings.query = '';
      search.value = '';
      show();
      return;
    }
    if (key === 'category') {
      settings.category = id;
      settings.query = '';
      search.value = '';
      show();
      return;
    }
    if (key === 'reset') return reset();
    if (key === 'weekly') {
      settings.section = 'templates';
      settings.category = 'Angebote';
      settings.query = '';
      search.value = '';
      show();
      return;
    }
    if (key === 'blank' || key === 'with-photo') return create(null, key === 'with-photo');
    if (key === 'template' || key === 'preview-series') {
      const item = templateById(id);
      // A gallery photo replaces a suitable main picture, never a product
      // belonging to an entirely different food or a customer's logo.
      const fit =
        source &&
        item.category !== 'Angebote' &&
        item.category !== 'Vorher & jetzt' &&
        item.id !== 'shop-series' &&
        item.create(settings.size).layers.some(l => l.type === 'photo');
      if (key === 'preview-series') {
        const doc = await chooseSlides(
          {root, pictures, library},
          item,
          settings.size,
          undefined,
          fit ? source : null
        );
        if (doc) open({id: uid(), version: null, data: doc});
        return;
      }
      return create(item, fit);
    }
    if (key === 'resume' || key === 'copy-design' || key === 'next-week') {
      return task('Design wird geöffnet', async () => {
        const record = await get(id);
        const entry = key === 'resume' ? record : copy(record);
        if (key === 'next-week') entry.data = copyWeek(record.data);
        open(entry, key === 'resume' && id === linked?.designId ? linked.page : 0, key !== 'resume');
      });
    }
    if (key === 'remove-design') {
      const meta = items.designs.find(d => d.id === id);
      if (
        !meta ||
        !(await decide(
          root,
          'Design löschen?',
          `„${meta.name}“ wird gelöscht. Fertige Bilder und Beiträge bleiben erhalten.`,
          'Löschen',
          {danger: true, icon: 'trash'}
        ))
      )
        return;
      return task('Löschen', async () => {
        await library.remove(meta);
        settings.weekly.delete(id);
        show();
      });
    }
  }
  root.onclick = e => {
    const ref = e.target.closest('button[data-gd]');
    if (ref) void act(ref.dataset.gd, ref.dataset.value);
  };
  show();
  return {
    close() {
      thumbs.clear();
      root.onclick = null;
    },
    escape: exit
  };
}
