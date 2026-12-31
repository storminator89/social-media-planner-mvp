import {formatFor} from '../workflows/design-formats.mjs';
import {printVariant} from './illustration-templates.js';
import {popup} from './ui.js';

// Always link to public stock. In particular, never copy the current URL,
// custom text, substitutions, draft IDs or attached account identifiers.
export function originalLink(page, origin, size) {
  const variant = printVariant(page?.template);
  if (!variant) return;
  const preset = formatFor(size);
  const key =
    preset?.id === 'instagram-story' && page.motion?.look === 'illustration' ? 'story-video' : preset?.id;
  const suffix = preset?.platform && key !== 'instagram-feed' ? '&format=' + key : '';
  return new URL('/#designer?motiv=' + variant.entry.id + suffix, origin).href;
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
