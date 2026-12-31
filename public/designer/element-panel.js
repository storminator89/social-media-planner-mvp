import {inkPanelBack} from './vector-palette.js';
import {tintable} from './vector-inks.js';
import {illustrationPicker} from './illustration-picker.js';
import {clipboardShelf} from './clipboard-ui.js';
import {designLimits, designShapes, designArtwork} from '../workflows/design-model.mjs';
import {drawEntry} from './stroke-panel.js';
import {shapeGrid, drawShapes} from './appearances.js';
import {searchTerms} from './template-search.js';
import {asElement, placeElement, usableLayers} from './elements.js';
import {elementRecipes} from './element-recipes.js';
import {uid} from './layers.js';
import {esc, btn, small, icon, decide, popup} from './ui.js';
import {colorTargets} from './palette.js';
import {paint} from './render.js';

const own = 'Eigene';
const groups = [
  own,
  'Illustrationen',
  'Preise',
  'Freistil',
  'Sticker',
  'Gutscheine',
  'Deko',
  'Fotos',
  'Formen'
];
const recipes = new Map(elementRecipes.map(item => [item.id, item]));
const stock = new Map();
function materialize(item) {
  if (!stock.has(item.id)) stock.set(item.id, asElement(item.create(), item.name));
  return stock.get(item.id);
}
const shelf = ctx => (ctx.elements ??= {group: '', query: '', cache: new Map()});

function card({id, name}, saved) {
  return `<div class="gd-piece">
 <button type="button" class="gd-piece-face" data-gd="use-element" data-value="${esc(id)}" aria-label="${esc(name)} einfügen" title="${esc(name)}" draggable="true">
 <canvas aria-hidden="true"></canvas></button>
 ${saved ? `<div><span>${esc(name)}</span>${small('manage-element', 'more', 'Optionen für ' + name, id)}</div>` : ''}</div>`;
}
const canSave = s => usableLayers(s.selected).length > 0;
const saveButton = () => btn('save-element', 'plus', 'Auswahl speichern', 'gd-soft');

export function elementPanel(ctx) {
  const {group, query} = shelf(ctx);
  return `<div class="gd-shelf">
    ${group ? btn('browse-elements', 'chevron-left', 'Alle Elemente', 'gd-plain') : ''}
    <label class="gd-search">${icon('search')}<input type="search" data-element-query aria-label="Elemente suchen" placeholder="${group === own ? 'Eigene Elemente' : group || 'Elemente'} suchen" maxlength="80" value="${esc(query)}"></label>
    ${group === own && canSave(ctx.s) ? saveButton() : ''}
    ${!group ? `<div class="gd-piece-links" ${query ? 'hidden' : ''}>${drawEntry()}${btn('new-qr', 'qr', 'QR-Code', 'gd-soft')}${btn('new-chart', 'chart', 'Diagramme', 'gd-soft gd-data-entry', '', 'title="Diagramme und Tabellen" aria-label="Diagramme und Tabellen"')}${btn('new-vector', 'route', 'SVG & Logos', 'gd-soft gd-svg-entry')}${btn('new-pen', 'nib', 'Pfad', 'gd-soft gd-pen-entry')}${btn('browse-elements', 'folder', own, 'gd-soft', own)}</div>` : ''}
    ${group === 'Illustrationen' ? illustrationPicker(shelf(ctx).topic) : ''}
    <div data-piece-list></div>
  </div>`;
}

async function documentFor(ctx, meta, preview = false) {
  const cache = shelf(ctx).cache;
  if (preview && cache.get(meta.id)?.version === meta.version) return cache.get(meta.id).load;
  const load = ctx.library.get(meta.id).then(doc => {
    if (doc.version !== meta.version || doc.data.kind !== 'element')
      throw Error('Das Element wurde geändert. Bitte den Designer neu öffnen.');
    return doc.data;
  });
  if (preview) {
    if (cache.size >= 24) cache.delete(cache.keys().next().value);
    cache.set(meta.id, {version: meta.version, load});
  }
  try {
    return await load;
  } catch (error) {
    cache.delete(meta.id);
    throw error;
  }
}

