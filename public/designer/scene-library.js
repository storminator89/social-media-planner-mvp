import {btn, decide, esc, icon, popup, small} from './ui.js';
import {localLogos, chooseLogo} from './brand-logos.js';
import {isSavedImage} from '../saved-images.js';
import {paint, pictureStore} from './render.js';
import {sceneBuilder} from './scene-builder.js';
import {asScene} from './scene-model.js';
import {mockupPage, smartFit} from './mockup-model.js';

function tile(row) {
  return `<article class="gd-scene-tile">
    <button type="button" class="gd-scene-use" data-gd="scene-use" data-value="${esc(row.id)}"><canvas aria-hidden="true"></canvas>
    <b>${esc(row.name)}</b></button>
    <div>${small('scene-edit', 'edit', 'Szene bearbeiten', row.id)}${small('scene-delete', 'trash', 'Szene löschen', row.id)}</div>
  </article>`;
}
function header() {
  return `<div class="gd-scenes-main">
    <input type="file" data-scene-input hidden accept="image/png,image/webp,image/jpeg">
    <div class="gd-scene-add">
    ${icon('mockup')}
    ${btn('scene-upload', 'upload', 'Foto auswählen', 'gd-primary')}
    ${btn('scene-saved', 'image', 'Mediathek', 'gd-outline')}
    </div>
    <div class="gd-scene-gallery"></div>
  </div>
  <div class="gd-pop-foot gd-scenes-pages">
  <small role="status" aria-live="polite"></small>
  <div class="gd-row">${small('scene-prev', 'chevron-left', 'Zurück')}<b data-scene-count></b>
  ${small('scene-next', 'chevron-right', 'Weiter')}</div></div>`;
}
// Avoid decoding a whole shelf of high-resolution customer photos at once.
async function previews(box, items, load, proof, active) {
  const cache = pictureStore();
  try {
    for (const entry of items) {
      if (!active()) break;
      const canvas = [...box.querySelectorAll('[data-gd="scene-use"]')]
        .find(b => b.dataset.value === entry.id)
        ?.querySelector('canvas');
      if (!canvas) continue;
      try {
        const key = await load(entry);
        if (!active()) break;
        const background = await cache.load(key.source);
        if (!active()) break;
        if (!background) throw Error('Das Foto fehlt.');
        const size = {width: 332, height: 308};
        const page = mockupPage(size, key, proof.source, smartFit(key, proof));
        paint(canvas, page, size, {get: k => (k === key.source ? background : proof.pictures.get(k))});
        canvas.dataset.ready = 'true';
        cache.trim([]);
      } catch {
        canvas.dataset.ready = 'failed';
        canvas.parentElement.title = 'Erneut laden';
      }
    }
  } finally {
    cache.close();
  }
}
export function sceneLibrary(parent, ctx, proof) {
  const {library, host, pictures} = ctx;
  const dialog = popup(parent, 'Eigene Szenen', header(), 'gd-scenes');
  const q = sel => dialog.querySelector(sel);
  const button = key => q('[data-gd="scene-' + key + '"]');
  const target = q('.gd-scene-gallery'),
    file = q('[data-scene-input]'),
    note = q('[role=status]');
  const entries = () => library.index.scenes || [];
  let page = 0,
    ticket = 0,
    selected = null,
    busy = false;
  const cached = new Map();
  const result = new Promise(resolve =>
    dialog.addEventListener('close', () => resolve(selected), {once: true})
  );
  function load(entry) {
    if (!cached.has(entry.id)) {
      const promise = library
        .get(entry.id)
        .then(record => {
          if (record.version !== entry.version)
            throw Error('Die Szene hat sich geändert. Bitte Takt erneut öffnen.');
          return asScene(record.data);
        })
        .catch(e => {
          cached.delete(entry.id);
          throw e;
        });
      cached.set(entry.id, promise);
    }
    return cached.get(entry.id);
  }
  function show() {
    const token = ++ticket;
    const items = entries(),
      count = Math.max(1, Math.ceil(items.length / 6));
    page = Math.max(0, Math.min(count - 1, page));
    const visible = items.slice(page * 6, page * 6 + 6);
    dialog.classList.toggle('gd-scenes-empty', !items.length);
    button('saved').hidden = !host.images().some(isSavedImage);
    q('.gd-scenes-pages .gd-row').hidden = count <= 1;
    q('[data-scene-count]').textContent = page + 1 + ' / ' + count;
    button('prev').disabled = !page;
    button('next').disabled = page === count - 1;
    target.innerHTML = visible.map(tile).join('');
    void previews(target, visible, load, proof, () => dialog.open && ticket === token);
  }
  async function handle(action, entry, photo) {
    if (busy || !dialog.open) return;
    busy = true;
    note.textContent = '';
    dialog.setAttribute('aria-busy', 'true');
    const files = localLogos(ctx);
    try {
      if (action === 'scene-delete') {
        if (
          !entry ||
          !(await decide(
            dialog,
            'Szene löschen?',
            '„' + entry.name + '“ entfernen? Das Foto und bestehende Designs bleiben erhalten.',
            'Löschen',
            {danger: true, icon: 'trash'}
          ))
        )
          return;
        await library.remove(entry);
        cached.delete(entry.id);
        show();
        return;
      }
      const current = entry ? await load(entry) : null;
      if (action === 'scene-use' && current) {
        if (!(await pictures.load(current.source))) throw Error('Foto konnte nicht geladen werden.');
        selected = current;
        dialog.close();
        return;
      }
      const source = current?.source || (photo ? await files.add(photo) : await chooseLogo(dialog, host));
      if (!source || !dialog.open) return;
      const image = await files.load(source);
      if (!image || !dialog.open) return;
      const label = photo?.name || host.images().find(i => 'media:' + i.id === source)?.name || '';
      const name =
        current?.name ||
        label
          .replace(/\.[a-z0-9]+$/i, '')
          .replace(/[_-]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 60)
          .toWellFormed();
      const existing = current && {...current, id: entry.id, version: entry.version};
      const next = await sceneBuilder(dialog, ctx, proof, files, {source, image, name, existing});
      if (next) {
        selected = next;
        dialog.close();
      }
    } catch (error) {
      note.textContent = error.message;
    } finally {
      files.keep([]);
      busy = false;
      dialog.removeAttribute('aria-busy');
    }
  }
  dialog.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button || button.disabled || busy) return;
    const {gd, value} = button.dataset;
    if (gd === 'scene-next' || gd === 'scene-prev') {
      page += gd === 'scene-next' ? 1 : -1;
      show();
    }
    if (gd === 'scene-upload') file.click();
    if (['scene-use', 'scene-edit', 'scene-delete', 'scene-saved'].includes(gd))
      void handle(
        gd,
        entries().find(d => d.id === value)
      );
  });
  function upload(photo) {
    if (photo && !busy) void handle('scene-upload', null, photo);
  }
  file.onchange = () => {
    upload(file.files?.[0]);
    file.value = '';
  };
  dialog.addEventListener('dragover', e => {
    e.preventDefault();
    e.stopPropagation();
    dialog.classList.add('gd-scene-over');
  });
  dialog.addEventListener('dragleave', () => dialog.classList.remove('gd-scene-over'));
  dialog.addEventListener('drop', e => {
    e.preventDefault();
    e.stopPropagation();
    dialog.classList.remove('gd-scene-over');
    upload(e.dataTransfer?.files?.[0]);
  });
  dialog.addEventListener('paste', e => {
    const photo = e.clipboardData?.files?.[0];
    if (photo) {
      e.preventDefault();
      upload(photo);
    }
  });
  show();
  return result;
}
