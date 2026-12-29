import {pop, soft, stars, checker, petals} from './season-ornaments.js';
import {diamonds, equalizer, loveNotes, notebook, sparks, sunAndHills} from './action-ornaments.js';

const titleBox = ({at}) => at([4, 8, 92, 17], [3, 12, 44, 26]);
const tight = {tracking: -0.045};
const product = (a, t, pos, style) => a.photo('item0-photo', t.product, pos, style);

export const actionSales = {
  blackfriday: {
    name: 'Black Friday · Audio',
    brand: 'VOLT / AUDIO',
    dates: '26.11. – 28.11.',
    mark: 'stripes',
    seal: 'ellipse',
    sealBg: '#ffffff',
    sealInk: '#101114',
    accentPrice: true,
    draw(a, t) {
      const {at, shape, text, wide} = a;
      equalizer(a, t.accent);
      shape('vinyl', 'ellipse', '#303132', at([18, 30, 60, 36], [58, 9, 38, 79]), {square: true});
      text('title', 'BLACK FRIDAY', titleBox(a), wide ? 27 : 21, t.ink, t.display, tight);
      product(a, t, at([6, 27, 83, 44], [46, 10, 48, 81]), {...soft, shadowColor: '#000000', angle: -12});
    }
  },
  newyear: {
    name: 'Auf ein gutes Jahr',
    brand: 'MARKTHALLE',
    dates: '27.12. – 31.12.',
    mark: 'spark',
    seal: 'ellipse',
    accentPrice: true,
    price: 'fraunces',
    draw(a, t) {
      const {at, shape, text, wide} = a;
      shape('aura', 'haze', '#2c668b', at([5, 17, 93, 62], [42, 10, 64, 88]));
      sparks(a, ...at([28, 39, 0.33, 28], [62, 29, 0.19, 36]), t.accent, 'firework');
      sparks(a, ...at([76, 56, 0.25, 20], [86, 69, 0.16, 32]), '#ff8999', 'petard');
      stars(a, t.accent);
      text('title', 'Auf ein gutes Jahr', titleBox(a), wide ? 12 : 13, t.accent, 'parisienne', {angle: -3});
      product(a, t, at([18, 25, 61, 46], [45, 11, 52, 80]), {...soft, shadowColor: '#0a0c15', angle: -4});
    }
  },
  valentine: {
    name: 'Kleine Liebeserklärung',
    brand: 'AMORE',
    dates: '10.02. – 14.02.',
    mark: 'heart',
    seal: 'flower',
    sealBg: '#990626',
    sealInk: '#fff2dd',
    price: 'fraunces',
    draw(a, t) {
      const {at, shape, text, wide} = a;
      shape('heart', 'heart', '#fff3dc', at([9, 22, 76, 51], [48, 7, 47, 83]), {square: true, angle: -11});
      loveNotes(a, '#ef2752');
      text('title', 'Nur für dich', titleBox(a), wide ? 21 : 17, t.ink, t.display, tight);
      product(a, t, at([7, 27, 79, 44], [49, 17, 42, 72]), {...soft, shadowColor: '#780f2e', angle: -11});
    }
  },
  mothersday: {
    name: 'Danke, Mama!',
    brand: 'AM ROSENGARTEN',
    dates: '03.05. – 09.05.',
    mark: 'flower',
    seal: 'flower',
    sealBg: '#4d215c',
    sealInk: '#ffedbe',
    price: 'fraunces',
    draw(a, t) {
      const {at, shape, text, wide} = a;
      shape('window', 'arch', '#ffc59e', at([19, 19, 59, 48], [55, 14, 34, 70]));
      petals(a, '#fff5cd', '#ff8045');
      text('title', 'Danke, Mama!', titleBox(a), wide ? 19 : 16, t.ink, t.script, {weight: 700, angle: -4});
      product(a, t, at([10, 26, 73, 46], [45, 9, 48, 85]), {
        ...soft,
        shadowColor: '#632641',
        angle: -9,
        shadowOpacity: 0.29
      });
    }
  },
  fathersday: {
    name: 'Draußen mit Papa',
    brand: 'GIPFELWERK',
    dates: '03.05. – 06.05.',
    mark: 'triangle',
    seal: 'ellipse',
    accentPrice: true,
    price: 'oswald',
    sealBg: '#fff0cc',
    sealInk: '#0b362d',
    draw(a, t) {
      const {at, text, wide} = a;
      sunAndHills(a, t.accent, '#38806d');
      text('title', 'RAUS MIT PAPA', titleBox(a), wide ? 23 : 16, t.ink, t.display, {
        weight: 720,
        tracking: -0.02
      });
      product(a, t, at([13, 26, 68, 46], [50, 10, 42, 82]), {...soft, shadowColor: '#041c0b', angle: 7});
    }
  },
  school: {
    name: 'Startklar!',
    brand: 'PAPIER & KLECKS',
    dates: '16.08. – 21.08.',
    mark: 'star',
    sealBg: '#ffda2d',
    sealInk: '#14245a',
    draw(a, t) {
      const {at, text, shape, wide} = a;
      notebook(a, '#638cff');
      shape('star', 'star', '#ff754b', at([8, 24, 77, 50], [49, 9, 41, 80]), {angle: -14, square: true});
      for (const [i, [x, y, s]] of [
        [9, 36, 9],
        [17, 57, 6],
        [76, 54, 10]
      ].entries())
        shape(
          'doodle-' + i,
          'star',
          t.accent,
          at([x, y, s, s], [49 + x * 0.54, y * 1.4 - 22, s * 0.56, s * 1.5]),
          {angle: i * 25, group: 'doodles', square: true}
        );
      text('title', 'Startklar!', titleBox(a), wide ? 26 : 21, t.ink, t.display, {angle: -4});
      product(a, t, at([10, 27, 73, 44], [47, 12, 46, 80]), {...pop, angle: 9});
    }
  },
  grill: {
    name: 'Frisch vom Rost',
    brand: 'KOHLE & CO.',
    dates: '21.06. – 26.06.',
    mark: 'sun',
    seal: 'ellipse',
    sealBg: '#ffdb65',
    sealInk: '#2a1914',
    accentPrice: true,
    draw(a, t) {
      const {at, text, shape, wide} = a;
      shape('ember', 'sun', '#ec4511', at([21, 21, 56, 48], [53, 12, 40, 78]), {square: true});
      checker(a, '#82402b', 50);
      text('title', 'FRISCH VOM ROST', titleBox(a), wide ? 22 : 17, t.accent, t.display, tight);
      product(a, t, at([5, 25, 79, 46], [50, 16, 43, 72]), {
        ...soft,
        shadowColor: '#090400',
        angle: -7,
        shadowOpacity: 0.82
      });
    }
  },
  oktoberfest: {
    name: 'I mog di!',
    brand: 'MARKTSTANDL',
    dates: '18.09. – 25.09.',
    mark: 'heart',
    seal: 'ellipse',
    sealBg: '#b21e27',
    sealInk: '#fff7dd',
    draw(a, t) {
      const {at, text, shape, wide} = a;
      diamonds(a, '#7dc1f2', ...at([-4, 40, 108, 14], [48, 44, 54, 16]));
      diamonds(a, '#7dc1f2', ...at([-4, 51, 108, 14], [48, 59, 54, 16]), 'flags');
      shape('doily', 'flower', '#a8daf8', at([11, 20, 73, 53], [51, 8, 43, 82]), {square: true, angle: 10});
      text('title', 'I mog di!', titleBox(a), wide ? 25 : 20, t.ink, t.script, {angle: -5});
      product(a, t, at([11, 27, 72, 45], [47, 16, 45, 73]), {
        ...soft,
        angle: -9,
        shadowColor: '#1a2636',
        shadowOpacity: 0.42
      });
    }
  }
};
