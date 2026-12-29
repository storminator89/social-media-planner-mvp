import {designFonts} from '../workflows/design-model.mjs';

// Each palette carries five roles: background, text, accent, alternate,
// surface. A price can have its own typeface in a stored shop profile.
function pairing(id, name, title, body, colors) {
  return {id, name, fonts: [title, body], colors: colors.split(' ').map(code => '#' + code)};
}

export const styleCatalog = [
  pairing('port', 'Hafenblau', 'fraunces', 'spacegrotesk', 'f4eddd 102655 1358df ff865b fffcf3'),
  pairing('laser', 'Neonclub', 'poster', 'sora', '141422 f5f5ff d9ff47 9289ff 2c2947'),
  pairing('sorbet', 'Sorbet', 'lobster', 'outfit', 'ffd6ce 791130 d4224f ffec79 fff8ea'),
  pairing('nature', 'Olivenhain', 'youngserif', 'manrope', '143e32 fff4ca e2ed8b f69f56 faf6e3'),
  pairing('mono', 'Galerie', 'bodonimoda', 'inter', 'f9f8f6 131315 363344 b4b2b7 e6e4e6'),
  pairing('sun', 'Sonnenbad', 'lilitaone', 'nunito', 'ffcd38 211130 6524cc ff5326 fff6d9'),
  pairing('atelier', 'Atelier', 'playfairdisplay', 'raleway', 'f4e3fb 3b1355 a9317f b89be2 fff6fa'),
  pairing('pulse', 'Puls', 'unbounded', 'spacegrotesk', '1f35bc fffbdf ffb524 5dd5eb ededff'),
  pairing('roast', 'Rösterei', 'alfaslabone', 'sourcesans3', '38241f fff1d0 f69d49 e25228 ffe1b0'),
  pairing('studio', 'Papier', 'leaguespartan', 'inter', 'edece5 202228 ea3b25 c1d0ba ffffff'),
  pairing('lido', 'Lido', 'righteous', 'outfit', 'a6ebe3 163876 f5442f fedd52 fbf5d7'),
  pairing('onyx', 'Abendgold', 'cormorantgaramond', 'josefinsans', '211c27 fff7ec f6cc8b b78d73 484250'),
  pairing('disco', 'Disco', 'bungee', 'rubik', '6818bd fffcfa ff71b9 9af5d6 f4e7ff'),
  pairing('tea', 'Matcha', 'abrilfatface', 'figtree', 'd7e8ba 113d30 15684a f99383 fffaf1'),
  pairing('manual', 'Analog', 'bebasneue', 'sourcecodepro', 'fcf3ca 262f35 164e9d f45e35 fff9e7'),
  pairing('ink', 'Mit Tinte', 'kaushanscript', 'poppins', 'fff5f0 263259 184abb f09764 f1e5de')
];
export const validColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
export const validFont = font => typeof font === 'string' && Object.hasOwn(designFonts, font);
function safeEntry(raw) {
  if (
    !raw ||
    typeof raw.name !== 'string' ||
    !raw.name.trim() ||
    raw.name.length > 32 ||
    !Array.isArray(raw.colors) ||
    raw.colors.length !== 5 ||
    !raw.colors.every(validColor) ||
    !Array.isArray(raw.fonts) ||
    raw.fonts.length !== 2 ||
    !raw.fonts.every(validFont)
  )
    return null;
  return {name: raw.name.trim(), colors: raw.colors.map(c => c.toLowerCase()), fonts: [...raw.fonts]};
}

// Only user-chosen palette and font IDs are persisted, with a short label.
// No planner data, source photo or preview is written to browser storage.
export function styleLibrary(scope, storage = () => window.localStorage) {
  const key = 'takt.designer.styles.v1.' + scope;
  const limit = 16;
  let list = [];
  try {
    const stored = scope && storage().getItem(key);
    const parsed = stored && stored.length < 12000 ? JSON.parse(stored) : null;
    if (Array.isArray(parsed)) list = parsed.slice(0, limit).map(safeEntry).filter(Boolean);
  } catch {
    /* The editor works with storage disabled. */
  }
  function commit(entries) {
    list = entries;
    try {
      if (!scope) return false;
      storage().setItem(key, JSON.stringify(entries));
      return true;
    } catch {
      return false;
    }
  }
  return {
    get entries() {
      return list.map((style, i) => ({...structuredClone(style), id: 'local-' + i}));
    },
    get full() {
      return list.length >= limit;
    },
    save(raw, id = '') {
      const entry = safeEntry(raw);
      if (!entry) throw Error('Bitte Stilnamen, Farben und Schriften prüfen.');
      if (id) {
        const index = list.findIndex((_, i) => id === 'local-' + i);
        if (index < 0) throw Error('Stil nicht gefunden.');
        return commit(list.map((style, i) => (i === index ? entry : style)));
      }
      if (this.full) throw Error('Du kannst bis zu 16 eigene Stile speichern.');
      return commit([entry, ...list]);
    },
    remove(id) {
      const next = list.filter((_, i) => id !== 'local-' + i);
      return next.length !== list.length && commit(next);
    }
  };
}
