const storageKey = 'takt.local.post-templates.v1';
export const POST_TEMPLATE_LIMITS = Object.freeze({count: 40, title: 80, text: 20000});
const validId = id => typeof id === 'string' && /^[a-z0-9-]{1,60}$/i.test(id);

function validateTemplate({id, title, text}) {
  const cleanTitle = typeof title === 'string' ? title.trim() : '';
  if (!cleanTitle || cleanTitle.length > POST_TEMPLATE_LIMITS.title) {
    throw Error('Gib der Vorlage einen Namen mit höchstens 80 Zeichen.');
  }
  if (typeof text !== 'string' || !text.trim() || text.length > POST_TEMPLATE_LIMITS.text) {
    throw Error('Gib einen Vorlagentext mit höchstens 20.000 Zeichen ein.');
  }
  if (!validId(id)) throw Error('Die Vorlage hat eine ungültige Kennung.');
  return {id, title: cleanTitle, text: text.replace(/\r\n?/g, '\n')};
}

function normalizeList(rows) {
  if (!Array.isArray(rows) || rows.length > POST_TEMPLATE_LIMITS.count) throw Error();
  const validated = rows.map(row => validateTemplate(row));
  if (new Set(validated.map(row => row.id)).size !== validated.length) throw Error();
  return validated;
}

export function createLocalPostTemplateStore({
  storage = () => globalThis.localStorage,
  locks = () => globalThis.navigator?.locks,
  id = () => globalThis.crypto.randomUUID()
} = {}) {
  function read() {
    try {
      const raw = storage().getItem(storageKey);
      if (raw === null) return [];
      if (raw.length > 2000000) throw Error();
      const saved = JSON.parse(raw);
      if (saved?.version !== 1) throw Error();
      return normalizeList(saved.templates);
    } catch {
      throw Error('Eigene Vorlagen konnten aus dem Browser nicht geladen werden.');
    }
  }

  async function change(expected, edit) {
    const write = () => {
      const current = read();
      if (JSON.stringify(current) !== JSON.stringify(expected)) {
        throw Error('Vorlagen wurden inzwischen geändert. Öffne die Auswahl erneut.');
      }
      const result = normalizeList(edit(current));
      try {
        storage().setItem(storageKey, JSON.stringify({version: 1, templates: result}));
      } catch {
        throw Error('Eigene Vorlagen konnten im Browser nicht gespeichert werden.');
      }
      return result;
    };
    const storageLocks = locks();
    return storageLocks ? storageLocks.request(storageKey, write) : write();
  }

  function indexOf(templates, templateId) {
    const index = templates.findIndex(row => row.id === templateId);
    if (index < 0) throw Error('Vorlage neu öffnen.');
    return index;
  }

  return {
    read,
    save(expected, draft) {
      return change(expected, templates => {
        const index = draft.id ? indexOf(templates, draft.id) : templates.length;
        if (index === POST_TEMPLATE_LIMITS.count) throw Error('Es können bis zu 40 eigene Vorlagen angelegt werden.');
        const template = validateTemplate({...draft, id: draft.id || id()});
        const normalizedTitle = template.title.normalize('NFC').toLocaleLowerCase('de');
        if (templates.some(row => row.id !== template.id && row.title.normalize('NFC').toLocaleLowerCase('de') === normalizedTitle)) {
          throw Error('Eine Vorlage mit diesem Namen gibt es bereits.');
        }
        templates[index] = template;
        return templates;
      });
    },
    remove(expected, id) {
      return change(expected, templates => {
        templates.splice(indexOf(templates, id), 1);
        return templates;
      });
    },
    move(expected, id, step) {
      return change(expected, templates => {
        const index = indexOf(templates, id);
        const destination = index + step;
        if (![1, -1].includes(step) || destination < 0 || destination >= templates.length) {
          throw Error('Die Reihenfolge konnte nicht geändert werden.');
        }
        [templates[index], templates[destination]] = [templates[destination], templates[index]];
        return templates;
      });
    }
  };
}
