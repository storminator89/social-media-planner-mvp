import {designBlends} from '../workflows/design-model.mjs';
import {esc} from './ui.js';

const previews = Object.entries(designBlends);
export function blendPanel(s) {
  const item = s.item;
  if (!item || item.type === 'blank') return '';
  return `<section class="gd-mixes"><h3>Mischmodus</h3>
 <div>${previews
   .map(
     ([
       key,
       label
     ]) => `<button type="button" class="gd-mix" aria-pressed="${key === (item.blend || 'normal')}" data-gd="blend" data-value="${key}">
 <canvas aria-hidden="true"></canvas><span>${esc(label)}</span></button>`
   )
   .join('')}</div></section>`;
}
export function showBlends({s, stage}, body, thumbs) {
  const item = s.item;
  if (!item || item.type === 'blank') return;
  const page = s.page;
  for (const button of body.querySelectorAll('[data-gd=blend]')) {
    const preview = {...item, blend: button.dataset.value};
    thumbs.add(
      button.querySelector('canvas'),
      () => ({...page, layers: page.layers.map(l => (l === item ? preview : l))}),
      s.size,
      195
    );
    const show = () => {
      if (s.item === item && button.isConnected) stage.layerPreview(preview);
    };
    const clear = () => stage.layerPreview(null);
    button.onpointerenter = e => {
      if (e.pointerType === 'mouse') show();
    };
    button.onpointerleave = button.onblur = clear;
    button.onfocus = () => {
      if (button.matches(':focus-visible')) show();
    };
  }
}
