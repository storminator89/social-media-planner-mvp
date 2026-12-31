import {btn, esc, popup} from './ui.js';
import {isSavedImage} from '../saved-images.js';
import {designLimits} from '../workflows/design-model.mjs';
import {imageDirectory} from './series-fields.js';
import {chooseSeriesImage} from './series-images.js';
import {previewArt} from './photos.js';
import {thumbnails} from './thumbnails.js';
import {panoramaPlan, panoramaCrop, panoramaFrames} from './panorama.js';
import {panoramaGesture} from './panorama-gesture.js';
import {panoramaMarkup, panoramaStage} from './panorama-stage.js';
import {clamp} from './layers.js';

function form(group, length) {
  const modes = [
    ...(group && !group.locked ? [['edit', 'Panorama bearbeiten']] : []),
    ['new', 'Neues Karussell'],
    ...(length > 1 ? [['here', 'In diesem Design']] : [])
  ];
  const options = rows => rows.map(([k, label]) => `<option value="${k}">${label}</option>`).join('');
  return `<div class="gd-pano-body">
    ${panoramaMarkup()}
    <div class="gd-pano-form">
     <div class="gd-pictures"></div>
     ${btn('pano-browse', 'image-plus', 'Foto auswählen', 'gd-outline')}
     <label ${modes.length === 1 ? 'hidden' : ''}>Ziel<select data-pano-mode>${options(modes)}</select></label>
     <div class="gd-pano-place">
       <label data-here>Ab Seite<select data-pano-start>${options(Array.from({length: Math.max(0, length - 1)}, (_, i) => [i, i + 1]))}</select></label>
       <label>Seiten<select data-pano-count>${options(Array.from({length: designLimits.pages - 1}, (_, i) => [i + 2, i + 2]))}</select></label>
       <label>Fläche<select data-pano-frame>${options(Object.entries(panoramaFrames))}</select></label>
     </div>
     <label data-height class="gd-slider"><span>Bildhöhe<output></output></span><input aria-label="Bildhöhe in Prozent" type="range" min="15" max="100" step="1"></label>
     <label data-back class="gd-check"><input type="checkbox" checked>In den Hintergrund</label>
     <small data-pano-info></small>
    </div>
   </div>
   <footer class="gd-pop-foot">
    <small role="status"></small>
    ${btn('dismiss', '', 'Abbrechen', 'gd-plain')}
    ${btn('pano-use', 'check', 'Erstellen', 'gd-primary', '', 'disabled')}
   </footer>`;
}

