import {newLayerStyle} from './style-engine.js';
import {designFonts, fontCategories} from '../workflows/design-model.mjs';
import {btn, esc, icon, small} from './ui.js';
import {centerBox, createLayer, shorter, uid, clamp} from './layers.js';
import {contrastInk} from '../brand-style.js';
import {atStyle, formatRange, partial, typefaces} from './text.js';
import {loadDesignFonts} from './render.js';
import {findButton} from './quick-edit.js';

const headings = {
  title: ['Überschrift', 0.116],
  subtitle: ['Zwischenzeile', 0.077],
  body: ['Text hinzufügen', 0.046]
};
const pairs = [
  ['leaguespartan', 'pacifico', 'FRISCH', 'vom Wochenmarkt', '#013b35', '#fcfd8f', '#fffde8'],
  ['playfairdisplay', 'montserrat', 'Édition', 'SOMMER  •  27', '#fbeccf', '#351b14', '#885340'],
  ['bebasneue', 'spacegrotesk', 'WEEKEND', 'DIE BESTEN DEALS', '#f5e931', '#121632', '#121632'],
  ['lobster', 'poppins', 'Gelato', 'Limone & Basilico', '#f8c5d8', '#7d1544', '#47152f'],
  ['orbitron', 'jetbrainsmono', 'CTRL + K', 'INTO THE FUTURE', '#131d40', '#a1eaee', '#dde7f4'],
  ['bungee', 'kalam', 'SALE!', 'Nur heute', '#db362a', '#fffaaf', '#ffffff'],
  ['black', 'hand', 'GUTE IDEEN', 'brauchen Raum', '#123fab', '#faff62', '#ffffff'],
  ['serif', 'mono', 'Maison', 'ATELIER  •  PARIS', '#eedacc', '#571d34', '#571d34'],
  ['poster', 'sans', 'PREIS-HIT', 'Jetzt zugreifen', '#ffeb5f', '#b41111', '#18182d'],
  ['hand', 'black', 'Heute', 'FRISCH DA', '#073f37', '#ffdeaf', '#faffb8'],
  ['mono', 'black', 'DESIGN • 02', 'Studio Talk', '#dccafa', '#1c1933', '#1c1933'],
  ['poster', 'hand', 'OPEN AIR', 'im Park', '#ee502f', '#feeabe', '#fefecf'],
  ['serif', 'sans', 'Slow Sunday', 'Zeit für dich', '#edf0d6', '#2c452d', '#21361f'],
  ['black', 'mono', '–30 %', 'NUR DIESE WOCHE', '#242234', '#ffc98e', '#ffffff'],
  ['fraunces', 'josefinsans', 'Blütezeit', 'FEINE FLORISTIK', '#ede8fb', '#582e9b', '#51258f'],
  ['racingsansone', 'barlowcondensed', 'FINAL LAP', 'RACE WEEK • 2027', '#caffd6', '#182437', '#19332a'],
  ['parisienne', 'bodonimoda', 'Merci', 'MILLE FOIS', '#f5e4d7', '#522814', '#632e12'],
  ['unbounded', 'inter', 'Offen.', 'Komm vorbei', '#e7fa53', '#1a2030', '#232326'],
  ['silkscreen', 'sourcecodepro', 'LEVEL UP', 'Team Update', '#42105e', '#70ffeb', '#f5ffb3'],
  ['lilitaone', 'dancingscript', 'Juhuu!', 'Es ist soweit', '#d1edff', '#213571', '#1f3a79']
];

