import {boundedJSON} from '../oauth/http-primitives.mjs';
import {contentType, error, json} from './http-response.mjs';
import {fetchModelInventory} from './provider-transport.mjs';

const modelPattern = /^[a-zA-Z0-9._:/-]{1,160}$/;

export function readAIConfig(env, allowLoopbackHttp) {
  const {
    TAKT_AI_BASE_URL: base,
    TAKT_AI_MODEL: model,
    TAKT_AI_API_KEY: key,
    TAKT_AI_IMAGE_MODEL: imageModel
  } = env;
  if (
    typeof base !== 'string' ||
    base.length > 1024 ||
    base.trim() !== base ||
    typeof model !== 'string' ||
    !modelPattern.test(model)
  )
    return null;
  try {
    const url = new URL(base);
    if (url.username || url.password || url.search || url.hash) return null;
    const local = allowLoopbackHttp && url.protocol === 'http:' && url.hostname === '127.0.0.1';
    if (url.protocol !== 'https:' && !local) return null;
    const hasKey = typeof key === 'string' && /^[\x21-\x7e]{1,1024}$/.test(key);
    if (!hasKey && !(local && (key === undefined || key === ''))) return null;
    const root = url.pathname.replace(/\/+$/, '');
    const maxTokensField = url.origin === 'https://api.openai.com' ? 'max_completion_tokens' : 'max_tokens';
    url.pathname = root + '/chat/completions';
    const config = {url: url.href, model, key: hasKey ? key : null, maxTokensField};
    if (typeof imageModel === 'string' && modelPattern.test(imageModel)) {
      url.pathname = root + '/images/generations';
      config.image = {url: url.href, model: imageModel, key: config.key};
    }
    return config;
  } catch {
    return null;
  }
}

export function personalConfig(profile) {
  const base = 'https://api.openai.com/v1';
  const config = {key: profile.key, personal: true};
  return {
    ...config,
    url: base + '/responses',
    model: profile.selected.text,
    image: profile.selected.image
      ? {...config, url: base + '/images/generations', model: profile.selected.image}
      : null
  };
}

export async function preferences(request, vault, transport) {
  if (request.method === 'GET') return json(vault ? vault.summary() : {available: false, connected: false});
  if (!vault || new URL(request.url).protocol !== 'https:')
    return error(503, 'AI_VAULT', 'Schlüsselspeicher ist nicht verfügbar.');
  if (!contentType.test(request.headers.get('Content-Type') ?? ''))
    return error(415, 'JSON_REQUIRED', 'JSON erforderlich.');
  const stale = () => error(409, 'AI_CHANGED', 'Einstellungen wurden geändert. Bitte erneut öffnen.');
  const invalid = () => error(400, 'AI_SETTINGS', 'Bitte Einstellungen prüfen.');
  try {
    const body = await boundedJSON(request, 16384, 5000);
    if (body?.version !== vault.version) return stale();
    const fields = {connect: ['key'], refresh: [], preferences: ['brand', 'selected'], remove: []};
    if (
      !Object.hasOwn(fields, body.action) ||
      Object.keys(body).some(k => !['action', 'version', ...fields[body.action]].includes(k))
    )
      return invalid();
    if (body.action === 'refresh') {
      if (!vault.profile) return invalid();
      body.action = 'connect';
      body.key = vault.profile.key;
    }
    let inventory;
    if (body.action === 'connect') {
      if (typeof body.key !== 'string' || !/^sk-[A-Za-z0-9_-]{16,1000}$/.test(body.key)) return invalid();
      inventory = await fetchModelInventory(body.key, transport);
      if (inventory instanceof Response) return inventory;
    }
    const result = await vault.write(body, inventory);
    if (!result) return stale();
    if (result.unsupported)
      return error(403, 'AI_MODELS', 'Keines der unterstützten Modelle ist für dieses Projekt verfügbar.');
    return json(result);
  } catch {
    return invalid();
  }
}
