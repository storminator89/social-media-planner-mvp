import {inspectDesign} from '../workflows/design-model.mjs';

const stale = () => Error('Neuere Fassung vorhanden. Bitte das Design erneut öffnen.');
export function versionLibrary(call, get, remember) {
  function endpoint(id, target = '') {
    return '/' + encodeURIComponent(id) + '/history' + (target ? '/' + encodeURIComponent(target) : '');
  }
  async function index({id, version}) {
    const data = await call(endpoint(id));
    if (data.version !== version) throw stale();
    if (!Array.isArray(data.versions) || !data.limits) throw Error('Versionsverlauf nicht verfügbar.');
    return data;
  }
  async function read(id, target) {
    const row = await call(endpoint(id, target));
    if (row.id !== id || row.version !== target || row.data?.kind) throw stale();
    inspectDesign(row.data);
    return row.data;
  }
  async function name({id, version}, target, previous, label) {
    const result = await call(
      endpoint(id, target),
      label === null ? 'DELETE' : 'PUT',
      label === null ? {version, previous} : {version, previous, label}
    );
    if (result.version !== version || result.target !== target || result.label !== label) throw stale();
  }
  async function restore({id, version}, target, expected) {
    let result;
    try {
      result = await call(endpoint(id, target) + '/restore', 'PUT', {version});
      if (result.id !== id || !result.version || result.version === version || result.version === target)
        throw Error('Wiederherstellung nicht bestätigt.');
    } catch (error) {
      // Re-read after an interrupted response only. Never resend a restore.
      if (error.status && error.status < 500) throw error;
      const record = await get(id).catch(() => null);
      if (!record || record.version === version || JSON.stringify(record.data) !== JSON.stringify(expected))
        throw error;
      result = {id, version: record.version, updatedAt: record.updatedAt};
    }
    return remember(result, expected);
  }
  return {index, read, name, restore};
}
