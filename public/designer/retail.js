import {printParts} from './vector-palette.js';
import {printVariant} from './illustration-templates.js';
import {switchEntry} from './switch-view.js';
import {
  adjustProduct,
  displayPrice,
  productLabels,
  productSlots,
  readProduct,
  saleInfo,
  updateField
} from './offers.js';
import {
  setShopLogo,
  shopInfo,
  storeColors,
  weeklyPage,
  marketType,
  marketFonts,
  setMarketFonts,
  logoMatte,
  setLogoMatte
} from './market.js';
import {contrastInk} from '../brand-style.js';
import {designFonts} from '../workflows/design-model.mjs';
import {imagePalette, logoColors} from './palette.js';
import {offerTable} from './catalog.js';
import {seasonOfFlyer, choosePromotions} from './season-campaign.js';
import {btn, esc, icon, small, decide} from './ui.js';

export function offerInputs(p) {
  const {base, saving} = saleInfo(p);
  return {
    base: base && base !== p.base ? base : '',
    badge: saving > 0 ? '−' + saving + ' %' : '',
    source: p.reference ? 'zum Tiefstpreis' : 'zum alten Preis'
  };
}
function dealLine(p, price, base) {
  const calc = offerInputs(p);
  return `${price && calc.badge ? `<span class="gd-deal">${calc.badge} ${calc.source}</span>` : ''}
    ${base && calc.base ? btn('calc-base', 'plus', calc.base, 'gd-calc', calc.base) : ''}`;
}
function itemFields(page, key) {
  const product = readProduct(page, key);
  const sub =
    key === 'item0' &&
    printVariant(page.template)?.retail &&
    page.layers.find(l => l.id === 'sub' && l.type === 'text' && !l.hidden && !l.locked && l.opacity);
  const has = name => page.layers.some(l => l.id === key + '-' + name);
  const input = (name, size = 100) => {
    if (!has(name) && !(name === 'reference' && has('base'))) return '';
    const money = ['price', 'old', 'reference'].includes(name);
    return `<label class="gd-field-${name}">${productLabels[name]}
      <input type="text" data-offer="${name}" maxlength="${size}" value="${esc(product[name])}"
      ${money ? 'inputmode="decimal" placeholder="–"' : ''}></label>`;
  };
  return `<div class="gd-item-fields" data-slot="${esc(key)}">
    ${input('name')}
    ${sub ? `<label>Kurztext<input type="text" data-quick="sub" maxlength="400" value="${esc(sub.text)}"></label>` : ''}
    <div class="gd-two-fields">${input('old', 40)}${input('price', 40)}</div>
    <div class="gd-two-fields">${input('unit')}${input('base')}</div>
    <div class="gd-row gd-calculated">${dealLine(product, has('old'), has('base'))}</div>
    ${has('base') ? `<details class="gd-reference" ${product.reference ? 'open' : ''}><summary>30-Tage-Tiefstpreis</summary>${input('reference', 40)}</details>` : ''}
    ${page.layers.some(l => l.id === key + '-photo' && l.panorama && !l.hidden && !l.locked) ? btn('panorama', 'panorama', 'Panorama bearbeiten', 'gd-soft', key + '-photo') + btn('offer-image', 'image', 'Nur dieses Foto ersetzen', 'gd-outline', key) : has('photo') ? btn('offer-image', 'image', 'Produktfoto ändern', 'gd-outline', key) : key === 'item0' && printParts(page).length ? btn('print-picture', 'image-plus', 'Produktfoto einsetzen', 'gd-outline') : ''}</div>`;
}
function thumb(source, id = '') {
  return source
    ? `<canvas data-layer-preview="${esc(id)}" data-art="${esc(source)}" aria-hidden="true"></canvas>`
    : icon('image-plus');
}
function storeCard(page, library, retail) {
  const info = shopInfo(page);
  const field = (key, label, name = key) =>
    `<label>${label}<input type="text" data-store="${key}" value="${esc(info[name])}" maxlength="140"></label>`;
  const colors = ['Hintergrund', 'Preisschild']
    .map(
      (l, i) =>
        `<label>${l}<input type="color" data-store-color="${i}" value="${esc(info.colors[i])}"></label>`
    )
    .join('');
  const fonts = marketFonts(page);
  const families = Object.entries(designFonts).sort((a, b) => a[1].localeCompare(b[1]));
  const selectors = Object.entries(marketType)
    .map(
      ([role, label]) => `<label>${label}
    <select data-store-font="${role}">${families.map(([key, family]) => `<option value="${key}" ${fonts[role] === key ? 'selected' : ''}>${esc(family)}</option>`).join('')}</select>
    </label>`
    )
    .join('');
  return `<div class="gd-store-card">
    <button class="gd-logo-image" aria-label="Logo wählen" data-gd="offer-logo">${info.logo ? thumb(info.logo) : icon('shop')}</button>
    <button class="gd-store-info" data-gd="brand-card" aria-expanded="${retail.brand}">
      <span><b data-store-name>${esc(info.brand || 'Mein Markt')}</b>
      <small data-store-period>${esc(info.range || 'Zeitraum angeben')}</small></span>${icon(retail.brand ? 'chevron-up' : 'edit')}</button>
    ${
      retail.brand
        ? `<div class="gd-brand-fields">
      ${btn('brands', 'brand-kit', 'Marken', 'gd-soft gd-panel-brands')}
      <div class="gd-row">${btn('offer-logo', 'image-plus', info.logo ? 'Logo ändern' : 'Logo hochladen', 'gd-outline')}
        ${info.logo ? small('offer-no-logo', 'trash', 'Logo entfernen') : ''}</div>
      ${field('brand', 'Marktname')}${field('address', 'Adresse oder Hinweis')}
      ${field('title', 'Überschrift')}${field('week', 'Zeitraum', 'range')}
      <details class="gd-brand-look" ${retail.look ? 'open' : ''}>
        <summary>Farben &amp; Schriften</summary>
        <div class="gd-market-style">
          ${
            info.logo
              ? `${btn('logo-colors', 'palette', 'Farben aus Logo', 'gd-outline')}
            <label>Logo-Hintergrund<select data-logo-matte>
             ${[
               ['', 'Transparent'],
               ['light', 'Hell'],
               ['dark', 'Dunkel']
             ]
               .map(
                 ([value, label]) =>
                   `<option value="${value}" ${logoMatte(page) === value ? 'selected' : ''}>${label}</option>`
               )
               .join('')}
            </select></label>`
              : ''
          }
          <div class="gd-two-fields gd-brand-colors">${colors}</div>
          <label class="gd-check"><input type="checkbox" name="remember-colors" ${retail.colors ? 'checked' : ''}> Farben mitmerken</label>
          ${selectors}
          <label class="gd-check"><input type="checkbox" name="remember-fonts" ${retail.fonts ? 'checked' : ''}> Schriften mitmerken</label>
        </div>
      </details>
      ${btn('remember-market', 'save', 'Markt für neue Designs merken', 'gd-soft')}
      ${library.index.market?.profile ? btn('forget-market', '', 'Standard entfernen', 'gd-textual') : ''}
    </div>`
        : ''
    }
  </div>`;
}
export function offersPanel(s, library, retail) {
  const page = s.page,
    weekly = weeklyPage(page),
    slots = productSlots(page);
  if (retail.slot !== '' && !slots.includes(retail.slot)) retail.slot = slots[0];
  return `<div class="gd-retail">
    ${weekly ? storeCard(page, library, retail) : ''}
    ${weekly ? `<div class="gd-row gd-sheet-actions">${btn('offer-table', 'table', 'Tabelle', 'gd-outline')}${btn('offer-import', 'upload', 'Liste einfügen', 'gd-soft')}</div>` : ''}
    ${switchEntry(page)}
    <div class="gd-items">${slots
      .map(key => {
        const product = readProduct(page, key);
        const current = retail.slot === key;
        return `<div class="gd-product" data-product="${key}" data-open="${current}">
        <button type="button" class="gd-product-head" data-gd="offer" data-value="${key}" aria-expanded="${current}">
          <span class="gd-product-photo">${!product.source && key === 'item0' && printParts(page).length ? '<canvas data-product-art aria-hidden="true"></canvas>' : thumb(product.source, key + '-photo')}</span>
          <b>${esc(product.name || 'Artikel')}</b><em>${esc(product.price)}</em>
          ${icon(current ? 'chevron-up' : 'chevron-down')}</button>
        ${current ? itemFields(page, key) : ''}
      </div>`;
      })
      .join('')}</div>
    ${weekly && slots.length && seasonOfFlyer(page) ? btn('product-slides', 'layers', 'Einzelmotive erstellen', 'gd-soft') : ''}
    ${slots.length === 1 ? btn('series', 'table', 'Serie aus Tabelle', 'gd-soft') : ''}
    ${weekly ? btn('week-copy', 'copy', 'Nächste Woche kopieren', 'gd-outline') : ''}
  </div>`;
}

