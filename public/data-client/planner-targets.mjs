export const CHANNELS = [
  { id: 'instagram', name: 'Instagram', handle: '@studio.nord', limit: 2200, color: '#b54488', abbreviation: 'ig' },
  { id: 'facebook', name: 'Facebook', handle: 'Studio Nord', limit: 20000, color: '#1763d8', abbreviation: 'fb' },
  { id: 'linkedin', name: 'LinkedIn', handle: 'Studio Nord', limit: 3000, color: '#2866aa', abbreviation: 'in' },
  { id: 'bluesky', name: 'Bluesky', handle: '@studionord.example', limit: 300, color: '#1680d9', abbreviation: 'bs' },
  { id: 'mastodon', name: 'Mastodon', handle: 'kanoa.de · Planungsziel', limit: 500, color: '#6364ff', abbreviation: 'm' },
  { id: 'threads', name: 'Threads', handle: '', limit: 500, color: '#24242a', abbreviation: 'th' },
  { id: 'tiktok', name: 'TikTok', handle: '', limit: 2200, color: '#24464c', abbreviation: 'tt' },
  { id: 'pinterest', name: 'Pinterest', handle: '', limit: 800, color: '#bd1533', abbreviation: 'pi' },
  { id: 'reddit', name: 'Reddit', handle: '', limit: 20000, color: '#ba380e', abbreviation: 'rd' },
  { id: 'x', name: 'X', handle: '', limit: 280, color: '#14171a', abbreviation: 'x' },
  { id: 'youtube', name: 'YouTube', handle: '', limit: 5000, color: '#cd1018', abbreviation: 'yt' }
];

export const ADDITIONAL_BUILT_IN_CHANNELS = Object.freeze(['facebook','mastodon','threads','tiktok','pinterest','reddit','x','youtube']);

export const BLUESKY_MAX_IMAGES = 4;
export const BLUESKY_MAX_IMAGE_BYTES = 2_000_000;
export const blueskyImageType = type => ['image/jpeg','image/png','image/webp'].includes(type);
export const PINTEREST_MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const pinterestImageType = type => type === 'image/jpeg' || type === 'image/png';

export function pinterestCaptionOptionalMedia(items) {
  return items.length===1 && pinterestImageType(items[0].type) && typeof items[0].alt==='string' && !!items[0].alt.trim();
}

export function tiktokCaptionOptionalMedia(items) {
  return items.length===1 && ['video/mp4','video/webm'].includes(items[0].type) &&
    typeof items[0].alt==='string' && !!items[0].alt.trim();
}

export function youtubeCaptionOptionalMedia(items,title) {
  return typeof title==='string' && !!title.trim() && items.length===1 &&
    ['video/mp4','video/webm'].includes(items[0].type) && typeof items[0].alt==='string' && !!items[0].alt.trim();
}

export function blueskyCaptionOptionalMedia(items) {
  return items.length > 0 && items.length <= BLUESKY_MAX_IMAGES &&
    items.every(item => blueskyImageType(item.type) && typeof item.alt === 'string' && item.alt.trim());
}

// Longer Facebook drafts are still valid for planning and manual handoff.
export const META_TEXT_LIMITS = Object.freeze({facebook:5000, instagram:2200});

export function metaMediaSupported(channelId,type) {
  return type === 'image/jpeg' || channelId === 'facebook' && type === 'image/png' ||
    ['instagram','facebook'].includes(channelId) && type === 'video/mp4';
}

export const PLANNER_IMAGE_BYTES = 8 * 1024 * 1024;

export function metaMediaLimit(type) {
  return type === 'video/mp4' ? 8 * 1024 * 1024 : PLANNER_IMAGE_BYTES;
}

export function metaCaptionOptionalMedia(channelId,items) {
  if(items.length !== 1 || !items[0].alt.trim()) return false;
  return ['facebook','instagram'].includes(channelId) && metaMediaSupported(channelId,items[0].type);
}

// Graph IDs exceed Number.MAX_SAFE_INTEGER. Keep both components as strings.
export function facebookPostUrl(remoteId) {
  const match = typeof remoteId === 'string' && /^([1-9]\d{0,30})_([1-9]\d{0,30})$/.exec(remoteId);
  return match ? `https://www.facebook.com/${match[1]}/posts/${match[2]}/` : null;
}

// Textarea line endings and Facebook's boundary whitespace can differ.
// Preserve case, punctuation, hashtags, internal spacing and paragraph breaks.
export function facebookTextKey(text) {
  return text.replace(/\r\n?/g,'\n').trim().normalize('NFC');
}
