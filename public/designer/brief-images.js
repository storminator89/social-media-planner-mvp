import {localLogos} from './brand-logos.js';
import {imagePalette} from './palette.js';

const local = key => key?.startsWith('local:');
const staged = key => (local(key) ? 'media:' + key.slice(6) : key);

// Page photos stay local until adoption, across slide and palette changes.
// A failed upload keeps the receipts for the files that did succeed.
export function briefImages(ctx, initial = '') {
  const files = localLogos(ctx);
  const base = ctx.pictures;
  let selected = initial ? [initial] : [],
    proof = new Map(),
    seq = 0;
  function hasOwn() {
    return selected.some(key => local(key) || key?.startsWith('media:'));
  }
  function sources(n) {
    return Array.from({length: n}, (_, i) => selected[i] || '');
  }
  function replace(values) {
    selected = [...values];
    files.keep(selected);
  }
  function assign(index, value) {
    selected[index] = value;
    files.keep(selected);
  }
  async function add(list, position, count) {
    if (!list.length || position < 0 || list.length > count - position)
      throw Error('Bitte nur so viele Fotos wie freie Seiten ab hier wählen.');
    const pending = [];
    try {
      for (const file of list) {
        const key = await files.add(file);
        pending.push(key);
        const next = [...selected];
        pending.forEach((value, i) => (next[position + i] = value));
        let pixels = 0;
        for (const src of new Set(next.filter(local))) {
          const image = await files.load(src);
          pixels += image.naturalWidth * image.naturalHeight;
        }
        if (pixels > 56_000_000) throw Error('Diese Bildserie ist zu groß. Bitte kleinere Fotos verwenden.');
      }
      pending.forEach((value, i) => (selected[position + i] = value));
    } finally {
      files.keep(selected);
    }
  }
  async function prepare(list) {
    const map = new Map(),
      token = ++seq;
    for (const key of new Set(list.filter(Boolean))) {
      const image = await files.load(key);
      if (!image) throw Error('Das Foto konnte nicht geladen werden.');
      if (local(key)) map.set(staged(key), image);
    }
    if (token === seq) proof = map;
    return list.map(staged);
  }
  const pictures = {
    get: key => proof.get(key) || base.get(key),
    page: page => base.page({...page, layers: page.layers.filter(l => !proof.has(l.source))})
  };
  async function save(list) {
    const {variants} = await files.save({logo: '', variants: list});
    return variants;
  }
  async function palette(key) {
    return key ? imagePalette(await files.load(key), staged(key)) : [];
  }
  function close() {
    seq++;
    files.keep([]);
    proof.clear();
  }
  return {
    sources,
    assign,
    replace,
    add,
    prepare,
    save,
    pictures,
    palette,
    close,
    local,
    hasOwn,
    pending: () => selected.some(local)
  };
}
