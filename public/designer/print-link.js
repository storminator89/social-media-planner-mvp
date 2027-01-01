import {stockPhotos} from '../workflows/design-model.mjs';
import {formatFor} from '../workflows/design-formats.mjs';
import {printVariant} from './illustration-templates.js';
import {popup} from './ui.js';

export function originalPhoto(page) {
  const name = page?.template;
  if (typeof name !== 'string' || !name.startsWith('foto-')) return;
  const id = name.slice(5);
  if (id === 'wochenblatt' || Object.hasOwn(stockPhotos, id)) return id;
  if (/^wochenkorb(?:-[2-4])?$/.test(id)) return 'wochenkorb';
}

// Always link to public stock. In particular, never copy the current URL,
// custom text, substitutions, draft IDs or attached account identifiers.
export function originalLink(page, origin, size) {
  const variant = printVariant(page?.template);
  const photo = originalPhoto(page);
  if (!variant && !photo) return;
  const preset = formatFor(size);
  const key =
    variant && preset?.id === 'instagram-story' && page.motion?.look === 'illustration'
      ? 'story-video'
      : preset?.id;
  const suffix = preset?.platform && key !== 'instagram-feed' ? '&format=' + key : '';
  const query = photo ? 'foto=' + photo : 'motiv=' + variant.entry.id;
  return new URL('/#designer?' + query + suffix, origin).href;
}
export async function copyPrintLink({s, root, notify}) {
  const url = originalLink(s.page, location.origin, s.size);
  if (!url) return;
  try {
    await navigator.clipboard.writeText(url);
    notify('Link zur Originalvorlage kopiert.');
  } catch {
    if (!root.isConnected) return;
    const box = popup(
      root,
      'Link zur Originalvorlage',
      '<div class="gd-print-url"><input type="text" aria-label="Vorlagenlink" readonly></div>',
      'gd-confirm'
    );
    const input = box.querySelector('input');
    input.value = url;
    input.select();
  }
}
