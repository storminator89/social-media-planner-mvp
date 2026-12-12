export const socialTextLimits = Object.freeze({linkedin:3000,threads:500});
export const socialPublishPaths = Object.freeze({
  linkedin:'/social-publish.html?provider=linkedin',
  threads:'/social-publish.html?provider=threads',
  pinterest:'/pinterest-publish.html',
  tiktok:'/tiktok-upload.html',
  reddit:'/reddit-publish.html'
});
const encoder = new TextEncoder();
let segmenter;

export function socialTextLength(provider,text) {
  if (provider === 'linkedin') return Array.from(text).length;
  if (provider !== 'threads') return Infinity;
  // Threads counts emoji as UTF-8 bytes and other graphemes as one.
  // A byte count is a conservative upper bound on older browsers without segmentation.
  if (typeof Intl.Segmenter !== 'function') return encoder.encode(text).length;
  segmenter ??= new Intl.Segmenter('und',{granularity:'grapheme'});
  let count = 0;
  for (const {segment} of segmenter.segment(text)) {
    count += /\p{Emoji_Presentation}|\uFE0F|\u20E3/u.test(segment) ? encoder.encode(segment).length : 1;
  }
  return count;
}

export function validSocialText(provider,text) {
  return Object.hasOwn(socialTextLimits,provider) && typeof text === 'string' &&
    text.length <= (provider === 'threads' ? 4000 : 6000) &&
    !!text.trim() && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]/u.test(text) &&
    socialTextLength(provider,text) <= socialTextLimits[provider];
}

const remotePatterns = {
  reddit:/^https:\/\/www\.reddit\.com\/comments\/[a-z0-9]{1,20}\/$/,
  pinterest:/^https:\/\/www\.pinterest\.com\/pin\/[1-9]\d{0,31}\/$/,
  linkedin:/^https:\/\/www\.linkedin\.com\/feed\/update\/urn:li:(?:share|ugcPost):[1-9]\d{0,19}\/$/,
  threads:/^https:\/\/www\.threads\.com\/@[a-zA-Z0-9._]{1,30}\/post\/[a-zA-Z0-9_-]{1,100}$/
};

export function validSocialURL(provider,url) {
  return typeof provider === 'string' && Object.hasOwn(remotePatterns,provider) &&
    typeof url === 'string' && remotePatterns[provider].test(url);
}
