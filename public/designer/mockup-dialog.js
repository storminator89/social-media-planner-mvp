import {sceneLibrary} from './scene-library.js';
import {designLimits} from '../workflows/design-model.mjs';
import {mockupSources, proofArtwork, saveArtwork} from './mockup-art.js';
import {
  mockupPage,
  sameScene,
  sceneSource,
  readPrint,
  currentMockup,
  printSettings,
  smartFit,
  printId,
  reviseMockup,
  applyMockup,
  checkMockup
} from './mockup-model.js';
import {mockupInput} from './mockup-input.js';
import {mockupStage} from './mockup-stage.js';
import {mockupView} from './mockup-panel.js';
import {small, popup} from './ui.js';
import {localLogos} from './brand-logos.js';
import {exportImage} from './render.js';
import {exportName, downloadFile} from './output.js';

export function mockupDialog(ctx, {previous, index = ctx.s.index} = {}) {
  const {s, pictures, root} = ctx;
  const {size, pages, name} = s.data,
    original = pages[index];
  const edit = currentMockup(original);
  const items = mockupSources(ctx, index);
  const files = localLogos(ctx);
  const dialog = popup(previous || root, 'Mockups', mockupView(items, edit), 'gd-mockup');
  const q = sel => dialog.querySelector(sel);
  q('.gd-pop-title h2').insertAdjacentHTML(
    'afterend',
    small('mock-undo', 'undo', 'Rückgängig') + small('mock-redo', 'redo', 'Wiederholen')
  );
  const button = action => q('[data-gd="mock-' + action + '"]');
  const select = q('[data-mock-source]'),
    file = q('[data-mock-file]'),
    ink = q('[data-mock-ink]'),
    copy = q('[data-mock-copy]');
  const display = q('[data-mock-color]');
  const note = q('.gd-mock-footer [role=status]');
  const valid = () =>
    dialog.open && dialog.isConnected && s.data.pages[index] === original && s.data.size === size;
  const stage = mockupStage(dialog, size, pictures, show);
  const past = [],
    future = [];
  let key = edit?.key || 'board',
    settings = printSettings(key);
  let page = null,
    proof = null,
    loading = false,
    busy = false,
    before = false,
    revision = 0,
    error = '';
  let last = '',
    until = 0;
  if (copy && edit.print.locked) {
    copy.checked = true;
    copy.disabled = true;
  }
  const replace = () => !!edit && !copy.checked;
  const full = () => !replace() && pages.length >= designLimits.pages;
  const input = mockupInput(stage.target, size, {
    read: () => ({print: currentMockup(page).print, box: proof.box, settings}),
    available: () => !!page && !busy && !loading,
    apply: change,
    finish: (old, cancel) => {
      if (cancel) settings = old;
      else remember({key, settings: old});
      show();
    }
  });
  const buttonSet = dialog.querySelectorAll('button[data-gd="mock-mode"],[data-gd="mock-scene"]');
  function show() {
    if (!dialog.open) return;
    const available = pictures.get(sceneSource(key));
    let msg = busy ? 'Wird vorbereitet …' : error;
    if (!msg && !available)
      msg =
        typeof key === 'object'
          ? 'Bitte das Foto erneut öffnen.'
          : q('[data-value="' + key + '"]').classList.contains('gd-unavailable')
            ? 'Szene erneut wählen.'
            : 'Szene wird geladen …';
    if (!msg && loading) msg = 'Motiv wird geladen …';
    page = null;
    if (proof && available) {
      const base = mockupPage(size, key, proof.source, settings, proof.alt);
      page = edit && !edit.print.locked ? reviseMockup(original, base, settings) : base;
    }
    const custom = button('custom'),
      own = typeof key === 'object';
    custom.disabled = !proof || busy || loading;
    custom.setAttribute('aria-pressed', String(own));
    const total = ctx.library.index.scenes?.length;
    custom.querySelector('span').textContent = own
      ? key.name
      : total
        ? 'Eigene Szenen · ' + total
        : 'Eigene Szene';
    stage.update(page, proof, before);
    stage.message(msg);
    dialog.dataset.ready = page && !busy && !loading ? 'true' : 'false';
    for (const b of buttonSet) {
      b.setAttribute(
        'aria-pressed',
        String(b.dataset.value === (b.dataset.gd === 'mock-mode' ? settings.mode : key))
      );
      b.disabled = busy;
    }
    for (const slider of dialog.querySelectorAll('[data-mock-slider]')) {
      const value =
        slider.dataset.mockSlider === 'scale' ? settings.scale : Math.round(settings.opacity * 100);
      slider.value = String(value);
      slider.nextElementSibling.textContent = value + ' %';
      slider.disabled = busy;
    }
    ink.checked = settings.ink;
    display.parentElement.hidden = key !== 'phone';
    display.value = settings.display || '#181822';
    display.disabled = busy;
    button('before').setAttribute('aria-pressed', String(before));
    button('apply').disabled = busy || loading || !page || full();
    button('download').disabled = busy || loading || !page;
    button('undo').disabled = busy || !past.length;
    button('redo').disabled = busy || !future.length;
    button('center').disabled = busy || (settings.x === 0.5 && settings.y === 0.5);
    for (const el of [button('file'), button('before'), button('reset'), select, ink, q('[data-gd=dismiss]')])
      el.disabled = busy;
    if (copy) copy.disabled = busy || edit.print.locked;
    note.textContent = full()
      ? 'Alle zehn Seiten belegt.'
      : proof && (proof.local || proof.fingerprint)
        ? 'Beim Übernehmen landet das Motiv auch in der Mediathek.'
        : '';
  }
  function remember(from, group = '') {
    if (sameScene(from.key, key) && JSON.stringify(from.settings) === JSON.stringify(settings)) return;
    if (!group || group !== last || Date.now() > until) {
      past.push(from);
      if (past.length > 64) past.shift();
    }
    last = group;
    until = Date.now() + 550;
    future.length = 0;
  }
  function change(patch, live = false, group = '') {
    const from = {key, settings};
    settings = {...settings, ...patch};
    before = false;
    if (!live) remember(from, group);
    show();
  }
  function scene(next) {
    const from = {key, settings};
    key = next;
    before = false;
    settings = smartFit(key, proof);
    remember(from);
    stage.loadScene(key);
    show();
  }
  function undo(redo = false) {
    const from = redo ? future : past,
      to = redo ? past : future;
    if (!from.length || busy || input.active) return;
    to.push({key, settings});
    ({key, settings} = from.pop());
    last = '';
    before = false;
    show();
  }
  async function load() {
    const token = ++revision,
      item = items[Number(select.value)];
    past.length = future.length = 0;
    last = error = '';
    before = false;
    proof = null;
    loading = true;
    show();
    try {
      const data = await proofArtwork(ctx, item, files);
      if (!valid() || revision !== token) return;
      const compact = !!(
        item.selection ||
        item.group === 'Marken' ||
        item.local ||
        item.group === 'Mediathek'
      );
      const tone = item.page?.background || edit?.print.projection?.imprint?.display;
      proof = {...data, compact, display: tone && tone !== 'transparent' ? tone : '#181822'};
      settings =
        edit && sameScene(edit.key, key) && edit.print.source === item.source
          ? readPrint(edit.print)
          : smartFit(key, proof);
    } catch (e) {
      if (token === revision) error = e.message;
    } finally {
      if (token === revision) {
        loading = false;
        show();
      }
    }
  }
  select.onchange = load;
  if (copy) copy.onchange = show;
  file.onchange = async () => {
    const photo = file.files?.[0];
    file.value = '';
    if (!photo || busy) return;
    try {
      busy = true;
      show();
      const local = await files.add(photo);
      if (!valid()) return;
      const prior = items.findIndex(o => o.local);
      if (prior >= 0) {
        select.querySelector('option[value="' + prior + '"]')?.remove();
        items.splice(prior, 1);
      }
      files.keep([local]);
      const option = document.createElement('option');
      option.value = String(items.length);
      option.textContent = photo.name;
      items.push({name: photo.name, local});
      select.append(option);
      select.value = option.value;
      await load();
    } catch (e) {
      error = e.message;
    } finally {
      busy = false;
      show();
    }
  };
  display.oninput = () => change({display: display.value}, false, 'display');
  ink.onchange = () => change({ink: ink.checked});
  dialog.oninput = e => {
    const name = e.target.dataset.mockSlider;
    if (name && !busy) change({[name]: e.target.valueAsNumber / (name === 'scale' ? 1 : 100)}, false, name);
  };
  async function finish(download) {
    if (!valid() || !page || busy || loading) return;
    const current = page;
    busy = true;
    before = false;
    show();
    try {
      if (download) {
        const blob = await exportImage(current, size, proof.pictures, {maxBytes: 20 * 1024 * 1024});
        if (valid())
          downloadFile(
            blob,
            exportName(name) + '-' + (typeof key === 'string' ? key : exportName(key.name)) + '.jpg'
          );
        return;
      }
      const update = replace(),
        at = update ? index : index + 1;
      checkMockup(s.data, at, current, update);
      const source = await saveArtwork(ctx, proof, valid, files);
      if (!valid()) return;
      const adopted = {...current, layers: current.layers.map(l => (l.id === printId ? {...l, source} : l))};
      applyMockup(s, at, adopted, update);
      dialog.close();
      previous?.close();
    } catch (e) {
      error = e.message;
    } finally {
      busy = false;
      show();
    }
  }
  dialog.addEventListener('keydown', e => {
    if (e.key === 'Escape' && (busy || input.active)) {
      e.preventDefault();
      input.cancel();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && ['z', 'y'].includes(e.key.toLowerCase())) {
      e.preventDefault();
      undo(e.shiftKey || e.key.toLowerCase() === 'y');
    }
  });
  dialog.addEventListener('cancel', e => {
    if (busy) e.preventDefault();
  });
  dialog.addEventListener(
    'click',
    e => {
      if (busy && e.target === dialog) e.stopImmediatePropagation();
    },
    true
  );
  dialog.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.disabled || busy || input.active) return;
    const {gd, value} = b.dataset;
    error = '';
    switch (gd) {
      case 'mock-custom':
        if (proof)
          void sceneLibrary(dialog, ctx, proof).then(next => {
            if (!valid()) return;
            if (next) scene(next);
            else show();
          });
        break;
      case 'mock-scene':
        if (key !== value) scene(value);
        else {
          stage.loadScene(key);
          show();
        }
        break;
      case 'mock-mode':
        change({mode: value, x: 0.5, y: 0.5, scale: 100});
        break;
      case 'mock-before':
        before = !before;
        show();
        break;
      case 'mock-file':
        file.click();
        break;
      case 'mock-center':
        change({x: 0.5, y: 0.5});
        break;
      case 'mock-reset':
        scene(key);
        break;
      case 'mock-undo':
        undo();
        break;
      case 'mock-redo':
        undo(true);
        break;
      case 'mock-apply':
        void finish(false);
        break;
      case 'mock-download':
        void finish(true);
        break;
    }
  });
  dialog.addEventListener('close', () => files.keep([]));
  if (typeof key === 'object') stage.loadScene(key);
  void load();
}
