/** Media lists contain one video or up to ten images. Storage remains mediaIds. */
const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(id);
function field(object,key) {
  const descriptor = Object.getOwnPropertyDescriptor(object,key);
  if (!descriptor?.enumerable || !Object.hasOwn(descriptor,'value')) throw Error('Unvollständige Medienangaben.');
  return descriptor.value;
}
function list(value,max) {
  if (!Array.isArray(value) || value.length > max || Reflect.ownKeys(value).length !== value.length+1) {
    throw Error('Eine vollständige Liste mit höchstens '+max+' Einträgen ist erforderlich.');
  }
  return Array.from({length:value.length},(_,index) => field(value,index));
}

export function normalizeMediaItems(items) {
  const seen = new Set();
  return list(items,10).map(source => {
    if (!source || typeof source !== 'object' || Array.isArray(source)) throw Error('Ungültige Mediendaten.');
    const local = Object.hasOwn(source,'dataUrl');
    const fields = local ? ['dataUrl','alt','name','type'] : ['id','url','alt','name','type'];
    if (Reflect.ownKeys(source).length !== fields.length) throw Error('Mehrdeutige Mediendaten.');
    const item = Object.fromEntries(fields.map(key => [key,field(source,key)]));
    if (typeof item.alt !== 'string' || item.alt.length > 2000 || typeof item.name !== 'string' || item.name.length > 255 ||
        !['image/png','image/jpeg','image/webp','video/mp4','video/webm'].includes(item.type)) throw Error('Ungültige Mediendaten.');
    if (item.type.startsWith('video/') && items.length !== 1) throw Error('Wähle ein einzelnes Video oder bis zu zehn Bilder.');
    if (local) {
      if (typeof item.dataUrl !== 'string' || !new RegExp('^data:'+item.type+';base64,[A-Za-z0-9+/]+={0,2}$').test(item.dataUrl)) {
        throw Error('Ungültige lokale Mediendaten.');
      }
    } else if (!validId(item.id) || item.url !== '/api/planner/media/'+item.id) throw Error('Ungültige gespeicherte Medienreferenz.');
    const identity = local ? JSON.stringify([item.dataUrl,item.alt,item.name]) : item.id;
    if (seen.has(identity)) throw Error('Das Medium ist bereits ausgewählt.');
    seen.add(identity);
    return item;
  });
}

/** A complete map of saved references. The first list projects to the common media field. */
export function normalizeChannelMediaItems(value,channels,mediaItems) {
  const selected = list(channels,20);
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      !selected.length || !selected.every(validId) || new Set(selected).size !== selected.length ||
      Reflect.ownKeys(value).length !== selected.length) throw Error('Für jeden Kanal ist eine eigene Medienliste erforderlich.');
  const known = new Map();
  const result = Object.fromEntries(selected.map(id => {
    const items = normalizeMediaItems(field(value,id));
    for (const item of items) {
      if (!item.id) throw Error('Pro Kanal können nur gespeicherte Medien ausgewählt werden.');
      const previous = known.get(item.id);
      if (previous && (item.alt !== previous.alt || item.name !== previous.name || item.type !== previous.type)) {
        throw Error('Die Angaben zum selben Medium unterscheiden sich.');
      }
      known.set(item.id,item);
    }
    return [id,items];
  }));
  const primary = normalizeMediaItems(mediaItems);
  if (JSON.stringify(primary) !== JSON.stringify(result[selected[0]])) throw Error('Die Medienliste stimmt nicht mit dem ersten Kanal überein.');
  return result;
}
export function effectiveMediaItems(post,channelId) {
  if (!Object.hasOwn(post,'channelMediaItems')) return normalizeMediaItems(post.mediaItems);
  const map = normalizeChannelMediaItems(post.channelMediaItems,post.channels,post.mediaItems);
  return Object.hasOwn(map,channelId) ? map[channelId] : [];
}
/** A shared file appears once per post. Each occurrence has already been checked. */
export function allReferencedMediaItems(post) {
  if (!Object.hasOwn(post,'channelMediaItems')) return normalizeMediaItems(post.mediaItems);
  const map = normalizeChannelMediaItems(post.channelMediaItems,post.channels,post.mediaItems);
  return [...new Map(Object.values(map).flat().map(item => [item.id,item])).values()];
}
