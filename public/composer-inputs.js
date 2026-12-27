import {dateKey, zonedNow} from './model.js';
import {imageAltIsReadOnly} from './post-labels.js';

// FileList is live. Retain the selection before resetting the input, including
// single-file pickers, so the very same file can be chosen after any outcome.
export function bindFileSelection(input, consume, {multiple = false} = {}) {
  input.addEventListener('change', event => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (files.length) void consume(multiple ? files : files[0]);
  });
}

export function bindDialogDismissal(dialog, discard) {
  dialog.addEventListener('cancel', event => {
    // The file picker's cancel event bubbles to the dialog in some browsers.
    if (event.target !== dialog) return;
    event.preventDefault();
    discard();
  });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const {clientX: x, clientY: y} = event;
    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) discard();
  });
}

export function bindComposerTiming({query, timeChanged, preview}) {
  const date = query('#post-date');
  const zone = query('#post-zone');
  for (const field of [date, query('#post-time')]) field.addEventListener('input', timeChanged);
  zone.addEventListener('change', () => {
    date.min = dateKey(zonedNow(zone.value));
    timeChanged();
    preview();
  });
}

export function bindMediaInputs({query, attachments, read, updateAlt}) {
  const video = query('#video-file');
  const batch = query('#media-files');
  query('#media-editor').addEventListener('input', event => {
    if (event.target.id !== 'media-alt') return;
    const {channelMedia, media} = read();
    if (channelMedia || imageAltIsReadOnly(media)) return;
    attachments.invalidatePendingImageBatch();
    updateAlt(event.target.value);
    const thumbnail = query('#media-editor img.media-thumbnail');
    if (thumbnail) thumbnail.alt = event.target.value;
  });
  query('#add-video').addEventListener('click', () => {
    const {channelMedia, saving, loading} = read();
    if (!channelMedia && !saving && !loading) video.click();
  });
  query('#add-media').addEventListener('click', () => attachments.openImageStudio());
  query('#add-media-batch').addEventListener('click', () => {
    const {channelMedia, saving} = read();
    if (!channelMedia && !saving) batch.click();
  });
  bindFileSelection(video, attachments.readVideo);
  bindFileSelection(batch, attachments.readMediaBatch, {multiple: true});
  bindFileSelection(query('#media-file'), file => {
    attachments.cancelSavedAlt();
    return attachments.readMedia(file);
  });
}

export function bindComposerInputs({
  query,
  save,
  updateText,
  updateChannels,
  preview,
  resetVariant,
  discard,
  timeChanged,
  media
}) {
  query('#composer-form').addEventListener('submit', event => {
    event.preventDefault();
    void save('scheduled');
  });
  query('#save-draft').addEventListener('click', () => save('draft'));
  query('#post-text').addEventListener('input', updateText);
  query('#composer-channels').addEventListener('change', updateChannels);
  query('#preview-channel').addEventListener('change', () => preview());
  query('#reset-variant').addEventListener('click', resetVariant);
  bindMediaInputs({query, ...media});
  bindDialogDismissal(query('#composer'), discard);
  bindComposerTiming({query, timeChanged, preview});
}

// A full preview already refreshes the workspace and derived controls.
// Other form fields (title, labels, schedule) can change independently.
export function bindComposerChanges({query, capture, updateSplit, updateVariant}) {
  function changed({type, target}) {
    const {id} = target;
    if (['post-date', 'post-time', 'post-zone'].includes(id)) query('#calendar-reschedule-summary').hidden = true;
    if ((type === 'input' && id === 'post-text') || (type === 'change' && id === 'post-zone')) return;
    capture();
    updateSplit();
    updateVariant();
  }
  for (const type of ['input', 'change']) query('#composer-form').addEventListener(type, changed);
}