export function offerInput({s, root, retail, stage}, input, commit) {
  const field = input.dataset.offer;
  if (field) {
    const slot = input.closest('[data-slot]').dataset.slot;
    const value =
      commit && ['price', 'old', 'reference'].includes(field) ? displayPrice(input.value) : input.value;
    if (commit) input.value = value;
    s.change((doc, page) => adjustProduct(page, slot, field, value), {
      event: 'input',
      key: slot + '/' + field
    });
    const p = readProduct(s.page, slot);
    const card = root.querySelector('[data-product="' + slot + '"]');
    if (card) {
      card.querySelector('b').textContent = p.name || 'Artikel';
      card.querySelector('em').textContent = p.price;
      const base = card.querySelector('[data-offer="base"]');
      if (base && base !== input) base.value = p.base;
      card.querySelector('.gd-calculated').innerHTML = dealLine(
        p,
        !!card.querySelector('[data-offer="old"]'),
        !!base
      );
    }
    return true;
  }
  if (input.dataset.store) {
    const key = input.dataset.store;
    s.change(
      doc => {
        for (const page of doc.pages.filter(weeklyPage)) updateField(page, key, input.value);
      },
      {event: 'input', key: 'store/' + key}
    );
    const info = shopInfo(s.page);
    root.querySelector('[data-store-name]').textContent = info.brand || 'Mein Markt';
    root.querySelector('[data-store-period]').textContent = info.range;
    return true;
  }
  if (input.hasAttribute('data-logo-matte')) {
    s.change(
      doc => {
        for (const page of doc.pages.filter(weeklyPage)) setLogoMatte(page, input.value);
      },
      {event: 'input', key: 'store/matte'}
    );
    return true;
  }
  if (input.hasAttribute('data-store-font')) {
    const role = input.dataset.storeFont;
    if (!Object.hasOwn(marketType, role) || !Object.hasOwn(designFonts, input.value)) return false;
    if (
      s.change(
        doc => {
          for (const page of doc.pages.filter(weeklyPage)) setMarketFonts(page, {[role]: input.value});
        },
        {event: 'input', key: 'store/font/' + role}
      )
    )
      stage.load();
    retail.fonts = true;
    root.querySelector('[name="remember-fonts"]').checked = true;
    return true;
  }
  if (input.hasAttribute('data-store-color')) {
    const colors = Array.from(root.querySelectorAll('[data-store-color]'), el => el.value);
    s.change(
      doc => {
        for (const page of doc.pages.filter(weeklyPage)) storeColors(page, colors);
      },
      {event: 'input', key: 'store/colors'}
    );
    retail.colors = true;
    root.querySelector('[name="remember-colors"]').checked = true;
    return true;
  }
  if (input.name === 'remember-colors') {
    retail.colors = input.checked;
    return true;
  }
  if (input.name === 'remember-fonts') {
    retail.fonts = input.checked;
    return true;
  }
  return false;
}

