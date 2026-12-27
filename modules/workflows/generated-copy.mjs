import {normalizeIdeaTags} from './ideas.mjs';

// The generator and the Studio editor must agree on what may replace a draft.
// Only validated user-facing fields leave this module, never media handles.
const invalidControls = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const shortKeys = ['title', 'scenes', 'caption', 'channelTexts', 'tags'];
const sceneKeys = ['heading', 'text', 'seconds'];

function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function onlyKeys(value, keys) {
  return object(value) && Object.keys(value).every(key => keys.includes(key));
}

export function validText(value, max) {
  return typeof value === 'string' && value.length <= max && value.isWellFormed() && !invalidControls.test(value);
}

export function text(value, max) {
  return validText(value, max) && value.trim() ? value.trim() : null;
}

function normalizeScene(scene) {
  if (!onlyKeys(scene, sceneKeys) || !Number.isInteger(scene.seconds) || scene.seconds < 1 || scene.seconds > 15)
    return null;
  const heading = text(scene.heading, 80);
  const overlay = text(scene.text, 240);
  return heading && overlay ? {heading, text: overlay, seconds: scene.seconds} : null;
}

function normalizeChannelTexts(value, channels, channelLimits) {
  if (value === undefined) return {};
  if (!onlyKeys(value, channels)) return null;
  const entries = [];
  for (const [channel, caption] of Object.entries(value)) {
    const limit = channelLimits.get(channel) ?? 2200;
    const normalized = text(caption, 4000);
    if (!normalized || [...normalized].length > limit) return null;
    entries.push([channel, normalized]);
  }
  return Object.fromEntries(entries);
}

export function normalizeStoryboard(value, channels, channelLimits) {
  if (
    !onlyKeys(value, shortKeys) ||
    !Array.isArray(value.scenes) ||
    !value.scenes.length ||
    value.scenes.length > 8
  )
    return null;
  const title = text(value.title, 120);
  const caption = text(value.caption, 2200);
  const scenes = value.scenes.map(normalizeScene);
  const channelTexts = normalizeChannelTexts(value.channelTexts, channels, channelLimits);
  if (
    !title ||
    !caption ||
    !channelTexts ||
    scenes.some(scene => !scene) ||
    scenes.reduce((sum, scene) => sum + scene.seconds, 0) > 60
  )
    return null;
  try {
    return {title, scenes, caption, channelTexts, tags: normalizeIdeaTags(value.tags)};
  } catch {
    return null;
  }
}
