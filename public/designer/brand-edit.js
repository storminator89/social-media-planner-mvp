import {popup, decide} from './ui.js';
import {isSavedImage} from '../saved-images.js';
import {freshBrand, withBrand} from './brand-design.js';
import {renderBoard, copyColor} from './brand-board.js';
import {brandFields, logoSlots, colorSlots} from './brand-fields.js';
import {localLogos, chooseLogo} from './brand-logos.js';
import {uid} from './layers.js';

export function editBrand(ctx, root, source = null, duplicate = false) {
  const {library, host} = ctx;
  const state = library.index.market;
  const kit = source ? structuredClone(source) : freshBrand(ctx.s?.page);
  if (duplicate) {
    kit.id = uid();
    kit.brand = kit.brand.slice(0, 132).toWellFormed() + ' · Kopie';
  }
  const isDefault = state.active === kit.id || !state.kits?.length;
  const dlg = popup(
    root,
    source && !duplicate ? 'Marke bearbeiten' : 'Neue Marke',
    brandFields(kit, isDefault, host.images().some(isSavedImage)),
    'gd-kit-editor'
  );
  const logos = localLogos(ctx);
  const q = sel => dlg.querySelector(sel);
  const name = q('[data-kit-field=brand]'),
    defaultCheck = q('[data-kit-pref=active]');
  const note = q('footer small'),
    picker = q('[data-kit-upload]'),
    store = q('[data-gd="kit-store"]');
  const code = q('[data-kit-code]');
  const initial = JSON.stringify(kit);
  const keys = () => [kit.logo, ...kit.variants].filter(Boolean);
  let saved = null,
    saving = false,
    index = 0,
    busy = false,
    error = '',
    invalid = false,
    closing = false;
  const out = new Promise(resolve => dlg.addEventListener('close', () => resolve(saved), {once: true}));
  const title = q('.gd-pop-title');
  function readiness() {
    store.disabled = !kit.brand.trim() || saving || busy || invalid;
    note.textContent = error || (invalid ? 'Bitte sechs Hex-Zeichen eingeben.' : '');
    code.setAttribute('aria-invalid', String(invalid));
  }
  function board() {
    renderBoard(q('.gd-kit-board'), kit, logos);
    readiness();
  }
  function defined() {
    const on = q('[data-kit-pref=font]').checked;
    const fonts = {};
    for (const select of dlg.querySelectorAll('select[data-kit-font]')) {
      select.disabled = !on;
      fonts[select.dataset.kitFont] = select.value;
    }
    if (on) kit.fonts = fonts;
    else delete kit.fonts;
  }
  function updateColors(refresh = true) {
    invalid = false;
    index = Math.max(0, Math.min(index, kit.colors.length - 1));
    colorSlots(dlg, kit, index, refresh);
    board();
  }
  function displayLogos() {
    logos.keep(keys());
    logoSlots(dlg, kit, logos);
    board();
  }
  function selectTab(value) {
    dlg.dataset.tab = value;
    for (const section of dlg.querySelectorAll('[data-kit-section]'))
      section.hidden = section.dataset.kitSection !== value;
    for (const tab of dlg.querySelectorAll('[data-gd="kit-tab"]'))
      tab.setAttribute('aria-pressed', String(tab.dataset.value === value));
    q('.gd-kit-form').scrollTop = 0;
  }
  function setList(list) {
    const unique = [...new Set(list)];
    kit.logo = unique.shift() || '';
    kit.variants = unique.slice(0, 2);
    if (!kit.logo) delete kit.matte;
    displayLogos();
  }
  async function waitFor(work) {
    if (saving || busy || !dlg.open) return;
    busy = true;
    error = '';
    readiness();
    const grid = q('.gd-kit-grid');
    grid.inert = true;
    try {
      await work();
    } catch (e) {
      error = e.message || 'Die Marke konnte nicht gespeichert werden.';
    } finally {
      busy = false;
      grid.inert = false;
      readiness();
    }
  }
  async function attach(file) {
    if (!file || keys().length >= 3) return;
    await waitFor(async () => {
      const key = await logos.add(file);
      if (!dlg.open) return;
      setList([...keys(), key]);
      selectTab('data');
    });
  }
  function commit() {
    if (store.disabled) return;
    return waitFor(async () => {
      saving = true;
      title.inert = true;
      note.textContent = 'Wird gespeichert …';
      try {
        const record = await logos.save({...kit, brand: kit.brand.trim(), address: kit.address.trim()});
        if (!dlg.open) return;
        await library.saveBrands(withBrand(state, record, defaultCheck.checked));
        saved = record.id;
        dlg.close();
      } finally {
        title.inert = false;
        saving = false;
      }
    });
  }
  async function cancel(e) {
    if (!saving && !invalid && isDefault === defaultCheck.checked && initial === JSON.stringify(kit)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (saving || closing) return;
    closing = true;
    if (
      await decide(dlg, 'Änderungen verwerfen?', 'Die Marke bleibt unverändert.', 'Verwerfen', {
        danger: true,
        cancel: 'Weiter bearbeiten'
      })
    )
      dlg.close();
    closing = false;
  }
  dlg.addEventListener('cancel', cancel);
  dlg.addEventListener(
    'click',
    e => {
      if (e.target.closest('dialog') === dlg && (e.target === dlg || e.target.closest('[data-gd="dismiss"]')))
        void cancel(e);
    },
    true
  );
  dlg.ondragover = e => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer?.types.includes('Files') && keys().length < 3 && !busy) dlg.dataset.drop = 'true';
  };
  dlg.ondragleave = e => {
    if (!dlg.contains(e.relatedTarget)) delete dlg.dataset.drop;
  };
  dlg.ondrop = e => {
    e.preventDefault();
    e.stopPropagation();
    delete dlg.dataset.drop;
    if (!e.dataTransfer?.files?.length) return;
    if (e.dataTransfer.files.length > 1) {
      error = 'Bitte ein Logo nach dem anderen ablegen.';
      readiness();
      return;
    }
    void attach(e.dataTransfer.files[0]);
  };
  picker.onchange = () => {
    const file = picker.files[0];
    picker.value = '';
    void attach(file);
  };
  dlg.oninput = e => {
    const field = e.target;
    error = '';
    if (field.dataset.kitField) kit[field.dataset.kitField] = field.value;
    if (field.matches('[data-kit-color]')) {
      kit.colors[index] = field.value;
      updateColors(false);
      return;
    }
    if (field === code) {
      const match = /^#?([a-f\d]{6})$/i.exec(code.value.trim());
      if (!match) {
        invalid = true;
        readiness();
        return;
      }
      kit.colors[index] = '#' + match[1].toLowerCase();
      updateColors(false);
      return;
    }
    if (field.matches('[data-kit-matte]')) {
      if (field.value) kit.matte = field.value;
      else delete kit.matte;
    }
    if (field.matches('[data-kit-font],[data-kit-pref=font]')) defined();
    board();
  };
  code.onkeydown = e => {
    if (e.key === 'Escape') {
      e.stopImmediatePropagation();
      e.preventDefault();
      code.value = kit.colors[index].toUpperCase();
      invalid = false;
      readiness();
    }
  };
  dlg.addEventListener('click', async e => {
    const button = e.target.closest('button');
    if (!button || button.disabled || busy) return;
    const {gd, value} = button.dataset;
    error = '';
    if (gd === 'kit-store') {
      await commit();
      return;
    }
    if (gd === 'kit-tab') selectTab(value);
    if (gd === 'kit-hex') return copyColor(ctx, value);
    if (gd === 'kit-add-file') picker.click();
    if (gd === 'kit-add-media') {
      const key = await chooseLogo(dlg, host);
      if (key)
        await waitFor(async () => {
          await logos.load(key);
          setList([...keys(), key]);
        });
    }
    if (gd === 'kit-primary') setList([value, ...keys()]);
    if (gd === 'kit-remove-logo') setList(keys().filter(s => s !== value));
    if (gd === 'kit-extract' && kit.logo) {
      await waitFor(async () => {
        const colors = await logos.colors(kit.logo);
        if (!colors.length) throw Error('Keine sichtbare Farbe im Logo.');
        kit.colors = colors;
        index = 0;
        updateColors();
      });
    }
    if (gd === 'kit-swatch') {
      index = Number(value);
      updateColors();
      q('[data-gd=kit-swatch][aria-pressed=true]')?.focus();
    }
    if (gd === 'kit-add-color' && kit.colors.length < 8) {
      index = kit.colors.push('#ffb435') - 1;
      updateColors();
      code.select();
    }
    if (gd === 'kit-remove-color') {
      kit.colors.splice(index, 1);
      updateColors();
    }
    if (gd === 'kit-swap') {
      const j = index + Number(value);
      if (j >= 0 && j < kit.colors.length) {
        [kit.colors[index], kit.colors[j]] = [kit.colors[j], kit.colors[index]];
        index = j;
        updateColors();
      }
    }
    readiness();
  });
  selectTab('data');
  defined();
  displayLogos();
  updateColors();
  if (!kit.brand) name.focus();
  return out;
}
