// Time-based artwork. No system emoji, fonts, downloads or random state
// are needed to reproduce an individual frame.
const turn = Math.PI * 2;
function point(c, x, y, r) {
  c.beginPath();
  c.arc(x, y, r, 0, turn);
  c.fill();
}
function heart(c) {
  c.beginPath();
  c.moveTo(0, 0.92);
  c.bezierCurveTo(-2, -0.48, -0.64, -1.47, 0, -0.55);
  c.bezierCurveTo(0.64, -1.47, 2, -0.48, 0, 0.92);
  c.fill();
}
function leaf(c) {
  c.beginPath();
  c.moveTo(0, -1);
  c.bezierCurveTo(1, -0.28, 0.6, 0.73, 0, 0.8);
  c.bezierCurveTo(-0.55, 0.6, -0.9, -0.08, 0, -1);
  c.fill();
  c.beginPath();
  c.moveTo(0, 1.18);
  c.quadraticCurveTo(-0.12, 0.32, 0, -0.66);
  c.strokeStyle = '#6b3119';
  c.lineWidth = 0.066;
  c.stroke();
}
function flower(c) {
  c.fillStyle = '#fffbec';
  for (let i = 0; i < 8; i++) {
    c.beginPath();
    c.ellipse(0, -0.57, 0.22, 0.46, 0, 0, turn);
    c.fill();
    c.rotate(turn / 8);
  }
  c.fillStyle = '#ffb92c';
  point(c, 0, 0, 0.35);
}
function star(c) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (turn * i) / 10,
      r = i % 2 ? 0.42 : 1;
    c.lineTo(Math.sin(a) * r, -Math.cos(a) * r);
  }
  c.closePath();
  c.lineWidth = 0.15;
  c.lineJoin = 'round';
  c.strokeStyle = c.fillStyle;
  c.stroke();
}
function check(c) {
  c.beginPath();
  c.moveTo(0, -1);
  c.lineTo(0.52, 0);
  c.lineTo(0, 1);
  c.lineTo(-0.52, 0);
  c.closePath();
  c.fill();
}
function egg(c) {
  c.beginPath();
  c.moveTo(0, -1);
  c.bezierCurveTo(-0.7, -1, -1.27, 1, 0, 1);
  c.bezierCurveTo(1.27, 1, 0.7, -1, 0, -1);
  c.fill();
  c.clip();
  c.strokeStyle = '#fff9ec';
  c.lineWidth = 0.2;
  c.beginPath();
  c.moveTo(-1, -0.2);
  for (let i = 0; i < 6; i++) c.lineTo(-0.8 + 0.36 * i, i % 2 ? -0.25 : 0.16);
  c.stroke();
  c.fillStyle = '#fff9ec';
  point(c, 0, 0.5, 0.13);
}
function bubble(c) {
  c.strokeStyle = c.fillStyle;
  c.lineWidth = 0.085;
  c.beginPath();
  c.arc(0, 0, 0.97, 0, turn);
  c.stroke();
  c.beginPath();
  c.arc(0, 0, 0.75, 3.55, 4.35);
  c.lineWidth = 0.17;
  c.lineCap = 'round';
  c.stroke();
}
function bat(c, i, t) {
  point(c, 0, 0.03, 0.35);
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(0.31, -0.58);
    c.lineTo(0.25, 0);
    c.fill();
    c.rotate(0.55 * Math.cos(t * 10 + i));
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(0.85, -0.95, 1.9, -0.68);
    c.quadraticCurveTo(1.45, -0.33, 1.45, 0.17);
    c.quadraticCurveTo(1, 0, 0.83, 0.4);
    c.quadraticCurveTo(0.49, 0.18, 0, 0.26);
    c.fill();
    c.restore();
  }
}
function ember(c) {
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, '#fffada');
  g.addColorStop(0.31, '#ffb341');
  g.addColorStop(1, '#ff450000');
  c.fillStyle = g;
  c.scale(1, 1.75);
  point(c, 0, 0, 1);
}
const accents = {
  hearts: [heart, ['#f42861', '#ff8193', '#ffcccb', '#fff2eb'], 21, 1, 0.012],
  flowers: [flower, ['#fffef9'], 15, -1, 0.014],
  eggs: [egg, ['#d578cf', '#ffa544', '#40b68f', '#87a6ff'], 14, -1, 0.015],
  leaves: [leaf, ['#bc271b', '#dc510b', '#efa531', '#bb661c'], 22, -1, 0.019],
  bubbles: [bubble, ['#fff8c3', '#ffe8a0', '#ffffff'], 26, 1, 0.011],
  checks: [check, ['#248edb', '#fffff7', '#58c5f6'], 26, -1, 0.015],
  notes: [star, ['#ffdb2b', '#fc9a46', '#faf2b1', '#86c8ff'], 18, 0, 0.016],
  bats: [bat, ['#251432', '#180e21', '#6c318e'], 13, 1, 0.016],
  embers: [ember, ['#ffb72e'], 41, 1, 0.007]
};
export const seasonalAccent = mode => Object.hasOwn(accents, mode) || mode === 'sunbeam' || mode === 'glow';
export function campaignOverlay(c, mode, w, h, t, seed, rnd) {
  const unit = Math.min(w, h);
  if (mode === 'glow') {
    const pos = ((t * 0.49 + 0.05) % 1) * 1.95 - 0.52;
    const beam = w * pos;
    const g = c.createLinearGradient(beam, 0, beam + unit * 0.29, unit * 0.1);
    for (const [at, value] of [
      [0, 0],
      [0.4, 0.045],
      [0.69, 0.2],
      [0.76, 0.14],
      [0.8, 0.24],
      [1, 0]
    ])
      g.addColorStop(at, 'rgba(249,255,220,' + value + ')');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    return;
  }
  if (mode === 'sunbeam') {
    c.globalCompositeOperation = 'screen';
    const x = w * (0.59 + 0.42 * Math.cos(t * 0.98)),
      y = h * (0.045 + 0.042 * Math.sin(t * 0.8));
    const g = c.createRadialGradient(x, y, 0, x, y, unit * 0.74);
    g.addColorStop(0, '#fff8a690');
    g.addColorStop(0.28, '#ffbd6650');
    g.addColorStop(1, '#ffab4700');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 5; i++) {
      const a = 1 + i * 0.36;
      c.fillStyle = i % 2 ? '#f9d57032' : '#cce8ff22';
      point(c, x + (w * 0.5 - x) * a, y + h * 0.22 * a, unit * (0.017 + rnd(seed + i) * 0.04));
    }
    return;
  }
  const [draw, inks, n, direction, radius] = accents[mode];
  for (let i = 0; i < n; i++) {
    const k = i * 12 + seed;
    const z = 0.4 + 0.6 * rnd(k + 9);
    const v = (rnd(k + 6) + t * z * (mode === 'embers' ? 0.42 : 0.235)) % 1;
    const side = i % 2 ? 1 : -1;
    // Weight larger accents towards the outside of the frame.
    const edge = 0.018 + (0.125 + 0.33 * (1 - z)) * rnd(k + 1);
    const x = (side > 0 ? 1 - edge : edge) * w + unit * 0.033 * Math.sin(t * (z + 1) + i);
    const y = h * (direction === 0 ? rnd(k + 8) : 1.12 * (direction === 1 ? 1 - v : v) - 0.06);
    const pulse = direction === 0 ? 0.35 + 0.65 * Math.sin(i + 2 * t) ** 2 : 1;
    c.save();
    c.translate(x, y);
    const r = radius * unit * z * pulse;
    c.scale(r, r);
    c.rotate(
      mode === 'bats' || mode === 'embers'
        ? 0.25 * Math.sin(t * 2 + i)
        : direction === 1
          ? 0.4 * Math.cos(i + t * 2)
          : t * (z + 1) + i
    );
    if (mode === 'leaves' || mode === 'checks') c.scale(0.65 + 0.35 * Math.cos(t * 4 + i), 1);
    c.globalAlpha = pulse * (0.29 + z * 0.65);
    c.fillStyle = inks[i % inks.length];
    draw(c, i, t);
    c.restore();
  }
}
