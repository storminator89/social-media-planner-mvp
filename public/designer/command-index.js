import {designShapes, designArtwork, designFonts} from '../workflows/design-model.mjs';
import {isSavedImage} from '../saved-images.js';
import {templates} from './templates.js';
import {keywords} from './template-search.js';
import {elementRecipes} from './element-recipes.js';
import {layerTitle} from './layer-panel.js';
import {productPage, weeklyPage} from './market.js';
import {commandTools} from './command-tools.js';

export const scopes = {
  all: 'Alle',
  tool: 'Aktionen',
  layer: 'Ebenen',
  template: 'Vorlagen',
  piece: 'Elemente',
  photo: 'Fotos',
  font: 'Schriften'
};
const types = {photo: 'Foto', text: 'Text', blank: 'Ebene', qr: 'QR-Code', chart: 'Daten', shape: 'Form'};
const icons = {photo: 'image', text: 'text', shape: 'shape', blank: 'layers', qr: 'qr', chart: 'chart'};

function key(text) {
  return String(text ?? '')
    .toLocaleLowerCase('de-DE')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replaceAll('ß', 'ss')
    .replace(/([aou])e/g, '$1')
    .replace(/[^\p{L}\p{N}%€]+/gu, ' ')
    .trim();
}

export function layerChoices(s) {
  const items = [];
  // Show the current page first, ordered just like the layers panel.
  for (const index of [s.index, ...Array.from(s.data.pages.keys()).filter(n => n !== s.index)]) {
    const page = s.data.pages[index];
    for (let i = page.layers.length - 1; i >= 0; i--) {
      const item = page.layers[i];
      const match = /^(item[0-5])-(price|old|name|base|unit|photo|reference|saving)$/.exec(item.id);
      const product = match && page.layers.find(l => l.id === match[1] + '-name')?.text?.trim();
      const field =
        match &&
        {
          price: 'Preis',
          old: 'Streichpreis',
          name: 'Artikel',
          base: 'Grundpreis',
          unit: 'Menge',
          photo: 'Foto',
          reference: 'Tiefstpreis',
          saving: 'Rabatt'
        }[match[2]];
      const meta = [
        field || types[item.type],
        match && match[2] !== 'name' && product,
        'Seite ' + (index + 1),
        item.hidden ? 'Ausgeblendet' : item.locked ? 'Gesperrt' : ''
      ]
        .filter(Boolean)
        .join(' · ');
      const full =
        item.type === 'text' ? item.text : item.type === 'chart' ? item.cells.flat().join(' ') : '';
      const tags =
        meta +
        ' ' +
        full +
        ' ' +
        (item.id.startsWith('item')
          ? item.id.endsWith('-price')
            ? 'Preis Aktionspreis'
            : item.id.endsWith('-old')
              ? 'Streichpreis früher'
              : 'Artikel'
          : '');
      items.push({
        group: 'layer',
        title: layerTitle(item),
        detail: meta,
        tags,
        icon: icons[item.type],
        item,
        index,
        active: index === s.index && s.item === item
      });
    }
  }
  return items;
}
export function acceptsTarget(type, item) {
  if (!item || item.locked || item.hidden) return false;
  if (type === 'fill') return item.type === 'text' || (item.type === 'shape' && item.shape !== 'ink');
  if (type === 'ink') return item.type === 'shape' && item.shape === 'ink';
  return item.type === type;
}
export function commandIndex(ctx) {
  const {s, host, library} = ctx;
  const layers = layerChoices(s);
  const choices = {};
  for (const target of ['photo', 'text', 'chart', 'qr', 'fill', 'ink'])
    choices[target] = layers.filter(l => acceptsTarget(target, l.item));
  const rows = [];
  const add = (group, entry) => rows.push({...entry, group});
  const tool = (title, icon, action, value = '', tags = '', target = '', shortcut = '') => {
    const select = target ? choices[target] : null;
    if (select && !select.length) return;
    add('tool', {title, icon, action, value, tags, select, shortcut, detail: 'Aktion'});
  };
  commandTools(tool, {s, assist: !!host.assist, market: productPage(s.page), week: weeklyPage(s.page)});
  rows.push(...layers);
  for (const entry of library.index.templates)
    add('template', {
      title: entry.name,
      icon: 'folder',
      detail: 'Eigene Vorlage',
      tags: 'Vorlage eigene',
      saved: entry,
      action: 'use-master',
      value: entry.id
    });
  for (const t of templates)
    add('template', {
      title: t.name,
      icon: 'design',
      detail: t.category + (t.slides ? ' · ' + (t.slides.length + 1) + ' Seiten' : ''),
      tags: () => keywords(t, s.size) + ' Vorlage',
      action: 'template',
      value: t.id,
      template: t
    });
  for (const entry of library.index.elements)
    add('piece', {
      title: entry.name,
      icon: 'folder',
      detail: 'Eigenes Element',
      tags: 'Eigenes Element',
      saved: entry,
      action: 'use-element',
      value: entry.id
    });
  for (const entry of elementRecipes)
    add('piece', {
      title: entry.name,
      icon: 'shape',
      detail: entry.category,
      tags: entry.tags + ' ' + entry.category + ' Element',
      action: 'use-element',
      value: entry.id,
      recipe: entry
    });
  for (const [id, title] of Object.entries(designShapes))
    add('piece', {
      title,
      icon: 'shape',
      detail: 'Form',
      tags: 'Form Element ' + (id === 'ellipse' ? 'Kreis rund' : ''),
      action: 'shape',
      value: id
    });
  const photo = (source, title, tags, detail) =>
    add('photo', {
      title,
      icon: 'image',
      detail,
      tags: 'Foto Bild Bilder Fotos ' + tags,
      action: 'use-image',
      value: source
    });
  for (const entry of host.images().filter(isSavedImage))
    photo(
      'media:' + entry.id,
      entry.name || entry.alt || 'Eigenes Foto',
      entry.alt + ' Mediathek Eigene',
      'Mediathek'
    );
  for (const [name, title] of Object.entries(designArtwork)) photo('art:' + name, title, name, 'Foto');
  if (choices.text.length)
    for (const [id, title] of Object.entries(designFonts))
      add('font', {
        title,
        icon: 'type',
        detail: 'Schriftart',
        tags: 'Schrift Font Typografie ' + id,
        select: choices.text,
        action: 'font',
        value: id
      });
  return rows;
}

