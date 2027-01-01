import {left, right, template} from './artboard.js';
import {makeCatalog, nextWeek, saleInfo, refreshDiscount} from './offers.js';
import {edge} from './edition-shared.js';
import {frameStockPhoto} from './photo-focus.js';

// Each product remains a regular offer. The carousel accepts the same
// branding, dates, price changes and spreadsheet rows as any weekly flyer.
const produce = [
  ['hofladen', 'Bundmöhren', 'Bund · 500 g', '1,99 €', '1,49 €', '#f7f2e4', '#183e2d', '#a53821'],
  ['apfelkiste', 'Elstar', 'Beutel · 2 kg', '4,99 €', '3,49 €', '#f9f0e2', '#52231e', '#92231e'],
  ['bergkaese', 'Bergkäse', 'Stück · 250 g', '5,49 €', '3,99 €', '#fff4d8', '#372c18', '#64381a'],
  ['krustenbrot', 'Krustenbrot', 'Laib · 750 g', '4,50 €', '3,60 €', '#f7eee2', '#3b221a', '#752d19']
];

function special(id, data, pageNumber) {
  const [key, name, unit, old, price, bg, ink, accent] = data;
  const series = pageNumber !== undefined;
  const caption = series ? 'Wochenkorb' : name;
  return template(
    'foto-' + id,
    caption,
    'Fotografie',
    bg,
    (a) => {
      const {at, banner, wide, text, photo, shape} = a;
      const label = {weight: 670, tracking: 0.055, ...left};
      const priceStyle = {weight: 710, tracking: -0.057, ...right};
      const details = (n) => (a.inset ? n - 54 : n);
      const frame = a.inset ? [0, 47, 100, 53] : at([4, 10, 92, 54], [50, 14, 46, 80], [60, 14, 36, 80]);
      const image = photo('item0-photo', key, frame);
      if (a.inset) edge(a, image, 'lrb');
      if (banner) {
        // Keep space for the offer label outside a very shallow pack shot.
        const ideal = Math.min(image.w, image.h * 1.52);
        image.x += (image.w - ideal) / 2;
        image.w = ideal;
      }
      frameStockPhoto(image);

      text(
        'brand',
        'MARKT LINDEN',
        at([4, 1.4, 51, 7], [4, 2.6, 51, 8]),
        banner ? 6.7 : wide ? 5 : 3.9,
        ink,
        'manrope',
        label
      );
      text(
        'week',
        nextWeek(),
        at([58, 1.4, 38, 7], [58, 2.6, 38, 8]),
        banner ? 6.6 : wide ? 4.5 : 3.45,
        ink,
        'manrope',
        {...right, weight: 580}
      );
      // Keep the offer label clear of the carrots on the right of the cover.
      const flip = key === 'hofladen';
      const badge = at(
        [flip ? (a.inset ? 0 : 4) : 73, a.inset ? 47 : 52.3, 23, 11.7],
        [flip ? 50 : 77, 78, 19, 16],
        [40, 79, 16, 16]
      );
      const [x, y, w, h] = badge;
      shape('item0-seal', 'rect', accent, badge, {group: 'saving'});
      text(
        'item0-saving',
        '',
        [x + w * 0.08, y + h * 0.1, w * 0.84, h * 0.8],
        banner ? 11 : wide ? 7.5 : 6.7,
        '#fffdf5',
        'manrope',
        {group: 'saving', weight: 730, tracking: -0.04}
      );
      text(
        'title',
        'DIESE WOCHE',
        at([4.3, details(65.8), 50, 6], [4, 16, 29, 8]),
        banner ? 6 : wide ? 4 : 3.15,
        ink,
        'manrope',
        label
      );
      if (series)
        text(
          'number',
          pageNumber + ' / ' + produce.length,
          at([55, details(65.8), 11, 6], [34, 16, 12, 8], [39, 16, 12, 8]),
          banner ? 6 : wide ? 4.2 : 3.2,
          ink,
          'manrope',
          {...right, weight: 540}
        );
      text(
        'item0-name',
        name,
        at([3.6, details(71), 54, 13], [3.6, 25, 43, 21], [3.6, 24, 48, 23]),
        banner ? 21 : wide ? 15.1 : a.inset ? 8.5 : 10.1,
        ink,
        'sourceserif4',
        {...left, weight: 620, leading: 1, tracking: -0.053}
      );
      text(
        'item0-unit',
        unit,
        at([4.2, details(84), 55, 6], [4, 47, 42, 8]),
        banner ? 7.2 : wide ? 5.2 : 4.1,
        ink,
        'manrope',
        {...left, weight: 510}
      );
      text(
        'item0-old',
        old,
        at([68, details(65.8), 28, 8], [4, 59, 15, 15]),
        banner ? 8.8 : wide ? 6.5 : 5.2,
        ink,
        'manrope',
        {...(wide ? left : right), weight: 480, strike: true}
      );
      text(
        'item0-price',
        price,
        at([62, details(74), 34, 16], [19, 55, 27, 24], [19, 55, 32, 24]),
        banner ? 22 : wide ? 15.9 : a.inset ? 10.6 : 12,
        ink,
        'manrope',
        priceStyle
      );
      text(
        'address',
        '',
        at([4.2, details(91), 48, 8], [4, 82, 19, 13], [4, 82, 16, 13]),
        banner ? 5.7 : wide ? 4.5 : 3.55,
        ink,
        'sans',
        left
      );
      text(
        'item0-base',
        saleInfo({price, unit}).base || '',
        at([53, details(91), 43, 8], [23.5, 82, 22.5, 13], [21, 82, 18, 13]),
        banner ? 5.7 : wide ? 4.5 : 3.55,
        ink,
        'sans',
        right
      );
      refreshDiscount(a.page);
    },
    {
      retail: true,
      tags:
        'Fotoreportage natürlich realistisch Frischemarkt Lebensmittel Hofladen Wochenangebot ' +
        (series ? 'Menschen vier Wochenangebote Supermarkt' : key)
    }
  );
}

const [cover, ...slides] = produce.map((row, i) =>
  special('wochenkorb' + (i ? '-' + (i + 1) : ''), row, i + 1)
);
const weeklySheet = {
  id: 'foto-wochenblatt',
  name: 'Wochenblatt',
  category: 'Fotografie',
  retail: true,
  tags: 'Frischemarkt Wochenangebote Lebensmittel vier Artikel zusammen ein Bild Übersicht',
  create(size) {
    const products = produce.map(([key, name, unit, old, price]) => ({
      name, unit, old, price, source: 'art:' + key, base: saleInfo({price, unit}).base || ''
    }));
    const page = makeCatalog(size, {
      products,
      style: 'blatt',
      capacity: 4,
      brand: 'MARKT LINDEN',
      title: 'Frisch vom Markt'
    });
    page.template = 'foto-wochenblatt';
    return page;
  }
};

export const photoOffers = [{...cover, slides}, weeklySheet, ...produce.slice(1).map((row) => special(row[0], row))];
