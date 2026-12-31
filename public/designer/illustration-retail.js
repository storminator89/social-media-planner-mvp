import {left} from './artboard.js';
import {header, discount} from './edition-offers.js';
import {receipt} from './edition-launch.js';
import {tight} from './edition-shared.js';

const goods = {
  greenshop: ['Pro Tüte', '15,90 €', '11,90 €'],
  citrusbox: ['Netz · 2 kg', '4,99 €', '3,98 €', '1,99 €/kg'],
  avocadopair: ['Pro Stück', '1,79 €', '1,29 €'],
  milklove: ['Packung · 1 l', '1,69 €', '1,39 €', '1,39 €/l'],
  wheatbundle: ['Laib · 750 g', '5,25 €', '3,75 €', '5,00 €/kg'],
  gardencrate: ['Pro Kiste', '22,50 €', '18,00 €']
};

export function retailPrint(b) {
  const {at, shape, text, wide, banner, figure, fg, bg, paper, accent, onAccent, field, entry} = b;
  const {layout, id, title, sub, brand, hint} = entry;
  const label = layout === 'label',
    burst = layout === 'burst';
  const product = goods[id];
  if (label) field(at([0, 29, 100, 34], [50, 0, 50, 100]), paper, wide ? 'rtb' : 'lr');
  if (burst) shape('sun', 'burst', paper, at([7, 27.8, 86, 37], [47, 5, 50, 87]), {angle: 4});
  if (!burst && !label) shape('arch', 'arch', paper, at([13, 27.8, 74, 36.2], [51, 13, 44, 79]));
  header(b, brand, fg);
  if (wide && label) b.page.layers.find(l => l.id === 'week').color = '#171530';
  text('title', hint, at([4, 8, 92, 7], [4, 14, 39, 9]), banner ? 7 : 4, fg, 'jetbrainsmono', {
    weight: 630,
    tracking: 0.062,
    align: wide ? 'left' : 'center'
  });
  text(
    'item0-name',
    title,
    at([3, 13.4, 94, 14], [3, 24, 42, 22]),
    wide ? 18 : 14,
    fg,
    label ? 'leaguespartan' : burst ? 'lilitaone' : 'fraunces',
    {...tight, weight: 800, align: wide ? 'left' : 'center'}
  );
  figure(at([7, 30, 86, 31.5], [49, 19, 45, 68]));
  discount(b, at([69, 44, 26, 21], [70, 55, 23, 36]), onAccent, accent, burst ? 'ellipse' : 'burst', -9);
  text('sub', sub, at([4, 65, 92, 10], [4, 46, 39, 13]), banner ? 8 : 5.4, fg, 'spacegrotesk', {
    ...left,
    weight: 670,
    tracking: -0.02
  });
  shape('ledge', 'line', fg, at([4, 76, 92, 0.23], [4, 62, 43, 0.35]));
  receipt(b, product, fg, 'leaguespartan');
}
