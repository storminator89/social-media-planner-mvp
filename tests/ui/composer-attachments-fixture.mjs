import {createComposerAttachments} from '../../public/composer-attachments.js';
import {decodeComposerImage} from '../../public/composer-image-batch.js';

// Exercise the real editor actions. Only the DOM, byte sources and the
// existing editor signals are provided by the individual scenario.
export function installAttachments(c) {
  const readMedia = c.readMedia;
  const attachments = createComposerAttachments({
    images: c.composerImages,
    targets: c,
    read: () => ({
      generation: c.composerGeneration,
      media: c.composerMedia,
      cover: c.composerCover,
      missing: c.composerMissingMedia,
      channelMedia: c.composerChannelMedia,
      saving: c.saving,
      loading: c.mediaLoading,
      editingAlt: !!c.savedAltEdit,
      workspaceReading: c.workspacePlannerReading,
      available: c.plannerLoaded && !c.localFallback,
      planner: c.state,
      gallery: c.TaktStore?.galleryImages
    }),
    query: selector => c.$(selector),
    queryAll: selector => c.$$(selector),
    document: {
      querySelector: selector => c.document.querySelector(selector),
      createElement: name => c.document.createElement(name)
    },
    select({media, cover, missing}) {
      c.composerMedia = media;
      c.composerCover = cover;
      c.composerMissingMedia = missing;
    },
    activity(loading, split) {
      c.mediaLoading = loading;
      c.updateSaveAvailability?.();
      if (split) c.updateDraftSplitAvailability?.();
    },
    prepare: ticket => c.prepareMediaCommit?.(ticket),
    readMedia: (...args) => c.readMedia(...args),
    decode: (file, options) => decodeComposerImage(file, {...options, runtime: c}),
    batch: c.prepareImageBatch,
    video: c.prepareComposerVideo,
    isSaved: c.imageAltIsReadOnly,
    decodeSaved: c.decodeSavedImage,
    copy: c.copySavedImage,
    notify: message => c.notify(message),
    renderEditor: () => c.renderMediaEditor(),
    renderPreview: () => c.renderPreview(null, {capture: false}),
    capture: () => c.workspaceUI?.captureChanged(),
    studio: () => c.imageStudio,
    picker: () => c.savedImagePicker,
    trimmer: () => c.videoTailEditor
  });
  Object.assign(c, attachments, {attachments});
  if (readMedia) c.readMedia = readMedia;
  return c;
}
