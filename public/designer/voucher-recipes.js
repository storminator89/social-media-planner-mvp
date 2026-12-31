// Sample vouchers are regular editable layers. Ticket perforations and punch holes
// are transparent subpaths. They follow the paper when it is recolored.
import {createLayer} from './layers.js';
import {readPath} from './vector-curves.js';
import {vectorPart} from './vector-geometry.js';
const paper = '#fff6dc',
  green = '#12493b',
  leaf = '#cff375',
  tomato = '#df3924',
  peach = '#ffafa2',
  brown = '#4d241e',
  navy = '#171836',
  iris = '#5a32c7',
  sky = '#a9e3ff',
  yellow = '#ffda47';
function cut(color, d) {
  const {bounds, vector} = vectorPart(readPath(d), {rule: 'evenodd', color});
  return createLayer('shape', bounds, {color, vector, shape: 'vector'});
}
const disk = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0Z`;
const sequence = (n, fn) => Array.from({length: n}, (_, i) => fn(i)).join('');
const ticket =
  'M20 0H480Q500 0 500 20V92A28 28 0 0 0 500 148V220Q500 240 480 240H20Q0 240 0 220V148A28 28 0 0 0 0 92V20Q0 0 20 0Z';
const perforation = x => sequence(12, i => disk(x, 10 + i * 20, 3.8));
const stamp =
  'M0 0' +
  sequence(11, () => 'h14a8 8 0 0 0 16 0h14') +
  sequence(6, () => 'v14a8 8 0 0 0 0 16v14') +
  sequence(11, () => 'h-14a8 8 0 0 0 -16 0h-14') +
  sequence(6, () => 'v-14a8 8 0 0 0 0 -16v-14') +
  'Z';
const hang =
  'M92 0H458Q480 0 480 22V218Q480 240 458 240H92Q84 240 78 232L5 133Q-4 120 5 107L78 8Q84 0 92 0Z' +
  disk(64, 120, 21);
const tag = {tracking: 0.105};
export function voucherRecipes({recipe, shape, rect, dot, type, tilt}) {
  const sparkle = (color, x, y, d) => shape('spark', color, x, y, d);
  const rule = (c, x, y, w) => rect(c, x, y, w, 3);
  return [
    recipe(
      'coupon-bonus',
      'Einkaufsgutschein',
      'markt rabatt sparen einkauf supermarkt gutschein wert euro ticket coupon',
      () =>
        tilt(-5, [
          cut(green, ticket + perforation(364)),
          type('MARKTBON', leaf, 'spacegrotesk', 28, 40, 22, 300, 42, tag),
          type('10 €', paper, 'fraunces', 126, 31, 53, 316, 130, {weight: 830, tracking: -0.05}),
          type('AB 50 € EINKAUF', leaf, 'outfit', 20, 39, 180, 302, 39, tag),
          type('DANKE', leaf, 'poster', 41, 346, 90, 160, 63, {angle: -90}),
          sparkle(paper, 414, 21, 26),
          sparkle(paper, 414, 192, 26)
        ])
    ),
    recipe(
      'coupon-club',
      'Stempelkarte',
      'punkte kaffeekarte treue kunden stempel bonus sammeln café gratis',
      () => [
        cut(brown, 'M0 18Q0 0 18 0H480Q500 0 500 18V273H0Z' + sequence(6, i => disk(55 + 78 * i, 180, 30))),
        type('Kaffeeclub', paper, 'lobster', 71, 16, 14, 465, 99),
        rule(peach, 25, 121, 450),
        ...[0, 1, 2, 3].flatMap(i => [
          dot(peach, 27 + 78 * i, 152, 56),
          shape('heart', brown, 44 + i * 78, 168, 23, 23)
        ]),
        type('DER SECHSTE GEHT AUFS HAUS', peach, 'outfit', 19, 21, 225, 456, 37, tag)
      ]
    ),
    recipe(
      'coupon-thanks',
      'Geschenkanhänger',
      'geschenk anhänger für dich gutschein birthday weihnachten liebe',
      () =>
        tilt(6, [
          cut(peach, hang),
          type('Für dich', brown, 'pacifico', 69, 104, 34, 338, 111),
          rule(brown, 148, 160, 248),
          type('GUTSCHEIN', brown, 'spacegrotesk', 23, 109, 168, 326, 48, {tracking: 0.18}),
          sparkle(tomato, 101, 29, 39),
          sparkle(tomato, 410, 118, 27)
        ])
    ),
    recipe('coupon-week', 'Wochenbonus', 'supermarkt woche wochenangebot frische rabatt obst gemüse', () => [
      cut(yellow, stamp),
      rect(green, 24, 24, 436, 216, 2),
      type('FRISCHEBON', leaf, 'barlowcondensed', 38, 35, 27, 408, 52, tag),
      type('−20 %', paper, 'black', 93, 31, 62, 420, 120, {tracking: -0.04}),
      type('AUF OBST & GEMÜSE', leaf, 'outfit', 25, 38, 179, 405, 43, tag)
    ]),
    recipe('coupon-show', 'Eintrittskarte', 'veranstaltung event access ticket konzert eintritt', () =>
      tilt(-4, [
        cut(iris, ticket + perforation(143)),
        type('NO 24', sky, 'jetbrainsmono', 33, -21, 87, 186, 63, {angle: -90}),
        type('ADMIT ONE', sky, 'spacegrotesk', 28, 154, 18, 305, 47, tag),
        type('LIVE', paper, 'unbounded', 79, 151, 53, 311, 121, {tracking: -0.05}),
        type('FR  20.00 UHR', sky, 'jetbrainsmono', 22, 147, 172, 323, 45, tag),
        sparkle(yellow, 102, 24, 23),
        sparkle(yellow, 102, 191, 23)
      ])
    ),
    recipe(
      'coupon-promo',
      'Rabattcode',
      'newsletter code webshop online coupon shop promo rabatt starten',
      () => [
        cut(navy, 'M0 0H500V248H0Z' + sequence(9, i => disk(20 + i * 57.5, 124, 5))),
        type('SPARE 15 %', yellow, 'leaguespartan', 62, 12, 8, 476, 106, {weight: 870}),
        rect(yellow, 21, 148, 458, 80, 7),
        type('START15', navy, 'jetbrainsmono', 47, 32, 151, 434, 73, {tracking: 0.145})
      ]
    ),
    recipe(
      'coupon-tasting',
      'Probiergutschein',
      'probieren kostenlos verkostung bäckerei frisch gratis stempel gutschein',
      () =>
        tilt(-7, [
          cut(tomato, stamp),
          rect(paper, 24, 24, 436, 216),
          type('ZUM', tomato, 'outfit', 25, 34, 34, 417, 41, {tracking: 0.25}),
          type('Probieren!', brown, 'fraunces', 65, 31, 79, 421, 91, {
            weight: 750,
            italic: true,
            tracking: -0.05
          }),
          rule(tomato, 63, 174, 358),
          type('1 STÜCK GRATIS', tomato, 'spacegrotesk', 25, 43, 178, 399, 48, tag)
        ])
    ),
    recipe('coupon-free', 'Lieferbon', 'frei lieferung versand gratis online shop abholung', () => [
      cut(sky, ticket + perforation(351)),
      type('VERSAND', navy, 'barlowcondensed', 68, 35, 18, 291, 101, {weight: 800}),
      type('GRATIS', navy, 'barlowcondensed', 84, 34, 96, 291, 117, {weight: 800}),
      shape('arrow', navy, 365, 75, 97, 90)
    ]),
    recipe('coupon-two', 'Doppelpack', 'angebot kombi zwei eins rabatt gutschein eintritt doppelpack', () =>
      tilt(5, [
        cut(leaf, hang),
        type('2 für 1', green, 'lilitaone', 101, 101, 33, 351, 122),
        type('DEIN DOPPELPACK', green, 'spacegrotesk', 21, 100, 159, 350, 43, tag)
      ])
    ),
    recipe(
      'coupon-bag',
      'Wundertüte',
      'bestellung abholung display lebensmittel retten foodsharing tüte',
      () => [
        cut(yellow, 'M0 104H95C100 -25 310 -25 315 104H410V390H0Z M140 104H270C270 31 140 31 140 104Z'),
        type('Retter-', navy, 'fraunces', 75, 15, 127, 380, 95, {weight: 810}),
        type('Tüte', navy, 'fraunces', 81, 10, 208, 390, 95, {weight: 810}),
        type('3,99 €', tomato, 'spacegrotesk', 48, 10, 300, 390, 74)
      ]
    ),
    recipe('coupon-cake', 'Geburtstagsbon', 'geburtstag geschenk feier gebäck gutschein', () => [
      cut(
        peach,
        'M0 76Q0 14 53 24Q97 -13 138 23Q180 -11 222 23Q264 -15 308 24Q358 13 358 76V321H0Z' +
          disk(179, 55, 18)
      ),
      type('Happy', brown, 'cookie', 78, 10, 72, 338, 93),
      type('Birthday', brown, 'cookie', 85, 10, 161, 338, 94),
      type('EIN STÜCK KUCHEN', brown, 'outfit', 21, 20, 251, 318, 51, tag),
      sparkle(tomato, 46, 74, 40),
      sparkle(tomato, 287, 100, 23)
    ]),
    recipe('coupon-bread', 'Frühstücksbon', 'brot brötchen café bäckerei kaffeepause frühstück rabatt', () =>
      tilt(-4, [
        cut('#f18a49', ticket + perforation(349)),
        type('Frühstück', brown, 'youngserif', 50, 31, 25, 300, 81, {tracking: -0.035}),
        rule(brown, 55, 111, 254),
        type('5,90 €', brown, 'spacegrotesk', 64, 35, 119, 297, 100, {tracking: -0.06}),
        type('BIS 11 UHR', brown, 'barlowcondensed', 29, 315, 88, 196, 64, {angle: -90, tracking: 0.065})
      ])
    )
  ];
}
