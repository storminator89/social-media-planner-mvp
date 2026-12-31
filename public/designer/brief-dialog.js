import {briefView, suggestions} from './brief-view.js';
import {briefImages} from './brief-images.js';
import {briefExamples, splitBrief, preferSeries, pageBreak} from './brief-text.js';
import {briefPresets} from './brief-presets.js';
import {briefDesign} from './brief-layout.js';
import {previewBrief, briefPreview} from './brief-preview.js';
import {chooseLogo} from './brand-logos.js';
import {formatTitle, popup, pixels, decide} from './ui.js';
import {pickFormat} from './formats.js';
import {uid} from './layers.js';

export function briefDialog(ctx) {
  const {root, host, settings, library} = ctx;
  const initial = host.previewText?.() || host.previewText?.(host.channels?.[0]) || '';
  const market = library.index.market;
  const kits = market?.kits ?? (market?.profile ? [{...market.profile, id: 'profile'}] : []);
  const modal = popup(root, 'Aus Text', briefView(kits, initial, host.assist), 'gd-brief-dialog');
  const q = selector => modal.querySelector(selector);
  const button = key => q('[data-gd="brief-' + key + '"]');
  const mark = (key, value) =>
    modal
      .querySelectorAll('[data-gd="brief-' + key + '"]')
      .forEach(b => b.setAttribute('aria-pressed', String(b.dataset.value === value)));
  const field = q('[name=brief-copy]'),
    note = q('[role=status]'),
    brand = q('[name=brief-brand]'),
    colors = q('[name=brief-palette]'),
    input = q('[type=file]');
  const images = briefImages(ctx, host.source ? 'media:' + host.source.id : '');
  if (market?.active && brand && kits.some(k => k.id === market.active)) {
    brand.value = market.active;
    colors.value = 'brand';
  }
  let position = 0,
    count = 1,
    layout = briefPresets[0].id,
    size = settings.size,
    series = preferSeries(initial);
  let changedMode = false,
    timer,
    revision = 0,
    ready = null;
  const valid = () => !!ready && modal.open && !ctx.busy();
  function waiting() {
    ready = null;
    delete modal.dataset.ready;
    button('use').disabled = true;
    button('preview').disabled = true;
    modal.querySelector('.gd-brief-grid').setAttribute('aria-busy', 'true');
  }
  function refresh(delay = 0) {
    clearTimeout(timer);
    const token = ++revision;
    waiting();
    note.textContent = '';
    const active = () => modal.open && revision === token;
    const empty = !field.value.trim();
    q('.gd-brief-chips').hidden =
      !!(field.value.trim() && !briefExamples.some(ex => ex.text === field.value)) || images.hasOwn();
    const raw = empty ? briefExamples[0].text : field.value;
    button('use').querySelector('span').textContent = empty ? 'Beispiel öffnen' : 'Bearbeiten';
    mark('mode', series ? 'many' : 'one');
    mark('layout', layout);
    q('[data-brief-count]').textContent = empty
      ? 'Beispiel'
      : field.value.trim().length.toLocaleString('de-DE') + ' Zeichen';
    button('format').querySelector('span').textContent = formatTitle(size);
    button('format').title = pixels(size);
    const kit = kits.find(k => k.id === brand?.value);
    if (brand) {
      colors.querySelector('[value=brand]').disabled = !kit?.colors?.length;
      if (colors.value === 'brand' && !kit?.colors?.length) colors.value = 'style';
    }
    timer = setTimeout(async () => {
      try {
        const slides = splitBrief(raw, series);
        count = slides.length;
        position = Math.max(0, Math.min(position, count - 1));
        q('.gd-brief-pager').hidden = count === 1;
        q('[data-brief-at]').textContent = position + 1 + ' / ' + count;
        button('prev').disabled = !position;
        button('next').disabled = position === count - 1;
        q('[data-label]').textContent = 'Foto' + (count === 1 ? '' : ' · Seite ' + (position + 1));
        button('repeat').hidden = count === 1;
        const sources = images.sources(count);
        const current = sources[position];
        button('clear').setAttribute('aria-pressed', String(!current));
        mark('photo', current.startsWith('art:') ? current.slice(4) : '');
        const picture = sources.find(Boolean);
        colors.querySelector('[value=photo]').disabled = !picture;
        if (!picture && colors.value === 'photo') colors.value = 'style';
        const photoColors = colors.value === 'photo' ? await images.palette(picture) : [];
        if (!active()) return;
        const palette = colors.value === 'brand' ? kit?.colors : photoColors;
        const state = {layout, size, slides, images: await images.prepare(sources), kit, palette};
        if (!active()) return;
        const rendered = await previewBrief(modal, images.pictures, state, position, active);
        if (!active()) return;
        ready = {...rendered, state, sources, size};
        modal.dataset.ready = 'true';
        button('use').disabled = false;
        button('preview').disabled = false;
        const warning = rendered.compact;
        note.textContent =
          warning >= 0
            ? 'Kleine Schrift auf Seite ' + (warning + 1) + '. Kürze den Text oder teile ihn mit „---“.'
            : sources.some(images.local)
              ? 'Neue Fotos werden beim Übernehmen in der Mediathek gespeichert.'
              : series && count === 1
                ? 'Neuer Absatz oder eine Zeile „---“ für die nächste Seite.'
                : count > 1
                  ? count + ' Seiten · „---“ trennt Seiten.'
                  : pixels(size);
      } catch (error) {
        if (active()) note.textContent = error.message || 'Die Entwürfe konnten nicht erstellt werden.';
      } finally {
        if (active()) q('.gd-brief-grid').setAttribute('aria-busy', 'false');
      }
    }, delay);
  }
  async function use(index) {
    if (!valid()) return;
    const preview = ready;
    await ctx.task('Design wird geöffnet', async () => {
      const saved = await images.save(preview.sources);
      if (!modal.open || ready !== preview) return;
      const data = briefDesign({...preview.state, images: saved});
      for (const page of data.pages) await ctx.pictures.page(page);
      if (!modal.open || ready !== preview) return;
      modal.close();
      ctx.open(
        {id: uid(), version: null, data},
        index,
        !!field.value.trim() || saved.some(k => k.startsWith('media:'))
      );
    });
  }
  function ai(mode) {
    const active = position,
      version = revision;
    const stillCurrent = () => modal.open && version === revision && !ctx.busy();
    host.assist({
      mode,
      target: field,
      task: 'Grafiktext',
      source: field.value.trim(),
      artwork: true,
      stillCurrent,
      imageLabel: 'Ins Design',
      async attach(media) {
        if (!stillCurrent()) throw Error('Auswahl geändert. Bitte das Bild in der Mediathek wählen.');
        images.assign(active, 'media:' + media.id);
        refresh();
      }
    });
  }
  async function add(files) {
    if (ctx.busy() || !files.length) return;
    await ctx.task('Fotos prüfen', async () => {
      await images.add(files, position, count);
      if (modal.open) refresh();
    });
  }
  function protectDraft(event) {
    if (event.target.closest('dialog') !== modal) return;
    if (event.type === 'click' && event.target !== modal && !event.target.closest('[data-gd=dismiss]'))
      return;
    const edited =
      field.value.trim() && field.value !== initial && !briefExamples.some(ex => ex.text === field.value);
    if (!edited && !images.pending()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (ctx.busy()) return;
    void decide(modal, 'Entwurf verwerfen?', 'Deine Änderungen sind noch nicht gespeichert.', 'Verwerfen', {
      cancel: 'Weiter bearbeiten',
      danger: true
    }).then(ok => {
      if (ok && modal.open && !ctx.busy()) modal.close();
    });
  }
  modal.addEventListener('cancel', protectDraft);
  modal.addEventListener('click', protectDraft, true);
  modal.addEventListener(
    'close',
    () => {
      clearTimeout(timer);
      revision++;
      images.close();
    },
    {once: true}
  );
  field.oninput = event => {
    if (!changedMode) series = preferSeries(field.value);
    const typing = event.inputType && event.inputType !== 'insertFromPaste' && (event.data?.length ?? 0) < 3;
    position =
      typing && series && /^---$/m.test(field.value)
        ? Math.max(
            0,
            field.value
              .slice(0, field.selectionStart)
              .split(/^---$/m)
              .filter(s => s.trim()).length - 1
          )
        : 0;
    refresh(115);
  };
  function separate() {
    if (ctx.busy()) return;
    try {
      const next = pageBreak(field.value, field.selectionStart, series);
      const sources = images.sources(count);
      sources.splice(next.page, 0, sources[next.page - 1] || '');
      images.replace(sources);
      series = changedMode = true;
      field.value = next.value;
      position = next.page;
      field.focus({preventScroll: true});
      field.setSelectionRange(next.at, next.at);
      refresh();
    } catch (error) {
      note.textContent = error.message;
      field.focus();
    }
  }
  field.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      separate();
    }
  });
  if (brand)
    brand.onchange = () => {
      colors.value = brand.value ? 'brand' : 'style';
      refresh();
    };
  colors.onchange = () => refresh();
  input.onchange = () => {
    const batch = [...input.files];
    input.value = '';
    void add(batch);
  };
  modal.addEventListener('paste', e => {
    const pics = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
    if (!pics.length || e.target.closest('dialog') !== modal) return;
    e.preventDefault();
    void add(pics);
  });
  modal.addEventListener('dragover', e => {
    if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
  });
  modal.addEventListener('drop', e => {
    if (!e.dataTransfer?.files.length) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.target.closest('dialog') === modal) void add([...e.dataTransfer.files]);
  });
  modal.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b || b.disabled || ctx.busy()) return;
    const {gd: key, value} = b.dataset;
    if (key === 'brief-ai') return ai(value);
    if (key === 'brief-break') return separate();
    if (key === 'brief-add') return input.click();
    if (key === 'brief-preview' && valid()) return briefPreview(modal, images.pictures, ready, position, use);
    if (key === 'brief-use') return use(position);
    if (key === 'brief-format') {
      const change = await pickFormat(modal, size);
      if (!change || !modal.open) return;
      size = change.size;
    } else if (key === 'brief-library') {
      const result = await chooseLogo(modal, host);
      if (!result || !modal.open) return;
      images.assign(position, result);
    } else if (key === 'brief-mode') {
      series = value === 'many';
      changedMode = true;
      position = 0;
    } else if (key === 'brief-example') {
      const example = briefExamples[Number(value)];
      if (!example) return;
      field.value = example.text;
      images.replace((example.images || [example.photo]).map(name => (name ? 'art:' + name : '')));
      changedMode = false;
      series = preferSeries(field.value);
      position = 0;
    } else if (key === 'brief-photo' && suggestions.includes(value)) images.assign(position, 'art:' + value);
    else if (key === 'brief-clear') images.assign(position, '');
    else if (key === 'brief-repeat') images.replace(Array(count).fill(images.sources(count)[position]));
    else if (key === 'brief-layout') layout = value;
    else if (key === 'brief-next') position++;
    else if (key === 'brief-prev') position = Math.max(0, position - 1);
    else if (key === 'brief-at') position = Number(value);
    else return;
    refresh();
  });
  refresh();
}
