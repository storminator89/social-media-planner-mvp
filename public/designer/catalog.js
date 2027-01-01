import {fileTypes} from './sheet-table.js';
import {sheetFile} from './sheet-file.js';
import {allProducts, buildFlyer} from './market.js';
import {assignFiles, keepsLayout, productKey} from './product-list.js';
import {uploadPhoto} from './photos.js';
import {
  displayPrice,
  marketStyles,
  offerStyle,
  productLabels,
  readProducts,
  saleInfo,
  seasonalCirculars
} from './offers.js';
import {btn, esc, popup, small, decide} from './ui.js';
import {paint} from './render.js';

const fields = Object.keys(productLabels);
const empty = () => Object.fromEntries(fields.map(key => [key, '']));
function table(rows) {
  return `<table class="gd-product-list"><thead><tr>${fields.map(k => `<th>${esc(productLabels[k])}</th>`).join('')}<th></th></tr></thead>
  <tbody>${rows
    .map(
      (row, i) => `<tr>
    ${fields.map(key => `<td><input aria-label="${esc(productLabels[key])} ${i + 1}" maxlength="100" data-cell="${key}" data-row="${i}" value="${esc(row[key] || '')}"></td>`).join('')}
    <td>${small('delete-product', 'trash', 'Artikel ' + (i + 1) + ' löschen', String(i))}</td></tr>`
    )
    .join('')}</tbody></table>`;
}
export function sampleList(style, size) {
  const heading = 'Produkt;Neuer Preis;Einheit;Alter Preis;Grundpreis;Tiefstpreis';
  const seasonal = seasonalCirculars.find(t => t.season === style);
  if (!seasonal)
    return (
      heading +
      '\nRispentomaten;1,49;500 g;1,99;2,98 €/kg;1,89\nErdbeeren;2,49;250 g;2,99;9,96 €/kg;2,99\nBananen;1,29;pro kg;1,79;;1,59'
    );
  const examples = allProducts({pages: [seasonal.create(size)]});
  return [heading, ...examples.map(p => fields.map(key => p[key]).join(';'))].join('\n');
}

