import {chooseAnchor} from './photo-anchor.js';
import {templateById} from './templates.js';
import {changeText} from './text.js';
import {photoStories} from './photo-stories.js';
import {stockPhotos} from '../workflows/design-model.mjs';
import {isSavedImage} from '../saved-images.js';
import {replaceSource} from './offers.js';
import {pictureUrl} from './render.js';
import {btn, small, esc, tabs} from './ui.js';

const fields = [
  ['title', 'Überschrift', 80],
  ['sub', 'Zusatz', 96],
  ['brand', 'Absender', 50],
  ['detail', 'Termin oder Preis', 36]
];

// Start with matching copy across all layouts, without inserting private
// filenames or metadata as visible text. The user can overwrite it once.
function sample(source, size) {
  if (source.startsWith('media:')) return {title: 'Deine Überschrift', sub: 'Dein Text', brand: 'Dein Name'};
  const key = source.slice(4);
  const item = photoStories.find((t) => t.id === 'foto-' + key);
  if (!item) return {title: stockPhotos[key].split(' · ')[0], sub: 'Frisch vom Markt', brand: 'MARKT LINDEN'};
  const values = Object.fromEntries(
    item
      .create(size)
      .layers.filter((l) => l.type === 'text')
      .map((l) => [l.id, l.text.replaceAll('\n', ' ')])
  );
  return {
    title: values.title,
    sub: values.sub,
    brand: values.brand,
    detail: values.time || values.price || ''
  };
}

// Undefined follows the photo that opened the designer. Explicit reset keeps
// the originals even if the designer was launched from a post or the library.
export function previewPhoto({settings, host}) {
  if (
    settings.section !== 'templates' ||
    settings.category !== 'Fotografie' ||
    settings.topicView !== 'design'
  )
    return;
  const photo =
    settings.tryPhoto === undefined && host.source
      ? {source: 'media:' + host.source.id, alt: host.source.alt}
      : settings.tryPhoto;
  if (!photo) return null;
  return {
    ...photo,
    anchor: settings.tryAnchor,
    copy: settings.tryCopy ?? sample(photo.source, settings.size)
  };
}

export function previewPage(page, photo) {
  const subject = page.layers.find((l) => l.type === 'photo' && l.id === 'hero');
  if (subject && photo) {
    replaceSource(subject, photo.source);
    if (photo.anchor) Object.assign(subject, {panX: photo.anchor.x, panY: photo.anchor.y});
    page.alt = photo.alt?.slice(0, 500) || '';
    const copy = photo.copy;
    if (copy) {
      const byId = new Map(page.layers.filter((l) => l.type === 'text').map((l) => [l.id, l]));
      const extra = byId.get('time') || byId.get('price');
      const wideCaption = page.template === 'foto-laufrunde' && !copy.detail;
      if (extra) changeText(extra, wideCaption ? copy.sub || '' : copy.detail || '');
      for (const id of ['title', 'brand', 'sub']) {
        const value = id === 'sub' && !extra ? [copy.sub, copy.detail].filter(Boolean).join(' · ') : copy[id];
        if (byId.has(id)) changeText(byId.get(id), wideCaption && id === 'sub' ? '' : value || '');
      }
    }
  }
  return page;
}

export function photoBar(ctx) {
  const selected = previewPhoto(ctx);
  const expanded = !!selected && ctx.settings.tryWriting;
  const control = selected
    ? `<div class="gd-photo-preview">
       <button type="button" class="gd-btn gd-soft" data-gd="try-photo" aria-label="Foto wechseln"><img alt="" src="${esc(pictureUrl(selected.source))}"><span><span class="gd-try-photo-label">Foto </span>wechseln</span></button>
       ${btn('try-writing', 'edit', 'Texte', 'gd-outline', '', 'aria-label="Texte anpassen" aria-expanded="' + !!expanded + '"')}
       ${btn('try-anchor', 'target', 'Fokus', 'gd-outline', '', 'aria-label="Fokuspunkt setzen" data-active="' + !!selected.anchor + '"')}
       ${small('undo-photo', 'undo', 'Originalvorlagen wiederherstellen')}
      </div>`
    : selected === null
      ? btn('try-photo', 'image-plus', 'Foto ausprobieren', 'gd-soft')
      : '';
  return (
    control +
    `<div class="gd-topic-views" aria-label="Fotografie">${tabs(
      [
        ['design', 'Vorlagen'],
        ['art', 'Nur Fotos']
      ],
      ctx.settings.topicView,
      'topic-view'
    )}</div>${
      expanded
        ? `<div class="gd-trial-copy" role="group" aria-label="Texte für alle Vorschauen">${fields
            .map(
              ([key, label, max]) =>
                `<label>${label}<input type="text" data-trial-text="${key}" maxlength="${max}" autocomplete="off" value="${esc(selected.copy[key] || '')}"></label>`
            )
            .join('')}</div>`
        : ''
    }`
  );
}

