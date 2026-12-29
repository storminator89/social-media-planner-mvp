import {campaignOverlay, seasonalAccent} from './motion-accents.js';
// Repeatable particles with a per-page seed. Scrubbing, preview and encoding
// use the same positions and timing without running a simulation in between.
const turn = Math.PI * 2;
const palette = ['#ffbe3e', '#ff6281', '#ffffff', '#76eed3', '#b589ff'];
function random(seed) {
  const v = Math.sin(seed * 328.37 + 146.88) * 45163.36;
  return v - Math.floor(v);
}
function sparkle(ctx, r) {
  ctx.beginPath();
  ctx.moveTo(0, -r);
  for (let i = 0; i < 4; i++) {
    ctx.quadraticCurveTo(0, 0, r * 0.78, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.closePath();
  ctx.fill();
}
function bursts(ctx, width, height, t, seed) {
  const unit = Math.min(width, height);
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const k = i * 7 + seed;
    const u = (t * 0.59 + i * 0.2) % 1;
    if (u > 0.84) continue;
    const ox = width * (0.12 + 0.76 * random(k + 3)),
      oy = height * (0.13 + 0.47 * random(k + 2));
    const radius = unit * (0.12 + 0.12 * random(k));
    ctx.lineWidth = Math.max(1, unit * 0.0027);
    ctx.strokeStyle = ['#ffe992', '#fff8e0', '#ffd885', '#ff9699', '#d6e5ff'][i];
    ctx.globalAlpha = 0.85 * (1 - u / 0.84);
    for (let j = 0; j < 25; j++) {
      const a = (turn * j) / 25 + random(k + 1);
      const speed = radius * (0.6 + 0.7 * random(k * 13 + j));
      const point = v => [
        ox + Math.cos(a) * speed * (1 - Math.exp(-4 * v)),
        oy + Math.sin(a) * speed * (1 - Math.exp(-4 * v)) + v * v * unit * 0.12
      ];
      ctx.beginPath();
      ctx.moveTo(...point(Math.max(0, u - 0.074)));
      ctx.lineTo(...point(u));
      ctx.stroke();
    }
  }
}
export function overlay(ctx, mode, size, seconds, index) {
  if (mode === 'none') return;
  const {width: w, height: h} = size,
    unit = Math.min(w, h),
    t = seconds,
    seed = (index + 1) * 20;
  ctx.save();
  if (seasonalAccent(mode)) campaignOverlay(ctx, mode, w, h, t, seed, random);
  else if (mode === 'fireworks') bursts(ctx, w, h, t, seed);
  else
    for (let i = 0; i < (mode === 'sparkle' ? 25 : 55); i++) {
      const k = seed + 7 * i;
      const z = 0.38 + 0.62 * random(k + 1);
      const v = (random(k + 2) + t * z * (mode === 'confetti' ? 0.37 : 0.21)) % 1;
      const x = (random(k + 3) * 1.1 - 0.05) * w + unit * 0.036 * Math.sin(i + t * (1 + z));
      ctx.save();
      if (mode === 'sparkle') {
        const luminance = Math.max(0, Math.sin(i * 12 + t * (2.3 + z)));
        ctx.translate(random(k + 3) * w, random(k + 4) * h);
        ctx.rotate(0.4 * Math.sin(t + i));
        ctx.fillStyle = i % 2 ? '#ffffff' : '#fff0ac';
        ctx.globalAlpha = luminance * 0.91;
        sparkle(ctx, unit * (0.006 + 0.026 * z) * luminance);
      } else {
        const y = h * (1.12 * v - 0.06);
        ctx.translate(x, y);
        ctx.rotate(i + t * (1.2 + z * 2));
        const r = unit * 0.008 * z;
        ctx.globalAlpha = 0.32 + 0.58 * z;
        if (mode === 'snow') {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(0, 0, 0.62 * r, 0, turn);
          ctx.fill();
        } else if (mode === 'petals') {
          ctx.fillStyle = i % 2 ? '#ffd7dc' : '#fe96b1';
          ctx.beginPath();
          ctx.ellipse(0, 0, r * 1.95, r * (0.65 + 0.33 * Math.cos(t * 3 + i)), 0, 0, turn);
          ctx.fill();
        } else {
          ctx.fillStyle = palette[i % palette.length];
          ctx.scale(Math.cos(t * 5 + i), 1);
          ctx.fillRect(-r, -0.56 * r, 2 * r, r * 1.12);
        }
      }
      ctx.restore();
    }
  ctx.restore();
}
