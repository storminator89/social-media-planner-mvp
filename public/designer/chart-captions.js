import {chartNumber} from '../workflows/design-model.mjs';
import {changeText} from './text.js';

// Template captions are ordinary text layers. Only keep them in sync while
// their copy still matches the previous calculation.
function growth(cells) {
  const base = chartNumber(cells[1][1]),
    value = chartNumber(cells.at(-1)[1]);
  if (base === null || base <= 0 || value === null || cells.length < 3 || cells[0].length !== 2) return '–';
  const pct = Math.round((value / base - 1) * 1000) / 10;
  if (!Number.isFinite(pct) || Math.abs(pct) > 99999) return '–';
  return (
    (pct > 0 ? '+ ' : pct < 0 ? '− ' : '') +
    Math.abs(pct).toLocaleString('de-DE', {maximumFractionDigits: 1}) +
    ' %'
  );
}
export function chartCaption(page, target, next) {
  const top = page.template === 'chart-hit' && target?.id === 'top';
  if (!top && !(page.template === 'chart-growth' && target?.id === 'growth')) return null;
  const layer = page.layers.find(l => l.id === (top ? 'title' : 'tag'));
  if (!layer || layer.type !== 'text' || layer.locked || layer.hidden) return null;
  const get = top ? cells => 'TOP ' + (cells.length - 1) : growth;
  if (get(target.cells) !== layer.text) return null;
  const result = structuredClone(layer);
  changeText(result, get(next.cells));
  return result;
}
