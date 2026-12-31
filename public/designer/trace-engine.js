import {traceColors, edgeColor} from './trace-colors.js';
import {tracePaths} from './trace-paths.js';

export function tracePicture(frame, settings = {}) {
  const edges = edgeColor(frame);
  const config = {
    ...settings,
    background: settings.background === 'auto' ? (edges.uniform ? edges.color : null) : settings.background
  };
  let result = tracePaths(traceColors(frame, config), config);
  // Do not mistake a solid label or low-contrast motif for the backdrop.
  // An explicit choice, including the same color, always takes precedence.
  if (settings.background === 'auto' && edges.uniform && !result.layers.length) {
    edges.uniform = false;
    result = tracePaths(traceColors(frame, {...config, background: null}), config);
  }
  return {...result, edges};
}