export async function offerAction(ctx, key, value) {
  const {s, retail, selectPanel, root, library, task, notify, choosePhoto} = ctx;
  if (key === 'product-slides') return choosePromotions(ctx);
  if (key === 'offer' || key === 'brand-card') {
    if (key === 'brand-card') retail.brand = !retail.brand;
    else {
      retail.slot = retail.slot === value ? '' : value;
      retail.brand = false;
    }
    selectPanel('offers');
    if (key === 'offer')
      root.querySelector('[data-slot="' + value + '"]')?.scrollIntoView({block: 'nearest'});
  }
  if (key === 'offer-table' || key === 'offer-import') offerTable(ctx, key === 'offer-import');
  if (key === 'offer-logo') choosePhoto({logo: true});
  if (key === 'logo-colors') {
    const {logo, colors} = shopInfo(s.page);
    if (!logo) return;
    return task('Farben werden ermittelt', async () => {
      const palette = imagePalette(await ctx.pictures.load(logo), logo);
      const pair = logoColors(palette, colors);
      if (!pair.length) throw Error('Keine sichtbaren Logofarben gefunden.');
      retail.colors = true;
      s.change(doc => {
        for (const page of doc.pages.filter(weeklyPage)) {
          storeColors(page, pair);
          setLogoMatte(page, contrastInk(pair[0]) === '#ffffff' ? 'light' : 'dark');
        }
      });
      selectPanel('offers');
    });
  }
  if (key === 'offer-image') choosePhoto({slot: value});
  if (key === 'offer-no-logo')
    s.change(doc => {
      for (const page of doc.pages.filter(weeklyPage)) setShopLogo(page, doc.size, '');
    });
  if (key === 'calc-base') s.change((doc, page) => adjustProduct(page, retail.slot, 'base', value));
  if (key === 'remember-market' || key === 'forget-market') {
    let profile = null;
    if (key === 'remember-market') {
      const {brand, address, logo, colors} = shopInfo(s.page);
      if (!brand.trim()) throw Error('Bitte einen Marktnamen eintragen.');
      profile = {brand, address, logo, colors: retail.colors ? colors : []};
      if (logo && logoMatte(s.page)) profile.matte = logoMatte(s.page);
      if (retail.fonts) profile.fonts = marketFonts(s.page);
    } else if (
      !(await decide(root, 'Markt entfernen?', 'Bereits erstellte Designs bleiben erhalten.', 'Entfernen', {
        danger: true
      }))
    )
      return;
    return task('Markt wird aktualisiert', async () => {
      await library.setMarket(profile);
      selectPanel('offers');
      notify(profile ? 'Markt für neue Angebotsvorlagen gespeichert.' : 'Standard entfernt.');
    });
  }
}