export function newType(s, kind = 'title') {
  const [text, factor] = headings[kind] ?? headings.title;
  const size = shorter(s.size) * factor;
  const light = s.page.background !== 'transparent' && contrastInk(s.page.background) === '#ffffff';
  return createLayer('text', centerBox(s.size, s.size.width * 0.85, size * 1.25), {
    size,
    text,
    bold: kind !== 'body',
    autoHeight: true,
    valign: 'top',
    color: light ? '#ffffff' : '#161630',
    ...newLayerStyle(s.page, kind),
    tracking: kind === 'title' ? -0.035 : 0,
    leading: 1.13
  });
}
export async function insertPair(s, index) {
  const [top, bottom, title, subtitle, bg, ink, alt] = pairs[index];
  await loadDesignFonts([top, bottom]);
  const group = uid();
  const edge = shorter(s.size);
  const a = edge * 0.75,
    b = edge * 0.36,
    em = edge * 0.12;
  const backing = createLayer('shape', centerBox(s.size, a, b), {group, color: bg, radius: 5});
  const first = createLayer(
    'text',
    centerBox(s.size, a * 0.94, em * 1.43, 0.5, 0.5 - (b * 0.16) / s.size.height),
    {text: title, font: top, color: ink, size: em * 1.14, bold: false, tracking: -0.02, group}
  );
  const second = createLayer(
    'text',
    centerBox(s.size, a * 0.95, em * 0.99, 0.5, 0.5 + (b * 0.21) / s.size.height),
    {
      text: subtitle,
      font: bottom,
      color: alt,
      size: em * (bottom === 'hand' ? 0.85 : 0.58),
      group,
      bold: false
    }
  );
  s.add([backing, first, second]);
}
export function resizeType(layer, value, range) {
  if (layer.type !== 'text') return;
  const next = clamp(value, 1, 4096);
  if (partial(layer, range)) {
    const scale = clamp(next / layer.size, 0.1, 10);
    formatRange(layer, 'scale', scale, range.from, range.to);
    const height = Math.max(layer.h, scale * layer.size);
    layer.y -= (height - layer.h) / 2;
    layer.h = height;
    return;
  }
  const ratio = next / layer.size;
  if (ratio > 1) {
    const height = clamp(layer.h * ratio, 1, 16384);
    layer.y -= (height - layer.h) / 2;
    layer.h = height;
  }
  layer.size = next;
}
export {changeCase} from './text-tools.js';
export function typePanel(s, assist) {
  const item = !s.locked && s.item?.type === 'text' ? s.item : null;
  const writing = assist && item && !/^item\d-(?:price|old|unit|base|reference|saving)$/.test(item.id);
  return `<div class="gd-panel-stack">
   ${
     item
       ? `<label>Ausgewählter Text<textarea rows="3" data-edit-text maxlength="1200">${esc(item.text)}</textarea></label>
    <div class="gd-row gd-writing">${btn('panel', 'type', designFonts[item.font], 'gd-outline', 'fonts')}
    ${writing ? btn('assist', 'sparkles', 'KI-Text', '', 'text') : ''}</div>`
       : ''
   }
   ${btn('add-type', 'plus', 'Textfeld hinzufügen', 'gd-primary', 'body')}
   <div class="gd-headings">${Object.entries(headings)
     .map(([k, [name]]) => btn('add-type', '', name, 'gd-heading gd-head-' + k, k))
     .join('')}</div>
   ${findButton()}
   <h3>Kombinationen</h3>
   <div class="gd-pairs">${pairs.map(([, , title, subtitle], i) => `<button data-gd="pair" data-value="${i}"><b>${esc(title)}</b><span>${esc(subtitle)}</span></button>`).join('')}</div></div>`;
}
export function pairStyles(container) {
  container.querySelectorAll('[data-gd="pair"]').forEach(button => {
    const [top, bottom, , , bg, ink, alt] = pairs[button.dataset.value];
    button.style.backgroundColor = bg;
    for (const [index, font, color] of [
      [0, top, ink],
      [1, bottom, alt]
    ]) {
      const span = button.children[index];
      span.style.fontFamily = '"' + designFonts[font] + '",sans-serif';
      span.style.color = color;
      if (index === 1 && fontCategories[font] === 'Handschrift') span.style.fontSize = '18px';
    }
  });
}

