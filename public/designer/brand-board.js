import {contrastInk} from '../brand-style.js';
import {designFonts} from '../workflows/design-model.mjs';
import {paletteFrom, contrast} from './style-engine.js';
import {loadFont} from './render.js';
import {esc} from './ui.js';

export const fontRoles = {title: 'Überschrift', name: 'Text', price: 'Preis'};
export const fontDefaults = {title: 'fraunces', name: 'sans', price: 'black'};
export function previewLogo(canvas, logos, key) {
  if (!key) return;
  canvas.dataset.image = key;
  logos.load(key).then(
    image => {
      if (!image || canvas.dataset.image !== key || !canvas.isConnected) return;
      const scale = Math.min(480 / image.naturalWidth, 256 / image.naturalHeight);
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    },
    () => {
      if (canvas.dataset.image === key) canvas.setAttribute('aria-label', 'Logo nicht verfügbar');
    }
  );
}
export function identify(node, kit, logos) {
  const [paper, ink] = paletteFrom(kit.colors);
  node.style.backgroundColor = kit.matte === 'light' ? '#ffffff' : kit.matte === 'dark' ? '#211f36' : paper;
  node.style.color = ink;
  if (kit.logo) {
    const el = document.createElement('canvas');
    el.setAttribute('aria-hidden', 'true');
    node.replaceChildren(el);
    previewLogo(el, logos, kit.logo);
  } else node.textContent = (Array.from(kit.brand.trim())[0] || 'A').toUpperCase();
}
function font(node, id) {
  if (!designFonts[id]) return;
  node.style.fontFamily = '"' + designFonts[id] + '", sans-serif';
  void loadFont(id).catch(() => {});
}
export function renderBoard(box, profile, logos) {
  const {brand, address, logo, colors, fonts} = profile;
  const [bg, ink, primary, second] = paletteFrom(colors);
  const label = brand.trim() || 'Deine Marke';
  if (!box.querySelector('.gd-kit-card')) {
    box.innerHTML = `<div class="gd-kit-card">
     <div class="gd-kit-sign"></div>
     <b></b><small></small>
   </div>
   <div class="gd-kit-board-colors"></div>
   <div class="gd-kit-specimens"></div>`;
  }
  const q = sel => box.querySelector(sel);
  const card = q('.gd-kit-card'),
    name = q('b'),
    sign = q('.gd-kit-sign');
  card.style.backgroundColor = bg;
  card.dataset.long = label.length > 22 || address.trim().length > 30;
  card.style.color = contrast(ink, bg) >= 4.5 ? ink : contrastInk(bg);
  card.style.setProperty('--swatch', primary);
  card.style.setProperty('--ink', second);
  if (logo && sign.dataset.source !== logo) identify(sign, profile, logos);
  sign.hidden = !logo;
  sign.dataset.source = logo;
  sign.style.backgroundColor =
    profile.matte === 'dark' ? '#211f36' : profile.matte === 'light' ? '#fff' : 'transparent';
  name.textContent = label;
  name.title = label;
  name.style.fontSize =
    label.length > 36
      ? 'clamp(17px,5.4cqi,26px)'
      : label.length > 19
        ? 'clamp(23px,6.6cqi,34px)'
        : 'clamp(26px,8cqi,46px)';
  font(name, fonts?.title || 'sans');
  q('small').textContent = address.trim();
  q('small').title = address.trim();
  q('small').hidden = !address.trim();
  font(q('small'), fonts?.name || 'sans');
  const palette = q('.gd-kit-board-colors');
  palette.hidden = !colors.length;
  palette.replaceChildren(
    ...colors.map(hex => {
      const col = document.createElement('button');
      col.type = 'button';
      col.textContent = hex.toUpperCase();
      col.setAttribute('aria-label', hex + ' kopieren');
      col.title = hex.toUpperCase() + ' kopieren';
      col.dataset.gd = 'kit-hex';
      col.dataset.value = hex;
      col.style.backgroundColor = hex;
      col.style.color = contrastInk(hex);
      return col;
    })
  );
  const specimens = q('.gd-kit-specimens');
  specimens.hidden = !fonts;
  if (fonts) {
    specimens.innerHTML = Object.entries(fontRoles)
      .map(([role, label]) => {
        const id = fonts[role];
        return `<div><small>${esc(label)}</small><b data-kit-spec="${esc(id)}">${role === 'price' ? '2,99 €' : 'Aa'}</b><span>${esc(designFonts[id])}</span></div>`;
      })
      .join('');
    for (const sample of specimens.querySelectorAll('b')) font(sample, sample.dataset.kitSpec);
  }
}
export async function copyColor(ctx, hex) {
  try {
    await navigator.clipboard.writeText(hex);
    ctx.notify(hex.toUpperCase() + ' kopiert.');
  } catch {
    ctx.notify(hex.toUpperCase() + ' · Kopieren ist im Browser gesperrt.', true);
  }
}
