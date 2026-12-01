export const CHANNELS = [
  { id: 'instagram', name: 'Instagram', handle: '@studio.nord', limit: 2200, color: '#b54488', abbreviation: 'ig' },
  { id: 'facebook', name: 'Facebook', handle: 'Studio Nord', limit: 20000, color: '#1763d8', abbreviation: 'fb' },
  { id: 'linkedin', name: 'LinkedIn', handle: 'Studio Nord', limit: 3000, color: '#2866aa', abbreviation: 'in' },
  { id: 'bluesky', name: 'Bluesky', handle: '@studionord.example', limit: 300, color: '#1680d9', abbreviation: 'bs' },
  { id: 'mastodon', name: 'Mastodon', handle: 'kanoa.de · Planungsziel', limit: 500, color: '#6364ff', abbreviation: 'm' }
];

export function metaImageOnlyMedia(channelId,items) {
  if(items.length !== 1 || !items[0].alt.trim()) return false;
  return channelId === 'instagram' ? items[0].type === 'image/jpeg'
    : channelId === 'facebook' && ['image/jpeg','image/png'].includes(items[0].type);
}
