import {applyBrush} from './retouch-engine.js';

// Dedicated module worker, only local pixel arrays cross this boundary.
self.onmessage = ({data: {frame, mask, settings}}) => {
  try {
    const changed = applyBrush(frame, mask, settings);
    self.postMessage({changed, frame}, [frame.data.buffer]);
  } catch (error) {
    self.postMessage({error: error.message || 'Die Retusche ist fehlgeschlagen.'});
  }
};
