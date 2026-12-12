export const TIKTOK_MEDIA_PREFIX='/tiktok-media/';

// A deployment may dedicate a separate verified domain to serving the approved video.
// This setting is operator-owned and is never read from a request, post or provider response.
export function tiktokUploadConfigured(env) {
  const origin=env?.TAKT_TIKTOK_MEDIA_ORIGIN;
  if (env?.TAKT_TIKTOK_UPLOAD_ENABLED!=='true' ||
      typeof origin!=='string' || origin.length>261 || !origin.startsWith('https://')) return false;
  try {
    const {hostname,origin:canonical}=new URL(origin);
    const labels=hostname.split('.');
    return canonical===origin && !origin.includes(':',8) && labels.length>=2 &&
      !['localhost','local','internal','home','lan'].includes(labels.at(-1)) && !/^[0-9.]+$/.test(hostname) &&
      labels.every(part=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part));
  } catch { return false; }
}

export function tiktokUploadEnabled(env) {
  return tiktokUploadConfigured(env) && typeof env.BUCKET?.get==='function';
}
