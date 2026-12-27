import {ProviderError} from './provider-error.mjs';

// Some Workers compatibility dates reject redirect: 'error' or cache: 'no-store'.
// Probe only a local Request object, never send it or retry a credential-bearing call.
let checkedConstructor, supportsStrictOptions;
function strictOptionsAvailable() {
  if (checkedConstructor !== Request) {
    try {
      const probe = new Request('https://compat.invalid/', {redirect: 'error', cache: 'no-store'});
      supportsStrictOptions = probe.redirect === 'error' && probe.cache === 'no-store';
    } catch {
      supportsStrictOptions = false;
    }
    checkedConstructor = Request;
  }
  return supportsStrictOptions;
}

// The response gates reject redirects before reading the body. The YouTube
// resumable upload adapter additionally recognizes 308 as a progress response.
export function providerRequest(url, init) {
  let options = init;
  if (init.redirect === 'error' && !strictOptionsAvailable()) {
    const {cache, ...rest} = init;
    const headers = new Headers(init.headers);
    headers.set('Cache-Control', 'no-store, no-cache');
    headers.set('Pragma', 'no-cache');
    options = {...rest, headers, redirect: 'manual', cf: {cacheTtlByStatus: {'100-599': -1}}};
  }
  const request = new Request(url, options);
  if (request.redirect !== 'manual' && request.redirect !== 'error') throw Error('UNSAFE_REDIRECT_MODE');
  return request;
}

export function cancelBody(body) {
  try {
    Promise.resolve(body?.cancel()).catch(() => {});
  } catch {
    /* Deliberately redacted. */
  }
}

// Account and access-token requests are single attempts. A late response is
// cancelled even when an injected transport ignores the abort signal.
export async function sendOnce(transport, request, deadline, Failure = ProviderError) {
  try {
    const pending = Promise.resolve().then(() => {
      deadline.check();
      return transport(request);
    });
    pending.then(
      late => {
        if (deadline.signal.aborted) cancelBody(late?.body);
      },
      () => {}
    );
    return await deadline.run(pending);
  } catch (error) {
    if (error instanceof Failure) throw error;
    throw new Failure('TRANSPORT_OUTCOME_UNKNOWN');
  }
}
