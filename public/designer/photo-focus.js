import {clamp, round} from './layers.js';

// The 4:5 documentary shots are art directed locally. Each box is the area
// that needs to survive a cover crop (both faces for a pair). No detection,
// network request or personal data is involved when swapping a photo.
const focus = {
  kaffeezeit: [0.38, 0.13, 0.86, 0.52],
  hofladen: [0.24, 0.035, 0.88, 0.61],
  laufrunde: [0.24, 0.1, 0.81, 0.47],
  radmacher: [0.22, 0.08, 0.73, 0.885],
  markttag: [0.16, 0.06, 0.95, 0.56],
  backstube: [0.315, 0.042, 0.785, 0.86],
  bauatelier: [0.32, 0.092, 0.89, 0.825],
  projektteam: [0.108, 0.068, 0.951, 0.71],
  pilzpasta: [0.08, 0.39, 0.86, 0.74],
  apfelkiste: [0.16, 0.28, 0.84, 0.73],
  bergkaese: [0.17, 0.29, 0.86, 0.74],
  krustenbrot: [0.11, 0.105, 0.98, 0.624]
};

function pan(start, end, visible, vertical = false) {
  const clipped = 1 - visible;
  if (clipped <= 0.0001) return 0.5;
  // Ease toward the original composition when the whole subject is visible.
  const center = (start + end) / 2;
  // Give heads priority over hands or the work surface in shallow banners.
  const offset =
    (vertical && start < 0.15 && visible < 0.8
      ? Math.max(0, Math.min(start - 0.028, 0.267 - visible / 2))
      : center - visible / 2) / clipped;
  const inset = Math.min(0.06, Math.max(0, visible - (end - start)) / 2);
  return round(
    clamp(
      visible <= end - start
        ? offset
        : clamp(center, (end + inset - visible) / clipped, (start - inset) / clipped),
      0,
      1
    )
  );
}

function stockFrame(layer) {
  const key = layer.source?.startsWith('art:') ? layer.source.slice(4) : '';
  if (!Object.hasOwn(focus, key) || layer.fit !== 'cover') return;
  const [x, y, right, bottom] = focus[key];
  const ratio = layer.w / layer.h / 0.8;
  return {panX: pan(x, right, Math.min(1, ratio)), panY: pan(y, bottom, Math.min(1, 1 / ratio), true)};
}

export function frameStockPhoto(layer) {
  return Object.assign(layer, stockFrame(layer));
}

// Recompute only an untouched crop. A deliberately moved, mirrored or
// zoomed picture keeps its adjustments on layout and format changes.
export function reframeStockPhoto(from, to) {
  if (
    from.source !== to.source ||
    from.panorama ||
    from.projection ||
    from.tilt ||
    from.flip ||
    from.flipY ||
    from.zoom !== 1
  )
    return;
  const original = stockFrame(from);
  if (original && from.panX === original.panX && from.panY === original.panY) frameStockPhoto(to);
}
