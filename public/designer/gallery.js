import {previewPhoto, previewPage, photoComparison, photoBar, trialStyles} from './photo-preview.js';
import {asClip, clipButton, clipPlayer} from './gallery-clips.js';
import {masterAction, masterTile} from './master-dialog.js';
import {formatButton, pickFormat} from './formats.js';
import {templateById, newDesign} from './templates.js';
import {icon, small, btn, esc, decide, formatTitle, tabs, pixels} from './ui.js';
import {applyMarket, copyWeek, weeklyPage} from './market.js';
import {chooseSlides} from './series.js';
import {thumbnails} from './thumbnails.js';
import {uid} from './layers.js';
import {searchTerms, searchTemplates, templateCategories} from './template-search.js';
import {illustrationBar, illustrationCards, isolatedIllustration} from './illustration-picker.js';
import {designFormats} from '../workflows/design-formats.mjs';
import {stockPhotos} from '../workflows/design-model.mjs';
import {topicBar, topicContent, pictureDesign} from './topic-gallery.js';
import {aiCarouselFamily} from './ai-carousels.js';
import {aiCategory, aiFamilies} from './ai-templates.js';
import {isScene, sceneKeys} from './atelier-library.js';
import {topicById} from './topics.js';
import {seasonById} from './seasons.js';
import {seasonPicker, storySize} from './season-picker.js';

