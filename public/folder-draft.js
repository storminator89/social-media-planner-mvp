import {prepareImageBatch} from './composer-image-batch.js';
import {prepareComposerVideo} from './composer-video.js';

const imageTypes = {jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp'};
const videoTypes = {mp4: 'video/mp4', webm: 'video/webm'};

async function readText(file, limit) {
  if (!file) return '';
  if (file.size > limit * 4 + 3) throw Error(file.name + ' ist zu lang.');
  let text;
  try {
    text = new TextDecoder('utf-8', {fatal: true}).decode(await file.arrayBuffer());
  } catch {
    throw Error(file.name + ' muss als UTF-8 gespeichert sein.');
  }
  if (text.length > limit || text.includes('\u0000')) throw Error(file.name + ' enthält zu viel Text oder ungültige Zeichen.');
  return text;
}

export async function readFolderDraft(files, {
  current = () => true, prepareImages = prepareImageBatch, prepareVideo = prepareComposerVideo
} = {}) {
  const selected = Array.from(files);
  if (!selected.length || selected.length > 128) throw Error('Wähle einen Beitragsordner mit höchstens 128 Dateien.');
  const folder = selected[0].webkitRelativePath.split('/')[0];
  const direct = [];
  for (const file of selected) {
    const parts = file.webkitRelativePath.split('/');
    if (parts[0] !== folder || !folder || parts.length < 2) throw Error('Wähle genau einen Beitragsordner.');
    if (parts.length === 2) direct.push(file);
  }
  const byName = (a, b) => a.name.localeCompare(b.name, 'de-DE', {numeric: true}) || a.name.localeCompare(b.name);
  direct.sort(byName);
  const caption = direct.find(file => file.name === 'post.md') ?? direct.find(file => file.name === 'caption.txt');
  const altFile = direct.find(file => file.name === 'alt_text.txt');
  const format = file => file.name.split('.').at(-1).toLowerCase();
  const videos = direct.filter(file => Object.hasOwn(videoTypes, format(file)));
  const images = direct.filter(file => Object.hasOwn(imageTypes, format(file)));
  if (videos.length > 1) throw Error('Lege für jedes Video einen eigenen Beitragsordner an.');
  if (!videos.length && images.length > 10) throw Error('Ein Entwurfsordner darf höchstens 10 Bilder enthalten.');
  const [text, alt] = await Promise.all([readText(caption, 20000), readText(altFile, 20000)]);
  if (!current()) return null;

  // Browsers sometimes omit the MIME type for a selected local file.
  const typed = (file, type) => file.type === type ? file : new File([file], file.name, {type});
  let mediaItems = [];
  if (videos.length) {
    const file = videos[0];
    const prepared = await prepareVideo(typed(file, videoTypes[format(file)]), {current});
    if (!prepared) return null;
    mediaItems = [prepared];
  } else if (images.length) {
    mediaItems = await prepareImages(images.map(file => typed(file, imageTypes[format(file)])), {count: 0, current});
    if (!mediaItems) return null;
  }
  if (!current()) return null;
  if (!text.trim() && !mediaItems.length) throw Error('Im Ordner fehlen ein Beitragstext und unterstützte Medien.');
  const descriptions = mediaItems.length === 1 ? [alt.trim()] : alt.split(/\r?\n/).map(line => line.trim());
  if (descriptions.slice(0,mediaItems.length).some(value => value.length > (videos.length ? 2000 : 500))) {
    throw Error('Ein Alternativtext ist zu lang.');
  }
  return {
    title: folder.slice(0, 200),
    text,
    mediaItems: mediaItems.map((media, index) => ({...media, alt: descriptions[index] ?? ''}))
  };
}
