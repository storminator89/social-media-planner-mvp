// Single silent AVC track from a baseline encoder. No file parsing or frame
// reordering. The movie header precedes media so the clip can start immediately.
const u8 = (...parts) => new Uint8Array(parts);
const u16 = n => u8(n >>> 8, n);
const u32 = n => u8(n >>> 24, n >>> 16, n >>> 8, n);
const ascii = value => new TextEncoder().encode(value);
const zeros = n => new Uint8Array(n);
function join(parts) {
  const result = zeros(parts.reduce((sum, p) => sum + p.length, 0));
  let pos = 0;
  for (const p of parts) {
    result.set(p, pos);
    pos += p.length;
  }
  return result;
}
const box = (key, ...parts) => join([u32(parts.reduce((sum, p) => sum + p.length, 8)), ascii(key), ...parts]);
const full = (key, ...parts) => box(key, u32(0), ...parts);
const identity = join([u32(65536), zeros(12), u32(65536), zeros(12), u32(0x40000000)]);
const brand = box('ftyp', ascii('isom'), u32(512), ascii('isomiso2avc1mp41'));
const dataInfo = box('dinf', full('dref', u32(1), box('url ', u32(1))));
const handler = full('hdlr', u32(0), ascii('vide'), zeros(12), ascii('Takt'), u8(0));

export function mp4Clip({width, height, video, config}) {
  const count = video.length;
  if (
    ![width, height].every(x => Number.isInteger(x) && x >= 2 && x <= 1920 && !(x % 2)) ||
    width * height > 1920 * 1080 ||
    count < 1 ||
    count > 3000 ||
    !video[0].key ||
    !(config instanceof Uint8Array) ||
    config.length < 7 ||
    config.length > 65535 ||
    config[0] !== 1 ||
    config[1] !== 66 ||
    video.some((f, i) => f.timestamp !== i * 40000 || !(f.data instanceof Uint8Array) || !f.data.length)
  )
    throw Error('Die MP4-Bildfolge ist unvollständig. Bitte WebM versuchen.');
  const bytes = video.reduce((sum, f) => sum + f.data.length, 0);
  if (bytes > 64 * 1024 * 1024) throw Error('Das Video ist zu groß.');
  const duration = u32(count * 40),
    timescale = u32(1000);
  const movie = full(
    'mvhd',
    zeros(8),
    timescale,
    duration,
    u32(65536),
    u16(256),
    zeros(10),
    identity,
    zeros(24),
    u32(2)
  );
  const track = box(
    'tkhd',
    u32(3),
    zeros(8),
    u32(1),
    u32(0),
    duration,
    zeros(16),
    identity,
    u32(width * 65536),
    u32(height * 65536)
  );
  const media = full('mdhd', zeros(8), timescale, duration, u16(0x55c4), u16(0));
  const entry = box(
    'avc1',
    zeros(6),
    u16(1),
    zeros(16),
    u16(width),
    u16(height),
    u32(72 * 65536),
    u32(72 * 65536),
    u32(0),
    u16(1),
    zeros(32),
    u16(24),
    u16(65535),
    box('avcC', config)
  );
  const keys = video.flatMap((f, i) => (f.key ? [u32(i + 1)] : []));
  const description = full('stsd', u32(1), entry);
  const timing = full('stts', u32(1), u32(count), u32(40));
  const sync = full('stss', u32(keys.length), ...keys);
  const chunkMap = full('stsc', u32(1), u32(1), u32(count), u32(1));
  const sizes = full('stsz', u32(0), u32(count), ...video.map(f => u32(f.data.length)));
  function headers(offset) {
    const chunks = full('stco', u32(1), u32(offset));
    const table = box('stbl', description, timing, sync, chunkMap, sizes, chunks);
    const info = box('minf', box('vmhd', u32(1), zeros(8)), dataInfo, table);
    return box('moov', movie, box('trak', track, box('mdia', media, handler, info)));
  }
  const header = headers(brand.length + headers(0).length + 8);
  return new Blob([brand, header, u32(bytes + 8), ascii('mdat'), ...video.map(f => f.data)], {
    type: 'video/mp4'
  });
}
