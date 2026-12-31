import {projectPhoto} from './project-raster.js';
import {marketArtwork} from '../workflows/design-model.mjs';
import {framePath} from './frames.js';
import {photoPlacement} from './photo-geometry.js';
import {styledPhoto} from './photo-composite.js';
import {mappedPhoto} from './recolor.js';
import {radians, clamp} from './layers.js';

// Preset multipliers stay separate from the user's corrections. Slider 0 is
// the unfiltered picture and changing presets leaves the crop untouched.
const looks = {
  original: [1, 1, 1],
  warm: [1.06, 1.14, 1.33, 0.12],
  quiet: [1.12, 0.87, 0.82],
  noir: [1, 1.12, 0],
  news: [1.11, 1.6, 0.24],
  vintage: [1.02, 0.87, 1.3, 0.24],
  coast: [1.06, 1.11, 1.12, -0.17, -6],
  amber: [1.06, 1.05, 1.21, 0.38, -8],
  mist: [1.18, 0.8, 0.58, -0.14],
  midnight: [0.8, 1.26, 0.9, -0.35, 8],
  paper: [1.08, 1.1, 0.08, 0.92],
  citrus: [1.09, 1.15, 1.42, 0.09, 7]
};

export function photoTone(item) {
  const [b, c, s, t = 0, h = 0] = looks[item.filter || 'original'];
  const k = item.intensity ?? 1;
  return {
    brightness: item.brightness * (1 + (b - 1) * k),
    contrast: item.contrast * (1 + (c - 1) * k),
    saturation: item.saturation * (1 + (s - 1) * k),
    temperature: clamp((item.temperature || 0) + t * k, -1, 1),
    hue: (item.hue || 0) + h * k
  };
}

export function sourceBox(image, source) {
  const index = marketArtwork.indexOf(source.slice(4));
  const width = image.naturalWidth || image.width,
    height = image.naturalHeight || image.height;
  if (index < 0) return {x: 0, y: 0, w: width, h: height};
  const w = width / 3,
    h = height / 2;
  return {x: (index % 3) * w + 1, y: Math.floor((index % 6) / 3) * h + 1, w: w - 2, h: h - 2};
}

function applyFilter(ctx, item) {
  const {brightness, contrast, saturation, temperature, hue} = photoTone(item);
  const stack = [];
  if (brightness !== 1) stack.push('brightness(' + brightness + ')');
  if (contrast !== 1) stack.push('contrast(' + contrast + ')');
  if (saturation !== 1) stack.push('saturate(' + saturation + ')');
  if (temperature) {
    // Use sepia as a warm base. Cool settings use the complementary tint.
    if (temperature < 0) stack.push('hue-rotate(180deg)');
    stack.push('sepia(' + Math.abs(temperature) * 0.78 + ')');
    if (temperature < 0) stack.push('hue-rotate(-180deg)');
  }
  if (hue) stack.push('hue-rotate(' + hue + 'deg)');
  if (item.blur) {
    const {a, b} = ctx.getTransform();
    stack.push(
      'blur(' + Math.min(96, item.blur * Math.min(item.w, item.h) * Math.hypot(a, b) * 0.025) + 'px)'
    );
  }
  if (stack.length) ctx.filter = stack.join(' ');
}

function transformPhoto(ctx, item) {
  ctx.translate(item.w / 2, item.h / 2);
  ctx.scale(item.flip ? -1 : 1, item.flipY ? -1 : 1);
  ctx.rotate(radians(item.tilt || 0));
  ctx.translate(-item.w / 2, -item.h / 2);
}

