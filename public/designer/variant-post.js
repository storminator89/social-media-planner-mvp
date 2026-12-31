import {designFormats} from '../workflows/design-formats.mjs';
import {BLUESKY_MAX_IMAGES} from '../data-client/planner-targets.mjs';
import {suggestedAlt} from './market.js';
import {formatTitle} from './ui.js';
import {checkCodes} from './qr-paint.js';
import {createOutputs} from './output.js';

const manual = new Set(['youtube', 'tiktok', 'threads', 'mastodon', 'reddit', 'x']);
const imageFormats = designFormats.filter(
  size => size.usage === 'post' || ['youtube-community', 'tiktok-photo', 'tiktok-square'].includes(size.id)
);
const single = new Set(['facebook', 'instagram', 'pinterest', 'linkedin', 'youtube']);
export const formatsForChannel = id => imageFormats.filter(size => size.platform === id);
export const channelLimit = id =>
  single.has(id) ? 1 : id === 'bluesky' ? BLUESKY_MAX_IMAGES : ['mastodon', 'x'].includes(id) ? 4 : 10;
export const channelType = (id, type) => (id !== 'instagram' && type === 'image/png' ? type : 'image/jpeg');

export function postChoices(host, chosen, indices) {
  const locked = host.inEditor && !!host.channels?.length;
  const enabled = host.postingChannels || [];
  const eligible = imageFormats.filter(size => enabled.includes(size.platform));
  const options = [...new Set(eligible.map(size => size.platform))];
  const sizes = chosen.filter(size => eligible.some(s => s.id === size.id));
  const targets = locked ? host.channels : [...new Set(sizes.map(s => s.platform))];
  function row(id) {
    if (!options.includes(id)) throw Error('Kanal nicht verfügbar.');
    const size = sizes.find(s => s.platform === id) || formatsForChannel(id)[0];
    const max = channelLimit(id);
    return {
      id,
      size,
      max,
      manual: manual.has(id),
      pages: indices.slice(0, indices.length <= max ? indices.length : 1)
    };
  }
  const available =
    !host.replacing &&
    !!indices.length &&
    targets.length <= 8 &&
    targets.every(id => options.includes(id)) &&
    !!targets.length &&
    chosen.some(size => imageFormats.some(s => s.id === size.id));
  return {
    available,
    locked,
    options,
    row,
    rows: available ? targets.map(row) : [],
    excluded: chosen.filter(s => !targets.some(id => id === s.platform && sizes.includes(s)))
  };
}

export function togglePostPage(row, index) {
  if (row.max === 1) return [index];
  if (row.pages.includes(index))
    return row.pages.length === 1 ? row.pages : row.pages.filter(i => i !== index);
  if (row.pages.length >= row.max) return row.pages;
  return [...row.pages, index].sort((a, b) => a - b);
}

export function postJobs(rows, indices, shelf, type, descriptions) {
  if (!rows.length || rows.length > 8 || new Set(rows.map(r => r.id)).size !== rows.length)
    throw Error('Wähle bis zu acht Kanäle.');
  return rows.map(({id, size, pages}) => {
    const format = formatsForChannel(id).find(s => s.id === size.id);
    // 'indices' are page numbers in the original, outputs link to the
    // positions in the (possibly much smaller) saved format copy.
    const positions = pages.map(i => indices.indexOf(i));
    if (
      !format ||
      !pages.length ||
      pages.length > channelLimit(id) ||
      positions.some((n, i) => n < 0 || (i > 0 && n <= positions[i - 1]))
    )
      throw Error('Seitenauswahl prüfen.');
    const label = formatTitle(format);
    const data = shelf.document(format, label);
    const alts = data.pages.map((page, i) =>
      (descriptions?.[i] ?? (page.alt || suggestedAlt(page, data.name))).replace(/\s+/g, ' ').trim()
    );
    if (positions.some(i => !alts[i])) throw Error('Bitte Alternativtexte ergänzen.');
    for (const i of positions) checkCodes(data.pages[i], indices[i]);
    return {
      id,
      size: format,
      label,
      data,
      options: {type: channelType(id, type), indices: positions, alts, channels: [id], download: false}
    };
  });
}

export async function savePostImages(
  ctx,
  {rows, indices, shelf, type, alts},
  progress,
  create = createOutputs
) {
  const {library, pictures, host} = ctx;
  const jobs = postJobs(rows, indices, shelf, type, alts);
  const ids = jobs.map(job => job.id);
  if (
    !ids.every(id => host.postingChannels.includes(id)) ||
    (host.inEditor && host.channels.length && JSON.stringify(ids) !== JSON.stringify(host.channels))
  )
    throw Error('Kanäle geändert. Bitte die Auswahl erneut öffnen.');
  for (const job of jobs) for (const i of job.options.indices) await pictures.page(job.data.pages[i]);
  // A copy from a previous attempt may already be open in a second tab.
  // Never label a new render as an output of a different version.
  for (const {size} of jobs)
    if (shelf.done(size)) {
      const receipt = shelf.receipt(size);
      const latest = await library.get(receipt.id);
      if (latest.version !== receipt.version)
        throw Error('Eine Kopie wurde verändert. Bitte öffne die Formate erneut.');
    }
  await shelf.save(library, jobs, (n, total) => progress('Kopie ' + n + ' von ' + total));
  const output = [];
  const total = jobs.reduce((n, j) => n + j.options.indices.length, 0);
  let count = 0;
  for (const {id, size, data, options} of jobs) {
    const entry = {...shelf.receipt(size), data};
    const list = await create({...ctx, s: {entry}}, options, () =>
      progress('Bild ' + ++count + ' von ' + total)
    );
    if (list.length !== options.indices.length) throw Error('Bilder unvollständig. Bitte erneut versuchen.');
    output.push([id, list]);
  }
  return Object.fromEntries(output);
}
