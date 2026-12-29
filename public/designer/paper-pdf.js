import {cropLines} from './paper-layout.js';

// A self-contained, image-only PDF. Every photo, font, overlay and chart
// is flattened by the existing renderer. No markup or external actions.
function pt(mm) {
  if (!Number.isFinite(mm)) throw Error('Das Seitenformat ist ungültig.');
  return String(Number(((mm * 72) / 25.4).toFixed(4)));
}
const list = values => values.map(pt).join(' ');
const encode = new TextEncoder();
const unicode = value => {
  const chars = String(value).toWellFormed();
  let s = 'feff';
  for (let i = 0; i < chars.length; i++) s += chars.charCodeAt(i).toString(16).padStart(4, '0');
  return '<' + s + '>';
};
function rect(r, h) {
  return list([r.x, h - r.y - r.h, r.x + r.w, h - r.y]);
}
function placement(r, h, draw = false) {
  const x = r.x,
    y = h - r.y - r.h;
  return list(draw ? [r.w, 0, 0, r.h, x, y] : [x, y, r.w, r.h]);
}
function streamContent(plan, sheet, ids) {
  const commands = [];
  for (const {clip, image, index} of sheet) {
    commands.push(
      'q',
      placement(clip, plan.h) + ' re W n',
      placement(image, plan.h, true) + ' cm',
      '/I' + ids.get(index) + ' Do',
      'Q'
    );
  }
  const lines = cropLines(plan, sheet);
  if (lines.length) {
    commands.push('q 0.3 w 0.1 G');
    for (const [x, y, a, b] of lines)
      commands.push(list([x, plan.h - y]) + ' m ' + list([a, plan.h - b]) + ' l');
    commands.push('S Q');
  }
  return encode.encode(commands.join('\n') + '\n');
}
export function catalogPdf(title, plan, assets) {
  const chunks = [],
    offsets = [],
    ids = new Map();
  let bytes = 0;
  function add(value) {
    const part = typeof value === 'string' ? encode.encode(value) : value;
    bytes += part instanceof Blob ? part.size : part.byteLength;
    if (bytes > 120 * 1024 * 1024) throw Error('PDF zu groß. Bitte Kompakt oder weniger Seiten wählen.');
    chunks.push(part);
  }
  function object(id, body, stream) {
    offsets[id] = bytes;
    add(id + ' 0 obj\n<< ' + body);
    if (stream) {
      add(' /Length ' + (stream instanceof Blob ? stream.size : stream.byteLength) + ' >>\nstream\n');
      add(stream);
      add('\nendstream');
    } else add(' >>');
    add('\nendobj\n');
  }
  add('%PDF-1.4\n%');
  add(new Uint8Array([0xe2, 0xe3, 0xcf, 0xd3, 10]));
  object(1, '/Type /Catalog /Pages 2 0 R /ViewerPreferences << /DisplayDocTitle true >>');
  object(3, '/Title ' + unicode(title) + ' /Creator (Takt)');
  let id = 4;
  const used = new Set(plan.sheets.flat().map(s => s.index));
  for (const index of used) {
    const source = assets.get(index);
    if (
      !source ||
      !(source.blob instanceof Blob) ||
      source.blob.type !== 'image/jpeg' ||
      !source.blob.size ||
      ![source.width, source.height].every(n => Number.isSafeInteger(n) && n >= 1 && n <= 5400)
    )
      throw Error('Ein Bild für das PDF fehlt.');
    ids.set(index, id);
    object(
      id++,
      '/Type /XObject /Subtype /Image /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Width ' +
        source.width +
        ' /Height ' +
        source.height,
      source.blob
    );
  }
  const boxes =
    '/MediaBox [0 0 ' +
    list([plan.w, plan.h]) +
    '] /TrimBox [' +
    rect(plan.trim, plan.h) +
    '] /BleedBox [' +
    rect(plan.bleed, plan.h) +
    ']';
  const kids = [];
  for (const sheet of plan.sheets) {
    const content = id++;
    object(content, '', streamContent(plan, sheet, ids));
    const links = Array.from(
      new Set(sheet.map(s => ids.get(s.index))),
      n => '/I' + n + ' ' + n + ' 0 R'
    ).join(' ');
    kids.push(id + ' 0 R');
    object(
      id++,
      '/Type /Page /Parent 2 0 R ' +
        boxes +
        ' /Resources << /XObject << ' +
        links +
        ' >> >> /Contents ' +
        content +
        ' 0 R'
    );
  }
  object(2, '/Type /Pages /Count ' + kids.length + ' /Kids [' + kids.join(' ') + ']');
  const xref = bytes;
  add('xref\n0 ' + id + '\n0000000000 65535 f \n');
  for (let i = 1; i < id; i++) add(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
  add('trailer\n<< /Size ' + id + ' /Root 1 0 R /Info 3 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  return new Blob(chunks, {type: 'application/pdf'});
}
