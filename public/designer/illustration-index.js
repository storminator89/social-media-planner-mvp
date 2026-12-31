import {foodGraphics} from './illustration-food.js';
import {marketGraphics} from './illustration-market.js';
import {travelGraphics} from './illustration-travel.js';
import {soundGraphics} from './illustration-sound.js';
import {fashionGraphics} from './illustration-fashion.js';
import {sportGraphics} from './illustration-sport.js';
import {cafeGraphics} from './illustration-cafe.js';
import {artsGraphics} from './illustration-arts.js';
import {businessGraphics} from './illustration-business.js';
import {familyGraphics} from './illustration-family.js';
import {gardenGraphics} from './illustration-garden.js';
import {eventsGraphics} from './illustration-events.js';

export const illustrations = Object.freeze([
  ...foodGraphics.map(item => ({...item, topic: 'food'})),
  ...marketGraphics.map(item => ({...item, topic: 'market'})),
  ...travelGraphics.map(item => ({...item, topic: 'travel'})),
  ...soundGraphics.map(item => ({...item, topic: 'sound'})),
  ...fashionGraphics.map(item => ({...item, topic: 'fashion'})),
  ...sportGraphics.map(item => ({...item, topic: 'sport'})),
  ...cafeGraphics.map(item => ({...item, topic: 'cafe'})),
  ...artsGraphics.map(item => ({...item, topic: 'arts'})),
  ...businessGraphics.map(item => ({...item, topic: 'business'})),
  ...familyGraphics.map(item => ({...item, topic: 'family'})),
  ...gardenGraphics.map(item => ({...item, topic: 'garden'})),
  ...eventsGraphics.map(item => ({...item, topic: 'events'}))
]);
