import {contrastInk} from '../brand-style.js';
import {clipType, clipText, clipSample, pasteClip} from './clipboard.js';
import {layerTitle} from './layer-panel.js';
import {esc, icon, small, btn, popup, decide} from './ui.js';
import {thumbnails} from './thumbnails.js';
import {replaceSource} from './offers.js';
import {setPageText} from './state.js';

const title = clip => (clip.items.length === 1 ? layerTitle(clip.items[0]) : clip.items.length + ' Ebenen');
export function rememberSelection(ctx, cut, e) {
  const {board, s, notify} = ctx;
  const clip = board.save(s, ctx.docId, cut);
  if (e?.clipboardData) {
    e.preventDefault();
    const plain = clipText(clip.items);
    try {
      if (plain) e.clipboardData.setData('text/plain', plain);
      e.clipboardData.setData(clipType, clip.token);
    } catch {
      /* The session shelf works without native clipboard access. */
    }
  }
  if (cut) s.remove();
  if (ctx.panel === 'actions') ctx.selectPanel(ctx.narrow() ? '' : 'shapes');
  else if (ctx.panel === 'shapes' && !cut) ctx.update('select');
  notify(cut ? 'Ausgeschnitten.' : 'In die Zwischenablage kopiert.');
}

function addPreviews(ctx, root, thumbs) {
  for (const canvas of root.querySelectorAll('canvas[data-clip]')) {
    const sample = clipSample(ctx.board.get(canvas.dataset.clip));
    const colored = sample.page.layers.filter(l => l.color && /^#[a-f0-9]{6}$/i.test(l.color));
    if (colored.length && colored.every(l => contrastInk(l.color) === '#000000'))
      canvas.parentElement.classList.add('gd-clip-dark');
    thumbs.add(canvas, () => sample.page, sample.size, 440);
  }
}

export function clipboardShelf(ctx, list, thumbs) {
  const entries = ctx.board.entries;
  if (!entries.length) return;
  const part = document.createElement('section');
  part.innerHTML = `<button type="button" class="gd-btn gd-piece-head" data-gd="clipboard">
 <span>Zwischenablage</span><small>Öffnen · ${entries.length} ${icon('chevron-right')}</small></button>
 <div class="gd-piece-grid">${entries
   .slice(0, 3)
   .map(
     clip => `<button type="button" class="gd-piece-face gd-clip-thumb"
   data-gd="paste-clip" data-value="${esc(clip.token)}" aria-label="${esc(title(clip))} einfügen" title="${esc(title(clip))} · ${esc(clip.name)}" draggable="true">
   <canvas aria-hidden="true" data-clip="${esc(clip.token)}"></canvas></button>`
   )
   .join('')}</div>`;
  list.prepend(part);
  addPreviews(ctx, part, thumbs);
}

function canReplace(s, clip) {
  const item = clip.items[0];
  return (
    !s.locked &&
    !s.item?.hidden &&
    clip.items.length === 1 &&
    s.item?.type === item.type &&
    (item.type === 'text' || item.type === 'photo')
  );
}
function card(clip, selected) {
  const label = esc(title(clip));
  return `<article class="gd-clip-item">
  <button type="button" data-gd="choose-clip" data-value="${esc(clip.token)}" aria-pressed="${selected}" aria-label="${label} aus ${esc(clip.name)}">
   <span class="gd-clip-thumb"><canvas data-clip="${esc(clip.token)}" aria-hidden="true"></canvas></span>
   <strong>${label}</strong>
   <small>${esc(clip.name)} · S. ${clip.index + 1}</small>
  </button>
  ${small('remove-clip', 'x', labelText(clip), clip.token)}
 </article>`;
}
const labelText = clip => title(clip) + ' aus der Ablage entfernen';

export function clipboardDialog(ctx) {
  const {s, root, board, notify} = ctx;
  const dlg = popup(
    root,
    'Zwischenablage',
    `
 <div class="gd-pop-body"></div><footer class="gd-pop-foot"></footer>`,
    'gd-clipboard'
  );
  const thumbs = thumbnails(ctx.pictures);
  const body = dlg.querySelector('.gd-pop-body'),
    foot = dlg.querySelector('footer');
  let chosen = board.latest,
    place = 'origin';
  function previewOptions() {
    foot.hidden = !chosen;
    foot.innerHTML = chosen
      ? `
   <select aria-label="Einfügen" data-clip-mode>
   <option value="origin">Originalposition</option><option value="center">Zentriert</option>
   ${canReplace(s, chosen) ? `<option value="content">Nur ${s.item.type === 'text' ? 'Text' : 'Foto'} ersetzen</option>` : ''}
   </select>
   ${btn('insert-clip', place === 'content' ? 'check' : 'plus', place === 'content' ? 'Ersetzen' : 'Einfügen', 'gd-primary')}`
      : '';
    if (chosen) foot.querySelector('select').value = place;
  }
  function draw() {
    thumbs.clear();
    body.innerHTML = chosen
      ? `<div class="gd-clip-list">${board.entries.map(clip => card(clip, clip === chosen)).join('')}</div>
    <div class="gd-clip-hint"><small>Bis zum Schließen des Designers</small>${btn('clear-clip', 'trash', 'Leeren', 'gd-plain')}</div>`
      : `<div class="gd-empty">${icon('clipboard')}<b>Noch nichts kopiert</b>Wähle Ebenen aus und kopiere sie mit ${/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Strg'} + C oder über das Menü „…“.</div>`;
    addPreviews(ctx, body, thumbs);
    previewOptions();
  }
  function choose(clip) {
    chosen = clip;
    for (const button of body.querySelectorAll('[data-gd="choose-clip"]'))
      button.setAttribute('aria-pressed', String(button.dataset.value === clip.token));
    if (place === 'content' && !canReplace(s, chosen)) place = 'origin';
    previewOptions();
  }
  function insert() {
    if (!chosen) return;
    try {
      if (place === 'content' && canReplace(s, chosen)) {
        const from = chosen.items[0],
          item = s.item;
        s.change((doc, page) => {
          if (item.type === 'text') setPageText(page, item.id, from.text);
          else replaceSource(item, from.source);
        });
      } else pasteClip(ctx, chosen, place);
      dlg.close();
      if (ctx.narrow()) ctx.selectPanel('');
      ctx.stage.focus();
    } catch (err) {
      notify(err.message, true);
    }
  }
  dlg.addEventListener('change', e => {
    if (!e.target.matches('[data-clip-mode]')) return;
    place = e.target.value;
    const action = foot.querySelector('[data-gd="insert-clip"]');
    action.innerHTML =
      icon(place === 'content' ? 'check' : 'plus') +
      '<span>' +
      (place === 'content' ? 'Ersetzen' : 'Einfügen') +
      '</span>';
  });
  dlg.addEventListener('click', async e => {
    const button = e.target.closest('button[data-gd]');
    if (!button || button.closest('dialog') !== dlg) return;
    const {gd, value} = button.dataset;
    if (gd === 'insert-clip') return insert();
    if (gd === 'choose-clip') return choose(board.get(value));
    if (gd === 'remove-clip') {
      board.remove(value);
      if (!board.get(chosen.token)) {
        chosen = board.latest;
        place = 'origin';
      }
      draw();
      (body.querySelector('[aria-pressed="true"]') || dlg.querySelector('[data-gd="dismiss"]')).focus({
        preventScroll: true
      });
    }
    if (
      gd === 'clear-clip' &&
      (await decide(
        dlg,
        'Zwischenablage leeren?',
        'Die kopierten Ebenen werden aus dieser Liste entfernt.',
        'Leeren',
        {danger: true}
      ))
    ) {
      board.clear();
      chosen = null;
      draw();
    }
  });
  dlg.addEventListener('dblclick', e => {
    if (e.target.closest('[data-gd="choose-clip"]')) insert();
  });
  dlg.addEventListener(
    'close',
    () => {
      thumbs.clear();
      if (['actions', 'shapes'].includes(ctx.panel)) ctx.update('select');
    },
    {once: true}
  );
  draw();
  if (chosen) body.querySelector('[aria-pressed="true"]').focus({preventScroll: true});
}
