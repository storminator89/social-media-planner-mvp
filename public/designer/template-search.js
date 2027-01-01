import {templates, categories} from './templates.js';
import {topicById, topicNamesFor} from './topics.js';
import {seasons} from './seasons.js';
import {stockPhotos} from '../workflows/design-model.mjs';
import {formatFor} from '../workflows/design-formats.mjs';

import {aiCategory} from './ai-templates.js';

const ids = new Set(templates.map((t) => t.id));
const recentLimit = 12;

// Only built-in template IDs are stored here. Neither the actual content of a
// design nor search terms are persisted. A blocked storage API is harmless.
export function templatePreferences(scope, storage = () => window.localStorage) {
  const key = 'takt.designer.templates.v1.' + scope;
  const liked = new Set(),
    recent = new Set();
  function read(data, set, max) {
    if (!Array.isArray(data)) return;
    for (const id of data) {
      if (ids.has(id)) set.add(id);
      if (set.size >= max) break;
    }
  }
  try {
    if (scope) {
      const current = JSON.parse(storage().getItem(key));
      read(current?.liked, liked, ids.size);
      read(current?.recent, recent, recentLimit);
    }
  } catch {
    /* Optional, account-specific browser preferences. */
  }
  function save() {
    try {
      if (scope) storage().setItem(key, JSON.stringify({liked: [...liked], recent: [...recent]}));
    } catch {
      /* Keep the in-memory copy. */
    }
  }
  return {
    liked,
    recent,
    toggle(id) {
      if (!ids.has(id)) return;
      if (!liked.delete(id)) liked.add(id);
      save();
    },
    use(id) {
      if (!ids.has(id)) return;
      recent.delete(id);
      const older = [...recent].slice(0, recentLimit - 1);
      recent.clear();
      recent.add(id);
      for (const prev of older) recent.add(prev);
      save();
    }
  };
}
export function templateCategories(prefs) {
  return [
    ['Alle', 'Alle'],
    ['Themen', 'Themen', 'design'],
    [aiCategory, aiCategory, 'sparkles'],
    ['Fotografie', 'Fotografie', 'image'],
    ['Illustrationen', 'Illustrationen', 'nib'],
    ['Saison', 'Saison', 'calendar'],
    ['Eigene', 'Eigene', 'folder'],
    ['Favoriten', 'Favoriten', 'heart'],
    ...(prefs.recent.size ? [['Zuletzt', 'Zuletzt', 'clock']] : []),
    ...categories
      .filter((name) => !['Themen', aiCategory, 'Fotografie', 'Illustrationen'].includes(name))
      .map((name) => [name, name])
  ];
}

const fold = (value) =>
  value
    .toLocaleLowerCase('de-DE')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replaceAll('ß', 'ss');
export function searchTerms(query) {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  return (value) => {
    if (!terms.length) return true;
    const words = fold(value);
    return terms.every((t) => words.includes(t));
  };
}
// Build only on the first search in a given format. Search all slides, not
// just their covers, and don't allocate a design for every typed character.
let cacheKey;
const cache = new Map();
export function keywords(item, size) {
  const key = size.id + '/' + size.width + '/' + size.height;
  if (cacheKey !== key) {
    cacheKey = key;
    cache.clear();
  }
  if (!cache.has(item.id)) {
    // The illustration index already holds the text, retail data and tags.
    // Avoid inflating thousands of curves on the first keystroke.
    const layers =
      item.category === 'Illustrationen'
        ? []
        : [item, ...(item.slides || [])].flatMap((slide) => slide.create(size).layers);
    const market =
      item.retail || layers.some((layer) => layer.id === 'item0-price') || item.category === 'Angebote';
    cache.set(
      item.id,
      [
        item.name,
        item.category,
        item.tags || '',
        topicNamesFor(item.id),
        item.slides ? 'Karussell Carousel Serie Slides mehrseitig' : '',
        market
          ? 'supermarkt angebote lebensmittel wochenkatalog prospekt preise rabatt vorher jetzt flyer'
          : '',
        item.category === 'Produkte' ? 'preis angebot shop verkauf' : '',
        ...layers.map((l) => {
          if (l.type === 'chart') return l.cells.flat().join(' ');
          if (l.type === 'photo' && l.source.startsWith('art:')) return stockPhotos[l.source.slice(4)];
          return l.text;
        })
      ].join(' ')
    );
  }
  return cache.get(item.id);
}
const seasonIndex = new Map(seasons.map((theme, i) => [theme.id, i]));
const order = ['Angebot', 'Prospekt', 'Plakat', 'Story', 'Karussell'];
export function searchTemplates(
  {size, category = 'Alle', season = '', topic = '', query = '', aiFamily = ''},
  prefs,
  formatName = ''
) {
  const matches = searchTerms(query);
  const recent = [...prefs.recent];
  const collection = category === 'Themen' ? topicById(topic) : undefined;
  const result = templates.filter((t) => {
    if (category === aiCategory && aiFamily && t.aiFamily !== aiFamily) return false;
    if (category === 'Illustrationen' && topic && (topic === 'atelier' ? !t.scene : topic !== t.topic))
      return false;
    if (collection) {
      if (!collection.designs.includes(t.id)) return false;
    } else if (category === 'Saison') {
      if (!t.season || (season && season !== t.season)) return false;
    } else if (
      category === 'Favoriten'
        ? !prefs.liked.has(t.id)
        : category === 'Zuletzt'
          ? !prefs.recent.has(t.id)
          : category !== 'Alle' &&
            category !== t.category &&
            !(category === 'Karussell' && (t.category === 'Panorama' || t.slides)) &&
            !(category === 'Angebote' && (t.id === 'shop-series' || t.retail === true))
    )
      return false;
    return !query.trim() || matches(formatName + ' ' + keywords(t, size));
  });
  if (collection) result.sort((a, b) => collection.designs.indexOf(a.id) - collection.designs.indexOf(b.id));
  if (category === 'Saison')
    result.sort(
      (a, b) =>
        seasonIndex.get(a.season) - seasonIndex.get(b.season) || order.indexOf(a.kind) - order.indexOf(b.kind)
    );
  if (category === 'Zuletzt') result.sort((a, b) => recent.indexOf(a.id) - recent.indexOf(b.id));
  if (category === 'Alle') {
    const format = formatFor(size);
    const feature = ['avatar', 'banner'].includes(format.usage)
      ? 'Profil'
      : format.platform === 'youtube'
        ? 'Tipps'
        : null;
    if (feature) result.sort((a, b) => Number(b.category === feature) - Number(a.category === feature));
  }
  return result;
}
