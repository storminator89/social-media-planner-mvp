import {btn, esc, icon, popup} from './ui.js';
import {isProduct, previewArt, searchImages, uploadPhoto} from './photos.js';
import {thumbnails} from './thumbnails.js';

// The chooser can disambiguate identical file names visually. Overrides
// belong to one row and one layer, never to the template or global media.
export function chooseSeriesImage(ctx, modal, images, index, custom, apply, title) {
  const group = (title, kind) => {
    const choices = images.entries.filter(({source}) =>
      kind === 'media'
        ? source.startsWith('media:')
        : source.startsWith('art:') && isProduct(source.slice(4)) === (kind === 'product')
    );
    if (!choices.length) return '';
    return `<section class="gd-photo-set"><h3>${title}</h3>
   <div class="gd-pictures">${choices.map(({source, label}) => `<button type="button" class="gd-pic" data-art-choice="${esc(source)}" aria-pressed="${custom === source}" title="${esc(label)}" aria-label="${esc(label)}"><canvas data-art="${esc(source)}" aria-hidden="true"></canvas></button>`).join('')}</div>
  </section>`;
  };
  const picker = popup(
    modal,
    title || 'Foto für Zeile ' + (index + 1),
    `<div class="gd-pop-body">
  <label class="gd-search">${icon('search')}<input type="search" aria-label="Fotos durchsuchen" placeholder="Fotos durchsuchen"></label>
  ${group('Mediathek', 'media')}${group('Produkte', 'product')}${group('Motive', 'art')}
  <small data-no-photos hidden>Kein passendes Foto gefunden.</small>
 </div>
 <footer class="gd-pop-foot">
  ${custom ? btn('photo-reset', 'undo', 'Zurücksetzen', 'gd-plain') : ''}
  ${btn('photo-upload', 'upload', 'In Mediathek hochladen', 'gd-primary')}
  <input type="file" accept="image/png,image/jpeg,image/webp" hidden>
 </footer>`,
    'gd-series-picker'
  );
  const body = picker.querySelector('.gd-pop-body');
  const thumbs = thumbnails(ctx.pictures, body);
  previewArt(body, thumbs);
  const search = picker.querySelector('[type=search]'),
    file = picker.querySelector('[type=file]');
  search.oninput = () => searchImages(picker, search.value);
  picker.querySelector('[data-gd=photo-upload]').onclick = () => file.click();
  const select = source => {
    if (!picker.open || !modal.open) return;
    picker.close();
    apply(source);
  };
  file.onchange = () => {
    const image = file.files[0];
    file.value = '';
    if (image)
      ctx.task('Foto wird gespeichert', async () => {
        const source = await uploadPhoto(ctx.library, image);
        images.remember(source, image.name);
        select(source);
      });
  };
  picker.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button?.dataset.artChoice) select(button.dataset.artChoice);
    if (button?.dataset.gd === 'photo-reset') select(null);
  });
  picker.addEventListener('close', () => thumbs.clear(), {once: true});
  if (!ctx.narrow?.()) search.focus();
}
