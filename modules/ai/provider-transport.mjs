import {providerRequest} from '../oauth/provider-request.mjs';
import {createDeadline} from '../oauth/x/http.mjs';
import {contentType, error} from './http-response.mjs';

// A deadline covers the request, streaming body and conversion. Provider errors
// are translated here so neither response bytes nor keys reach application logs.
function cancelBody(body) {
  try {
    void body?.cancel().catch(() => {});
  } catch {
    // Transport may not expose a cancellable body.
  }
}

function isProviderResponse(response, config) {
  return (
    response instanceof Response &&
    !response.redirected &&
    response.type !== 'opaque' &&
    response.type !== 'opaqueredirect' &&
    (!response.url || response.url === config.url)
  );
}

async function readProviderJSON(response, deadline, limit) {
  const length = response.headers.get('Content-Length');
  if (
    !contentType.test(response.headers.get('Content-Type') ?? '') ||
    (length !== null && (!/^\d+$/.test(length) || Number(length) > limit)) ||
    !response.body
  ) {
    cancelBody(response.body);
    return null;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', {fatal: true});
  let bytes = 0;
  let text = '';
  let complete = false;
  try {
    for (;;) {
      const {value, done} = await deadline.run(reader.read());
      if (done) {
        complete = true;
        return JSON.parse(text + decoder.decode());
      }
      bytes += value.byteLength;
      if (bytes > limit) return null;
      text += decoder.decode(value, {stream: true});
    }
  } catch (cause) {
    if (cause?.code === 'DEADLINE_EXCEEDED') throw cause;
    return null;
  } finally {
    if (!complete) cancelBody(reader);
    reader.releaseLock();
  }
}

async function openAIError(response, model, deadline) {
  const status = response.status;
  const detail = await readProviderJSON(response, deadline, 16384);
  const code = detail?.error?.code;
  if (status === 401)
    return error(403, 'AI_KEY_REJECTED', 'OpenAI hat den Schlüssel abgelehnt. Bitte unter Einstellungen prüfen.');
  if (code === 'insufficient_quota' || code === 'billing_hard_limit_reached')
    return error(429, 'AI_QUOTA', 'Das OpenAI-Budget ist ausgeschöpft. Bitte Guthaben und Projektlimit prüfen.');
  if (status === 403 || status === 404 || code === 'model_not_found')
    return error(
      403,
      'AI_NO_ACCESS',
      `OpenAI verweigert den Zugriff auf ${model}. Wähle ein anderes Modell oder prüfe die Projektfreigabe.`
    );
  if (status === 429)
    return error(429, 'AI_PROVIDER_LIMIT', `Anfragelimit für ${model} erreicht. Versuche es später erneut.`);
  if (code === 'content_policy_violation')
    return error(422, 'AI_PROVIDER_REFUSED', 'OpenAI hat den Inhalt abgelehnt. Bitte den Auftrag anpassen.');
  if (status === 400 || status === 422) {
    const param = detail?.error?.param;
    const field = [
      'reasoning.effort',
      'text.format',
      'text.format.type',
      'size',
      'quality',
      'model',
      'input',
      'max_output_tokens'
    ].includes(param)
      ? ' (' + param + ')'
      : '';
    return error(
      422,
      'AI_PARAMETERS',
      `OpenAI hat die Anfrage für ${model} abgelehnt${field}. Bitte Auftrag oder Modell ändern.`
    );
  }
  return error(502, 'AI_SERVICE', `OpenAI meldet HTTP ${status} für ${model}. Bitte später erneut versuchen.`);
}

export async function requestProvider(payload, config, transport, timeoutMs, limit, respond) {
  const deadline = createDeadline(timeoutMs);
  try {
    const outboundHeaders = {'Content-Type': 'application/json', Accept: 'application/json'};
    if (config.key) outboundHeaders.Authorization = 'Bearer ' + config.key;
    const outbound = providerRequest(config.url, {
      method: 'POST',
      headers: outboundHeaders,
      redirect: 'error',
      signal: deadline.signal,
      body: JSON.stringify({model: config.model, ...payload})
    });
    const response = await deadline.run(transport(outbound));
    if (!isProviderResponse(response, config) || !response.ok) {
      if (config.personal && isProviderResponse(response, config) && response.status >= 400)
        return await openAIError(response, config.model, deadline);
      cancelBody(response?.body);
      if (response instanceof Response && response.status === 429)
        return error(429, 'AI_PROVIDER_LIMIT', 'Dein KI-Anbieter hat gerade ein Nutzungslimit erreicht.');
      return error(502, 'AI_PROVIDER_UNAVAILABLE', 'Der KI-Anbieter konnte die Anfrage gerade nicht verarbeiten.');
    }
    const body = await readProviderJSON(response, deadline, limit);
    const result = respond(body);
    deadline.check();
    return result;
  } catch (cause) {
    if (cause?.code === 'DEADLINE_EXCEEDED')
      return error(504, 'AI_TIMEOUT', 'Der KI-Anbieter hat zu lange gebraucht.');
    return error(502, 'AI_PROVIDER_UNAVAILABLE', 'Der KI-Anbieter konnte die Anfrage gerade nicht verarbeiten.');
  } finally {
    deadline.close();
  }
}

export async function fetchModelInventory(key, transport) {
  const deadline = createDeadline(12000);
  try {
    const url = 'https://api.openai.com/v1/models';
    const outbound = providerRequest(url, {
      headers: {Authorization: 'Bearer ' + key, Accept: 'application/json'},
      redirect: 'error',
      signal: deadline.signal
    });
    const response = await deadline.run(transport(outbound));
    if (!isProviderResponse(response, {url}) || !response.ok) {
      cancelBody(response?.body);
      if (response?.status === 401)
        return error(
          403,
          'AI_KEY_REJECTED',
          'OpenAI hat den API-Schlüssel abgelehnt. Bitte den vollständigen Schlüssel prüfen.'
        );
      if (response?.status === 403)
        return error(
          403,
          'AI_ACCESS_DENIED',
          'OpenAI verweigert den Zugriff. Prüfe das Leserecht für Modelle und die Projektfreigabe.'
        );
      if (response?.status === 429)
        return error(429, 'AI_PROVIDER_LIMIT', 'OpenAI begrenzt die Anfragen. Bitte später erneut versuchen.');
      if (response?.status >= 500)
        return error(
          502,
          'AI_VERIFY_SERVICE',
          'Die OpenAI-Modellliste ist vorübergehend nicht verfügbar. Bitte später erneut versuchen.'
        );
      return error(403, 'AI_VERIFY', 'Die Antwort auf die Schlüsselprüfung konnte nicht bestätigt werden.');
    }
    const inventory = await readProviderJSON(response, deadline, 1024 * 1024);
    if (!Array.isArray(inventory?.data))
      return error(502, 'AI_VERIFY_RESPONSE', 'Die Modellliste von OpenAI konnte nicht gelesen werden.');
    return inventory;
  } catch (cause) {
    if (cause?.code === 'DEADLINE_EXCEEDED')
      return error(
        504,
        'AI_VERIFY_TIMEOUT',
        'Die Prüfung bei OpenAI hat zu lange gedauert. Bitte erneut versuchen.'
      );
    return error(
      502,
      'AI_VERIFY_NETWORK',
      'Takt konnte keine Verbindung zu OpenAI herstellen. Der Schlüssel wurde nicht geändert.'
    );
  } finally {
    deadline.close();
  }
}
