import {vectorLimits} from '../workflows/design-model.mjs';
// Work with finite coordinates only. Nothing here evaluates path strings
// in the browser or embeds the imported document in the page.
export function vectorFailure() {
  throw Error('Die SVG enthält eine ungültige Form oder zu viele Punkte.');
}
export function numericList(source) {
  const r = numberStream(source),
    list = [];
  while (r.peek()) {
    if (list.length > vectorLimits.knots * 2) vectorFailure();
    list.push(r.read());
  }
  return list;
}
function numberStream(source) {
  if (typeof source !== 'string') vectorFailure();
  const number = /[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][-+]?\d+)?/y;
  let i = 0;
  function peek() {
    while (i < source.length && /[ ,\r\n\t]/.test(source[i])) i++;
    return source[i] || '';
  }
  function read() {
    peek();
    number.lastIndex = i;
    const match = number.exec(source);
    if (!match || match[0].length > 40) vectorFailure();
    i = number.lastIndex;
    const v = Number(match[0]);
    if (!Number.isFinite(v) || Math.abs(v) > 1e7) vectorFailure();
    return v;
  }
  function flag() {
    if (!['0', '1'].includes(peek())) vectorFailure();
    return Number(source[i++]);
  }
  return {peek, read, flag, letter: () => source[i++]};
}

// SVG endpoint-parameterised elliptical arcs converted to cubic spans
// of at most 90 degrees. Close the final segment at the exact endpoint.
function arc(from, x, y, rx, ry, degrees, large, sweep, add) {
  const [x0, y0] = from;
  if (x === x0 && y === y0) return;
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (!rx || !ry) return add(x, y);
  const angle = (degrees * Math.PI) / 180,
    c = Math.cos(angle),
    s = Math.sin(angle);
  const a = (c * (x0 - x) + s * (y0 - y)) / 2,
    b = (-s * (x0 - x) + c * (y0 - y)) / 2;
  const norm = Math.hypot(a / rx, b / ry);
  if (!Number.isFinite(norm) || !norm) vectorFailure();
  if (norm > 1) {
    rx *= norm;
    ry *= norm;
  }
  const u = a / rx,
    v = b / ry;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, 1 / (u * u + v * v) - 1));
  const mx = k * v,
    my = -k * u;
  const start = Math.atan2(v - my, u - mx);
  let span = Math.atan2(-v - my, -u - mx) - start;
  if (!sweep && span > 0) span -= Math.PI * 2;
  if (sweep && span < 0) span += Math.PI * 2;
  if (!Number.isFinite(span)) vectorFailure();
  const n = Math.max(1, Math.ceil(Math.abs(span) / (Math.PI / 2))),
    step = span / n;
  const scale = (4 / 3) * Math.tan(step / 4);
  function at(angle, t) {
    const px = (mx + Math.cos(angle) - t * Math.sin(angle)) * rx,
      py = (my + Math.sin(angle) + t * Math.cos(angle)) * ry;
    return [(x + x0) / 2 + c * px - s * py, (y + y0) / 2 + s * px + c * py];
  }
  for (let i = 0; i < n; i++) {
    const a = start + i * step,
      b = start + (i + 1) * step;
    const [ex, ey] = i === n - 1 ? [x, y] : at(b, 0);
    add(ex, ey, at(a, scale), at(b, -scale));
  }
}

