function sameChannels(a, b) {
  return (
    Array.isArray(a) &&
    Array.isArray(b) &&
    a.length === b.length &&
    new Set(a).size === a.length &&
    new Set(b).size === b.length &&
    a.every(id => typeof id === 'string' && b.includes(id))
  );
}
function sameVariants(a = {}, b = {}) {
  return (
    a !== null &&
    b !== null &&
    !Array.isArray(a) &&
    !Array.isArray(b) &&
    typeof a === 'object' &&
    typeof b === 'object' &&
    Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every(id => Object.hasOwn(b, id) && typeof a[id] === 'string' && a[id] === b[id])
  );
}

const readbackKeys = ['scheduleBinding', 'title', 'tags', 'text', 'status', 'scheduledAt', 'timeZone', 'cover'];
// The JSON field order of a receipt is immaterial. The order of media
// and schedule references in arrays is part of the submitted content.
function sameField(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && a.length !== b.length) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && sameField(a[key], b[key]))
  );
}
const sameValue = (a, b) => sameField(a ?? null, b ?? null);

// New local uploads receive IDs on the server. Existing assets must retain
// their IDs and the order and alternative text must match in either case.
export function savedPostMatches(saved, post) {
  if (
    !saved ||
    saved.id !== post.id ||
    !sameChannels(saved.channels, post.channels) ||
    !sameVariants(saved.variantTexts, post.variantTexts) ||
    !sameValue(saved.channelMediaItems, post.channelMediaItems)
  )
    return false;
  if (!Array.isArray(saved.mediaItems) || saved.mediaItems.length !== post.mediaItems.length) return false;
  return (
    post.mediaItems.every((item, index) => {
      const actual = saved.mediaItems[index];
      return !!actual && actual.alt === item.alt && (!item.id || actual.id === item.id);
    }) &&
    (!post.scheduledInstant || saved.scheduledInstant === post.scheduledInstant) &&
    readbackKeys.every(key => sameValue(saved[key], post[key]))
  );
}
