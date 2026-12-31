import {versionLibrary} from './version-library.js';
import {createPlannerClient, PlannerClientError} from '../data-client/client.mjs';
import {isSavedImage} from '../saved-images.js';
import {inspectDesign} from '../workflows/design-model.mjs';

export async function designLibrary({fetcher = globalThis.fetch.bind(globalThis), remember} = {}) {
  let scope;
  const send = (url, options = {}) =>
    fetcher(url, {
      ...options,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: {
        ...options.headers,
        'X-Planner-Request': '1',
        ...(scope ? {'X-Planner-Design-Scope': scope} : {})
      }
    });
  const media = createPlannerClient({fetcher: send});
  async function call(path = '', method = 'GET', body) {
    const res = await send('/api/planner/designs' + path, {
      method,
      headers: body ? {'Content-Type': 'application/json'} : {},
      body: body ? JSON.stringify(body) : undefined
    });
    let data;
    try {
      data = await res.json();
    } catch {
      throw Error('Keine Antwort von Takt. Bitte die Verbindung prüfen.');
    }
    if (!res.ok)
      throw new PlannerClientError(
        data.error?.message || 'Design nicht verfügbar.',
        res.status,
        data.error?.code
      );
    return data;
  }
  const index = await call();
  if (!/^[a-f0-9]{64}$/.test(index.scope) || !Array.isArray(index.designs) || !Array.isArray(index.outputs))
    throw Error('Die Designs konnten nicht geladen werden.');
  scope = index.scope;
  index.scenes = index.designs.filter(d => d.kind === 'scene');
  index.templates = index.designs.filter(d => d.kind === 'template');
  index.elements = index.designs.filter(d => d.kind === 'element');
  index.designs = index.designs.filter(d => !d.kind);
  async function get(id) {
    const doc = await call('/' + encodeURIComponent(id));
    if (doc.id !== id || !doc.version) throw Error('Design konnte nicht geöffnet werden.');
    inspectDesign(doc.data);
    return doc;
  }
  async function save(id, version, data) {
    inspectDesign(data);
    const result = await call('/' + id, 'PUT', {version, data});
    if (result.id !== id || !result.version) throw Error('Speicherung nicht bestätigt.');
    return rememberDesign(result, data);
  }
  function rememberDesign(result, data) {
    const summary = {...result, size: data.size, count: data.pages.length, name: data.name};
    const collection =
      data.kind === 'scene'
        ? 'scenes'
        : data.kind === 'element'
          ? 'elements'
          : data.kind === 'template'
            ? 'templates'
            : 'designs';
    if (data.kind) summary.kind = data.kind;
    index[collection] = [summary, ...index[collection].filter(d => d.id !== result.id)];
    return result.version;
  }
  // A response can get lost after the server commits a new copy. Confirm
  // only the exact requested document, under the same owner and scope.
  async function saveNew(id, data) {
    try {
      return await save(id, null, data);
    } catch (error) {
      if (error.status && error.status < 500 && error.status !== 409) throw error;
      const record = await get(id).catch(() => null);
      if (!record || JSON.stringify(record.data) !== JSON.stringify(data)) throw error;
      const {data: content, ...details} = record;
      return rememberDesign(details, content);
    }
  }
  async function remove({id, version}) {
    await call('/' + id, 'DELETE', {version});
    index.designs = index.designs.filter(d => d.id !== id);
    index.elements = index.elements.filter(d => d.id !== id);
    index.scenes = index.scenes.filter(d => d.id !== id);
    index.templates = index.templates.filter(d => d.id !== id);
    index.outputs = index.outputs.filter(o => o.designId !== id);
  }
  async function upload(file, alt) {
    const record = await media.uploadMedia(file, alt);
    const image = {
      id: record.id,
      url: record.url,
      name: record.filename,
      type: record.mimeType,
      alt: record.altText
    };
    if (!isSavedImage(image) || image.name !== file.name || image.alt !== alt || image.type !== file.type)
      throw Error('Speicherung unklar. Bitte die Mediathek prüfen.');
    remember(record);
    return image;
  }
  async function associate(designId, version, items) {
    if (!items.length) return;
    await call('/' + designId + '/outputs', 'PUT', {version, items});
    for (const entry of items)
      if (!index.outputs.some(o => o.mediaId === entry.mediaId))
        index.outputs.push({...entry, designId, version});
  }
  async function setMarket(profile) {
    index.market = await call('/market', 'PUT', {version: index.market.version, profile});
  }
  async function saveBrands({kits, active}) {
    index.market = await call('/brands', 'PUT', {version: index.market.version, kits, active});
    return index.market;
  }
  async function recentProducts() {
    return (await call('/product-photos')).photos;
  }
  const versions = versionLibrary(call, get, rememberDesign);
  return {
    index,
    versions,
    get,
    save,
    saveNew,
    remove,
    upload,
    associate,
    setMarket,
    saveBrands,
    recentProducts
  };
}

// Serialize all writes, including the final flush before closing or handing a
// post to the composer. If a newer edit arrives in flight, drain it next.
export function autosave(library, entry, {status = () => {}, delay = 700} = {}) {
  let timer,
    pending,
    last = entry.version ? JSON.stringify(entry.data) : null,
    dirty = false,
    failed = null;
  function schedule() {
    dirty = true;
    clearTimeout(timer);
    if (failed) return;
    status('dirty');
    timer = setTimeout(() => flush().catch(() => {}), delay);
  }
  async function drain() {
    while (dirty) {
      const snapshot = JSON.stringify(entry.data);
      dirty = false;
      if (snapshot === last) continue;
      status('saving');
      try {
        entry.version = await library.save(entry.id, entry.version, JSON.parse(snapshot));
        last = snapshot;
      } catch (error) {
        dirty = true;
        failed = error;
        status('error', error);
        throw error;
      }
    }
    status('saved');
  }
  async function flush() {
    clearTimeout(timer);
    if (failed) throw failed;
    if (!pending)
      pending = drain().finally(() => {
        pending = null;
      });
    await pending;
    if (dirty) await flush();
  }
  async function retry(copy = false) {
    if (pending) await pending.catch(() => {});
    if (copy) {
      entry.id = crypto.randomUUID();
      entry.version = null;
      entry.data.name = entry.data.name.slice(0, 79).toWellFormed() + ' · Kopie';
      last = null;
    } else if (failed && !entry.version && failed.code !== 'DESIGN_ACCOUNT_CHANGED') {
      // An interrupted response may have already created the design. Reconcile
      // by ID only when the server holds this exact snapshot.
      try {
        const saved = await library.get(entry.id);
        if (JSON.stringify(saved.data) === JSON.stringify(entry.data)) {
          entry.version = saved.version;
          last = JSON.stringify(saved.data);
        }
      } catch {
        /* A fresh create still has the unique-ID precondition. */
      }
    }
    dirty = true;
    failed = null;
    await flush();
  }
  return {
    schedule,
    flush,
    retry,
    adopt(version, replace) {
      if (pending || dirty || failed || !entry.version)
        throw Error('Änderungen sind noch nicht gespeichert.');
      replace();
      entry.version = version;
      last = JSON.stringify(entry.data);
      status('saved');
    },
    dispose() {
      clearTimeout(timer);
    },
    get error() {
      return failed;
    },
    get unsaved() {
      return !!(dirty || pending || failed);
    }
  };
}
