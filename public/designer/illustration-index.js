import {foodGraphics} from './illustration-food.js';
import {marketGraphics} from './illustration-market.js';
import {travelGraphics} from './illustration-travel.js';
import {soundGraphics} from './illustration-sound.js';

export const illustrations = Object.freeze([
  ...foodGraphics.map(item => ({...item, topic: 'food'})),
  ...marketGraphics.map(item => ({...item, topic: 'market'})),
  ...travelGraphics.map(item => ({...item, topic: 'travel'})),
  ...soundGraphics.map(item => ({...item, topic: 'sound'}))
]);