export function preferences(scope) {
  const key = 'takt.designer.fonts.v1.' + scope;
  let liked = new Set();
  try {
    const list = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(list)) liked = new Set(list.filter(k => Object.hasOwn(designFonts, k)));
  } catch {
    /* Optional preference. */
  }
  return {
    liked,
    query: '',
    filter: 'Alle',
    toggle(font) {
      if (liked.has(font)) liked.delete(font);
      else liked.add(font);
      try {
        localStorage.setItem(key, JSON.stringify([...liked]));
      } catch {
        /* Keep for this session. */
      }
    }
  };
}
function chosenFont(s, stage) {
  const range = stage.edit.range;
  return partial(s.item, range) ? atStyle(s.item, range.from, 'font') : s.item.font;
}
export function fontPanel({s, prefs, stage}) {
  const groups = ['Alle', 'Favoriten', ...new Set(Object.values(fontCategories))];
  const font = chosenFont(s, stage);
  const count = matchingType(s.data, font).length;
  return `<div class="gd-font-browser">
    <label class="gd-search">${icon('search')}<input type="search" aria-label="Schrift suchen" placeholder="${Object.keys(designFonts).length} Schriften" value="${esc(prefs.query)}" data-font-query></label>
    <div class="gd-font-groups">${groups.map(name => btn('font-group', name === 'Favoriten' ? 'heart' : '', name, 'gd-tab', name, `aria-pressed="${prefs.filter === name}"`)).join('')}</div>
    ${count > 1 ? `<label class="gd-check gd-replace-font"><input type="checkbox" name="replace-font"> ${esc(designFonts[font])} überall ersetzen (${count})</label>` : ''}
    <div class="gd-font-results"></div></div>`;
}
export function matchingType(doc, font) {
  return doc.pages.flatMap(p =>
    p.layers.filter(l => l.type === 'text' && typefaces(l).includes(font) && !l.locked)
  );
}
export function replaceFont(layer, before, after) {
  if (layer.font === before) layer.font = after;
  for (const mark of layer.marks) {
    if (mark.style.font === before) mark.style.font = after;
    if (mark.style.font === layer.font) delete mark.style.font;
  }
  layer.marks = layer.marks.filter(m => Object.keys(m.style).length);
}
export function listFonts(panel, {s, prefs, stage, library}) {
  const list = panel.querySelector('.gd-font-results');
  if (!list) return;
  stage.previewFont();
  // The chosen face moves to the top. Only preview on an intentional mouse
  // movement, never when filtering or reordering puts a new row under a still pointer.
  let hovered;
  list.onpointermove = e => {
    const choice = e.target.closest('[data-gd="font"]');
    if (e.pointerType === 'touch' || !choice || choice === hovered) return;
    hovered = choice;
    stage.previewFont(choice.dataset.value, !!panel.querySelector('[name="replace-font"]:checked'));
  };
  list.onpointerout = e => {
    const choice = e.target.closest('[data-gd="font"]');
    if (choice && !choice.contains(e.relatedTarget)) {
      hovered = null;
      stage.previewFont();
    }
  };
  const range = stage.edit.range;
  const current = chosenFont(s, stage);
  const text = partial(s.item, range) ? s.item.text.slice(range.from, range.to) : s.item.text;
  const sample = text.trim().split('\n')[0]?.slice(0, 38).toWellFormed() || 'Deine Idee';
  const recent = new Set(s.layers.filter(l => l.type === 'text').flatMap(typefaces));
  const saved = new Set(Object.values(library?.index.market?.profile?.fonts || {}));
  const order = k => (k === current ? 0 : prefs.liked.has(k) ? 1 : saved.has(k) ? 2 : recent.has(k) ? 3 : 4);
  const listKeys = Object.keys(designFonts)
    .filter(k => {
      const q = (
        designFonts[k] +
        ' ' +
        fontCategories[k] +
        ' ' +
        k +
        (k.startsWith('source') ? ' Adobe' : '') +
        (saved.has(k) ? ' Markt Marke' : '')
      ).toLowerCase();
      return (
        q.includes(prefs.query.toLowerCase().trim()) &&
        (prefs.filter === 'Alle' ||
          prefs.filter === fontCategories[k] ||
          (prefs.filter === 'Favoriten' && prefs.liked.has(k)))
      );
    })
    .sort((a, b) => order(a) - order(b) || designFonts[a].localeCompare(designFonts[b]));
  list.innerHTML = listKeys.length
    ? listKeys
        .map(
          k => `<div class="gd-font-row" data-font="${k}">
    <button type="button" class="gd-type-sample" data-gd="font" data-value="${k}" aria-label="${esc(designFonts[k])}" aria-pressed="${k === current}">
      <small>${esc(designFonts[k])}${saved.has(k) ? ' · Markt' : ''}</small><span>${esc(sample)}</span></button>
    ${small('favorite', 'heart', designFonts[k] + (prefs.liked.has(k) ? ' aus Favoriten entfernen' : ' merken'), k, `aria-pressed="${prefs.liked.has(k)}"`)}
  </div>`
        )
        .join('')
    : `<div class="gd-empty">${icon('type')}${prefs.filter === 'Favoriten' ? 'Noch keine Favoriten.' : 'Keine Schrift gefunden.'}</div>`;
  for (const row of list.children) {
    const k = row.dataset.font;
    if (k) row.querySelector('span').style.fontFamily = '"' + designFonts[k] + '",sans-serif';
  }
}
