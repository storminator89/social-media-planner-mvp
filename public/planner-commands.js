// Per-channel attachments own their editor. Actions from the shared image
// carousel must not mutate them while its controls are still mounted.
const sharedMediaEdits = new Set([
  'remove-media',
  'move-media-left',
  'move-media-right',
  'remove-variant-channel',
  'edit-image',
  'edit-saved-alt',
  'apply-saved-alt',
  'trim-video-start',
  'trim-video-tail'
]);

// Only registered commands can be invoked. A specific data attribute (e.g.
// data-post-id) wins over the generic action. Bind once and read current
// state in callbacks so a redraw never keeps a stale selection alive.
export function createPlannerCommands(hasChannelMedia) {
  const fields = new Map();
  const actions = new Map();
  function register(table, keys, handler) {
    for (const key of Array.isArray(keys) ? keys : [keys]) {
      if (!key || table.has(key) || typeof handler !== 'function')
        throw new Error('Invalid planner command: ' + key);
      table.set(key, handler);
    }
  }
  async function handle(event) {
    const button = event.target.closest('button');
    if (!button) return;
    const data = button.dataset;
    if (hasChannelMedia() && (sharedMediaEdits.has(data.action) || data.mediaKey)) return;
    for (const [key, handler] of fields) {
      if (data[key]) return handler(button);
    }
    return actions.get(data.action)?.(button);
  }
  return {
    field: (keys, handler) => register(fields, keys, handler),
    action: (keys, handler) => register(actions, keys, handler),
    handle
  };
}

export function recentDraftIds(posts, stableTies = false) {
  return [...posts]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || (stableTies ? a.id.localeCompare(b.id) : 0))
    .map(post => post.id);
}

export function focusComposerField($, field) {
  const selector = field === 'date' ? '#post-date' : field === 'channels' ? '#composer-channels input' : null;
  const target = selector && $(selector);
  if (!target || target.disabled) return;
  target.focus({preventScroll: true});
  target.scrollIntoView({block: 'center', behavior: 'instant'});
}