export function panoramaDialog(ctx) {
  const {s, pictures, root} = ctx;
  const plan = panoramaPlan(s),
    {group, initial} = plan;
  const settings = {...initial},
    length = s.data.pages.length;
  const modal = popup(root, 'Panorama-Karussell', form(group, length), 'gd-pano');
  const q = key => modal.querySelector(key);
  const mode = q('[data-pano-mode]'),
    count = q('[data-pano-count]'),
    start = q('[data-pano-start]'),
    height = q('[data-height] input'),
    frame = q('[data-pano-frame]'),
    slider = q('.gd-pano-zoom input'),
    info = q('[data-pano-info]'),
    use = q('[data-gd=pano-use]'),
    status = q('[role=status]');
  const images = imageDirectory(s.data, ctx.host.images().filter(isSavedImage));
  const sources = [...new Set([initial.source, 'art:alpinerail', 'art:berryfarm', 'art:pastries'])];
  const thumbs = thumbnails(pictures, modal);
  const stage = panoramaStage(modal, pictures, s.size);
  let live = null,
    token = 0,
    raf = 0;
  function choices() {
    thumbs.clear();
    const area = q('.gd-pictures');
    const choices = [...sources];
    if (!choices.includes(settings.source)) choices.unshift(settings.source);
    area.style.gridTemplateColumns = 'repeat(' + choices.length + ',minmax(0,1fr))';
    area.innerHTML = choices
      .map(source => {
        const title = esc(images.name(source) || 'Eigenes Foto');
        return `<button type="button" class="gd-pic" title="${title}" aria-label="${title}" data-pano-photo="${esc(source)}" aria-pressed="${settings.source === source}"><canvas data-art="${esc(source)}" aria-hidden="true"></canvas></button>`;
      })
      .join('');
    previewArt(area, thumbs);
  }
  function controls() {
    const edit = settings.mode === 'edit',
      here = settings.mode === 'here',
      range = here ? length - settings.start : designLimits.pages;
    settings.count = clamp(settings.count, 2, range);
    count.value = String(settings.count);
    mode.value = settings.mode;
    start.value = String(settings.start);
    frame.value = settings.frame;
    height.value = String(settings.amount);
    q('[data-height] output').textContent = settings.amount + ' %';
    q('[data-height]').hidden = edit || settings.frame === 'full';
    q('[data-here]').hidden = q('[data-back]').hidden = !here;
    q('.gd-pano-place').hidden = edit;
    for (const n of count.options) n.disabled = Number(n.value) > range;
    use.querySelector('span').textContent = edit ? 'Aktualisieren' : here ? 'Einfügen' : 'Erstellen';
    info.textContent = edit
      ? 'Seite ' +
        (group.start + 1) +
        ' bis ' +
        (group.start + group.count) +
        (group.different ? ' · Die Fotos werden vereinheitlicht.' : '')
      : group?.locked
        ? 'Eine Panorama-Ebene ist gesperrt oder ausgeblendet.'
        : here && settings.behind
          ? 'Hinter vorhandenen Ebenen'
          : '';
    info.hidden = !info.textContent;
  }
  function zoomUI() {
    const percent = Math.round(settings.zoom * 100);
    slider.value = String(percent);
    q('.gd-pano-zoom output').textContent = percent + ' %';
    q('[data-gd=pano-flip]').setAttribute('aria-pressed', String(settings.flip));
  }
  function report(message = '') {
    status.textContent = message;
    status.classList.toggle('gd-batch-error', !!message);
    use.disabled = !!message || !live;
  }
  async function load() {
    const id = ++token;
    live = null;
    controls();
    zoomUI();
    report();
    stage.view.setAttribute('aria-busy', 'true');
    try {
      const scene = plan.preview(settings);
      const [image] = await Promise.all([
        pictures.load(settings.source),
        ...scene.pages.map(p => pictures.page(p))
      ]);
      if (id !== token || !modal.open || !image) return;
      live = {scene, image};
      stage.update(scene.pages);
      report();
    } catch (error) {
      if (id === token) report(error.message);
    } finally {
      if (id === token) stage.view.removeAttribute('aria-busy');
    }
  }
  function crop(next) {
    if (!live) return;
    Object.assign(settings, panoramaCrop(next));
    zoomUI();
    if (!raf)
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (!live) return;
        live.scene = plan.preview(settings);
        stage.update(live.scene.pages);
        report();
      });
  }
  const zoom = panoramaGesture(stage, s.size, () => live, crop);
  slider.oninput = () => zoom(Number(slider.value) / 100);
  const bind = (el, fn) => {
    el.onchange = () => {
      fn(el.value);
      void load();
    };
  };
  bind(count, value => (settings.count = Number(value)));
  bind(frame, value => (settings.frame = value));
  bind(start, value => (settings.start = Number(value)));
  bind(mode, value => {
    settings.mode = value;
    if (value === 'edit') Object.assign(settings, panoramaCrop(s.item));
  });
  const back = q('[data-back] input');
  bind(back, () => (settings.behind = back.checked));
  height.oninput = () => {
    settings.amount = Number(height.value);
    controls();
    if (live) crop(settings);
    else void load();
  };
  function choose(source) {
    Object.assign(settings, panoramaCrop(), {source: source || initial.source});
    choices();
    void load();
  }
  modal.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button || !modal.open || button.disabled) return;
    const {gd, panoPhoto} = button.dataset;
    if (panoPhoto && settings.source !== panoPhoto) return choose(panoPhoto);
    if (gd === 'pano-browse')
      return chooseSeriesImage(ctx, modal, images, 0, settings.source, choose, 'Panoramafoto');
    if (gd === 'pano-flip') return crop({...settings, flip: !settings.flip});
    if (gd === 'pano-reset') return crop(panoramaCrop());
    if (gd === 'pano-use' && live) {
      try {
        const result = plan.apply(settings);
        modal.close();
        if (settings.mode === 'new') void ctx.copy(result, 0, {saveOriginal: false});
        else if (result)
          ctx.notify(settings.mode === 'edit' ? 'Panorama aktualisiert.' : 'Panorama eingefügt.');
      } catch (error) {
        report(error.message);
      }
    }
  });
  modal.addEventListener(
    'close',
    () => {
      token++;
      cancelAnimationFrame(raf);
      thumbs.clear();
    },
    {once: true}
  );
  choices();
  void load();
}