export function offerTable({root, s, pictures, notify, library, retail}, paste = false) {
  const initial = offerStyle(s.page.template) ?? {style: 'original', capacity: 1};
  const single = initial.style === 'original';
  let recent = [];
  let rows = allProducts(s.data).map(p => ({...p, original: p.name}));
  if (!rows.length) rows = [empty()];
  const choices = season =>
    Object.entries(marketStyles)
      .filter(([, t]) => !!t.season === season)
      .map(
        ([id, t]) => `<option value="${id}" ${id === initial.style ? 'selected' : ''}>${esc(t.name)}</option>`
      )
      .join('');
  const styles =
    (single ? '<option value="original" selected>Diese Vorlage</option>' : '') +
    choices(false) +
    '<optgroup label="Saison">' +
    choices(true) +
    '</optgroup>';
  const per = [1, 2, 3, 4, 5, 6]
    .map(n => `<option value="${n}" ${n === initial.capacity ? 'selected' : ''}>${n}</option>`)
    .join('');
  const modal = popup(
    root,
    'Wochenangebote',
    `<div class="gd-pop-body gd-catalog">
    <div class="gd-collection">
      <div class="gd-row gd-collection-options"><label>Gestaltung<select name="style">${styles}</select></label>
        <label>Pro Seite<select name="capacity">${per}</select></label>
        ${btn('use-csv', 'table', 'Liste einfügen', 'gd-soft')}</div>
      <section class="gd-import" hidden>
        <label>Aus Excel oder als CSV<textarea rows="6" name="paste" maxlength="64000" placeholder="${esc(sampleList(initial.style, s.size))}"></textarea></label>
        <div class="gd-row">
          ${btn('pick-csv', 'upload', 'Excel oder CSV', 'gd-outline')}
          <input type="file" name="upload" accept="${fileTypes}" hidden>
          ${btn('sample', '', 'Beispiel')}
          ${btn('read-csv', 'check', 'Liste prüfen', 'gd-primary')}
        </div>
      </section>
      <div data-table-area>
        <div class="gd-table-scroll"></div>
        <div class="gd-row gd-collection-add">
          ${btn('new-product', 'plus', 'Artikel')}
          ${btn('match-photos', 'image-plus', 'Fotos zuordnen', 'gd-soft')}
          <input type="file" name="photos" multiple hidden accept="image/jpeg,image/png,image/webp">
          <label class="gd-check"><input type="checkbox" name="matches" checked> Fotos wiederverwenden</label>
          <label class="gd-check"><input type="checkbox" name="base" checked> Grundpreise ergänzen</label>
        </div>
      </div>
    </div>
    <div class="gd-catalog-preview">
      <canvas aria-label="Vorschau der Angebote"></canvas>
      <div class="gd-row">${small('prev-view', 'chevron-left', 'Vorige Vorschau')}<small data-counter></small>${small('next-view', 'chevron-right', 'Nächste Vorschau')}</div>
    </div>
  </div>
  <footer class="gd-pop-foot gd-catalog-foot"><small role="status"></small>
    ${btn('dismiss', '', 'Abbrechen')}${btn('apply-products', 'check', 'Seiten ersetzen', 'gd-primary')}
  </footer>`,
    'gd-offers-modal'
  );
  const get = key => modal.querySelector(key);
  const control = name => get('[name="' + name + '"]');
  const note = get('[role=status]'),
    sheet = get('.gd-table-scroll'),
    area = get('[data-table-area]'),
    csv = control('paste');
  const confirm = get('[data-gd="apply-products"]');
  let serial = 0,
    view = 0,
    timer;
  const capacity = () => Number(control('capacity').value);
  const settings = () => ({
    capacity: capacity(),
    style: control('style').value,
    keepFonts: retail.fonts,
    keepColors: retail.colors
  });
  const original = () => control('style').value === 'original';
  function setLayout() {
    if (original() && rows.length > 10) control('style').value = 'ernte';
    if (original()) control('capacity').value = '1';
    else if (rows.length > capacity() * 10) control('capacity').value = String(Math.ceil(rows.length / 10));
    control('capacity').disabled = original();
  }
  function showTable() {
    const left = sheet.scrollLeft,
      top = sheet.scrollTop;
    sheet.innerHTML = table(rows);
    sheet.scrollTo(left, top);
    get('[data-gd="new-product"]').disabled = rows.length >= 60;
  }
  function showImport(on) {
    area.hidden = on;
    get('.gd-import').hidden = !on;
    const toggle = get('[data-gd="use-csv"]');
    toggle.setAttribute('aria-pressed', String(on));
    toggle.querySelector('span').textContent = on ? 'Zur Tabelle' : 'Liste einfügen';
    if (on) csv.focus();
    preview();
  }
  function message(text, error = false) {
    note.textContent = text;
    note.classList.toggle('gd-error', error);
  }
  function build() {
    const prepared = rows.map(({source, original, ...row}, i) => {
      const p = Object.fromEntries(fields.map(key => [key, String(row[key] || '').trim()]));
      if (!p.name || !p.price) throw Error('Artikel ' + (i + 1) + ' braucht einen Namen und einen Preis.');
      if (original && productKey(p.name) === productKey(original) && source) p.source = source;
      for (const field of ['price', 'old', 'reference']) p[field] = displayPrice(p[field]);
      if (control('base').checked && !p.base) p.base = saleInfo(p).base || '';
      return p;
    });
    if (!prepared.length) throw Error('Bitte einen Artikel hinzufügen.');
    if (prepared.length > capacity() * 10)
      throw Error('Maximal zehn Seiten. Bitte mehr Artikel pro Seite wählen.');
    return buildFlyer(s.data, s.index, settings(), prepared, control('matches').checked, recent);
  }
  function preview() {
    clearTimeout(timer);
    const seq = ++serial;
    const canvas = get('canvas');
    confirm.disabled = true;
    try {
      const data = build();
      view = Math.max(0, Math.min(view, data.pages.length - 1));
      const current = data.pages[view];
      const draw = () => paint(canvas, current, data.size, pictures, {maxSide: 580});
      draw();
      pictures.page(current).then(
        () => {
          if (seq === serial && modal.open) draw();
        },
        () => {}
      );
      get('[data-counter]').textContent = view + 1 + ' / ' + data.pages.length;
      get('[data-gd="prev-view"]').disabled = view === 0;
      get('[data-gd="next-view"]').disabled = view >= data.pages.length - 1;
      confirm.disabled = area.hidden;
      const keep = keepsLayout(s.data, s.index, settings(), rows.length);
      const count = data.pages.length === 1 ? '1 Seite' : data.pages.length + ' Seiten';
      confirm.querySelector('span').textContent = keep
        ? 'Angebote übernehmen'
        : 'Durch ' + count + ' ersetzen';
      const shots = allProducts(data).filter(p => p.source).length;
      message(
        area.hidden
          ? 'Produkt und neuer Preis sind erforderlich.'
          : rows.length + ' Artikel · ' + shots + ' mit Bild' + (keep ? '' : ' · Neues Layout')
      );
    } catch (error) {
      message(error.message, true);
    }
  }
  function read(text) {
    try {
      rows = readProducts(text, 6);
      setLayout();
      view = 0;
      showTable();
      showImport(false);
    } catch (error) {
      message(error.message, true);
    }
  }
  function adjust(e) {
    const target = e.target;
    if (target.dataset.cell) {
      const index = Number(target.dataset.row);
      const item = rows[index],
        field = target.dataset.cell;
      const calculated =
        (field === 'price' || field === 'unit') && item.base && item.base === saleInfo(item).base;
      if (calculated) item.autoBase = true;
      if (field === 'base') item.autoBase = false;
      item[field] = target.value;
      if (item.autoBase) {
        item.base = saleInfo(item).base || '';
        sheet.querySelector('[data-cell="base"][data-row="' + index + '"]').value = item.base;
      }
      view = Math.floor(index / capacity());
      clearTimeout(timer);
      timer = setTimeout(preview, 150);
    } else if (target !== csv && target.type !== 'file') {
      if (target === control('style')) {
        // Coming from individual slides, the disabled capacity was always
        // one. Offer a single sheet first and leave a chosen capacity alone.
        if (target.value === 'blatt' && control('capacity').disabled && rows.length <= 6)
          control('capacity').value = String(Math.max(1, rows.length));
        csv.placeholder = sampleList(settings().style, s.size);
      }
      setLayout();
      preview();
    }
  }
  sheet.addEventListener('paste', e => {
    const value = e.clipboardData?.getData('text/plain') || '';
    if (!/[\n\t]/.test(value)) return;
    e.preventDefault();
    csv.value = value;
    showImport(true);
  });
  control('upload').onchange = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await sheetFile(modal, file);
      if (text === null || !modal.open) return;
      csv.value = text;
      read(text);
    } catch (error) {
      message(error.message, true);
    }
  };
  modal.addEventListener('input', adjust);
  control('photos').onchange = async e => {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    try {
      const matches = assignFiles(rows, files);
      const chosen = new Set(matches.values());
      if (!chosen.size)
        throw Error('Kein Treffer. Der Dateiname muss dem Artikel entsprechen, z. B. Erdbeeren.jpg.');
      const info = `${chosen.size} von ${files.length} Dateien passen zu ${matches.size} Artikeln. Die zugeordneten Fotos werden in der Mediathek gespeichert.`;
      if (
        !(await decide(modal, 'Fotos nach Dateiname zuordnen?', info, 'Fotos übernehmen', {
          icon: 'image-plus'
        }))
      )
        return;
      const imported = new Map();
      const stop = e => e.preventDefault();
      modal.addEventListener('cancel', stop);
      modal.querySelector('.gd-pop-body').inert = true;
      const disable = modal.querySelectorAll('button[data-gd="dismiss"],button[data-gd="apply-products"]');
      disable.forEach(b => (b.disabled = true));
      clearTimeout(timer);
      try {
        for (const [index, file] of matches) {
          if (!imported.has(file)) {
            message(`Foto ${imported.size + 1} von ${chosen.size} wird gespeichert …`);
            imported.set(file, await uploadPhoto(library, file));
          }
          Object.assign(rows[index], {source: imported.get(file), original: rows[index].name});
        }
        view = Math.floor(matches.keys().next().value / capacity());
      } finally {
        modal.querySelector('.gd-pop-body').inert = false;
        disable.forEach(b => (b.disabled = false));
        modal.removeEventListener('cancel', stop);
        preview();
      }
    } catch (error) {
      message(error.message, true);
    }
  };
  modal.addEventListener('click', e => {
    const button = e.target.closest('button[data-gd]');
    if (!button) return;
    const key = button.dataset.gd;
    if (key === 'use-csv') return showImport(!area.hidden);
    if (key === 'sample') {
      csv.value = sampleList(settings().style, s.size);
      return;
    }
    if (key === 'pick-csv') return control('upload').click();
    if (key === 'match-photos') return control('photos').click();
    if (key === 'read-csv') return read(csv.value);
    if (key === 'delete-product') {
      rows.splice(Number(button.dataset.value), 1);
      showTable();
      preview();
    }
    if (key === 'new-product' && rows.length < 60) {
      rows.push(empty());
      setLayout();
      showTable();
      preview();
      sheet.querySelector('tr:last-child input')?.focus();
    }
    if (key === 'next-view' || key === 'prev-view') {
      view += key === 'next-view' ? 1 : -1;
      preview();
    }
    if (key === 'apply-products' && !area.hidden) {
      try {
        const data = build();
        s.change(
          doc => {
            doc.pages = data.pages;
          },
          {select: [], index: 0, event: 'page'}
        );
        modal.close();
        notify('Angebote übernommen. Änderungen kannst du rückgängig machen.');
      } catch (error) {
        message(error.message, true);
      }
    }
  });
  modal.addEventListener('close', () => clearTimeout(timer));
  setLayout();
  showTable();
  showImport(paste);
  library.recentProducts().then(
    products => {
      if (!modal.open) return;
      recent = products;
      if (recent.length && !modal.querySelector('.gd-pop-body').inert) preview();
    },
    () => {
      if (modal.open) message('Frühere Produktbilder sind gerade nicht verfügbar.', true);
    }
  );
}
