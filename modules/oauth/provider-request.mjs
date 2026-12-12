// Some Workers compatibility dates reject redirect: 'error' or cache: 'no-store'.
// Probe only a local Request object, never send it or retry a credential-bearing call.
let checkedConstructor, supportsStrictOptions;
function strictOptionsAvailable() {
  if (checkedConstructor !== Request) {
    try {
      const probe = new Request('https://compat.invalid/', {redirect:'error',cache:'no-store'});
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
    headers.set('Cache-Control','no-store, no-cache');
    headers.set('Pragma','no-cache');
    options = {...rest, headers, redirect:'manual', cf:{cacheTtlByStatus:{'100-599':-1}}};
  }
  const request = new Request(url,options);
  if (request.redirect !== 'manual' && request.redirect !== 'error') throw Error('UNSAFE_REDIRECT_MODE');
  return request;
}
