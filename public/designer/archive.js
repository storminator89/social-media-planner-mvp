const crcTable = Uint32Array.from({length: 256}, (_, i) => {
  let entry = i;
  for (let bit = 0; bit < 8; bit++) entry = entry & 1 ? 0xedb88320 ^ (entry >>> 1) : entry >>> 1;
  return entry >>> 0;
});
function checksum(bytes) {
  let sum = 0xffffffff;
  for (const byte of bytes) sum = crcTable[(sum ^ byte) & 0xff] ^ (sum >>> 8);
  return (sum ^ 0xffffffff) >>> 0;
}
function words(...values) {
  const bytes = new Uint8Array(values.reduce((n, value) => n + (Array.isArray(value) ? 4 : 2), 0));
  const view = new DataView(bytes.buffer);
  let offset = 0;
  for (const value of values) {
    if (Array.isArray(value)) {
      view.setUint32(offset, value[0], true);
      offset += 4;
    } else {
      view.setUint16(offset, value, true);
      offset += 2;
    }
  }
  return bytes;
}
// Write a standard UTF-8 ZIP (store), shared by PNG/JPEG and spreadsheet export.
// one file at a time and retain Blob slices instead of growing a byte array.
export async function zipFiles(files) {
  const parts = [],
    directory = [];
  let offset = 0,
    bytes = 0;
  for (const file of files) {
    const name = new TextEncoder().encode(file.name);
    const crc = checksum(new Uint8Array(await file.arrayBuffer()));
    const common = [20, 0x800, 0, 0, 33, [crc], [file.size], [file.size], name.length, 0];
    const head = words([0x04034b50], ...common);
    const entry = words([0x02014b50], 20, ...common, 0, 0, 0, [0], [offset]);
    parts.push(head, name, file);
    directory.push(entry, name);
    offset += head.length + name.length + file.size;
    bytes += entry.length + name.length;
  }
  const end = words([0x06054b50], 0, 0, files.length, files.length, [bytes], [offset], 0);
  return new Blob([...parts, ...directory, end], {type: 'application/zip'});
}

// Read only the workbook parts requested by the caller. Never follow a
// path outside the in-memory file or expand unrelated images/attachments.
export async function sheetParts(file) {
  const reject = () => {
    throw Error('Diese Excel-Datei lässt sich nicht lesen. Bitte als XLSX oder CSV speichern.');
  };
  if (file.size > 4 * 1024 * 1024) throw Error('Excel-Dateien dürfen höchstens 4 MB groß sein.');
  if (file.size < 22) reject();
  const data = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(data.buffer);
  const u16 = i => view.getUint16(i, true),
    u32 = i => view.getUint32(i, true);
  let end = data.length - 22;
  while (end >= 0 && end >= data.length - 65557 && u32(end) !== 0x06054b50) end--;
  if (end < 0 || end < data.length - 65557 || end + 22 + u16(end + 20) !== data.length || u32(end + 4) !== 0)
    reject();
  let ptr = u32(end + 16);
  const count = u16(end + 10);
  if (!count || count > 512 || count !== u16(end + 8) || ptr + u32(end + 12) !== end) reject();
  const reader = new TextDecoder('utf-8', {fatal: true});
  const parts = new Map(),
    limit = ptr;
  for (let i = 0; i < count; i++) {
    if (ptr + 46 > end || u32(ptr) !== 0x02014b50) reject();
    const length = u16(ptr + 28),
      next = ptr + 46 + length + u16(ptr + 30) + u16(ptr + 32);
    if (next > end || length > 512) reject();
    const name = reader.decode(data.subarray(ptr + 46, ptr + 46 + length));
    if (parts.has(name)) reject();
    parts.set(name, ptr);
    ptr = next;
  }
  if (ptr !== end) reject();
  return async function read(name, optional = false) {
    const pos = parts.get(name);
    if (pos === undefined && optional) return null;
    if (pos === undefined || u16(pos + 8) & 1) reject();
    const header = u32(pos + 42),
      method = u16(pos + 10),
      len = u32(pos + 20),
      size = u32(pos + 24);
    if (
      header + 30 > limit ||
      u32(header) !== 0x04034b50 ||
      u16(header + 8) !== method ||
      ![0, 8].includes(method)
    )
      reject();
    const start = header + 30 + u16(header + 26),
      offset = start + u16(header + 28);
    if (offset + len > limit || reader.decode(data.subarray(header + 30, start)) !== name) reject();
    if (size > 2 * 1024 * 1024)
      throw Error('Das Tabellenblatt ist zu groß. Bitte nur die benötigten Zeilen als Werte einfügen.');
    let bytes = data.subarray(offset, offset + len);
    if (method === 8) {
      if (typeof DecompressionStream !== 'function')
        throw Error('Bitte die Tabelle kopieren und als Text einfügen.');
      const stream = new Blob([bytes])
        .stream()
        .pipeThrough(new DecompressionStream('deflate-raw'))
        .getReader();
      const target = new Uint8Array(size);
      let n = 0;
      try {
        for (;;) {
          const {value, done} = await stream.read();
          if (done) break;
          if (n + value.length > size) reject();
          target.set(value, n);
          n += value.length;
        }
      } finally {
        await stream.cancel().catch(() => {});
      }
      if (n !== size) reject();
      bytes = target;
    }
    if (bytes.length !== size || checksum(bytes) !== u32(pos + 16)) reject();
    return reader.decode(bytes);
  };
}
