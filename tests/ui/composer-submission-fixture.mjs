import {
  prepareComposerPost,
  persistSubmission,
  savedPostMatches,
  afterSubmission
} from '../../public/composer-submission.js';

// A fresh editor with no brand assignment, pad or channel-media dialog.
export const composerSubmission = {
  prepareComposerPost,
  persistSubmission,
  savedPostMatches,
  afterSubmission,
  composerGeneration: 1,
  composerChannelMedia: null,
  channelMediaUI: null,
  composerBrands: null,
  padSession: null
};