function drawSource(ctx, item, image, all = false) {
  const {w, h} = item;
  // Keep the exact same source rectangle for all contiguous slices. Browsers
  // otherwise resample each sub-rectangle separately when downscaling. The
  // canvas still clips to a single frame. For costly filters use only the
  // visible region plus its kernel halo, even at the largest zoom.
  if (!all && item.panorama && item.fit === 'cover' && !item.matte && !item.blur) {
    const tone = photoTone(item);
    if (
      tone.brightness === 1 &&
      tone.contrast === 1 &&
      tone.saturation === 1 &&
      !tone.temperature &&
      !tone.hue
    ) {
      const {part, count} = item.panorama;
      ctx.translate(-part * w, 0);
      drawSource(ctx, {...item, panorama: undefined, w: w * count}, image);
      return;
    }
  }
  let src = sourceBox(image, item.source);
  const target = photoPlacement(item, src);
  if (item.recolor) ({image, src} = mappedPhoto(image, src, item.recolor));
  transformPhoto(ctx, item);
  if (all) {
    ctx.drawImage(image, src.x, src.y, src.w, src.h, target.x, target.y, target.w, target.h);
    return;
  }
  if (item.matte) {
    const inset = Math.min(w, h) * 0.08;
    ctx.fillStyle = item.matte === 'light' ? '#ffffff' : '#17172b';
    ctx.beginPath();
    ctx.roundRect(
      target.x - inset,
      target.y - inset,
      target.w + inset * 2,
      target.h + inset * 2,
      inset * 1.6
    );
    ctx.fill();
  }
  // Restrict the input before applying filters, even for zoomed photographs.
  const pad = (item.blur || 0) * Math.min(w, h) * 0.08;
  const left = (w - target.across) / 2 - pad,
    top = (h - target.down) / 2 - pad;
  const x = Math.max(target.x, left),
    y = Math.max(target.y, top);
  const dw = Math.min(target.x + target.w, w - left) - x;
  const dh = Math.min(target.y + target.h, h - top) - y;
  const sx = src.w / target.w,
    sy = src.h / target.h;
  if (dw <= 0 || dh <= 0) return;
  applyFilter(ctx, item);
  ctx.drawImage(
    image,
    src.x + (x - target.x) * sx,
    src.y + (y - target.y) * sy,
    dw * sx,
    dh * sy,
    x,
    y,
    dw,
    dh
  );
}

export function drawPhoto(ctx, item, image) {
  styledPhoto(ctx, item, image, item.projection ? projectedBase : drawBase);
}
function projectedBase(ctx, item, image) {
  projectPhoto(ctx, item, image, drawBase);
}
function drawBase(ctx, item, image) {
  const {w, h} = item;
  framePath(ctx, item);
  ctx.clip();
  if (item.projection?.imprint?.display) {
    ctx.fillStyle = item.projection.imprint.display;
    ctx.fillRect(0, 0, w, h);
  }
  if (!image) {
    ctx.fillStyle = '#e7e5ef';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#9690a9';
    ctx.lineWidth = Math.min(w, h) * 0.014;
    ctx.beginPath();
    ctx.moveTo(w * 0.37, h * 0.6);
    ctx.lineTo(w * 0.45, h * 0.45);
    ctx.lineTo(w * 0.51, h * 0.54);
    ctx.lineTo(w * 0.55, h * 0.5);
    ctx.lineTo(w * 0.63, h * 0.6);
    ctx.closePath();
    ctx.stroke();
    return;
  }
  ctx.save();
  drawSource(ctx, item, image);
  ctx.restore();
  if (item.vignette) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.scale(w, h);
    const shade = ctx.createRadialGradient(0.5, 0.5, 0.18, 0.5, 0.5, 0.7);
    shade.addColorStop(0, 'rgba(12,6,25,0)');
    shade.addColorStop(1, 'rgba(12,6,25,' + item.vignette + ')');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 1, 1);
    ctx.restore();
  }
  if (item.border) {
    framePath(ctx, item);
    ctx.strokeStyle = item.edgeColor || '#ffffff';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.min(w, h) * item.border * 2;
    ctx.stroke();
  }
}

// Draw into a separate, viewport-sized canvas, never into saved artwork.
// This can show the portion of the source extending beyond the page.
export function cropPreview(canvas, viewer, paper, item, image, scale) {
  canvas.hidden = !item || !image;
  if (canvas.hidden) {
    if (canvas.width !== 1) canvas.width = canvas.height = 1;
    return;
  }
  const screen = viewer.getBoundingClientRect(),
    pos = paper.getBoundingClientRect();
  const density = clamp(
    Math.min(window.devicePixelRatio || 1, 3072 / Math.max(screen.width, screen.height)),
    0.5,
    2
  );
  const width = Math.max(1, Math.ceil(screen.width * density)),
    height = Math.max(1, Math.ceil(screen.height * density));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  Object.assign(canvas.style, {
    width: screen.width + 'px',
    height: screen.height + 'px',
    left: screen.left - pos.left + 'px',
    top: screen.top - pos.top + 'px'
  });
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = 'rgba(20,19,45,.62)';
  ctx.fillRect(0, 0, width, height);
  ctx.scale(density, density);
  ctx.translate(pos.left - screen.left, pos.top - screen.top);
  ctx.scale(scale, scale);
  ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
  ctx.rotate(radians(item.angle));
  ctx.translate(-item.w / 2, -item.h / 2);
  ctx.save();
  ctx.globalAlpha = 0.42;
  drawSource(ctx, item, image, true);
  ctx.restore();
  framePath(ctx, item);
  ctx.clip();
  ctx.clearRect(0, 0, item.w, item.h);
  drawPhoto(ctx, item, image);
  ctx.restore();
}