function previewEdits(bar) {
  return Object.fromEntries(
    fields.map(([key]) => [key, bar.querySelector('[data-trial-text="' + key + '"]').value.trim()])
  );
}

// Reuse the normal file checks and media library. Trying a style neither
// creates a design nor changes the selected post. Uploads stay in the library.
async function tryPhoto(ctx, update) {
  const [{chooseSeriesImage}, {imageDirectory}] = await Promise.all([
    import('./series-images.js'),
    import('./series-fields.js')
  ]);
  if (!ctx.root.open || previewPhoto(ctx) === undefined || ctx.root.querySelector('dialog[open]')) return;
  const media = () => ctx.host.images().filter(isSavedImage);
  const images = imageDirectory({pages: []}, media());
  images.entries = images.entries.filter(
    ({source}) => source.startsWith('media:') || Object.hasOwn(stockPhotos, source.slice(4))
  );
  chooseSeriesImage(
    ctx,
    ctx.root,
    images,
    0,
    previewPhoto(ctx)?.source,
    (source) => {
      if (!source) return update(null);
      if (source.startsWith('media:')) {
        const match = media().find((m) => 'media:' + m.id === source);
        if (match) return update({source, alt: match.alt});
        return ctx.notify('Dieses Foto ist nicht mehr in der Mediathek.', true);
      }
      if (source.startsWith('art:') && Object.hasOwn(stockPhotos, source.slice(4))) update({source});
    },
    'Foto ausprobieren'
  );
}

// While comparing layouts, describe their appearance instead of showing the
// sample headline underneath someone else's photo.
const styles = {
  kaffeezeit: 'Lichtverlauf',
  radmacher: 'Plakatschrift',
  markttag: 'Titelseite',
  laufrunde: 'Kursiv',
  backstube: 'Textspalte',
  projektteam: 'Titel oben',
  pilzpasta: 'Zweispaltig',
  bauatelier: 'Titel am Rand',
  hofladen: 'Farbfläche'
};
export const trialStyles = (items) =>
  items
    .filter((item) => Object.hasOwn(styles, item.id.slice(5)) && !item.retail)
    .map((item) => ({...item, name: styles[item.id.slice(5)]}));

export function photoComparison(ctx, nav, cards, thumbs, show) {
  const {settings} = ctx;
  let repaint;
  function reset() {
    delete settings.tryPhoto;
    delete settings.tryCopy;
    delete settings.tryWriting;
    delete settings.tryAnchor;
  }
  function refresh(key) {
    show();
    nav.querySelector('[data-gd=' + key + ']')?.focus({preventScroll: true});
  }
  function apply(photo) {
    if (!photo) reset();
    else if (photo.source.startsWith('media:')) settings.tryWriting = true;
    if (photo?.source !== previewPhoto(ctx)?.source) delete settings.tryAnchor;
    settings.tryPhoto = photo;
    settings.query = '';
    refresh('try-photo');
  }
  // Update the existing canvases while typing. The thumbnail queue discards
  // stale image loads, and the inputs keep focus and selection.
  nav.oninput = (event) => {
    if (!event.target.hasAttribute('data-trial-text')) return;
    settings.tryCopy = previewEdits(nav);
    clearTimeout(repaint);
    repaint = setTimeout(() => {
      const photo = previewPhoto(ctx);
      if (!photo) return;
      const size = settings.size;
      for (const card of cards.querySelectorAll('[data-gd=template]')) {
        const item = templateById(card.dataset.value);
        const canvas = card.querySelector('canvas');
        if (canvas && !item.retail)
          thumbs.add(canvas, () => previewPage(item.create(size), photo), size, 528);
      }
    }, 80);
  };
  async function act(key) {
    const selected = previewPhoto(ctx);
    if (selected === undefined) return;
    if (key === 'undo-photo') return apply(null);
    if (key === 'try-photo') {
      try {
        return await tryPhoto(ctx, apply);
      } catch {
        ctx.notify('Fotoauswahl konnte nicht geladen werden.', true);
      }
    }
    if (!selected) return;
    if (key === 'try-anchor')
      return chooseAnchor(ctx.root, selected, (anchor) => {
        settings.tryAnchor = anchor;
        refresh('try-anchor');
      });
    if (key === 'try-writing') {
      settings.tryWriting = !settings.tryWriting;
      nav.innerHTML = photoBar(ctx);
      const target = nav.querySelector(
        settings.tryWriting ? '[data-trial-text=title]' : '[data-gd=try-writing]'
      );
      target.focus({preventScroll: true});
      if (settings.tryWriting) target.select();
    }
  }
  return {act, reset, stop: () => clearTimeout(repaint)};
}
