import {providerRequest, sendOnce} from './provider-request.mjs';
import {readProviderJSON} from './provider-json.mjs';
import {fail} from './provider-error.mjs';

// A larger response budget or top-level array is granted only for the exact
// endpoint and request shape that require it. Ordinary accounts stay at 64 KiB.
function responsePolicy(request, url, publicFeed, redditFlairList) {
  const feed = publicFeed && request.method === 'GET' && !request.headers.has('Authorization');
  const statuses =
    feed &&
    /^https:\/\/kanoa\.de\/api\/v1\/accounts\/\d{1,40}\/statuses\?limit=21&exclude_replies=true&exclude_reblogs=true$/.test(
      url
    );
  const redditThread =
    request.method === 'GET' &&
    /^https:\/\/oauth\.reddit\.com\/comments\/[a-z0-9]{1,20}\?depth=1&limit=12&sort=new&raw_json=1$/.test(url);
  const large =
    redditThread ||
    statuses ||
    (feed &&
      (url.startsWith('https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?') ||
        url.startsWith('https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread?') ||
        /^https:\/\/kanoa\.de\/api\/v1\/statuses\/\d{1,40}\/context$/.test(url)));
  const allowArray =
    redditFlairList === true &&
    request.method === 'GET' &&
    /^https:\/\/oauth\.reddit\.com\/r\/[A-Za-z0-9][A-Za-z0-9_]{1,20}\/api\/link_flair_v2\?raw_json=1$/.test(url);

  return {limit: large ? 512 * 1024 : 64 * 1024, allowArray: Boolean(statuses || redditThread || allowArray)};
}

/** Explicit server-owned native transport only. No global fetch fallback. */
export function createHTTP(transport, {requestCache = true, requestRedirect = 'error', stringIds = []} = {}) {
  if (typeof transport !== 'function') fail('TRANSPORT_REQUIRED');
  return async function request(
    url,
    init,
    deadline,
    {allowEmpty = false, redditFlairList = false, publicFeed = false} = {}
  ) {
    deadline.check();
    let request;
    try {
      request = providerRequest(url, {
        ...init,
        redirect: requestRedirect,
        credentials: 'omit',
        ...(requestCache ? {cache: 'no-store'} : {}),
        referrerPolicy: 'no-referrer',
        signal: deadline.signal
      });
    } catch {
      fail('REQUEST_CONSTRUCTION_FAILED');
    }

    const response = await sendOnce(transport, request, deadline);
    // RFC 7009 permits empty revocation receipts. Origin, header, size and
    // deadline checks still apply before accepting the response.
    const policy = responsePolicy(request, url, publicFeed, redditFlairList);
    const body = await readProviderJSON(response, url, deadline, {...policy, allowEmpty, stringIds});
    return {status: response.status, body};
  };
}
