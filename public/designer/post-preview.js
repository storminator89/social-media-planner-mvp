import {postLayout, previewEdges, keepPlacement} from './post-layout.js';
import {fitFrame, postFrame, swipeFrame, previewCaption} from './post-frame.js';
import {thumbnails} from './thumbnails.js';
import {paint} from './render.js';
import {textSizing} from './text.js';
import {layerTitle} from './layer-panel.js';
import {btn, channelName, icon, esc, network, pixels, popup, small} from './ui.js';

const channel = id => channelName(id) || 'Eigene Größe';
function controls(formats, pages) {
  const platforms = [...new Set(formats.map(f => f.platform))];
  const dots = pages
    .map(
      (_, i) =>
        `<button type="button" data-gd="see-page" data-value="${i}" aria-label="Seite ${i + 1}"></button>`
    )
    .join('');
  return `<div class="gd-post-body">
 <div class="gd-post-stage">
 <div class="gd-post-stagebox"></div>
 ${pages.length > 1 ? `<div class="gd-post-nav">${small('prev-post', 'chevron-left', 'Vorherige Seite')}<div>${dots}</div><span aria-live="polite"></span>${small('next-post', 'chevron-right', 'Nächste Seite')}</div>` : ''}
 </div>
 <div class="gd-post-choices">
 <section>
 <div class="gd-post-platforms">${platforms.map(id => `<button type="button" class="gd-btn" data-gd="see-channel" data-value="${esc(id)}" aria-label="${esc(channel(id))}" title="${esc(channel(id))}">${network(id)}</button>`).join('')}</div>
 <div class="gd-post-select">
 <select aria-label="Kanal" data-preview-platform>${platforms.map(id => `<option value="${esc(id)}">${esc(channel(id))}</option>`).join('')}</select>
 <strong data-post-title></strong>
 <select aria-label="Format" data-preview-format></select>
 </div>
 <div class="gd-post-dimensions"><span></span>${btn('original-post', 'restart', 'Original')}</div>
 </section>
 ${pages.length > 1 ? `<div class="gd-post-strip" role="group" aria-label="Alle Seiten">${pages.map((_, i) => `<button type="button" data-gd="see-page" data-value="${i}" aria-label="Seite ${i + 1} anzeigen"><canvas aria-hidden="true"></canvas><span>${i + 1}</span></button>`).join('')}</div>` : ''}
 <div class="gd-post-assist">
 ${btn('post-text', 'text', 'Beitragstext', '', '', 'hidden')}
 <button type="button" class="gd-btn" data-gd="edge-post" hidden></button>
 </div>
 <p data-preview-error role="alert" hidden></p>
 <div class="gd-post-actions">
 ${btn('copy-post', 'duplicate', 'Als Kopie', 'gd-outline')}
 ${btn('apply-post', 'check', 'Übernehmen', 'gd-primary')}
 ${btn('edit-post', 'edit', 'Seite bearbeiten', 'gd-primary')}
 </div>
 </div>
 </div>`;
}
function issuesPopup(dlg, items, action) {
  const html = items
    .map(({layer, clipped}, i) => {
      const body = `<span>${esc(layerTitle(layer))}<small>${clipped ? 'Über den Bildrand' : 'Nahe am Rand'}</small></span>`;
      return action
        ? `<button type="button" class="gd-btn" data-edge="${i}">${body}${icon('edit')}</button>`
        : `<div>${body}</div>`;
    })
    .join('');
  const modal = popup(dlg, 'Rand prüfen', `<div class="gd-pop-body gd-post-edges">${html}</div>`);
  modal.onclick = e => {
    const button = e.target.closest('[data-edge]');
    if (button) {
      modal.close();
      action(items[Number(button.dataset.edge)].layer);
    }
  };
}

