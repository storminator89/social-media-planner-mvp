import {btn, esc, icon, popup} from './ui.js';
import {thumbnails} from './thumbnails.js';
import {newDesign, updatePageNumbers} from './templates.js';
import {applyMarket} from './market.js';
import {designLimits} from '../workflows/design-model.mjs';

export function chooseSlides(ctx, item, size, available = designLimits.pages, source = null) {
  const doc = applyMarket(newDesign(item, size, source), ctx.library.index.market?.profile);
  return chooseDesignPages(ctx, doc, {heading: item.name, available, labels: item.slideLabels});
}

export function chooseDesignPages(
  ctx,
  doc,
  {heading, available = designLimits.pages, title = ctx.s ? 'Einfügen' : 'Design öffnen', labels = []}
) {
  const all = doc.pages;
  const dlg = popup(
    ctx.root,
    heading,
    `<div class="gd-pop-body gd-slides">
   ${all
     .map(
       (p, i) => `<button type="button" class="gd-slide" aria-pressed="${i < available}" data-slide="${i}">
      <span class="gd-sheet"><canvas aria-hidden="true"></canvas></span>
      <span><span>${esc(labels[i] || 'Seite ' + (i + 1))}</span> ${icon('check')}</span></button>`
     )
     .join('')}
   </div>
   <footer class="gd-pop-foot">
    <small role="status"></small>${btn('dismiss', '', 'Abbrechen')}
    ${btn('use-pages', 'layers', title, 'gd-primary')}</footer>`,
    'gd-series-modal'
  );
  const thumbs = thumbnails(ctx.pictures);
  const picks = [...dlg.querySelectorAll('[data-slide]')];
  const apply = dlg.querySelector('[data-gd="use-pages"]');
  const checked = b => b.getAttribute('aria-pressed') === 'true';
  const pages = () => all.filter((p, i) => checked(picks[i]));
  function refresh() {
    const n = pages().length;
    dlg.querySelector('small').textContent =
      n > available
        ? `Noch ${available} ${available === 1 ? 'Seite' : 'Seiten'} frei`
        : n + ' von ' + all.length + ' Seiten';
    apply.disabled = !n || n > available;
  }
  picks.forEach((b, i) => {
    thumbs.add(b.querySelector('canvas'), () => all[i], doc.size, 500);
    b.onclick = () => {
      b.setAttribute('aria-pressed', String(!checked(b)));
      refresh();
    };
  });
  apply.onclick = () => dlg.close('open');
  refresh();
  return new Promise(resolve => {
    dlg.onclose = () => {
      thumbs.clear();
      if (dlg.returnValue !== 'open') return resolve(null);
      doc.pages = pages();
      updatePageNumbers(doc.pages);
      resolve(doc);
    };
  });
}
export async function insertSeries(ctx, item) {
  const {s} = ctx,
    replace = !s.layers.length;
  const available = designLimits.pages - s.data.pages.length + Number(replace);
  if (!available) throw Error('Das Design hat bereits zehn Seiten.');
  const doc = await chooseSlides(ctx, item, s.size, available);
  if (!doc) return;
  const index = s.index + Number(!replace);
  s.change(data => data.pages.splice(index, Number(replace), ...doc.pages), {
    index,
    event: 'page',
    select: []
  });
  ctx.templatePrefs.use(item.id);
  if (ctx.narrow()) ctx.selectPanel('');
}
