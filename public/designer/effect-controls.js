import {range} from './appearances.js';
import {esc, small} from './ui.js';
import {displayPreset, picturePresets} from './photo-presets.js';

const color = (item, key, label, fallback) =>
  `<label class="gd-fx-color"><input type="color" data-fx-ink="${key}" value="${esc(item[key] || fallback)}">${label}</label>`;
const amount = (item, key, label, fallback = 0) =>
  range(label, key, {[key]: item[key] ?? fallback}, 0, 100, 1, 100, '%');
const angle = (item, key, fallback) =>
  range('Richtung', key, {[key]: item[key] ?? fallback}, -180, 180, 1, 1, '°');
function controls(item, group) {
  if (group === 'shadow') {
    const style = item.shadowStyle,
      outline = ['sticker', 'print'].includes(style);
    return `<div class="gd-fx-controls">
   ${color(item, 'shadowColor', 'Farbe', outline ? '#ffffff' : '#141428')}
   ${amount(item, 'shadowOpacity', 'Stärke', 0.6)}
   ${outline ? amount(item, 'shadowWidth', 'Breite', 0.28) : amount(item, 'shadowBlur', 'Weichzeichnung', 0.4)}
   ${['glow', 'sticker'].includes(style) ? '' : amount(item, 'shadowDistance', 'Abstand', 0.23) + angle(item, 'shadowAngle', 80)}
   </div>`;
  }
  if (group === 'duo')
    return `<div class="gd-fx-controls">
    <div class="gd-duotone-colors">${color(item, 'duoLow', 'Tiefen')}${small('reverse-duo', 'flip', 'Farben tauschen')}${color(item, 'duoHigh', 'Lichter')}</div>
    ${amount(item, 'duoMix', 'Stärke', 1)}</div>`;
  return `<div class="gd-fx-controls">${color(item, 'shadeColor', 'Farbe')}
   ${amount(item, 'shadeAmount', 'Deckkraft', 0.96)}${amount(item, 'shadeDepth', 'Reichweite', 0.74)}${angle(item, 'shadeAngle', 90)}</div>`;
}
const groups = {shadow: 'Schatten & Kontur', duo: 'Duotone', shade: 'Farbverlauf'};
export function effectControls(item) {
  const sections = Object.entries(groups).map(([group, label]) => {
    const selected = displayPreset(item, group);
    const presetButtons = Object.entries(picturePresets[group])
      .map(
        ([key, [name]]) =>
          `<button type="button" class="gd-preset" data-gd="photo-preset" data-value="${group}:${key}" aria-label="${label} · ${name}" aria-pressed="${selected === key}">
    <canvas aria-hidden="true" data-art="${esc(item.source)}" data-fx="${group}:${key}"></canvas><span>${name}</span></button>`
      )
      .join('');
    return `<section class="gd-effect-section">
    <div class="gd-row"><h3>${label}</h3>${selected !== 'clear' ? small('photo-preset', 'refresh', label + ' zurücksetzen', group + ':clear', 'data-reset-fx') : ''}</div>
    <div class="gd-preset-grid">${presetButtons}</div>
    ${selected !== 'clear' ? controls(item, group) : ''}</section>`;
  });
  return sections.join('');
}