export function postPreview(ctx) {
  const {s, pictures, root} = ctx,
    plan = postLayout(s),
    {formats, original} = plan;
  const dlg = popup(root, 'Beitragsvorschau', controls(formats, s.data.pages), 'gd-post-preview');
  const q = sel => dlg.querySelector(sel),
    all = sel => dlg.querySelectorAll(sel),
    button = id => q('[data-gd="' + id + '"]');
  const area = q('.gd-post-stagebox'),
    sizeField = q('[data-preview-format]'),
    channelField = q('[data-preview-platform]');
  button('dismiss').insertAdjacentHTML(
    'beforebegin',
    btn(
      'bare-post',
      'image',
      'Nur Motiv',
      '',
      '',
      'title="Nur Motiv" aria-label="Nur Motiv" aria-pressed="false"'
    ) +
      btn(
        'margin-post',
        'shield',
        'Schutzrand',
        '',
        '',
        'title="Schutzrand" aria-label="Schutzrand" aria-pressed="false"'
      )
  );
  let size = original,
    index = s.index,
    doc,
    place,
    bare = false,
    showMargin = false;
  let edges = [],
    failed = new Set(),
    jobs = new Set();
  const thumbs = thumbnails(pictures, q('.gd-post-choices'), 2);
  const typeset = textSizing(document.createElement('canvas').getContext('2d'));
  function report(msg = '') {
    const label = q('[data-preview-error]');
    label.textContent = msg;
    label.hidden = !msg;
  }
  function mark() {
    button('margin-post').setAttribute('aria-pressed', String(showMargin));
    dlg.classList.toggle('gd-has-margin', showMargin);
  }
  function checkEdges() {
    const page = doc.pages[index];
    edges = previewEdges(page, size);
    button('edge-post').hidden = !edges.length;
    button('edge-post').innerHTML = icon('alert') + '<span>Rand prüfen · ' + edges.length + '</span>';
  }
  async function view(i) {
    if (!doc.pages[i] || jobs.has(i)) return;
    const target = doc,
      canvas = area.querySelectorAll('canvas')[i],
      page = doc.pages[i];
    jobs.add(i);
    try {
      await pictures.page(page);
      if (doc !== target || !canvas.isConnected || !dlg.open) return;
      typeset(doc, i);
      if (paint(canvas, page, size, pictures, {maxSide: 1400}).size) throw Error();
      canvas.dataset.ready = 'true';
      if (i === index) checkEdges();
    } catch {
      if (doc !== target || !canvas.isConnected || !dlg.open) return;
      failed.add(i);
      if (i === index) report('Die Vorschau konnte nicht vollständig geladen werden.');
    }
  }
  function update(i) {
    if (i < 0 || i >= doc.pages.length) return;
    index = i;
    if (doc.pages.length > 1) {
      q('.gd-post-nav span').textContent = i + 1 + ' / ' + doc.pages.length;
      button('prev-post').disabled = i === 0;
      button('next-post').disabled = i === doc.pages.length - 1;
      all('[data-gd="see-page"]').forEach(el =>
        el.setAttribute('aria-pressed', String(i === Number(el.dataset.value)))
      );
    }
    all('[data-progress]').forEach((el, k) => el.classList.toggle('gd-shown', k <= i));
    report(failed.has(i) ? 'Die Vorschau konnte nicht vollständig geladen werden.' : '');
    checkEdges();
    // Only prepare the visible slide and its immediate neighbours.
    for (const at of [i, i + 1, i - 1]) void view(at);
  }
  function move(i) {
    if (!doc.pages[i]) return;
    update(i);
    place(i);
  }
  function fit() {
    if (!dlg.open) return;
    fitFrame(area, size);
    place(index);
  }
  function render(target) {
    let match;
    try {
      match = plan.render(target.id);
    } catch (error) {
      report(error.message);
      channelField.value = size.platform;
      sizeField.value = size.id;
      return;
    }
    size = target;
    doc = match;
    failed = new Set();
    jobs = new Set();
    sizeField.innerHTML = formats
      .filter(f => f.platform === size.platform)
      .map(f => `<option value="${esc(f.id)}">${esc(f.name)}</option>`)
      .join('');
    channelField.value = size.platform;
    sizeField.value = size.id;
    q('[data-post-title]').innerHTML = network(size.platform) + esc(channel(size.platform));
    for (const el of all('[data-gd="see-channel"]'))
      el.setAttribute('aria-pressed', String(el.dataset.value === size.platform));
    const initial = size.id === original.id;
    button('original-post').hidden = initial;
    q('.gd-post-dimensions span').textContent = pixels(size);
    button('post-text').hidden = !previewCaption(ctx, doc, size);
    button('edit-post').hidden = !initial;
    button('copy-post').hidden = button('apply-post').hidden = initial;
    button('bare-post').setAttribute('aria-pressed', String(bare));
    button('bare-post').disabled = !size.platform;
    area.innerHTML = postFrame(ctx, doc, size, bare);
    thumbs.clear();
    const data = doc;
    all('.gd-post-strip canvas').forEach((el, n) => thumbs.add(el, () => data.pages[n], size, 162));
    const from = doc;
    place = swipeFrame(q('.gd-post-track'), doc.pages.length, i => {
      if (doc === from) update(i);
    });
    fit();
    update(index);
  }
  function choose(id) {
    const f = keepPlacement(size, id, formats);
    if (f) render(f);
  }
  function commit(layer) {
    try {
      plan.apply(size.id, index);
      if (layer) s.select([layer.id]);
      dlg.close();
    } catch (error) {
      report(error.message);
    }
  }
  dlg.onchange = e => {
    if (e.target === channelField) choose(e.target.value);
    else if (e.target === sizeField) render(formats.find(f => f.id === e.target.value));
  };
  dlg.onkeydown = e => {
    if (e.target.closest('select,dialog') !== dlg || e.altKey || e.ctrlKey || e.metaKey) return;
    const where = {ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: doc.pages.length - 1};
    if (Object.hasOwn(where, e.key)) {
      e.preventDefault();
      move(where[e.key]);
    }
  };
  dlg.addEventListener('click', e => {
    const el = e.target.closest('[data-gd]');
    if (!el || el.closest('dialog') !== dlg) return;
    const {gd, value} = el.dataset;
    if (gd === 'prev-post') move(index - 1);
    if (gd === 'next-post') move(index + 1);
    if (gd === 'see-page') move(Number(value));
    if (gd === 'see-channel') choose(value);
    if (gd === 'bare-post') {
      bare = !bare;
      render(size);
    }
    if (gd === 'original-post') render(original);
    if (gd === 'margin-post') {
      showMargin = !showMargin;
      mark();
    }
    if (gd === 'edge-post') {
      showMargin = true;
      mark();
      issuesPopup(dlg, edges, size.id === original.id ? commit : null);
    }
    if (gd === 'post-text')
      popup(
        dlg,
        'Beitragstext',
        `<div class="gd-pop-body gd-post-long" dir="auto">${esc(previewCaption(ctx, doc, size))}</div>`
      );
    if (gd === 'copy-post') {
      try {
        const copy = plan.copy(size.id);
        dlg.close();
        void ctx.copy(copy, index);
      } catch (error) {
        report(error.message);
      }
    }
    if (gd === 'apply-post' || gd === 'edit-post') commit();
  });
  render(original);
  const resize = new ResizeObserver(fit);
  resize.observe(area);
  dlg.addEventListener(
    'close',
    () => {
      resize.disconnect();
      thumbs.clear();
    },
    {once: true}
  );
}