export function fillElements(ctx, body, thumbs) {
  const {group, query} = shelf(ctx);
  const list = body.querySelector('[data-piece-list]');
  const search = body.querySelector('[data-element-query]');
  const links = body.querySelector('.gd-piece-links');
  const picker = body.querySelector('[data-illustration-topic]');
  if (picker)
    picker.onchange = () => {
      shelf(ctx).topic = picker.value;
      body.scrollTop = 0;
      thumbs.clear();
      fillElements(ctx, body, thumbs);
    };
  if (links) links.hidden = !!query;
  if (search)
    search.oninput = () => {
      shelf(ctx).query = search.value;
      body.scrollTop = 0;
      thumbs.clear();
      fillElements(ctx, body, thumbs);
    };
  const matches = searchTerms(query);
  const all = !!(group || query);
  const shown = new Map();
  list.innerHTML =
    groups
      .filter(name => !group || group === name)
      .map(name => {
        const label = name === own ? 'Eigene Elemente' : name;
        const forms = name === 'Formen';
        const items = forms
          ? Object.entries(designShapes).map(([id, name]) => ({id, name}))
          : name === own
            ? ctx.library.index.elements
            : elementRecipes.filter(r => r.category === name);
        const filtered = items.filter(
          item =>
            (!picker?.value || item.topic === picker.value) &&
            matches([label, item.name, item.tags || ''].join(' '))
        );
        if (!filtered.length) return '';
        const slice = all || forms ? filtered : filtered.slice(0, 3);
        const header =
          !group && filtered.length > slice.length
            ? `<button type="button" class="gd-btn gd-piece-head" data-gd="browse-elements" data-value="${esc(name)}">
              <span>${esc(label)}</span><small>Alle ${filtered.length} ${icon('chevron-right')}</small>
              </button>`
            : group
              ? ''
              : `<h3>${esc(label)}</h3>`;
        if (forms)
          return `<section>${header}${shapeGrid(
            '',
            slice.map(s => s.id)
          )}</section>`;
        for (const item of slice) shown.set(item.id, item);
        return `<section>${header}<div class="gd-piece-grid${name === own ? ' gd-mine' : ''}">${slice.map(item => card(item, name === own)).join('')}</div></section>`;
      })
      .join('') ||
    (group === own && !query
      ? `<div class="gd-empty">${icon('folder')}<b>Noch keine eigenen Elemente</b>${canSave(ctx.s) ? '' : 'Wähle eine oder mehrere Ebenen im Motiv aus.'}</div>`
      : `<div class="gd-empty" role="status">Keine Treffer${btn('browse-elements', '', 'Alle Elemente', 'gd-soft')}</div>`);
  if (query && !group && matches('Vektorgrafik SVG Logo Marke Zeichen Grafik Symbol Icon importieren')) {
    list.querySelector('.gd-empty')?.remove();
    list.insertAdjacentHTML('afterbegin', btn('new-vector', 'route', 'SVG & Logos', 'gd-soft'));
  }
  if (query && !group && matches('Pfad zeichnen Vektor Kurve Zeichenstift Bézier Bezier Anker')) {
    list.querySelector('.gd-empty')?.remove();
    list.insertAdjacentHTML('afterbegin', btn('new-pen', 'nib', 'Pfad zeichnen', 'gd-soft'));
  }
  if (query && !group && matches('QR-Link QR Code QR-Code QRCode Adresse URL Webseite Website Speisekarte')) {
    const empty = list.querySelector('.gd-empty');
    if (empty) empty.remove();
    list.insertAdjacentHTML('afterbegin', btn('new-qr', 'qr', 'QR-Code', 'gd-soft'));
  }
  if (
    query &&
    !group &&
    matches(
      'Tabellen Tabelle Preise Daten Grafik Info Diagramme Diagramm Chart Excel CSV Balken Säulen Verlauf Statistiken Linien Kreis Ring'
    )
  ) {
    list.querySelector('.gd-empty')?.remove();
    const isTable = matches('Tabellen Tabelle Preislisten Excel CSV');
    list.insertAdjacentHTML(
      'afterbegin',
      btn(
        'new-chart',
        isTable ? 'table' : 'chart',
        isTable ? 'Tabelle' : 'Diagramm',
        'gd-soft',
        isTable ? 'table' : 'bars'
      )
    );
  }
  drawShapes(list);
  for (const canvas of list.querySelectorAll('.gd-piece-face canvas')) {
    const item = shown.get(canvas.parentElement.dataset.value);
    if (item.create && item.category === 'Illustrationen') {
      // Decode geometry only for visible tiles. Store a full document only
      // when the user actually inserts the group.
      thumbs.add(
        canvas,
        () => ({layers: item.create(), background: 'transparent'}),
        {width: 1000, height: 1000},
        300
      );
    } else if (item.create) {
      const data = materialize(item);
      thumbs.add(canvas, () => data.pages[0], data.size, 300);
    } else thumbs.add(canvas, async () => (await documentFor(ctx, item, true)).pages[0], item.size, 300);
  }
  if (!all) clipboardShelf(ctx, list, thumbs);
}

