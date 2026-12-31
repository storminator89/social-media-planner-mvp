import {btn, esc, icon, popup, small, decide} from './ui.js';
import {brandSession, withoutBrand} from './brand-design.js';
import {editBrand} from './brand-edit.js';
import {localLogos} from './brand-logos.js';
import {identify, renderBoard, copyColor} from './brand-board.js';
import {attachBrandPreview, kitPreviewBody} from './brand-preview.js';

function hub(hasPage) {
  return `<div class="gd-kit-grid">
 <div class="gd-kit-menu">
  <div class="gd-kit-choice"></div>
  <div class="gd-kit-actions">
   ${btn('kit-add', 'plus', 'Neue Marke', 'gd-soft', '', 'aria-label="Neue Marke" title="Neue Marke"')}
   ${small('kit-duplicate', 'duplicate', 'Marke duplizieren')}
   ${small('kit-delete', 'trash', 'Marke löschen')}
  </div>
  <div class="gd-kit-options"></div>
 </div>
 <div class="gd-kit-study">
  <div class="gd-kit-heading">
    <div><h3></h3><span></span></div>
    ${btn('kit-edit', 'edit', 'Bearbeiten', 'gd-outline', '', 'aria-label="Marke bearbeiten" title="Marke bearbeiten"')}
  </div>
  <div class="gd-kit-board"></div>
  ${hasPage ? kitPreviewBody() : ''}
 </div>
 </div>
 <footer class="gd-pop-foot">
  <small role="status"></small>
  ${btn('kit-default', 'check', 'Als Standard', 'gd-plain')}
  ${hasPage ? btn('kit-apply', 'check', 'Übernehmen', 'gd-primary') : btn('dismiss', 'check', 'Fertig', 'gd-primary')}
 </footer>`;
}
export async function brandHub(ctx) {
  const {root, library, s} = ctx;
  const previous = library.index.market.version;
  let state = library.index.market,
    id = state.active || state.kits?.[0]?.id;
  if (!id) {
    id = await editBrand(ctx, root);
    if (!id || !root.open) return false;
    state = library.index.market;
  }
  const source = s && brandSession(s);
  const dlg = popup(root, 'Marken', hub(!!s), 'gd-kit-hub');
  const q = sel => dlg.querySelector(sel);
  const action = name => q('[data-gd="kit-' + name + '"]');
  const logos = localLogos(ctx);
  const heading = q('.gd-kit-heading');
  const list = q('.gd-kit-choice');
  const alert = q('footer small');
  const options = q('.gd-kit-options');
  const report = text => {
    alert.textContent = text;
    alert.hidden = !text;
  };
  const result = new Promise(resolve =>
    dlg.addEventListener(
      'close',
      () => {
        preview?.close();
        resolve(previous !== library.index.market.version);
      },
      {once: true}
    )
  );
  let current,
    preview,
    busy = false;
  const kits = () => state.kits || [];
  function render() {
    state = library.index.market;
    current = kits().find(k => k.id === id) || kits()[0];
    if (!current) {
      dlg.close();
      return;
    }
    id = current.id;
    preview?.close();
    report('');
    const active = state.active === id;
    const def = action('default');
    def.querySelector('span').textContent = active ? 'Standard entfernen' : 'Als Standard';
    def.setAttribute('aria-pressed', String(active));
    def.title = active ? 'Für neue Angebotsvorlagen entfernen' : 'Für neue Angebotsvorlagen verwenden';
    for (const key of ['add', 'duplicate']) action(key).disabled = kits().length >= 20;
    list.innerHTML = `<select aria-label="Marke auswählen">${kits()
      .map(
        k =>
          `<option value="${esc(k.id)}" ${k.id === id ? 'selected' : ''}>${esc(k.brand)}${k.address ? ' · ' + esc(k.address) : ''}${k.id === state.active ? ' · Standard' : ''}</option>`
      )
      .join('')}</select>
     <div class="gd-kit-list">${kits()
       .map(
         k => `<button type="button" class="gd-kit-item" data-gd="kit-select" data-value="${esc(k.id)}" aria-pressed="${k.id === id}">
       <i aria-hidden="true"></i><span><b>${esc(k.brand)}</b>${k.address ? `<small>${esc(k.address)}</small>` : ''}</span>
       ${k.id === state.active ? `<em title="Standard für neue Angebote">${icon('check')}<span>Standard</span></em>` : ''}
     </button>`
       )
       .join('')}</div>`;
    list.querySelectorAll('i').forEach((el, i) => identify(el, kits()[i], logos));
    const selected = list.querySelector('[aria-pressed=true]');
    if (selected?.offsetHeight) selected.scrollIntoView({block: 'nearest'});
    heading.querySelector('h3').textContent = current.brand;
    heading.querySelector('span').textContent = current.address;
    heading.querySelector('span').hidden = !current.address;
    q('.gd-kit-board').hidden = !!s;
    options.hidden = !s;
    if (s) {
      q('.gd-kit-preview').hidden = false;
      preview = attachBrandPreview(ctx, dlg, current, source, logos, report);
    } else renderBoard(q('.gd-kit-board'), current, logos);
  }
  async function waitFor(work) {
    if (busy || !dlg.open) return;
    busy = true;
    dlg.inert = true;
    dlg.setAttribute('aria-busy', 'true');
    try {
      await work();
    } catch (e) {
      report(e.message || 'Die Marke ist gerade nicht verfügbar.');
    } finally {
      busy = false;
      dlg.inert = false;
      dlg.removeAttribute('aria-busy');
    }
  }
  async function save(next) {
    await waitFor(async () => {
      await library.saveBrands(next);
      if (dlg.open) render();
    });
  }
  dlg.addEventListener('cancel', e => {
    if (busy) e.preventDefault();
  });
  dlg.oninput = e => {
    if (busy) return;
    if (e.target.closest('.gd-kit-choice')) {
      id = e.target.value;
      render();
      list.querySelector('select').focus();
      return;
    }
    preview?.input(e.target);
  };
  dlg.addEventListener('click', async e => {
    const button = e.target.closest('button');
    if (!button || button.disabled || busy || !dlg.open) return;
    const {gd, value} = button.dataset;
    if (gd === 'kit-select') {
      if (id === value) return;
      id = value;
      render();
      list.querySelector('[aria-pressed=true]').focus({preventScroll: true});
      return;
    }
    if (gd === 'kit-hex') return copyColor(ctx, value);
    if (gd === 'kit-edit' || gd === 'kit-add' || gd === 'kit-duplicate') {
      const changed = await editBrand(ctx, dlg, gd === 'kit-add' ? null : current, gd === 'kit-duplicate');
      if (dlg.open && changed) {
        id = changed;
        render();
      }
      return;
    }
    if (gd === 'kit-default') {
      await save({kits: kits(), active: state.active === id ? null : id});
      return;
    }
    if (gd === 'kit-delete') {
      if (
        await decide(
          dlg,
          'Marke löschen?',
          '„' + current.brand + '“ wird aus deinen Marken entfernt. Designs und Bilder bleiben erhalten.',
          'Löschen',
          {danger: true, icon: 'trash'}
        )
      ) {
        await save(withoutBrand(state, id));
      }
      return;
    }
    if (gd === 'kit-apply') {
      await waitFor(async () => {
        if (await preview.apply()) {
          dlg.close();
          if (ctx.narrow()) ctx.selectPanel('');
        }
      });
      return;
    }
    preview?.click(gd, value);
  });
  render();
  return result;
}
