// Both entry points serve the same UI. Media responses may carry an even
// narrower sandbox, which must survive any common response decoration.
export const DOCUMENT_POLICY = [
  "default-src 'none'", "script-src 'self'", "script-src-attr 'none'",
  "style-src 'self'", "style-src-attr 'none'", "font-src 'self'",
  "img-src 'self' data: blob:", "media-src 'self' blob:",
  "connect-src 'self'", "worker-src 'self'", "manifest-src 'self'",
  "object-src 'none'", "frame-src 'none'", "base-uri 'none'",
  "form-action 'self'", "frame-ancestors 'none'"
].join('; ');

export const BROWSER_HEADERS = Object.freeze({
  'Cache-Control':'private, no-store',
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'Content-Security-Policy':DOCUMENT_POLICY,
  'X-Frame-Options':'DENY',
  'Cross-Origin-Opener-Policy':'same-origin',
  'Cross-Origin-Resource-Policy':'same-origin',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=(), display-capture=(), payment=(), usb=(), serial=(), hid=(), accelerometer=(), gyroscope=(), magnetometer=()'
});

// An opaque Dispatch identity is a single header value, never a list.
export function validOwnerId(owner){
  return typeof owner==='string' && owner.length>0 && owner.length<=256 &&
    owner.trim()===owner && owner.isWellFormed() && !/[,\u0000-\u001f\u007f]/.test(owner);
}

// A sibling subdomain isn't this application. Keep ordinary navigations
// distinct from API calls, and let the caller identify approved hosted documents.
// Native clients need not send browser metadata.
export function foreignBrowserRequest(request,url,hostedDocument=false){
  const origin=request.headers.get('Origin');
  if(origin!==null && origin!==url.origin)return true;
  const site=request.headers.get('Sec-Fetch-Site');
  if(site===null || site==='same-origin' || site==='none')return false;
  if(site==='cross-site')return !hostedDocument;
  return !(site==='same-site' && request.method==='GET' &&
    request.headers.get('Sec-Fetch-Mode')==='navigate' && request.headers.get('Sec-Fetch-Dest')==='document' &&
    !url.pathname.startsWith('/api/') && url.pathname!=='/mcp');
}
