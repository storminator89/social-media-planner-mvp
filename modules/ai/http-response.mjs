export const contentType = /^application\/json(?:\s*;\s*charset\s*=\s*"?utf-8"?)?\s*$/i;
export const headers = {
  'Cache-Control': 'private, no-store',
  Vary: 'oai-authenticated-user-id',
  'X-Content-Type-Options': 'nosniff'
};

export function json(body, status = 200, extraHeaders = {}) {
  return Response.json(body, {status, headers: {...headers, ...extraHeaders}});
}

export function error(status, code, message, extraHeaders) {
  return json({error: {code, message}}, status, extraHeaders);
}

export function invalidBrand(cause) {
  return error(409, 'AI_BRAND', cause.message);
}
