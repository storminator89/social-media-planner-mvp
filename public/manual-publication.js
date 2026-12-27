import {withinRequestDeadline} from './request-deadline.js';
const ENDPOINT = '/api/planner/publications/manual';
const ID = /^[A-Za-z0-9_-]{1,100}$/;
const RECEIPT_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const hasReceiptId = value => typeof value === 'string' && RECEIPT_ID.test(value);
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const hasId = value => typeof value === 'string' && ID.test(value);
const invalid = () => Error('Ungültige Serverantwort für manuelle Veröffentlichungen.');

export function manualPublicationURL(value) {
  if (
    typeof value !== 'string' ||
    value.length > 2048 ||
    !value.isWellFormed() ||
    !/^https:\/\//i.test(value) ||
    /[\s\u0000-\u001f\u007f\\]/.test(value)
  )
    throw Error('Gib einen vollständigen HTTPS-Link ohne Zugangsdaten ein.');
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw Error('Gib einen vollständigen HTTPS-Link ohne Zugangsdaten ein.');
  }
  if (
    parsed.protocol !== 'https:' ||
    !parsed.hostname ||
    parsed.username ||
    parsed.password ||
    parsed.href.length > 2048
  )
    throw Error('Gib einen vollständigen HTTPS-Link ohne Zugangsdaten ein.');
  return parsed.href;
}

export function readManualPublicationReceipt(value) {
  if (
    !value ||
    Array.isArray(value) ||
    !hasReceiptId(value.id) ||
    !hasId(value.postId) ||
    !hasId(value.variantId) ||
    !hasId(value.channelId) ||
    typeof value.confirmedAt !== 'string' ||
    !TIMESTAMP.test(value.confirmedAt) ||
    !Number.isFinite(Date.parse(value.confirmedAt)) ||
    new Date(value.confirmedAt).toISOString() !== value.confirmedAt ||
    !(value.url === null || (typeof value.url === 'string' && manualPublicationURL(value.url) === value.url))
  )
    throw invalid();
  const {id, postId, variantId, channelId, confirmedAt, url} = value;
  return {id, postId, variantId, channelId, confirmedAt, url};
}

export function readManualPublicationList(value) {
  if (!Array.isArray(value?.receipts)) throw invalid();
  const ids = new Set(),
    targets = new Set();
  return value.receipts.map(row => {
    const receipt = readManualPublicationReceipt(row);
    const target = receipt.postId + ':' + receipt.channelId;
    if (ids.has(receipt.id) || targets.has(target)) throw invalid();
    ids.add(receipt.id);
    targets.add(target);
    return receipt;
  });
}

export class ManualPublicationError extends Error {
  constructor(status, code) {
    super('Manuelle Veröffentlichungen konnten nicht bestätigt werden.');
    this.status = status;
    this.code = typeof code === 'string' && /^[A-Z0-9_]{1,64}$/.test(code) ? code : null;
  }
}

export function createManualPublicationClient({
  fetcher = globalThis.fetch.bind(globalThis),
  timeoutMs = 10000
} = {}) {
  async function request(method, body, parentSignal) {
    const headers = {Accept: 'application/json', 'X-Planner-Request': '1'};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    return withinRequestDeadline(
      async signal => {
        const response = await fetcher(ENDPOINT, {
          method,
          headers,
          credentials: 'same-origin',
          cache: 'no-store',
          redirect: 'error',
          signal,
          body: body === undefined ? undefined : JSON.stringify(body)
        });
        if (method === 'DELETE' && response.status === 204) return null;
        let result;
        if (response.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))
          result = await response.json();
        if (!response.ok) throw new ManualPublicationError(response.status, result?.error?.code ?? result?.error);
        if (result === undefined || method === 'DELETE') throw invalid();
        return result;
      },
      {signal: parentSignal, timeoutMs, timeoutMessage: 'Zeitlimit für die Anfrage erreicht.'}
    );
  }
  return {
    async list({signal} = {}) {
      return readManualPublicationList(await request('GET', undefined, signal));
    },
    async confirm({postId, channelId, expectedPlannerRevision, url}) {
      if (
        !hasId(postId) ||
        !hasId(channelId) ||
        !Number.isSafeInteger(expectedPlannerRevision) ||
        expectedPlannerRevision < 0 ||
        !(url === null || manualPublicationURL(url) === url)
      )
        throw invalid();
      const value = await request('POST', {postId, channelId, expectedPlannerRevision, url});
      const receipt = readManualPublicationReceipt(value?.receipt);
      if (receipt.postId !== postId || receipt.channelId !== channelId || receipt.url !== url) throw invalid();
      return receipt;
    },
    async remove({postId, channelId, receiptId}) {
      if (!hasId(postId) || !hasId(channelId) || !hasReceiptId(receiptId)) throw invalid();
      await request('DELETE', {postId, channelId, receiptId});
    }
  };
}