function prepare(r) {
  return {entry: r, label: key(r.title), subtitle: key(r.detail), tags: null};
}
export function commandSearch(rows) {
  const index = rows.map(prepare);
  return (text, scope = 'all', recent = []) => {
    const q = key(text);
    const words = q.split(' ').filter(Boolean);
    const results = [];
    for (const e of index) {
      const row = e.entry;
      if (scope !== 'all' && scope !== row.group) continue;
      if (!q) {
        const n = row.group === 'tool' ? recent.indexOf(row.action + '/' + row.value) : -1;
        const active = row.select?.some(r => r.active);
        const score = n >= 0 ? 200 - n : active ? 100 : row.active ? 85 : row.group === 'tool' ? 30 : 0;
        results.push({row, score: scope === 'all' ? score : 0});
        continue;
      }
      const label = e.label;
      const direct = words.every(word => label.includes(word));
      let rank;
      if (direct) rank = label === q ? 120 : label.startsWith(q) ? 105 : label.includes(q) ? 94 : 80;
      else {
        e.tags ??= key(typeof row.tags === 'function' ? row.tags() : row.tags);
        const full = label + ' ' + e.subtitle + ' ' + e.tags;
        if (!words.every(word => full.includes(word))) continue;
        rank = label && words.some(w => label.includes(w)) ? 62 : 42;
      }
      if (row.group === 'tool') rank += 9;
      if (row.group === 'layer' && !direct) {
        if (words.some(t => t === e.subtitle.split(' ')[0])) rank += 27;
        else if (words.every(t => e.subtitle.includes(t))) rank += 8;
        if (row.item.type === 'text' && !row.item.text.trim()) rank -= 10;
      }
      if (row.active) rank += 6;
      if (row.group === 'template' && row.template?.season) rank += 1;
      results.push({row, score: rank});
    }
    return results.sort((a, b) => b.score - a.score).map(v => v.row);
  };
}