export function readPath(source) {
  const r = numberStream(source),
    paths = [];
  let x = 0,
    y = 0,
    firstX = 0,
    firstY = 0,
    last = '',
    cmd = '',
    control = null,
    path = null,
    n = 0;
  const reflect = () => [2 * x - control[0], 2 * y - control[1]];
  function move(a, b) {
    path = {closed: false, knots: [a, b, a, b, a, b]};
    firstX = x = a;
    firstY = y = b;
    paths.push(path);
    if (++n > vectorLimits.knots || paths.length > vectorLimits.paths) vectorFailure();
  }
  function add(a, b, out = [x, y], incoming = [a, b]) {
    if (!path) vectorFailure();
    if (path.closed) move(x, y);
    if (++n > vectorLimits.knots) vectorFailure();
    const k = path.knots;
    k[k.length - 2] = out[0];
    k[k.length - 1] = out[1];
    k.push(a, b, ...incoming, a, b);
    x = a;
    y = b;
  }
  while (r.peek()) {
    if (/[a-z]/i.test(r.peek())) cmd = r.letter();
    if (!cmd) vectorFailure();
    const op = cmd.toUpperCase(),
      relative = cmd !== op,
      dx = relative ? x : 0,
      dy = relative ? y : 0;
    if (op !== 'M' && !path) vectorFailure();
    const X = () => r.read() + dx,
      Y = () => r.read() + dy;
    if (op === 'M') {
      move(X(), Y());
      cmd = relative ? 'l' : 'L';
    } else if (op === 'L') add(X(), Y());
    else if (op === 'H') add(X(), y);
    else if (op === 'V') add(x, Y());
    else if (op === 'Z') {
      if (path.closed) vectorFailure();
      path.closed = true;
      const k = path.knots;
      if (k.length >= 18 && firstX === x && firstY === y) {
        k[2] = k.at(-4);
        k[3] = k.at(-3);
        k.length -= 6;
      }
      x = firstX;
      y = firstY;
      cmd = '';
    } else if (op === 'C' || op === 'S') {
      const a = op === 'C' ? [X(), Y()] : last === 'C' || last === 'S' ? reflect() : [x, y];
      control = [X(), Y()];
      add(X(), Y(), a, control);
    } else if (op === 'Q' || op === 'T') {
      control = op === 'Q' ? [X(), Y()] : last === 'Q' || last === 'T' ? reflect() : [x, y];
      const a = X(),
        b = Y(),
        [cx, cy] = control;
      add(a, b, [(x + 2 * cx) / 3, (y + 2 * cy) / 3], [(a + 2 * cx) / 3, (b + 2 * cy) / 3]);
    } else if (op === 'A') {
      const rx = r.read(),
        ry = r.read(),
        theta = r.read(),
        large = r.flag(),
        sweep = r.flag();
      arc([x, y], X(), Y(), rx, ry, theta, large, sweep, add);
    } else vectorFailure();
    last = op;
  }
  const result = paths.filter(p => p.knots.length >= 12);
  if (!result.length) vectorFailure();
  return result;
}

export const identity = [1, 0, 0, 1, 0, 0];
export function product([a, b, c, d, e, f], [u, v, w, x, y, z]) {
  const data = [
    a * u + c * v,
    b * u + d * v,
    a * w + c * x,
    b * w + d * x,
    a * y + c * z + e,
    b * y + d * z + f
  ];
  if (data.some(k => !Number.isFinite(k) || Math.abs(k) > 1e8)) vectorFailure();
  return data;
}
export function transformList(source = '') {
  let m = identity;
  const call = /([a-zA-Z]+)\s*\(([^()]*)\)/y;
  let i = 0;
  while (i < source.length) {
    if (/[\s,]/.test(source[i])) {
      i++;
      continue;
    }
    call.lastIndex = i;
    const match = call.exec(source);
    if (!match) vectorFailure();
    const fn = match[1],
      values = numericList(match[2]),
      n = values.length;
    const [x, y, z] = values;
    if (fn === 'translate' && [1, 2].includes(n)) m = product(m, [1, 0, 0, 1, x, y ?? 0]);
    else if (fn === 'scale' && [1, 2].includes(n)) m = product(m, [x, 0, 0, y ?? x, 0, 0]);
    else if (fn === 'matrix' && n === 6) m = product(m, values);
    else if (fn === 'rotate' && (n === 1 || n === 3)) {
      const a = (x * Math.PI) / 180,
        s = Math.sin(a),
        c = Math.cos(a);
      if (n === 3) m = product(m, [1, 0, 0, 1, y, z]);
      m = product(m, [c, s, -s, c, 0, 0]);
      if (n === 3) m = product(m, [1, 0, 0, 1, -y, -z]);
    } else if ((fn === 'skewX' || fn === 'skewY') && n === 1) {
      const t = Math.tan((x * Math.PI) / 180);
      m = product(m, fn === 'skewX' ? [1, 0, t, 1, 0, 0] : [1, t, 0, 1, 0, 0]);
    } else vectorFailure();
    i = call.lastIndex;
  }
  return m;
}

export function transformed(paths, [a, b, c, d, e, f]) {
  return paths.map(({knots, closed}) => {
    const k = [];
    for (let i = 0; i < knots.length; i += 2) {
      const x = knots[i],
        y = knots[i + 1];
      k.push(a * x + c * y + e, b * x + d * y + f);
    }
    if (k.some(v => !Number.isFinite(v) || Math.abs(v) > 1e9)) vectorFailure();
    return {knots: k, closed};
  });
}