export function adjustPanel(ctx) {
  const items = ctx.s.selected;
  const colors = [
    ...new Set(
      items.flatMap(item =>
        [
          item.color,
          ...(item.gradient?.stops || []).map(s => s.color),
          ...(item.type === 'text'
            ? [
                ...(!['none', 'hollow'].includes(item.effect) ? [item.accent] : []),
                ...item.marks.flatMap(m => [m.style.color, m.style.highlight])
              ]
            : [])
        ]
          .filter(Boolean)
          .map(c => c.toLowerCase())
      )
    )
  ];
  const photos = items.filter(l => l.type === 'photo'),
    texts = items.filter(l => l.type === 'text');
  const editable = photos.length || texts.length || colors.length;
  const inks = tintable(items);
  const palette = colors.length
    ? `<div class="gd-piece-palette">${colors.map(c => `<input type="color" data-piece-color="${esc(c)}" value="${esc(c)}" title="${esc(c)}" aria-label="Farbe ${esc(c)} ändern">`).join('')}</div>`
    : '';
  return `<div class="gd-panel-stack gd-piece-edit ${inks ? 'gd-ink-editor' : ''}">
    ${inks ? '<div class="gd-ink-bar">' : ''}${inkPanelBack(ctx.s) || btn('panel', 'chevron-left', 'Elemente', 'gd-plain', 'shapes')}${inks ? '</div>' : ''}
    ${
      inks && colors.length > 12
        ? `<details class="gd-ink-details" ${ctx.inksOpen ? 'open' : ''}>
      <summary>${icon('palette')}${colors.length} Einzelfarben ${icon('chevron-down')}</summary>
      ${palette}
    </details>`
        : palette
    }
    ${
      texts.length
        ? `<div class="gd-piece-copy">${texts
            .map(
              (l, i) => `<label>
    <textarea data-piece-text="${esc(l.id)}" aria-label="Text ${i + 1}" maxlength="${designLimits.text}" rows="${Math.max(1, Math.min(4, Math.ceil(l.text.length / 22)))}">${esc(l.text)}</textarea>
    ${small('element-type', 'text', 'Schrift von Text ' + (i + 1) + ' bearbeiten', l.id)}</label>`
            )
            .join('')}</div>`
        : ''
    }
    ${photos.map((l, i) => btn('element-photo', 'image-plus', (designArtwork[l.source.slice(4)] || 'Foto ' + (i + 1)) + ' ersetzen', 'gd-outline', l.id)).join('')}
    ${inks ? '<div class="gd-ink-grid" role="group" aria-label="Farbvarianten"></div>' : ''}
    ${editable && canSave(ctx.s) ? saveButton() : ''}
  </div>`;
}

