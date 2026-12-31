import {tracePicture} from './trace-engine.js';

// Keep raster bytes local to the editor tab. Transfer the source once
// and reuse it while the user tunes the palette or threshold.
let frame;
self.onmessage = ({data}) => {
  try {
    if (data.frame) frame = data.frame;
    const result = tracePicture(frame, data.options);
    self.postMessage({id: data.id, result});
  } catch (e) {
    self.postMessage({id: data.id, error: e.message || 'Die Umwandlung ist fehlgeschlagen.'});
  }
};
