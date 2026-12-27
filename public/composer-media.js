const checkVideoMix = items => {
  if (items.some(m => ['video/mp4', 'video/webm'].includes(m?.type)) && items.length !== 1)
    throw Error('Ein Video oder bis zu 10 Bilder. Entferne zuerst die vorhandenen Medien.');
};
// String payloads are immutable. Clone mutable fields, but do not copy several
// megabytes of base64 whenever a view only needs to read a title or a type.
function readCopy(media, identify) {
  if (!media || typeof media !== 'object') return structuredClone(media);
  const fields = {...media};
  const bytes = fields.dataUrl;
  if (typeof bytes !== 'string') return structuredClone(fields);
  fields.dataUrl = null;
  const copy = structuredClone(fields);
  copy.dataUrl = identify ? identify(bytes) : bytes;
  return copy;
}

// A dirty check compares content, not row keys. Use exact string equality for
// bytes and serialize only small, local IDs. Keep at most the initial selection
// and the latest one so repeated replacements cannot retain an upload history.
function createMediaComparison() {
  let baseline, previous;
  let nextId = 0;
  return {
    clear() {
      baseline = previous = undefined;
    },
    snapshot(rows) {
      const current = new Map();
      const identify = bytes => {
        const id = current.get(bytes) ?? previous?.get(bytes) ?? baseline?.get(bytes) ?? ++nextId;
        current.set(bytes, id);
        return {local: id};
      };
      const items = rows.map(row => readCopy(row.media, identify));
      baseline ??= current;
      previous = current;
      return items;
    }
  };
}

/** Editor-only identities never enter persisted media records. Every mutation invalidates producer tickets. */
export function createComposerMedia({key = () => crypto.randomUUID()} = {}) {
  let rows = [],
    selected = null,
    session = 0,
    revision = 0;
  const comparison = createMediaComparison();
  const newRow = media => ({key: key(), media: structuredClone(media)});
  const stale = () => Error('Die Bildauswahl wurde inzwischen geändert.');
  const current = t => !!t && t.session === session && t.revision === revision && t.target === selected;
  function checkTicket(ticket) {
    if (!current(ticket)) throw stale();
  }
  const selectedRow = () => rows.find(row => row.key === selected);
  return {
    reset(items = []) {
      if (!Array.isArray(items) || items.length > 10) throw Error('Ein Beitrag erlaubt höchstens 10 Bilder.');
      checkVideoMix(items);
      rows = items.map(newRow);
      comparison.clear();
      selected = rows[0]?.key ?? null;
      session++;
      revision++;
    },
    // A UI-only rollback can retain the media objects because edits replace
    // a complete row value. Persisted snapshots always deep-copy the data.
    checkpoint({retainMedia = false} = {}) {
      return {rows: retainMedia ? this.rows : structuredClone(rows), selected, session, revision};
    },
    rollback(checkpoint) {
      if (checkpoint.session !== session || revision !== checkpoint.revision + 1) return false;
      rows = checkpoint.rows;
      selected = checkpoint.selected;
      revision++;
      return true;
    },
    get items() {
      return rows.map(row => readCopy(row.media));
    },
    // Never use comparisonItems as the payload for previews, workspace recovery
    // or uploads. The real, detached selection is always available via items.
    get comparisonItems() {
      return comparison.snapshot(rows);
    },
    get rows() {
      return rows.map(row => ({key: row.key, media: row.media}));
    },
    get selected() {
      return selectedRow()?.media ?? null;
    },
    get selectedKey() {
      return selected;
    },
    get index() {
      return rows.findIndex(row => row.key === selected);
    },
    get length() {
      return rows.length;
    },
    select(k) {
      if (!rows.some(row => row.key === k)) return false;
      selected = k;
      revision++;
      return true;
    },
    ticket(intent = 'add') {
      if (!['add', 'replace'].includes(intent)) throw Error('Ungültige Bildaktion.');
      return {session, revision, intent, target: selected};
    },
    current,
    commit(ticket, media) {
      checkTicket(ticket);
      if (ticket.intent === 'add') return this.commitMany(ticket, [media]);
      if (ticket.intent !== 'replace') throw stale();
      const row = selectedRow();
      if (!row) throw Error('Das ausgewählte Bild fehlt.');
      const replacement = structuredClone(media);
      checkVideoMix(rows.map(item => (item === row ? replacement : item.media)));
      checkTicket(ticket);
      row.media = replacement;
      revision++;
      return this.selected;
    },
    commitMany(ticket, items) {
      checkTicket(ticket);
      if (ticket.intent !== 'add') throw stale();
      if (!Array.isArray(items) || !items.length || rows.length + items.length > 10)
        throw Error('Ein Beitrag erlaubt höchstens 10 Bilder.');
      // Check types without cloning existing images. Prepare every new row
      // before changing the selection, then reject any intervening mutation.
      const added = items.map(newRow);
      const next = [...rows, ...added];
      checkVideoMix(next.map(row => row.media));
      checkTicket(ticket);
      rows = next;
      selected = added[0].key;
      revision++;
      return this.selected;
    },
    updateAlt(alt) {
      const row = selectedRow();
      if (!row) return;
      row.media = {...row.media, alt};
      revision++;
    },
    remove() {
      const i = this.index;
      if (i < 0) return;
      rows.splice(i, 1);
      selected = rows[Math.min(i, rows.length - 1)]?.key ?? null;
      revision++;
    },
    move(delta) {
      const i = this.index,
        j = i + delta;
      if (i < 0 || j < 0 || j >= rows.length) return false;
      [rows[i], rows[j]] = [rows[j], rows[i]];
      revision++;
      return true;
    }
  };
}
