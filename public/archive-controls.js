// The recovery build supplies a paused version of this module. Authorization
// stays on the server, including for previously cached, writable clients.
export const archiveControls = Object.freeze({
  writable: true,
  copy: 'data-action="copy-archive"',
  reuse: 'data-reuse-idea'
});
