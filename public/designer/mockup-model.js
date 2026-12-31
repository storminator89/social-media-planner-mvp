import {designLimits, inspectDesign} from '../workflows/design-model.mjs';
import {createLayer, clamp} from './layers.js';
import {planeProjection, inverseProjection, projectPoint} from './projection.js';
import {photoPlacement} from './photo-geometry.js';

// The four points are measured in the original stock photo, clockwise.
// Aspect is the physical printing area, independent of camera tilt.
export const scenes = Object.freeze({
  board: {name: 'Aufsteller', area: [258, 224, 866, 224, 835, 1078, 216, 1060], aspect: 7500},
  paper: {name: 'Prospekt', area: [209, 225, 891, 146, 1028, 1101, 271, 1187], aspect: 7071},
  cup: {
    name: 'Becher',
    area: [271, 442, 846, 442, 772, 1088, 341, 1088],
    aspect: 9380,
    curve: 4,
    wrap: 72,
    scale: 84
  },
  bag: {name: 'Stofftasche', area: [222, 576, 876, 565, 891, 1240, 206, 1251], aspect: 10000, scale: 86},
  phone: {
    name: 'Handy',
    area: [304, 90, 791, 81, 791, 1258, 305, 1243],
    aspect: 4200,
    radius: 14,
    solid: true
  },
  can: {
    name: 'Dose',
    area: [360, 286, 741, 286, 741, 1118, 360, 1118],
    aspect: 6500,
    wrap: 85,
    curve: 1,
    scale: 94
  }
});
const W = 1122,
  H = 1402;
const ids = ['mockup-matte', 'mockup-scene', 'mockup-print'];
export const printId = ids[2];
export const sceneSource = key => 'art:mock' + key;
export function currentMockup(page) {
  if (page.template !== 'mockup') return;
  const scene = page.layers.find(l => l.id === ids[1] && l.type === 'photo');
  const print = page.layers.find(l => l.id === printId && l.type === 'photo');
  const key = Object.keys(scenes).find(k => scene?.source === sceneSource(k));
  if (key && print) return {key, print};
}
function rectangle(values) {
  const x = values.filter((_, i) => !(i % 2)),
    y = values.filter((_, i) => i % 2);
  const a = Math.min(...x),
    b = Math.min(...y);
  return {x: a, y: b, w: Math.max(...x) - a, h: Math.max(...y) - b};
}
function frame({width, height}, bounds) {
  // Shift a cover crop where possible. If it would cut off the actual print
  // (e.g. a very wide banner), fill the sides with a softer copy instead.
  const scale = Math.max(width / W, height / H);
  const margin = 0.012;
  const wide = bounds.w * scale > width * (1 - margin * 2) || bounds.h * scale > height * (1 - margin * 2);
  if (wide) {
    const fit = Math.min(width / W, height / H);
    return {x: (width - W * fit) / 2, y: (height - H * fit) / 2, w: W * fit, h: H * fit, wide};
  }
  function offset(size, raw, start, extent) {
    const min = Math.max(size - raw * scale, size * margin - start * scale);
    const max = Math.min(0, size * (1 - margin) - (start + extent) * scale);
    return clamp((size - raw * scale) / 2, min, max);
  }
  return {
    x: offset(width, W, bounds.x, bounds.w),
    y: offset(height, H, bounds.y, bounds.h),
    w: W * scale,
    h: H * scale,
    wide
  };
}
export function printSettings(key, selected = false) {
  const info = scenes[key];
  return {
    mode: selected || info.scale ? 'contain' : 'stretch',
    scale: selected ? 68 : info.scale || 100,
    x: 0.5,
    y: 0.5,
    opacity: 1,
    ink: !info.solid
  };
}
export function smartFit(key, art) {
  const settings = printSettings(key, art?.compact);
  const target = scenes[key];
  if (art?.box) {
    const ratio = ((art.box.w / art.box.h) * 10000) / target.aspect;
    if (ratio < 0.875 || ratio > 1.145) settings.mode = 'contain';
  }
  if (target.solid) settings.display = art?.display || '#181822';
  return settings;
}
export function readPrint(item) {
  return {
    mode: item.projection?.imprint?.stretch ? 'stretch' : item.fit,
    scale: item.projection?.imprint?.scale || 100,
    ...(item.projection?.imprint?.display ? {display: item.projection.imprint.display} : {}),
    x: item.panX,
    y: item.panY,
    opacity: item.opacity,
    ink: item.blend === 'multiply'
  };
}
export function updatePrint(print, settings, key) {
  const {mode, scale, x, y, opacity, ink} = settings;
  const imprint = {scale, aspect: scenes[key].aspect, stretch: mode === 'stretch'};
  if (scenes[key].solid && settings.display) imprint.display = settings.display;
  const projection = {...print.projection, imprint};
  return {
    ...print,
    projection,
    fit: mode === 'cover' ? 'cover' : 'contain',
    panX: x,
    panY: y,
    opacity,
    blend: ink ? 'multiply' : 'normal'
  };
}
export function mockupPage(size, key, source, settings = printSettings(key), alt = '') {
  const scene = scenes[key],
    rect = rectangle(scene.area);
  const {x, y, w, h, wide} = frame(size, rect);
  const background = {source: sceneSource(key), locked: true};
  const layers = [];
  if (wide)
    layers.push(
      createLayer(
        'photo',
        {x: 0, y: 0, w: size.width, h: size.height},
        {...background, id: ids[0], label: 'Hintergrund', blur: 0.74, zoom: 1.15, brightness: 0.68}
      )
    );
  layers.push(createLayer('photo', {x, y, w, h}, {...background, id: ids[1], label: scene.name}));
  const corners = scene.area.map((p, i) =>
    Math.round(10000 * (i % 2 ? (p - rect.y) / rect.h : (p - rect.x) / rect.w))
  );
  const placement = {
    x: x + (rect.x * w) / W,
    y: y + (rect.y * h) / H,
    w: (rect.w * w) / W,
    h: (rect.h * h) / H
  };
  const print = createLayer('photo', placement, {
    id: printId,
    label: 'Aufdruck',
    source,
    radius: scene.radius || 0,
    projection: {corners, curve: scene.curve || 0, wrap: scene.wrap || 0, shade: 0}
  });
  layers.push(updatePrint(print, settings, key));
  return {
    template: 'mockup',
    background: '#faf9f6',
    layers,
    alt: [scene.name, alt].filter(Boolean).join(' · ').slice(0, 500).toWellFormed()
  };
}

