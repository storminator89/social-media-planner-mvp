import {publication} from './atelier-posters.js';
import {makeGradient} from './gradients.js';
import {eveningPapers} from './paper-evening.js';
import {outdoorsPapers} from './paper-outdoors.js';
import {craftPapers} from './paper-craft.js';
import {cityPapers} from './paper-city.js';
import {motionPapers} from './paper-motion.js';
import {skyPapers} from './paper-sky.js';

// These recipes are built from native shapes, exactly like the foreground.
// Their full-bleed geometry stays outside the platform's text safe area.
const layouts = {
  ...eveningPapers,
  ...outdoorsPapers,
  ...craftPapers,
  ...cityPapers,
  ...motionPapers,
  ...skyPapers
};
export const paperNames = {
  mirror: 'Spiegelsaal',
  harbour: 'Stadthafen',
  lantern: 'Laternenpfad',
  cantina: 'Cantina',
  roaster: 'Rösterei',
  drafting: 'Bauplan',
  court: 'Spielfeld',
  relay: 'Laufbahn',
  jungle: 'Tropenhaus',
  manifest: 'Manifest',
  ascent: 'Startrampe',
  cosmos: 'Kosmos',
  cameo: 'Medaillon',
  cliff: 'Felswand',
  spot: 'Rampenlicht',
  parlour: 'Café',
  greenhouse: 'Gewächshaus',
  breeze: 'Rückenwind',
  circus: 'Manege'
};
export function paperPrint(board) {
  const b = publication(board);
  function ground(tone, end, axis = [500, 0, 500, 1000]) {
    b.page.background = tone;
    if (end) b.page.gradient = makeGradient([tone, ...end], 'linear', axis);
  }
  function halo(id, ink, box, strength = 88) {
    b.shape(id, 'ellipse', ink, box, {
      square: true,
      gradient: makeGradient(
        [ink, ink, ink],
        'radial',
        [500, 500, 1000, 500],
        [strength, Math.round(strength * 0.52), 0]
      )
    });
  }
  function glints(ink, spots) {
    spots.forEach(([x, y, d], i) =>
      b.shape('sparkle-' + i, 'spark', ink, [x - d / 2, y - d / 2, d, d], {
        square: true,
        group: 'gleam',
        angle: i % 2 ? 7 : -9
      })
    );
  }
  layouts[board.entry.layout]({...b, ground, halo, glints});
}