export const wordmark = `<span class="gd-word">takt<span>.</span></span>`;
function favoriteName(item, liked) {
  return item.name + (liked ? ' aus Favoriten entfernen' : ' merken');
}
export function toggleTemplate(container, id, prefs) {
  const button = container.querySelector('[data-gd="favorite-template"][data-value="' + id + '"]');
  if (!button) return;
  prefs.toggle(id);
  const liked = prefs.liked.has(id);
  button.title = favoriteName(templateById(id), liked);
  button.setAttribute('aria-label', button.title);
  button.setAttribute('aria-pressed', String(liked));
}
export function templateCards(items, prefs, preview = false, seasonalSize, clips = false) {
  const story = seasonalSize && storySize(seasonalSize);
  return items
    .map((t) => {
      const n = t.slides?.length + 1;
      const below = n && !seasonalSize;
      const label = n ? `${icon('layers')} ${n}${below ? '' : ' Seiten'}` : '';
      const count =
        n && !preview ? `<span class="gd-page-count" aria-label="${n} Seiten">${label}</span>` : '';
      const strip =
        seasonalSize && n
          ? t.slides.map((s) => `<canvas aria-hidden="true" data-extra-page="${s.id}"></canvas>`).join('')
          : '';
      const meta =
        seasonalSize && t.season && !n && !(story && t.kind === 'Story')
          ? `<small>${esc(seasonById(t.season).name)} · ${esc(t.kind)}</small>`
          : '';
      const compact = clips && t.category === 'Illustrationen';
      const card = `<button type="button" class="gd-card" data-gd="template" data-value="${t.id}"${compact ? ` aria-label="${esc(t.name)} bearbeiten"` : ''}>
          <span class="gd-sheet"><canvas aria-hidden="true"></canvas>${strip}
          ${below ? '' : count}</span>${below ? count : ''}<b>${esc(compact ? t.name.split(' · ')[0] : t.name)}</b>${meta}</button>`;
      const liked = prefs.liked.has(t.id);
      const pages =
        n && preview
          ? `<button type="button" class="gd-page-count" data-gd="preview-series" data-value="${t.id}"
          title="${n} Seiten ansehen" aria-label="${esc(t.name)} · ${n} Seiten ansehen">${label}</button>`
          : '';
      const portrait =
        story && t.kind === 'Story'
          ? `<button type="button" class="gd-page-count" data-gd="portrait-story" data-value="${t.id}"
        aria-label="${esc(t.name)} als ${esc(formatTitle(story))} in 9:16 öffnen">${icon('portrait')} Story in 9:16</button>`
          : '';
      return `<div class="gd-set-card${below ? ' gd-counted' : ''}${strip ? ' gd-series-strip' : ''}">${card}${pages}${portrait}${clips ? clipButton(t) : ''}
        ${small('favorite-template', 'heart', favoriteName(t, liked), t.id, `aria-pressed="${liked}"`)}
      </div>`;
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
      ${small('copy-design', 'copy', 'Design duplizieren', meta.id)}
      ${small('save-master', 'design', 'Als Vorlage speichern', meta.id)}
      ${small('remove-design', 'trash', 'Design löschen', meta.id)}
    </div>
  </article>`;
}

function freshEntry(ctx, item, source, size) {
  const data = newDesign(item, size, source);
  if (item && weeklyPage(data.pages[0])) applyMarket(data, ctx.library.index.market?.profile);
  return {id: uid(), version: null, data};
}

// Stock links always create a fresh, unsaved copy, independent of the
// workspace's last design, post selection and active channel.
export function linkedIllustration(ctx, id, stockFormat) {
  if (typeof id !== 'string' || !/^[a-z]{3,18}$/.test(id)) return;
  if (stockFormat === 'motiv') return isolatedIllustration(id);
  if (stockFormat === 'kulisse') {
    const scene = templateById('motiv-' + id)?.scene;
    if (!isScene(scene)) return;
    const size = designFormats.find((item) => item.id === 'instagram-feed');
    return {id: uid(), version: null, data: pictureDesign(scene, size)};
  }
  const video = stockFormat === 'story-video';
  const format = video ? 'instagram-story' : stockFormat;
  const size = format === undefined ? ctx.settings.size : designFormats.find((item) => item.id === format);
  if (!size) return;
  const item = templateById('motiv-' + id);
  if (item?.category !== 'Illustrationen') return;
  const entry = freshEntry(ctx, item, null, size);
  return video ? asClip(entry) : entry;
}

export function linkedPhoto(ctx, id, format = 'instagram-feed') {
  if (typeof id !== 'string' || (!['wochenkorb', 'wochenblatt'].includes(id) && !Object.hasOwn(stockPhotos, id))) return;
  const plain = format === 'bild';
  const size = designFormats.find((item) => item.id === (plain ? 'instagram-feed' : format));
  if (!size) return;
  if (plain) {
    if (Object.hasOwn(stockPhotos, id)) return {id: uid(), version: null, data: pictureDesign(id, size)};
    return;
  }
  const item = templateById('foto-' + id);
  if (item?.category === 'Fotografie') return freshEntry(ctx, item, null, size);
}

function aiBar(active) {
  const values = [['', 'Alle KI-Themen'], [aiCarouselFamily, 'Karussells'], ...aiFamilies];
  return `<label class="gd-topic-name"><b>${esc(values.find(([id]) => id === active)?.[1] || values[0][1])}</b>${icon('chevron-down')}
    <select data-ai-family aria-label="KI-Thema wählen">${values.map(([id, name]) =>
      `<option value="${id}" ${(active || '') === id ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select>
  </label>`;
}

export function gallery(ctx) {
  const {root, settings, host, library, pictures, open, exit, task, templatePrefs} = ctx;
  const items = library.index;
  const get = (id) => library.get(id);
  const source = host.source;
  const linked = source && items.outputs.find((o) => o.mediaId === source.id);
  const newer = linked && items.designs.some((d) => d.id === linked.designId && d.version !== linked.version);
  let revisionAvailable = false;
  const weekly = () => items.designs.find((d) => settings.weekly.has(d.id));
  const copy = (entry) => ({
    ...entry,
    id: uid(),
    version: null,
    data: {...entry.data, name: entry.data.name.slice(0, 79).toWellFormed() + ' · Kopie'}
  });
  root.innerHTML = `<div class="gd-home">
    <header class="gd-bar">${wordmark}<span class="gd-bar-name">Designer</span>
      <div class="gd-home-tabs"></div>
      ${btn('brands', 'brand-kit', 'Marken', 'gd-gallery-brands', '', 'title="Marken verwalten" aria-label="Marken verwalten"')}
      ${small('close', 'x', 'Designer schließen')}</header>
    <div class="gd-home-scroll"><main class="gd-home-body">
      <div class="gd-gallery-tools">
        <div class="gd-format-host"></div>
        <label class="gd-search">${icon('search')}<input type="search" aria-label="Designs durchsuchen" placeholder="Vorlage suchen"></label>
        <div class="gd-start-actions">${btn('brief', 'sparkles', 'Aus Text', 'gd-soft', '', 'aria-label="Aus Text gestalten"')}${btn('weekly', 'shop', 'Wochenangebote', 'gd-outline')}
        ${btn('blank', 'plus', 'Leere Fläche', 'gd-primary', '', 'aria-label="Leere Fläche" title="Leere Fläche"')}</div>
      </div>
      <div class="gd-continue"></div><div class="gd-categories" aria-label="Kategorien"></div>
      <div class="gd-seasons" role="group" aria-label="Saisonthema" hidden></div>
      <div class="gd-topic-bar" hidden></div>
      <div class="gd-cards"></div>
    </main></div></div>`;
  const q = (sel) => root.querySelector(sel);
  const thumbs = thumbnails(pictures, q('.gd-home-scroll'), 4);
  const intent = new AbortController();
  function warm(e) {
    if (
      !e.target.closest(
        '.gd-card,[data-gd="blank"],[data-gd="with-photo"],[data-gd="portrait-story"],[data-gd="preview-series"]'
      )
    )
      return;
    intent.abort();
    ctx.prepareEditor();
  }
  for (const name of ['pointerover', 'focusin', 'pointerdown'])
    root.addEventListener(name, warm, {signal: intent.signal});
  const search = q('input[type=search]'),
    cards = q('.gd-cards');
  const filters = q('.gd-categories');
  const seasons = q('.gd-seasons');
  const topicNav = q('.gd-topic-bar');
  topicNav.onchange = (e) => {
    if (e.target.matches('[data-ai-family]')) {
      settings.aiFamily = e.target.value;
      topicNav.querySelector('b').textContent = e.target.selectedOptions[0].textContent;
      showCards();
      q('.gd-home-scroll').scrollTop = 0;
    } else if (e.target.matches('select')) void act('topic', e.target.value);
  };
  const comparison = photoComparison(ctx, topicNav, cards, thumbs, () => {
    search.value = settings.query;
    show();
  });
  seasons.onchange = (event) => void act('season', event.target.value);
  function fitCategories() {
    if (filters.hidden || !filters.clientWidth) return;
    const buttons = [...filters.querySelectorAll('button')],
      more = filters.querySelector('label');
    if (!more) return;
    for (const button of buttons) button.hidden = false;
    more.hidden = false;
    const gap = parseFloat(getComputedStyle(filters).columnGap);
    const widths = buttons.map((b) => b.getBoundingClientRect().width + gap);
    const total = widths.reduce((sum, w) => sum + w, -gap);
    if (total <= filters.clientWidth - 1) {
      more.hidden = true;
      return;
    }
    let remaining = filters.clientWidth - more.getBoundingClientRect().width - 1;
    const active = buttons.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
    if (active >= 0) remaining -= widths[active];
    for (const [i, button] of buttons.entries()) {
      if (i === active) continue;
      if (remaining >= widths[i]) remaining -= widths[i];
      else button.hidden = true;
    }
  }
  const categoryObserver = new ResizeObserver(fitCategories);
  categoryObserver.observe(filters);
  filters.onchange = (e) => void act('category', e.target.value);
  search.value = settings.query;
  const player = clipPlayer(ctx);
  const illustrationMode = (mode) =>
    settings.section === 'templates' && settings.category === 'Illustrationen' && settings.topicView === mode;
  const photoMode = () =>
    settings.section === 'templates' && settings.category === 'Fotografie' && settings.topicView === 'art';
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
    search.placeholder = saved
      ? 'Meine Designs suchen'
      : settings.category === 'Eigene'
        ? 'Eigene Vorlage suchen'
        : settings.category === 'Themen'
          ? !settings.topic
            ? 'Thema suchen'
            : settings.topicView === 'art'
              ? 'Motiv suchen'
              : 'Vorlage suchen'
          : illustrationMode('scenes')
            ? 'Kulisse suchen'
            : illustrationMode('art')
              ? 'Motiv suchen'
              : illustrationMode('clips')
                ? 'Clip suchen'
                : 'Vorlage suchen';
    const current = source ? null : weekly();
    if (photoMode()) search.placeholder = 'Foto suchen';
    q('.gd-continue').innerHTML = source
      ? `<div class="gd-source">
      <img alt="" src="/api/planner/media/${encodeURIComponent(source.id)}">
      <b>${esc(source.name)}</b>${linked ? btn('resume', 'edit', newer ? 'Neuere Fassung öffnen' : 'Design bearbeiten', 'gd-primary', linked.designId) : ''}
      ${newer ? btn('edit-export', 'clock', 'Bildversion als Kopie öffnen', 'gd-outline', '', revisionAvailable ? '' : 'hidden') : ''}
      ${btn('with-photo', 'image', 'Mit Foto starten', 'gd-soft')}</div>`
      : current
        ? `<div class="gd-source">${icon('shop')}<b>${esc(current.name)}</b>${btn('next-week', 'calendar', 'Für nächste Woche kopieren', 'gd-soft', current.id)}</div>`
        : '';
    filters.hidden = saved;
    seasons.hidden = saved || settings.category !== 'Saison';
    seasons.innerHTML = seasons.hidden ? '' : seasonPicker(settings.season);
    topicNav.innerHTML = saved
      ? ''
      : settings.category === aiCategory
        ? aiBar(settings.aiFamily)
        : settings.category === 'Illustrationen'
          ? illustrationBar(settings)
        : settings.category === 'Fotografie'
          ? photoBar(ctx)
          : settings.category === 'Themen'
            ? topicBar(settings)
            : '';
    topicNav.hidden = !topicNav.childElementCount;
    const groups = templateCategories(templatePrefs);
    filters.innerHTML =
      tabs(groups, settings.category, 'category') +
      `<label class="gd-category-picker">Mehr ${icon('chevron-down')}
           <select aria-label="Alle Kategorien">${groups.map(([id, name]) => `<option value="${esc(id)}" ${id === settings.category ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select>
        </label>`;
    fitCategories();
    showCards();
  }
  function showCards() {
    comparison.stop();
    player.stop();
    thumbs.clear();
    const clips = illustrationMode('clips');
    cards.classList.toggle('gd-clip-cards', clips);
    const master = settings.section === 'templates' && settings.category === 'Eigene';
    const saved = settings.section === 'owned' || master,
      size = settings.size;
    const matches = searchTerms(settings.query);
    if (topicContent(cards, settings, thumbs)) return;
    const trial = previewPhoto(ctx);
    let searchItems = saved
      ? (master ? items.templates : items.designs).filter((d) => matches(d.name + ' ' + formatTitle(d.size)))
      : searchTemplates(settings, templatePrefs, formatTitle(size));
    if (trial) searchItems = trialStyles(searchItems);
    cards.classList.toggle('gd-mixed', saved);
    cards.classList.toggle('gd-season-cards', !seasons.hidden);
    cards.classList.toggle('gd-wide', !saved && size.width / size.height > 1.3);
    cards.classList.toggle('gd-tall', !saved && size.height / size.width > 1.46);
    if (master && !items.templates.length) {
      cards.innerHTML = `<div class="gd-empty">${icon('design')}<b>Noch keine eigenen Vorlagen</b><span>Im Design unter „Verwenden“ als Vorlage speichern.</span>
       ${items.designs.length ? btn('section', 'folder', 'Meine Designs', 'gd-soft', 'owned') : btn('reset', 'design', 'Vorlage auswählen', 'gd-soft')}</div>`;
      return;
    }
    if (!searchItems.length) {
      cards.innerHTML = `<div class="gd-empty">${icon('folder')}<b>${saved && !items.designs.length ? 'Noch keine eigenen Designs' : !saved && settings.category === 'Favoriten' && !templatePrefs.liked.size ? 'Mit dem Herz merkst du dir Vorlagen' : 'Keine Treffer'}</b>
      ${trial ? btn('clear-photo-query', 'chevron-left', 'Alle Fotovorlagen', 'gd-soft') : btn('reset', 'design', 'Alle Vorlagen', 'gd-soft')}</div>`;
      return;
    }
    if (illustrationMode('art')) {
      cards.classList.add('gd-topic-images');
      cards.classList.remove('gd-wide', 'gd-tall');
      illustrationCards(cards, searchItems, thumbs);
      return;
    }
    cards.innerHTML = saved
      ? searchItems.map(master ? (d) => masterTile(d) : tile).join('')
      : templateCards(searchItems, templatePrefs, true, seasons.hidden ? null : size, clips);
    let cover = 0;
    for (const canvas of cards.querySelectorAll('canvas')) {
      const extra = canvas.dataset.extraPage;
      const item = extra ? templateById(extra) : searchItems[cover++];
      thumbs.add(
        canvas,
        async () => {
          if (!saved) {
            const page = item.create(size);
            if (trial) return previewPage(page, trial);
            return applyMarket({pages: [page], size}, items.market?.profile).pages[0];
          }
          const {data} = await get(item.id);
          if (!master && weeklyPage(data.pages[0])) {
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
        extra ? 384 : 528
      );
    }
  }
  search.oninput = () => {
    settings.query = search.value;
    if (
      settings.query &&
      ![
        'Alle',
        'Favoriten',
        'Zuletzt',
        'Saison',
        'Eigene',
        'Themen',
        'Fotografie',
        aiCategory,
        'Illustrationen'
      ].includes(settings.category)
    ) {
      settings.category = 'Alle';
      show();
    } else showCards();
  };
  function reset() {
    comparison.reset();
    settings.category = 'Alle';
    settings.topic = '';
    settings.season = '';
    settings.section = 'templates';
    settings.query = '';
    search.value = '';
    show();
  }
  function create(item, withPhoto, size = settings.size) {
    const trial = item?.category === 'Fotografie' && !item.retail ? previewPhoto(ctx) : undefined;
    const entry = freshEntry(ctx, item, trial === undefined && withPhoto ? source : null, size);
    if (trial) {
      const page = previewPage(entry.data.pages[0], trial);
      const title = page.layers.find((l) => l.id === 'title')?.text.trim();
      if (title && title !== 'Deine Überschrift') entry.data.name = title.slice(0, 80).toWellFormed();
    }
    if (item?.category === 'Illustrationen' && illustrationMode('clips')) asClip(entry);
    if (item) templatePrefs.use(item.id);
    return open(entry);
  }
  async function act(key, id, button) {
    if (key === 'clip-preview' && illustrationMode('clips')) {
      const item = templateById(id);
      if (item?.category === 'Illustrationen')
        return player.toggle(button, asClip(freshEntry(ctx, item, null, settings.size)));
      return;
    }
    player.stop();
    if (key === 'close') return exit();
    if (key === 'brief') return ctx.fromText();
    if (key === 'brands') {
      try {
        if (await ctx.manageBrands()) show();
      } catch (error) {
        ctx.notify(error.message, true);
      }
      return;
    }
    if (key.endsWith('-master'))
      return masterAction(ctx, key, id, () => {
        if (key === 'save-master') {
          settings.section = 'templates';
          settings.category = 'Eigene';
          settings.query = search.value = '';
        }
        show();
      });
    if (key === 'favorite-template') {
      toggleTemplate(cards, id, templatePrefs);
      if (settings.category === 'Favoriten') {
        const buttons = [...cards.querySelectorAll('[data-gd="favorite-template"]')];
        const at = buttons.indexOf(document.activeElement);
        showCards();
        if (at >= 0) {
          const left = cards.querySelectorAll('[data-gd="favorite-template"]');
          (left[Math.min(at, left.length - 1)] || cards.querySelector('button'))?.focus({
            preventScroll: true
          });
        }
      }
      return;
    }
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
    if (key === 'open-drawing' && illustrationMode('art')) {
      const entry = isolatedIllustration(id, settings.size);
      if (entry) return open(entry);
      return;
    }
    if (['try-writing', 'try-anchor', 'try-photo', 'undo-photo'].includes(key)) return comparison.act(key);
    if (key === 'clear-photo-query' && settings.category === 'Fotografie') {
      settings.query = search.value = '';
      showCards();
      search.focus();
      return;
    }
    if (key === 'topic-art') {
      const keys = illustrationMode('scenes')
        ? sceneKeys(settings.topic)
        : photoMode()
          ? Object.keys(stockPhotos)
          : topicById(settings.topic)?.pictures;
      if (!keys?.includes(id)) return;
      return open({id: uid(), version: null, data: pictureDesign(id, settings.size)});
    }
    if (key === 'topic' || key === 'topic-view') {
      const from = settings.topic;
      if (key === 'topic') {
        if (id && !topicById(id) && !(id === 'atelier' && settings.category === 'Illustrationen')) return;
        if (illustrationMode('scenes') && !sceneKeys(id).length) settings.topicView = 'design';
        settings.topic = id;
        if (settings.category !== 'Illustrationen' && (!from || !id)) settings.topicView = 'design';
      } else
        settings.topicView =
          id === 'art' ||
          ((id === 'clips' || (id === 'scenes' && sceneKeys(settings.topic).length)) &&
            settings.category === 'Illustrationen')
            ? id
            : 'design';
      if (key !== 'topic-view' || !['Illustrationen', 'Fotografie'].includes(settings.category))
        settings.query = search.value = '';
      show();
      q('.gd-home-scroll').scrollTop = 0;
      const focus =
        key === 'topic-view'
          ? topicNav.querySelector('button[aria-pressed=true]')
          : settings.topic || settings.category === 'Illustrationen'
            ? topicNav.querySelector('select')
            : cards.querySelector('[data-gd="topic"][data-value="' + from + '"]');
      focus?.focus({preventScroll: true});
      if (!settings.topic) focus?.scrollIntoView({block: 'nearest'});
      return;
    }
    if (key === 'category') {
      if (id !== settings.category) comparison.reset();
      settings.topic = '';
      settings.topicView = 'design';
      settings.category = id;
      settings.aiFamily = '';
      settings.season = '';
      settings.query = '';
      search.value = '';
      show();
      filters.querySelector('button[aria-pressed="true"]')?.focus({preventScroll: true});
      return;
    }
    if (key === 'season') {
      settings.season = id;
      settings.query = search.value = '';
      seasons.querySelector('select').value = id;
      for (const button of seasons.querySelectorAll('button'))
        button.setAttribute('aria-pressed', String(button.dataset.value === id));
      showCards();
      return;
    }
    if (key === 'reset') return reset();
    if (key === 'weekly') {
      comparison.reset();
      settings.section = 'templates';
      settings.category = 'Angebote';
      settings.query = '';
      search.value = '';
      show();
      return;
    }
    if (key === 'blank' || key === 'with-photo') return create(null, key === 'with-photo');
    if (key === 'template' || key === 'preview-series' || key === 'portrait-story') {
      const item = templateById(id);
      // A gallery photo replaces a suitable main picture, never a product
      // belonging to an entirely different food or a customer's logo.
      const fit =
        source &&
        item.category !== 'Angebote' &&
        item.category !== 'Vorher & jetzt' &&
        !item.retail &&
        item.id !== 'shop-series' &&
        item.create(settings.size).layers.some((l) => l.type === 'photo' || l.photoFill);
      if (key === 'preview-series') {
        const doc = await chooseSlides(
          {root, pictures, library},
          item,
          settings.size,
          undefined,
          fit ? source : null
        );
        if (doc) {
          templatePrefs.use(item.id);
          return open({id: uid(), version: null, data: doc});
        }
        return;
      }
      return create(item, fit, key === 'portrait-story' ? storySize(settings.size) : settings.size);
    }
    if (key === 'edit-export' && newer && revisionAvailable) {
      return task('Bildversion wird geöffnet', async () => {
        const data = await library.versions.read(linked.designId, linked.version);
        await pictures.page(data.pages[linked.page]);
        return open(copy({data}), linked.page, true);
      });
    }
    if (key === 'resume' || key === 'copy-design' || key === 'next-week') {
      return task('Design wird geöffnet', async () => {
        const record = await get(id);
        const entry = key === 'resume' ? record : copy(record);
        if (key === 'next-week') entry.data = copyWeek(record.data);
        return open(entry, key === 'resume' && id === linked?.designId ? linked.page : 0, key !== 'resume');
      });
    }
    if (key === 'remove-design') {
      const meta = items.designs.find((d) => d.id === id);
      if (
        !meta ||
        !(await decide(
          root,
          'Design löschen?',
          `„${meta.name}“ wird mit allen Versionen gelöscht. Fertige Bilder und Beiträge bleiben erhalten.`,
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
  root.onclick = (e) => {
    const ref = e.target.closest('button[data-gd]');
    if (ref) void act(ref.dataset.gd, ref.dataset.value, ref);
  };
  show();
  if (newer) {
    // Look up just this image's source, never the history of the whole gallery.
    const latest = items.designs.find((d) => d.id === linked.designId);
    void library.versions
      .index(latest)
      .then((history) => {
        if (!cards.isConnected) return;
        revisionAvailable = history.versions.some(
          (v) => v.version === linked.version && linked.page < v.count
        );
        const button = q('[data-gd=edit-export]');
        if (button) button.hidden = !revisionAvailable;
      })
      .catch(() => {
        /* The current design and the raster source remain usable. */
      });
  }
  return {
    close() {
      player.stop();
      intent.abort();
      comparison.stop();
      categoryObserver.disconnect();
      thumbs.clear();
      root.onclick = null;
    },
    escape: exit
  };
}