export function editElementColor(ctx, input, commit) {
  const {s} = ctx;
  if (ctx.panel !== 'adjust' || s.locked || !/^#[0-9a-f]{6}$/i.test(input.value)) return;
  const initial = input.dataset.pieceColor;
  // Keep the original references during a continuous picker gesture so
  // crossing another swatch's colour cannot recolour that swatch too.
  const scope = s.ids.join(':');
  if (ctx.recolor?.input !== input || ctx.recolor.scope !== scope) {
    ctx.recolor = {input, scope, targets: colorTargets({pages: [{layers: s.selected}]}, initial)};
  }
  const {targets} = ctx.recolor;
  s.change(
    () => {
      for (const t of targets) t.owner[t.key] = input.value;
    },
    {event: 'input', key: 'element/' + scope + '/' + initial}
  );
  if (commit) {
    ctx.recolor = null;
    ctx.update('change');
  }
}

export async function insertElement(ctx, id, point) {
  const saved = ctx.library.index.elements.find(m => m.id === id);
  const recipe = recipes.get(id);
  if (!recipe && !saved) throw Error('Element nicht gefunden.');
  const {s, pictures} = ctx;
  const data = recipe ? materialize(recipe) : await documentFor(ctx, saved);
  const page = s.page;
  const items = placeElement(data.pages[0].layers, s.size, point);
  await pictures.page({layers: items});
  if (page !== s.page) throw Error('Die Seite hat sich geändert. Bitte erneut einfügen.');
  if (s.add(items)) {
    if (s.ids.length > 1) ctx.selectPanel('adjust');
    else if (ctx.narrow()) ctx.selectPanel('');
  }
}

function nameElement(ctx, data, meta, unavailable = false) {
  const {root} = ctx;
  const dialog = popup(
    root,
    meta ? 'Element verwalten' : 'Als Element speichern',
    `<form class="gd-element-name">
 <div class="gd-pop-body gd-panel-stack">
 <canvas aria-hidden="true"></canvas>
 <label>Name<input name="element" type="text" maxlength="90" value="${esc(data.name)}" required></label></div>
 <footer class="gd-pop-foot">
 ${meta ? small('delete-element', 'trash', 'Element löschen') : ''}
 ${btn('dismiss', '', 'Abbrechen')}<button type="submit" class="gd-btn gd-primary">${icon('check')} Speichern</button>
 </footer></form>`,
    'gd-confirm'
  );
  const canvas = dialog.querySelector('canvas'),
    field = dialog.querySelector('input');
  const confirm = dialog.querySelector('[type=submit]');
  if (unavailable) {
    const status = document.createElement('span');
    status.textContent = 'Vorschau nicht verfügbar.';
    canvas.replaceWith(status);
    confirm.disabled = field.disabled = true;
  } else paint(canvas, data.pages[0], data.size, ctx.pictures, {maxSide: 430});
  field.oninput = () => {
    confirm.disabled = !field.value.trim();
  };
  field.focus();
  field.select();
  dialog.querySelector('form').onsubmit = e => {
    e.preventDefault();
    const name = field.value.trim();
    if (!name || unavailable) return;
    void ctx.task('Element wird gespeichert', async () => {
      await ctx.library.save(meta?.id || uid(), meta?.version || null, {...data, name});
      dialog.close();
      showCategory(ctx, own);
      ctx.notify('In „Eigene Elemente“ gespeichert.');
    });
  };
  const remove = dialog.querySelector('[data-gd=delete-element]');
  if (remove)
    remove.onclick = async () => {
      if (
        !(await decide(
          dialog,
          'Element löschen?',
          '„' + meta.name + '“ aus deinen Elementen entfernen? Bereits eingefügte Kopien bleiben erhalten.',
          'Löschen',
          {danger: true}
        ))
      )
        return;
      void ctx.task('Element wird entfernt', async () => {
        await ctx.library.remove(meta);
        shelf(ctx).cache.delete(meta.id);
        dialog.close();
        showCategory(ctx, own);
        ctx.notify('Element entfernt.');
      });
    };
}
function showCategory(ctx, group) {
  Object.assign(shelf(ctx), {group, query: '', topic: ''});
  ctx.selectPanel('shapes');
}
export function elementAction(ctx, key, value) {
  const {s, task} = ctx;
  if (key === 'browse-elements') return showCategory(ctx, groups.includes(value) ? value : '');
  if (key === 'use-element') return task('Element wird eingefügt', () => insertElement(ctx, value));
  if (key === 'save-element') {
    const selection = usableLayers(s.selected);
    const title =
      (selection.length === 1 && selection[0].label) ||
      selection.find(l => l.type === 'text')?.text ||
      s.data.name;
    const name = title.replace(/\s+/g, ' ').trim().slice(0, 90).toWellFormed();
    return nameElement(ctx, asElement(selection, name || 'Mein Element'));
  }
  if (key === 'manage-element') {
    const meta = ctx.library.index.elements.find(m => m.id === value);
    if (!meta) return;
    return task('Element wird geöffnet', async () => {
      const data = await documentFor(ctx, meta);
      // A deleted source photo must not prevent removing the saved element.
      const unavailable = await ctx.pictures.page(data.pages[0]).then(
        () => false,
        () => true
      );
      nameElement(ctx, data, meta, unavailable);
    });
  }
  if (s.locked) return;
  const item = s.selected.find(l => l.id === value);
  if (key === 'element-type' && item?.type === 'text') {
    s.select([value]);
    ctx.selectPanel('fonts');
  } else if (key === 'element-photo' && item?.type === 'photo') {
    ctx.choosePhoto({id: item.id, parts: [...s.ids]});
  }
}
