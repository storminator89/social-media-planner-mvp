import {paint} from './render.js';
import {layoutText} from './text.js';
import {btn, small, popup} from './ui.js';
import {briefPage} from './brief-layout.js';
import {briefPresets} from './brief-presets.js';

const paintBrief = (node, page, size, store, maxSide) => {
  if (paint(node, page, size, store, {maxSide}).size)
    throw Error('Foto nicht verfügbar. Bitte ein anderes auswählen.');
  node.dataset.ready = 'true';
};
function compact(page, canvas, size) {
  const ctx = canvas.getContext('2d');
  return page.layers.some(
    item =>
      ['title', 'body'].includes(item.id) &&
      item.type === 'text' &&
      layoutText(ctx, item).size < Math.min(size.width, size.height) * 0.024
  );
}
export async function previewBrief(modal, pictures, state, at, active) {
  const {size, slides, images, layout} = state;
  const boards = briefPresets.map(preset =>
    briefPage(size, {
      ...state,
      layout: preset.id,
      slide: slides[at],
      position: at,
      total: slides.length,
      source: images[at]
    })
  );
  const pages = slides.map((slide, i) =>
    briefPage(size, {...state, slide, position: i, total: slides.length, source: images[i]})
  );
  await Promise.all([...boards, ...pages].map(page => pictures.page(page)));
  if (!active()) return;
  modal
    .querySelectorAll('.gd-brief-grid canvas')
    .forEach((el, i) => paintBrief(el, boards[i], size, pictures, 448));
  const bar = modal.querySelector('.gd-brief-pages');
  const focus = bar.contains(document.activeElement);
  bar.hidden = pages.length === 1;
  if (bar.children.length !== pages.length) {
    bar.innerHTML = pages
      .map(
        (_, i) =>
          `<button type="button" data-gd="brief-at" data-value="${i}" aria-label="Seite ${i + 1}"><canvas aria-hidden="true"></canvas><i>${i + 1}</i></button>`
      )
      .join('');
  }
  const context = modal.querySelector('.gd-brief-grid canvas');
  for (const [i, el] of [...bar.children].entries()) {
    el.setAttribute('aria-pressed', String(i === at));
    if (pages.length > 1) paintBrief(el.querySelector('canvas'), pages[i], size, pictures, 146);
  }
  if (pages.length > 1) {
    const el = bar.children[at];
    if (el.offsetLeft < bar.scrollLeft || el.offsetLeft + el.offsetWidth > bar.scrollLeft + bar.clientWidth)
      bar.scrollLeft = el.offsetLeft - bar.clientWidth / 2 + el.offsetWidth / 2;
    if (focus) el.focus({preventScroll: true});
  }
  return {pages, layout, compact: pages.findIndex(page => compact(page, context, size))};
}
export function briefPreview(parent, images, {pages, size}, selected, use) {
  const dlg = popup(
    parent,
    'Vorschau',
    `<div class="gd-brief-full"><canvas></canvas></div>
 <footer class="gd-pop-foot">
  ${pages.length > 1 ? `<div class="gd-brief-pager">${small('proof-prev', 'chevron-left', 'Zurück')}<b></b>${small('proof-next', 'chevron-right', 'Weiter')}</div>` : ''}
  ${btn('dismiss', '', 'Zurück', 'gd-textual')}
  ${btn('proof-apply', 'edit', 'Bearbeiten', 'gd-primary')}
 </footer>`,
    'gd-brief-proof'
  );
  let at = selected;
  function go(index) {
    at = Math.min(pages.length - 1, Math.max(0, index));
    paintBrief(dlg.querySelector('canvas'), pages[at], size, images, 1480);
    if (pages.length === 1) return;
    dlg.querySelector('b').textContent = at + 1 + ' / ' + pages.length;
    dlg.querySelector('[data-gd=proof-prev]').disabled = !at;
    dlg.querySelector('[data-gd=proof-next]').disabled = at === pages.length - 1;
  }
  dlg.addEventListener('keydown', e => {
    if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      go(at + (e.key === 'ArrowLeft' ? -1 : 1));
    }
  });
  dlg.addEventListener('click', e => {
    const action = e.target.closest('button')?.dataset.gd;
    if (action === 'proof-prev' || action === 'proof-next') go(at + (action === 'proof-prev' ? -1 : 1));
    if (action === 'proof-apply') {
      dlg.close();
      use(at);
    }
  });
  let start;
  const canvas = dlg.querySelector('canvas');
  canvas.onpointerdown = e => {
    if (e.isPrimary) {
      start = e.clientX;
      canvas.setPointerCapture(e.pointerId);
    }
  };
  canvas.onpointerup = e => {
    if (e.isPrimary && Math.abs(start - e.clientX) > 32) go(at + (start > e.clientX ? 1 : -1));
    start = undefined;
  };
  canvas.onpointercancel = () => {
    start = undefined;
  };
  go(at);
}
