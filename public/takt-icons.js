const names = new Set([
  'alert','archive','arrow-left','arrow-right','bell','bluesky','bookmark','calendar',
  'chart','check','check-circle','chevron-down','chevron-left','chevron-right','chevron-up','circle-check',
  'clock','copy','crop','download','edit','eye','facebook',
  'file','filter','flip','folder','grid','heart','help','image',
  'image-plus','inbox','instagram','layers','link','linkedin','list',
  'lock','logout','mastodon','message','meta','more','pause','pinterest','play',
  'plus','reddit','redo','refresh','scissors','search','send','settings','shield',
  'sparkles','stop','tag','threads','tiktok','trash','undo','video','x','x-brand','youtube'
]);

const spriteReference = name => `./takt-icons.svg#${names.has(name) ? name : 'file'}`;

// The X logo and the close button are separate symbols.
export const channelIconName = id => id === 'x' ? 'x-brand' : id;

export function actionIcon(name) {
  return `<svg class="takt-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="${spriteReference(name)}"></use></svg>`;
}

export function createActionIcon(name, doc = document) {
  const namespace = 'http://www.w3.org/2000/svg';
  const icon = doc.createElementNS(namespace, 'svg');
  icon.setAttribute('class', 'takt-icon');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  icon.setAttribute('focusable', 'false');
  const use = doc.createElementNS(namespace, 'use');
  use.setAttribute('href', spriteReference(name));
  icon.append(use);
  return icon;
}
