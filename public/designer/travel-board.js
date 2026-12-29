import {paint} from './render.js';
import {centerOf, pathPoints, travelTable, atDistance} from './travel.js';

export function controlAt(points, p, margin) {
  let index = -1,
    best = margin;
  for (const [i, v] of points.entries()) {
    const d = Math.hypot(p.x - v.x, p.y - v.y);
    if (d < best) {
      best = d;
      index = i;
    }
  }
  return index;
}
export function lineAt(table, p, margin) {
  if (!table) return null;
  let result = null,
    best = margin;
  const {samples} = table;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1],
      b = samples[i],
      dx = b.x - a.x,
      dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    const x = a.x + dx * t,
      y = a.y + dy * t,
      d = Math.hypot(p.x - x, p.y - y);
    if (d < best) {
      best = d;
      result = {x, y, index: b.index + 1};
    }
  }
  return result;
}

export function travelBoard(canvas, {page, box, pictures, size}, scale) {
  const base = document.createElement('canvas');
  paint(base, page, size, pictures, {maxSide: Math.round(Math.max(size.width, size.height) * scale)});
  const g = canvas.getContext('2d', {alpha: false});
  const home = centerOf(box);
  function reset() {
    g.resetTransform();
    g.fillStyle = 'white';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(base, 0, 0, canvas.width, canvas.height);
    g.scale(canvas.width / size.width, canvas.height / size.height);
    g.lineCap = 'round';
    g.lineJoin = 'round';
  }
  function doodle(list, u) {
    if (!list.length) return;
    g.beginPath();
    g.moveTo(list[0].x, list[0].y);
    for (const p of list.slice(1)) g.lineTo(p.x, p.y);
    g.strokeStyle = '#ffffffed';
    g.lineWidth = 5 * u;
    g.stroke();
    g.strokeStyle = '#6745ea';
    g.lineWidth = 2.7 * u;
    g.stroke();
  }
  function outline(path, focus, stroke) {
    const u = size.width / Math.max(1, canvas.getBoundingClientRect().width);
    reset();
    g.save();
    g.setLineDash([6 * u, 5 * u]);
    g.strokeStyle = '#ffffffdd';
    g.lineWidth = 2.5 * u;
    g.strokeRect(box.x, box.y, box.w, box.h);
    g.strokeStyle = '#6b4ae8';
    g.lineWidth = 1.5 * u;
    g.strokeRect(box.x, box.y, box.w, box.h);
    g.restore();
    if (stroke) {
      doodle(stroke, u);
      return;
    }
    const table = travelTable(path, size);
    if (table) {
      g.save();
      g.translate(home.x, home.y);
      doodle(table.samples, u);
      if (table.length > u * 36) {
        const p = atDistance(table, 0.61);
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.heading);
        g.beginPath();
        g.moveTo(-7 * u, -5 * u);
        g.lineTo(1 * u, 0);
        g.lineTo(-7 * u, 5 * u);
        g.lineWidth = 5.5 * u;
        g.strokeStyle = 'white';
        g.stroke();
        g.lineWidth = 3 * u;
        g.strokeStyle = '#6745ea';
        g.stroke();
        g.restore();
      }
      g.restore();
    }
    const pts = pathPoints(path.points, size, home);
    if (!pts.length || controlAt(pts, home, 12 * u) < 0) {
      g.beginPath();
      g.moveTo(home.x - 6 * u, home.y);
      g.lineTo(home.x + 6 * u, home.y);
      g.moveTo(home.x, home.y - 6 * u);
      g.lineTo(home.x, home.y + 6 * u);
      g.strokeStyle = '#fff';
      g.lineWidth = 4 * u;
      g.stroke();
      g.strokeStyle = '#442cbb';
      g.lineWidth = 2.4 * u;
      g.stroke();
    }
    for (const i of pts.map((_, i) => i).sort((a, b) => Number(a === focus) - Number(b === focus))) {
      const p = pts[i],
        start = i === 0,
        active = i === focus;
      const r = (active ? 7 : start ? 6 : pts.length > 18 ? 3.5 : 5) * u;
      g.beginPath();
      g.arc(p.x, p.y, r, 0, Math.PI * 2);
      g.lineWidth = 3.5 * u;
      g.strokeStyle = 'white';
      g.stroke();
      g.fillStyle = active ? '#6344ec' : start ? '#151435' : 'white';
      g.fill();
      g.strokeStyle = '#6141d6';
      g.lineWidth = 1.7 * u;
      g.stroke();
      if (start || active) {
        g.fillStyle = 'white';
        g.beginPath();
        g.arc(p.x, p.y, 2 * u, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  return {
    outline,
    close() {
      base.width = base.height = 1;
    }
  };
}
