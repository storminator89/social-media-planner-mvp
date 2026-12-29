// Consider only adjacent objects on the same row or column. Equal distances
// refer to the outside of each rotated bounding box, not to its center.
export function spacingSnap(rect, others, axis, tolerance) {
  if (!(tolerance > 0) || others.length < 2) return;
  const [len, cross, side] = axis === 'x' ? ['w', 'y', 'h'] : ['h', 'x', 'w'];
  const start = b => b[axis],
    end = b => b[axis] + b[len];
  const overlap = b =>
    Math.min(rect[cross] + rect[side], b[cross] + b[side]) - Math.max(rect[cross], b[cross]);
  const row = others.filter(b => overlap(b) >= Math.min(b[side], rect[side]) * 0.34);
  const left = row.filter(b => end(b) <= start(rect) + tolerance).sort((a, b) => end(b) - end(a));
  const right = row.filter(b => start(b) >= end(rect) - tolerance).sort((a, b) => start(a) - start(b));
  let best = tolerance,
    match;
  const test = (a, b, c, delta) => {
    if (Math.abs(delta) >= best || !a || !b || !c) return;
    const shift = box => (box === rect ? delta : 0);
    const line = (u, v) => ({
      from: end(u) + shift(u),
      to: start(v) + shift(v),
      level: (Math.max(u[cross], v[cross]) + Math.min(u[cross] + u[side], v[cross] + v[side])) / 2
    });
    const gaps = [line(a, b), line(b, c)];
    if (gaps.some(g => g.to - g.from < Math.max(1, tolerance * 1.25))) return;
    best = Math.abs(delta);
    match = {axis, gaps, delta};
  };
  const [a, b] = left,
    [d, e] = right;
  if (a && d) test(a, rect, d, (start(d) - end(rect) - (start(rect) - end(a))) / 2);
  if (a && b) test(b, a, rect, start(a) - end(b) - (start(rect) - end(a)));
  if (d && e) test(rect, d, e, start(d) - end(rect) - (start(e) - end(d)));
  return match;
}