// A change of artwork or crop should not erase custom positioning, filters,
// other layers or an individually corrected perspective.
export function reviseMockup(page, replacement, settings) {
  const old = currentMockup(page),
    next = currentMockup(replacement);
  if (!old || !next || old.print.locked) throw Error('Bitte den Aufdruck entsperren.');
  if (old.key === next.key && old.print.projection) {
    const item = updatePrint({...old.print, source: next.print.source}, settings, next.key);
    return {...page, layers: page.layers.map(l => (l === old.print ? item : l))};
  }
  const layers = page.layers.flatMap(l => {
    if (l === old.print) return [next.print];
    if (l.id === ids[1]) return replacement.layers.slice(0, -1);
    return l.id === ids[0] ? [] : [l];
  });
  return {
    ...page,
    layers,
    alt:
      page.alt === scenes[old.key].name || page.alt.startsWith(scenes[old.key].name + ' · ')
        ? replacement.alt
        : page.alt
  };
}
export function checkMockup(data, index, page, replace) {
  const pages = data.pages.slice();
  if (!replace && pages.length >= designLimits.pages)
    throw Error('Alle zehn Seiten belegt. Ein Download ist möglich.');
  pages.splice(index, replace ? 1 : 0, page);
  inspectDesign({...data, pages});
}
export function applyMockup(s, index, page, replace = false) {
  checkMockup(s.data, index, page, replace);
  s.change(data => data.pages.splice(index, replace ? 1 : 0, page), {
    index,
    event: 'page',
    select: [printId]
  });
}

// Convert pointer travel on the photographed surface into an image crop.
export function dragPrint(item, box, from, to) {
  const {w, h, x, y, projection} = item;
  const reverse = inverseProjection(planeProjection(projection.corners));
  const r = (-item.angle * Math.PI) / 180,
    cos = Math.cos(r),
    sin = Math.sin(r);
  function uv(point) {
    const dx = point.x - x - w / 2,
      dy = point.y - y - h / 2;
    const pos = projectPoint(reverse, 0.5 + (cos * dx - sin * dy) / w, 0.5 + (sin * dx + cos * dy) / h);
    const angle = (Math.PI * projection.wrap) / 200,
      bend = projection.curve / 100;
    return {
      x: angle ? 0.5 + (0.5 * Math.asin(clamp((2 * pos.x - 1) * Math.sin(angle), -1, 1))) / angle : pos.x,
      y: (pos.y - Math.max(0, -bend) - 4 * pos.x * (1 - pos.x) * bend) / (1 - Math.abs(bend))
    };
  }
  const a = uv(from),
    b = uv(to),
    placement = photoPlacement(item, box);
  function pan(start, delta, k) {
    if (!Number.isFinite(delta) || Math.abs(k) < 0.01) return start;
    return clamp(start + delta / k, 0, 1);
  }
  return {
    x: pan(item.panX, (b.x - a.x) * w * (item.flip ? -1 : 1), placement.dx),
    y: pan(item.panY, (b.y - a.y) * h * (item.flipY ? -1 : 1), placement.dy)
  };
}
