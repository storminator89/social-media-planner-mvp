import {designArtwork} from '../workflows/design-model.mjs';
import {sceneChoices, sceneKeys, sceneTerms} from './atelier-library.js';
import {topicById} from './topics.js';
import {illustrations} from './illustration-index.js';
import {replaceSource} from './offers.js';

const subjects = new Map(illustrations.filter(item => item.scene).map(item => [item.scene, item]));
export const editableScene = page =>
  page?.layers.find(
    layer =>
      layer.id === 'print-scene' &&
      layer.type === 'photo' &&
      !layer.hidden &&
      !layer.locked &&
      layer.opacity > 0 &&
      !layer.panorama &&
      !layer.grid &&
      !layer.surface
  );

export function sceneSource(doc, index, retail) {
  const page = doc.pages[index];
  const photo = editableScene(page);
  if (!photo) return;
  const suggested = sceneChoices(page);
  if (!suggested.length) return;
  const choices = [...new Set([...suggested, ...sceneKeys()])].map(id => {
    const item = subjects.get(id);
    const group = topicById(item.topic).name;
    const label = designArtwork[id].split(' · ')[0];
    return {id, label, name: label, group, recommended: suggested.includes(id), tags: sceneTerms(id)};
  });
  const scene = photo.source.startsWith('art:') ? photo.source.slice(4) : '';
  return {page, size: doc.size, scene: true, current: scene, choices, retail};
}

// Keep the user's crop when comparing against the very same photo. The
// usual photo replacement resets only source-dependent crop coordinates.
export function previewScene(page, id) {
  const copy = structuredClone(page);
  const target = editableScene(copy);
  if (!target || !subjects.has(id)) throw Error('Diese Kulisse ist nicht verfügbar.');
  replaceSource(target, 'art:' + id);
  return copy;
}
