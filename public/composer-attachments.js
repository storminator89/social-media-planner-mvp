import {createMediaTransaction} from './composer-media-transaction.js';
import {createComposerFiles} from './composer-files.js';
import {createComposerGallery} from './composer-gallery.js';
import {createComposerMediaEdits} from './composer-media-edits.js';

// One pending read for the whole editor, regardless of which tool produced
// the bytes. A new composer session retires all picker and trim targets.
export function createComposerAttachments(options) {
  const targets = options.targets ?? {};
  const transaction = createMediaTransaction(options);
  const shared = {...options, targets, transaction};
  const files = createComposerFiles({...shared, cancelSavedAlt: () => gallery.cancelSavedAlt()});
  const readMedia = options.readMedia ?? files.readMedia;
  const gallery = createComposerGallery({...shared, readMedia});
  const edits = createComposerMediaEdits({...shared, readMedia});
  return {
    ...files,
    ...gallery,
    ...edits,
    get pendingBatch() {
      return transaction.batch;
    },
    get pendingVideo() {
      return transaction.video;
    },
    invalidatePendingImageBatch: () => transaction.invalidatePendingImageBatch(),
    reset() {
      transaction.cancel();
      gallery.cancelSavedAlt(false);
      targets.savedImageTarget =
        targets.videoTailTarget =
        targets.imageStudioTarget =
        targets.imageStudioTicket =
          null;
    }
  };
}
