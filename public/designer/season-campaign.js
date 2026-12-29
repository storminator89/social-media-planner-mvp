import {applyMarket, logoMatte, marketFonts, shopInfo} from './market.js';
import {marketStyles, offerStyle, productSlots, readProduct, updateField} from './offers.js';
import {fillLayout} from './product-list.js';
import {chooseDesignPages} from './series.js';
import {newDesign, templateById} from './templates.js';

export const seasonOfFlyer = page => marketStyles[offerStyle(page.template)?.style]?.season;

function designName(title, suffix) {
  return [title, suffix].filter(Boolean).join(' · ').replace(/\s+/g, ' ').trim().slice(0, 90).toWellFormed();
}

// Use the current flyer page as the only source of prices and pictures. Do
// not guess a photo from product names, or copy a product-specific headline.
export function promotionSet(page, size, retail = {}) {
  const season = seasonOfFlyer(page);
  const items = productSlots(page).map(slot => readProduct(page, slot));
  if (!season || !items.length) throw Error('Bitte eine Seite mit Saisonangeboten auswählen.');
  const template = templateById(season + '-offer');
  const doc = newDesign(template, size);
  const info = shopInfo(page);
  const style = marketStyles[season];
  const colors = retail.colors || info.colors[0] !== style.bg || info.colors[1] !== style.tag;
  applyMarket(doc, {
    brand: info.brand,
    address: info.address,
    logo: info.logo,
    matte: logoMatte(page),
    colors: colors ? info.colors : [],
    fonts: retail.fonts ? marketFonts(page) : undefined
  });
  const title = info.title || info.brand || 'Angebote';
  updateField(doc.pages[0], 'title', title);
  updateField(doc.pages[0], 'week', info.range);
  doc.name = designName(title, 'Karussell');
  doc.pages = fillLayout(doc, 0, {style: 'original'}, items);
  return doc;
}

export async function choosePromotions(ctx) {
  const {s, retail} = ctx;
  const doc = promotionSet(s.page, s.size, retail);
  const selected = await chooseDesignPages(ctx, doc, {
    heading: s.data.pages.length === 1 ? 'Einzelmotive auswählen' : 'Einzelmotive · Seite ' + (s.index + 1),
    title: 'Als neues Design speichern',
    labels: doc.pages.map(p => readProduct(p, 'item0').name)
  });
  if (!selected) return;
  if (selected.pages.length === 1) {
    const [page] = selected.pages;
    selected.name = designName(readProduct(page, 'item0').name || 'Angebot', shopInfo(page).brand);
  }
  return ctx.copy(selected, 0);
}
