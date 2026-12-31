import {weeklyPage} from './market.js';
import {brandOptions} from './brand-design.js';
import {btn, esc, small} from './ui.js';
import {textSizing} from './text.js';
import {paint} from './render.js';
import {previewLogo} from './brand-board.js';

const anchors = [
  'Oben links',
  'Oben mittig',
  'Oben rechts',
  'Mitte links',
  'Mitte',
  'Mitte rechts',
  'Unten links',
  'Unten mittig',
  'Unten rechts'
];
const print = (key, label, on) =>
  `<label class="gd-check"><input type="checkbox" data-kit-use="${key}" ${on ? 'checked' : ''}> ${esc(label)}</label>`;
export function kitPreviewBody() {
  return `<div class="gd-kit-preview" hidden>
   <div class="gd-kit-art">
    <canvas aria-label="Markenvorschau"></canvas>
   </div>
   <div class="gd-kit-page-row">
      <div class="gd-kit-nav">
        ${small('kit-prev', 'chevron-left', 'Vorherige Seite')}<span></span>${small('kit-next', 'chevron-right', 'Nächste Seite')}
      </div>
      ${btn('kit-before', 'eye', 'Vorher', 'gd-soft', '', 'aria-pressed="false"')}
   </div>
 </div>`;
}
export function attachBrandPreview(ctx, dlg, kit, session, logos, report) {
  const {doc, index} = session,
    settings = brandOptions(doc, kit);
  const q = sel => dlg.querySelector(sel);
  const action = name => q('[data-gd="kit-' + name + '"]');
  const options = q('.gd-kit-options'),
    art = q('.gd-kit-art'),
    canvas = q('.gd-kit-art canvas');
  const typeset = textSizing(document.createElement('canvas').getContext('2d'));
  const sources = [kit.logo, ...kit.variants].filter(Boolean);
  if (!settings.picture && sources.length) settings.picture = sources[0];
  const free = doc.pages.some(p => !weeklyPage(p));
  const main = doc.pages[index].layers.find(l => l.id === 'brand-logo');
  if (main)
    settings.scale = Math.max(
      7,
      Math.min(40, Math.round((100 * main.w) / Math.min(doc.size.width, doc.size.height)))
    );
  let at = index,
    before = false,
    revision = 0,
    stopped = false,
    plan = null;
  options.innerHTML = `<div class="gd-kit-scope">
    ${settings.details ? print('details', 'Name & Adresse', true) : ''}
    ${settings.colors ? print('colors', 'Farben', true) : ''}
    ${settings.fonts ? print('fonts', 'Schriften', true) : ''}
    ${sources.length ? print('logo', 'Logo', settings.logo) : ''}
 </div>
 <div class="gd-kit-placement" hidden>
   <div class="gd-kit-pick-logo">
   ${sources.map((key, i) => `<button type="button" data-gd="kit-variant" data-value="${esc(key)}" aria-label="Logo ${i + 1}"><canvas aria-hidden="true"></canvas></button>`).join('')}
   <select data-variant-matte aria-label="Logo-Hintergrund">
    <option value="">Ohne Hintergrund</option><option value="light">Hell</option><option value="dark">Dunkel</option>
   </select>
   </div>
   ${
     free
       ? `<div class="gd-kit-position">
     <div class="gd-kit-anchors" role="group" aria-label="Position">
      ${anchors.map((name, i) => `<button type="button" data-gd="kit-anchor" data-value="${i}" aria-label="${name}" title="${name}"></button>`).join('')}
     </div>
     <div class="gd-kit-size">
      ${btn('kit-anchor', '', 'Automatisch', 'gd-soft', 'auto')}
      <label><b>Größe</b><output></output>
       <input aria-label="Logogröße" type="range" min="7" max="40" step="1" value="${settings.scale}" data-kit-scale>
      </label>
     </div>
    </div>`
       : ''
   }
 </div>
 ${doc.pages.length > 1 ? print('all', 'Alle ' + doc.pages.length + ' Seiten', true) : ''}`;
  options.querySelectorAll('canvas').forEach((el, i) => previewLogo(el, logos, sources[i]));
  q('[data-variant-matte]').value = settings.matte;
  function preview() {
    if (stopped) return;
    const token = ++revision;
    if (!settings.all) at = index;
    plan = null;
    report('');
    action('apply').disabled = true;
    const nav = q('.gd-kit-nav');
    nav.hidden = doc.pages.length < 2;
    nav.querySelector('span').textContent = at + 1 + ' / ' + doc.pages.length;
    action('prev').disabled = !settings.all || !at;
    action('next').disabled = !settings.all || at === doc.pages.length - 1;
    action('before').setAttribute('aria-pressed', String(before));
    q('.gd-kit-placement').hidden = !settings.logo;
    const coords = q('.gd-kit-position');
    if (coords) {
      coords.hidden = weeklyPage(doc.pages[at]);
      coords.querySelector('output').textContent = settings.scale + ' %';
      coords.querySelector('label').hidden = settings.anchor === 'auto';
      coords
        .querySelectorAll('button')
        .forEach(el => el.setAttribute('aria-pressed', String(el.dataset.value === String(settings.anchor))));
    }
    for (const el of options.querySelectorAll('[data-gd=kit-variant]'))
      el.setAttribute('aria-pressed', String(settings.picture === el.dataset.value));
    let next = doc;
    let invalid = '';
    try {
      next = session.preview(kit, settings);
    } catch {
      invalid = 'Kein Platz für die Marke. Bitte weniger Seiten oder Ebenen wählen.';
    }
    const shown = before ? doc : next;
    const alive = () => token === revision && !stopped && dlg.open;
    art.setAttribute('aria-busy', 'true');
    // The input document never changes while previewing. Load the logo
    // and type before measuring so the crop matches final rendering.
    Promise.all([ctx.pictures.page(shown.pages[at]), ctx.pictures.page(next.pages[at])])
      .then(() => {
        if (!alive()) return;
        if (next !== doc) typeset(next, at);
        paint(canvas, shown.pages[at], shown.size, ctx.pictures, {maxSide: 1400});
        art.removeAttribute('aria-busy');
        if (invalid) {
          report(invalid);
          return;
        }
        const changed = JSON.stringify(next) !== JSON.stringify(doc);
        if (!changed) {
          report(
            options.querySelector('input:not([data-kit-use=all])')
              ? 'Keine Änderung auf der Auswahl.'
              : 'Hinterlege Farben, Schriften oder ein Logo.'
          );
          return;
        }
        plan = next;
        action('apply').disabled = false;
      })
      .catch(() => {
        if (!alive()) return;
        art.removeAttribute('aria-busy');
        report('Bild oder Schrift konnte nicht geladen werden.');
      });
  }
  function input(field) {
    if (field.dataset.kitUse) settings[field.dataset.kitUse] = field.checked;
    else if (field.matches('[data-kit-scale]')) {
      settings.scale = Number(field.value);
      settings.move = true;
    } else if (field.matches('[data-variant-matte]')) settings.matte = field.value;
    else return;
    before = false;
    preview();
  }
  function click(key, value) {
    if (key === 'kit-before') before = !before;
    else if (key === 'kit-next') at = Math.min(doc.pages.length - 1, at + 1);
    else if (key === 'kit-prev') at = Math.max(0, at - 1);
    else if (key === 'kit-anchor') {
      settings.move = value !== 'auto';
      settings.anchor = settings.move ? Number(value) : 'auto';
      before = false;
    } else if (key === 'kit-variant') {
      settings.picture = value;
      before = false;
    } else return;
    preview();
  }
  async function apply() {
    if (!plan) return false;
    const candidate = plan;
    const targets = settings.all ? candidate.pages : [candidate.pages[index]];
    for (const page of targets) await ctx.pictures.page(page);
    if (plan !== candidate || !dlg.open || stopped) return false;
    return session.apply(candidate);
  }
  preview();
  return {
    click,
    input,
    apply,
    close() {
      stopped = true;
    }
  };
}
