import {chooseSeriesImage} from './series-images.js';
import {imageDirectory} from './series-fields.js';
import {isSavedImage} from '../saved-images.js';
import {createLayer} from './layers.js';
import {previewIllustration} from './illustration-art.js';
import {printVariant} from './illustration-templates.js';
import {previewSwipe} from './preview-swipe.js';
import {popup, btn} from './ui.js';
import {thumbnails} from './thumbnails.js';
import {layoutSession, sceneSession, switchPage} from './switch-layout.js';
import {layoutTile, layoutTitle, switchView} from './switch-view.js';
import {searchTerms} from './template-search.js';
import {offerStyle} from './offers.js';
import {paint} from './render.js';

const currentId = (template, page) => {
  const variant = printVariant(template, page);
  if (variant) return 'print-' + variant.layout;
  const settings = offerStyle(template);
  return settings ? 'catalog-' + settings.style : template;
};
export function switchScene(ctx) {
  return openSwitcher(ctx, {scene: true});
}
export function switchSubject(ctx, pick = false) {
  return openSwitcher(ctx, {subject: true, pick});
}
export function switchLayout(ctx, initial = '', fallback = null) {
  return openSwitcher(ctx, {initial, fallback});
}
function openSwitcher(ctx, {initial = '', fallback = null, subject = false, pick = false, scene = false}) {
  const {root, s, pictures, notify} = ctx;
  const snapshot = structuredClone(s.data);
  const start = s.index;
  let session = scene ? sceneSession(snapshot, start) : layoutSession(snapshot, start, subject);
  const requested = currentId(initial);
  if (!session || (initial && !session.active.choices.some(c => c.id === requested))) {
    if (fallback) return fallback();
    if (scene) return notify('Die Kulisse ist nicht verfügbar.', true);
    if (subject) return notify('Prüfe, ob das Motiv sichtbar, entsperrt und einzeln bearbeitbar ist.', true);
    return notify('Für diese Seite ist kein passendes Layout verfügbar.');
  }
  let {active} = session;
  const old = scene
    ? active.current
    : subject
      ? active.photo
        ? 'subject-photo'
        : 'subject-' + active.variant.subject.id
      : currentId(active.page.template, active.page);
  const first = subject ? old : initial ? requested : active.choices.find(c => c.id !== old)?.id || old;
  const options = {
    colors: !!(active.sales && ctx.retail?.colors),
    fonts: !!(active.sales && ctx.retail?.fonts)
  };
  const modal = popup(
    root,
    scene ? 'Kulissen vergleichen' : subject ? 'Motiv wechseln' : 'Layout wechseln',
    switchView(active, fallback),
    'gd-layout-switch' + (scene ? ' gd-scene-switch' : subject ? ' gd-subject-switch' : '')
  );
  const q = selector => modal.querySelector(selector);
  const frame = q('[name=switch-frame]');
  const initialMode = active.photo && active.photo.fit !== 'contain' ? active.photo.frame : 'contain';
  let images,
    chosen = active.photo?.source;
  if (subject) {
    q('.gd-pop-title h2').insertAdjacentHTML(
      'afterend',
      btn('switch-photo', 'image-plus', 'Foto wählen', 'gd-soft gd-switch-photo')
    );
    frame.value = initialMode;
    frame.onchange = () => {
      options.frame = frame.value;
      before = false;
      void refresh();
    };
  }
  const list = q('.gd-switch-list'),
    field = q('[type=search]'),
    group = q('[name=layout-type]');
  const stage = q('.gd-switch-sheet canvas'),
    note = q('small[role=status]'),
    error = q('[role=alert]');
  const all = q('[name=switch-all]'),
    header = q('.gd-switch-context strong');
  const thumbs = thumbnails(pictures, list, 2);
  const button = key => q('[data-gd="switch-' + key + '"]');
  const press = (key, value) =>
    modal
      .querySelectorAll('[data-gd="switch-' + key + '"]')
      .forEach(b => b.setAttribute('aria-pressed', String(b.dataset.value === value)));
  let id = first,
    index = start,
    before = false,
    ready,
    cached,
    revision = 0,
    renderedIndex = start;
  function drawList() {
    renderedIndex = index;
    const source = session.at(index);
    const match = searchTerms(field?.value || '');
    const choices = active.choices.filter(
      l =>
        source.choices.some(c => c.id === l.id) &&
        (!group?.value ||
          (scene && group.value === 'recommended' ? l.recommended : group.value === l.group)) &&
        match(layoutTitle(l) + ' ' + l.group + ' ' + (l.tags || l.template?.tags || ''))
    );
    thumbs.clear();
    const oldScroll = list.scrollTop;
    const oldLeft = list.scrollLeft;
    list.innerHTML = choices.map(layoutTile).join('') || '<p class="gd-empty">Keine Treffer.</p>';
    for (const [i, node] of list.querySelectorAll('canvas').entries()) {
      if (choices[i].photo) {
        const image = choices[i].photo;
        thumbs.add(
          node,
          () => ({
            background: 'transparent',
            layers: [createLayer('photo', {x: 0, y: 0, w: 300, h: 300}, {source: image, fit: 'contain'})]
          }),
          {width: 300, height: 300},
          260
        );
        continue;
      }
      if (subject) {
        previewIllustration(thumbs, node, choices[i].art);
        continue;
      }
      thumbs.add(
        node,
        async () => {
          // Allow swipes and taps to reach the stage between tile renders.
          await new Promise(resolve => requestAnimationFrame(resolve));
          if (node.isConnected) return switchPage(source, choices[i].id, options).page;
        },
        active.size,
        320
      );
    }
    list.scrollTop = oldScroll;
    list.scrollLeft = oldLeft;
    press('to', id);
  }
  function revealChoice() {
    list.querySelector('[aria-pressed=true]')?.scrollIntoView({block: 'nearest', inline: 'nearest'});
  }
  function controls() {
    const pages = session.matching(id);
    all.parentElement.hidden = pages.length < 2;
    if (scene) all.closest('.gd-switch-options').hidden = pages.length < 2;
    if (subject) {
      frame.hidden = id !== 'subject-photo';
      frame.disabled = before;
      all.closest('.gd-switch-options').hidden = pages.length < 2 && frame.hidden;
    }
    all.nextElementSibling.textContent =
      pages.length === snapshot.pages.length
        ? 'Alle ' + pages.length + ' Seiten'
        : pages.length + ' passende Seiten';
    if (!pages.includes(index) || !all.checked) index = start;
    if (renderedIndex !== index) drawList();
    const paging = pages.length > 1 && all.checked;
    q('.gd-switch-pager').hidden = !paging;
    q('.gd-switch-pager b').textContent = 'Seite ' + (index + 1);
    button('prev').disabled = pages.indexOf(index) === 0;
    button('next').disabled = pages.at(-1) === index;
    press('view', before ? 'before' : 'after');
    press('to', id);
    if (scene || (!field?.value && !group?.value)) revealChoice();
    for (const b of modal.querySelectorAll('[data-gd=switch-opt]'))
      b.setAttribute('aria-pressed', String(options[b.dataset.value]));
  }
  async function refresh() {
    const token = ++revision;
    const current = () => modal.open && revision === token;
    controls();
    ready = null;
    delete modal.dataset.ready;
    button('copy').disabled = button('use').disabled = true;
    error.hidden = true;
    note.textContent = '';
    try {
      // A page swipe or a comparison needs just one new canvas, not a
      // complete layout pass on all ten pages of the document.
      const key = JSON.stringify([id, all.checked, options]);
      if (cached?.key !== key) cached = {key, preview: session.render(id, all.checked, options)};
      const {preview} = cached;
      const page = (before ? snapshot : preview.data).pages[index];
      const info = preview.checks.find(c => c.index === index);
      const title = before ? 'Original' : layoutTitle(preview.layout);
      header.textContent = title;
      await pictures.page(page);
      if (!current()) return;
      if (paint(stage, page, active.size, pictures, {maxSide: 1400}).size)
        throw Error('Ein Bild fehlt. Bitte die Mediathek prüfen.');
      stage.setAttribute('aria-label', title + ' · Seite ' + (index + 1));
      stage.hidden = false;
      const count = session.at(index).sales?.entries.length;
      const extras = info.additional;
      note.textContent = before
        ? ''
        : [
            subject
              ? preview.layout.photo
                ? '1 Bildebene'
                : preview.layout.art.labels.length + ' Ebenen'
              : count
                ? count + ' Artikel'
                : '',

            extras
              ? extras + (extras === 1 ? ' weitere Ebene' : ' weitere Ebenen') + ' an gleicher Stelle'
              : ''
          ]
            .filter(Boolean)
            .join(' · ');
      ready = preview;
      modal.dataset.ready = 'true';
      button('copy').disabled = before;
      const unchanged = scene
        ? preview.selected.every(i => session.at(i).current === id)
        : subject &&
          id === old &&
          !all.checked &&
          (!preview.layout.photo || JSON.stringify(page) === JSON.stringify(snapshot.pages[index]));
      button('use').disabled = before || unchanged;
    } catch (e) {
      if (!current()) return;
      stage.hidden = true;
      header.textContent = '';
      error.textContent = e.message || 'Diese Variante ist nicht verfügbar.';
      error.hidden = false;
    }
  }
  function advance(dir) {
    const pages = session.matching(id);
    if (!all.checked) return;
    const next = pages[pages.indexOf(index) + dir];
    if (next === undefined) return;
    index = next;
    void refresh();
  }
  async function use(copy) {
    if (!ready || before || ctx.busy() || (!copy && button('use').disabled)) return;
    if (s.index !== start || JSON.stringify(s.data) !== JSON.stringify(snapshot)) {
      modal.close();
      return notify('Die Seite wurde geändert. Bitte erneut öffnen.', true);
    }
    const {data, layout} = ready;
    modal.close();
    if (layout.template) ctx.templatePrefs.use(layout.id);
    if (copy) {
      data.name = snapshot.name.slice(0, 55).trim() + ' · ' + layout.name.slice(0, 31);
      data.name = data.name.toWellFormed();
      return ctx.copy(data, index);
    }
    s.change(
      doc => {
        doc.pages = data.pages;
      },
      {event: 'format', index, select: []}
    );
    ctx.selectPanel(ctx.narrow() ? '' : active.sales || active.retail ? 'offers' : 'quick');
    ctx.stage.focus();
  }
  function selectPhoto() {
    images ??= imageDirectory(snapshot, ctx.host.images().filter(isSavedImage));
    chooseSeriesImage(
      ctx,
      modal,
      images,
      start,
      chosen,
      source => {
        const next = layoutSession(snapshot, start, true, source || '');
        if (!next) return;
        session = next;
        active = next.active;
        chosen = source || active.photo?.source;
        index = start;
        before = false;
        cached = null;
        id = source ? 'subject-photo' : old;
        if (!source) {
          delete options.frame;
          frame.value = initialMode;
        }
        if (field) field.value = '';
        if (group) group.value = '';
        filter();
        void refresh();
      },
      active.retail ? 'Produktfoto wählen' : 'Foto wählen'
    );
  }
  function filter() {
    list.scrollTop = list.scrollLeft = 0;
    drawList();
  }
  // Search across the whole library from suggestions. Keep an explicitly
  // chosen theme until the user changes it.
  let expanded = false;
  if (field)
    field.oninput = () => {
      if (scene && group) {
        if (field.value.trim() && group.value === 'recommended') {
          group.value = '';
          expanded = true;
        } else if (!field.value.trim() && expanded) {
          group.value = 'recommended';
          expanded = false;
        }
      }
      filter();
    };
  if (group)
    group.onchange = () => {
      expanded = false;
      filter();
    };
  function stepChoice(direction, focus) {
    const choices = Array.from(list.querySelectorAll('button'));
    const at = choices.findIndex(b => b.dataset.value === id);
    const next = at < 0 && direction < 0 ? choices.at(-1) : choices[at + direction];
    if (!next) return;
    if (focus) next.focus();
    next.click();
  }
  all.onchange = () => {
    before = false;
    void refresh();
  };
  modal.addEventListener('keydown', e => {
    if (e.target.closest('input,select') || e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      stepChoice(e.key === 'ArrowLeft' ? -1 : 1, true);
    }
  });
  const resize = scene && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(revealChoice) : null;
  resize?.observe(list);
  modal.addEventListener(
    'close',
    () => {
      revision++;
      resize?.disconnect();
      thumbs.clear();
    },
    {once: true}
  );
  modal.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.disabled || ctx.busy()) return;
    const {gd: key, value} = b.dataset;
    if (key === 'switch-photo' && subject) return selectPhoto();
    if (key === 'switch-example' && fallback) {
      modal.close();
      void fallback();
      return;
    }
    if (key === 'switch-prev' || key === 'switch-next') return advance(key === 'switch-next' ? 1 : -1);
    if (key === 'switch-copy' || key === 'switch-use') return void use(key === 'switch-copy');
    if (key === 'switch-to') {
      id = value;
      before = false;
    } else if (key === 'switch-opt' && Object.hasOwn(options, value)) {
      options[value] = !options[value];
      before = false;
      drawList();
    } else if (key === 'switch-view') before = value === 'before';
    else return;
    void refresh();
  });
  previewSwipe(stage, dir => (scene && !all.checked ? stepChoice(dir, false) : advance(dir)));
  drawList();
  revealChoice();
  void refresh();
  if (pick && subject) selectPhoto();
}
