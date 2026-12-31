import {btn, esc, icon, pixels, popup, small} from './ui.js';
import {newDesign} from './templates.js';
import {searchTemplates, searchTerms} from './template-search.js';
import {thumbnails} from './thumbnails.js';
import {preparedPages, pageTitle} from './page-set.js';

export function importPages(ctx, set, done) {
  const {root, pictures, library, s} = ctx;
  const dlg = popup(
    root,
    'Seiten übernehmen',
    `
   <div class="gd-sorter-pickbar" data-library>
    <div class="gd-choice">${btn('imports', 'folder', 'Designs', '', 'designs')}${btn('imports', 'design', 'Vorlagen', '', 'templates')}</div>
    <label>${icon('search')}<input type="search" placeholder="Suchen" aria-label="Eigene Designs und Vorlagen suchen" maxlength="90"></label>
   </div>
   <div class="gd-sorter-pickbar" data-source hidden>
     ${small('return-list', 'folder', 'Zur Auswahl')}<strong></strong><span></span>
   </div>
   <div class="gd-sorter-scroller"><div class="gd-sorter-grid"></div><p class="gd-sorter-empty" hidden></p></div>
   <p role="alert" hidden class="gd-sorter-error"></p>
   <footer class="gd-pop-foot" hidden>
      <label class="gd-sorter-all"><input type="checkbox" data-all aria-label="Alle Seiten auswählen"><span>Alle</span></label>
      <span role="status"></span>
      <select aria-label="Einfügen an Position">
       <option value="0">Am Anfang</option>
       ${Array.from({length: set.count}, (_, i) => `<option value="${i + 1}" ${i + 1 === set.after ? 'selected' : ''}>Nach Seite ${i + 1}</option>`).join('')}
      </select>
      ${btn('import-apply', 'plus', 'Einfügen', 'gd-primary')}
   </footer>`,
    'gd-sorter gd-page-import'
  );
  const q = k => dlg.querySelector(k);
  const grid = q('.gd-sorter-grid');
  const scroller = q('.gd-sorter-scroller');
  const thumbs = thumbnails(pictures, scroller);
  const libraryBar = q('[data-library]'),
    source = q('[data-source]'),
    search = q('input[type=search]'),
    empty = q('.gd-sorter-empty'),
    footer = q('footer');
  const error = q('[role=alert]'),
    insert = q('[data-gd=import-apply]'),
    toggle = q('[data-all]');
  const owned = k => library.index[k].filter(row => row.id !== s.entry.id);
  let which = owned('designs').length ? 'designs' : 'templates';
  let token = 0,
    cards = [],
    pages = null,
    picked = new Set(),
    offset = 0,
    from = null;
  const warn = message => {
    error.hidden = !message;
    error.textContent = message;
  };
  function clear() {
    thumbs.clear();
    grid.replaceChildren();
    scroller.scrollTop = 0;
    empty.hidden = true;
    warn('');
  }
  function display() {
    token++;
    clear();
    pages = null;
    from = null;
    libraryBar.hidden = false;
    source.hidden = footer.hidden = true;
    grid.classList.add('gd-sorter-sources');
    const term = search.value.toLocaleLowerCase('de-DE').trim();
    for (const button of libraryBar.querySelectorAll('button'))
      button.setAttribute('aria-pressed', String(button.dataset.value === which));
    const match = searchTerms(term);
    cards = owned(which).filter(r => match(r.name));
    if (which === 'templates') {
      const built = searchTemplates({size: s.size, query: term}, ctx.templatePrefs);
      built.sort(
        (a, b) => Number(ctx.templatePrefs.liked.has(b.id)) - Number(ctx.templatePrefs.liked.has(a.id))
      );
      for (const preset of built)
        cards.push({name: preset.name, size: s.size, count: 1 + (preset.slides?.length || 0), preset});
    }
    if (!cards.length) {
      empty.hidden = false;
      empty.textContent = term
        ? 'Keine Treffer.'
        : which === 'designs'
          ? 'Keine weiteren Designs gespeichert.'
          : 'Keine eigenen Vorlagen gespeichert.';
      return;
    }
    grid.innerHTML = cards
      .map(
        (entry, i) => `<button type="button" class="gd-sorter-card" data-owner="${i}">
     <span class="gd-sorter-art"><canvas aria-hidden="true"></canvas></span>
     <b>${esc(entry.name)}</b><small>${entry.count} ${entry.count === 1 ? 'Seite' : 'Seiten'} · ${entry.preset ? esc(entry.preset.category) : entry.kind ? 'Eigene Vorlage' : pixels(entry.size)}</small>
   </button>`
      )
      .join('');
    for (const [i, canvas] of Array.from(grid.querySelectorAll('canvas')).entries()) {
      const entry = cards[i];
      thumbs.add(
        canvas,
        async () =>
          entry.preset ? entry.preset.create(s.size) : (await library.get(entry.id)).data.pages[0],
        entry.size,
        380
      );
    }
  }
  function update() {
    for (const [i, card] of Array.from(grid.children).entries()) {
      card.setAttribute('aria-pressed', String(picked.has(i)));
      card.disabled = picked.size >= set.free && !picked.has(i);
    }
    toggle.checked = picked.size === pages.length;
    toggle.indeterminate = picked.size > 0 && !toggle.checked;
    toggle.closest('label').hidden = pages.length > set.free;
    q('[role=status]').textContent = picked.size + ' gewählt · ' + set.free + ' frei';
    insert.disabled = !picked.size;
  }
  async function view(entry) {
    const current = ++token;
    offset = scroller.scrollTop;
    from = entry;
    clear();
    source.hidden = false;
    libraryBar.hidden = true;
    source.querySelector('strong').textContent = entry.name;
    source.querySelector('span').textContent = 'Wird geladen …';
    q('[data-gd=return-list]').focus({preventScroll: true});
    const doc = entry.preset ? {data: newDesign(entry.preset, s.size)} : await library.get(entry.id);
    if (!dlg.open || token !== current) return;
    pages = preparedPages(doc.data, s.size);
    source.querySelector('strong').textContent = doc.data.name;
    const before = doc.data.size;
    source.querySelector('span').textContent =
      (before.width !== s.size.width || before.height !== s.size.height ? 'Angepasst auf ' : '') +
      pixels(s.size);
    grid.classList.remove('gd-sorter-sources');
    grid.innerHTML = pages
      .map(
        (
          p,
          i
        ) => `<button type="button" class="gd-sorter-card" data-incoming="${i}" aria-label="Seite ${i + 1} · ${esc(pageTitle(p))}">
    <span class="gd-sorter-art"><canvas aria-hidden="true"></canvas><span class="gd-sorter-check">${icon('check')}</span></span>
    <b>${i + 1} · ${esc(pageTitle(p))}</b></button>`
      )
      .join('');
    pages.forEach((p, i) => thumbs.add(grid.children[i].querySelector('canvas'), () => p, s.size, 430));
    picked = new Set(pages.length === 1 ? [0] : []);
    footer.hidden = false;
    update();
  }
  function back() {
    const index = cards.indexOf(from);
    display();
    scroller.scrollTop = offset;
    grid.children[index]?.focus({preventScroll: true});
  }
  async function apply() {
    if (!picked.size || insert.disabled) return;
    const chosen = pages.filter((_, i) => picked.has(i));
    const position = Number(q('select').value);
    const id = ++token;
    grid.inert = true;
    footer.inert = true;
    insert.disabled = true;
    q('[role=status]').textContent = 'Lädt …';
    try {
      await Promise.all(chosen.map(p => pictures.page(p)));
      if (!dlg.open || token !== id) return;
      set.insert(chosen, position);
      dlg.close();
      done();
    } finally {
      grid.inert = false;
      footer.inert = false;
      if (dlg.open && id === token) update();
    }
  }
  search.oninput = display;
  toggle.onchange = () => {
    picked = new Set(toggle.checked ? pages.keys() : []);
    update();
  };
  dlg.addEventListener('cancel', e => {
    if (from) {
      e.preventDefault();
      back();
    }
  });
  dlg.addEventListener(
    'close',
    () => {
      token++;
      thumbs.clear();
    },
    {once: true}
  );
  dlg.addEventListener('click', async e => {
    const button = e.target.closest('button');
    if (!button || !dlg.open) return;
    const {gd, value, owner, incoming} = button.dataset;
    warn('');
    try {
      if (gd === 'imports') {
        which = value;
        display();
      } else if (gd === 'return-list') back();
      else if (owner != null) await view(cards[Number(owner)]);
      else if (incoming != null) {
        const i = Number(incoming);
        if (picked.has(i)) picked.delete(i);
        else if (picked.size < set.free) picked.add(i);
        update();
      } else if (gd === 'import-apply') await apply();
    } catch (err) {
      if (dlg.open && ((owner == null && pages) || from === cards[Number(owner)])) {
        warn(err.message || 'Die Seiten konnten nicht übernommen werden.');
        if (!pages) source.querySelector('span').textContent = '';
      }
    }
  });
  display();
  if (which === 'designs' && cards.length === 1 && !owned('templates').length) grid.children[0].click();
}
