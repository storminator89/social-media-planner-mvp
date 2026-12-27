import {calendarBatch} from './campaign-core.js';
import {zonedInstant} from './model.js';
import {savedPostMatches} from './post-receipt.js';

const changed = 'Planung geändert. Bitte den aktuellen Stand prüfen.';

function expectedPosts(posts, ids) {
  const indexed = new Map(posts.map(post => [post.id, post]));
  if (!ids.length || new Set(ids).size !== ids.length || indexed.size !== posts.length) throw Error(changed);
  return ids.map(id => {
    // Preserve the approved values even if the original editor is still open.
    const post = structuredClone(indexed.get(id));
    if (post?.status === 'draft') return post;
    if (post?.status !== 'scheduled') throw Error(changed);
    return {...post, scheduledInstant: zonedInstant(post.scheduledAt, post.timeZone).toISOString()};
  });
}

function confirmed(posts, expected) {
  const saved = new Map(posts.map(post => [post.id, post]));
  return saved.size === posts.length && expected.every(post => savedPostMatches(saved.get(post.id), post));
}

// One planner save for the entire review. Keep the revision and zone that
// were visible when the dialog opened. A missing receipt is never retried.
export function createEditorialCommitter({read, setSaving, persist, now = () => new Date()}) {
  async function commit({revision, zone, drafts, ids, scheduled, brands}) {
    const {state, zone: activeZone, busy, requireReceipt} = read();
    if (busy || revision !== state.revision || zone !== activeZone) throw Error(changed);
    if (drafts?.some(post => post.status !== 'draft')) throw Error(changed);
    const brandId = brands?.id;
    setSaving(true);
    try {
      const combined = drafts ? [...state.posts, ...drafts] : state.posts;
      const posts = scheduled ? calendarBatch(combined, state.channels, ids, now()) : combined;
      const expected = expectedPosts(posts, ids);
      const ok = await persist({...state, posts}, {requireReceipt: !drafts || requireReceipt});
      const saved = read().state;
      if (!ok || !confirmed(saved.posts, expected))
        throw Error(
          drafts
            ? 'Speicherung nicht bestätigt. Bitte vor erneutem Speichern den Stand prüfen.'
            : 'Terminierung nicht bestätigt. Bitte Kalender prüfen.'
        );
      // The posts already exist when brand assignment runs. A failed
      // association must not send the caller back through another save.
      let assigned = true;
      if (brandId) {
        try {
          await brands.bind(ids, brandId);
        } catch {
          assigned = false;
        }
      }
      return {assigned, state: saved, expected};
    } finally {
      setSaving(false);
    }
  }
  return {
    add({drafts, brands, revision, zone, scheduled = false}) {
      return commit({drafts, ids: drafts.map(draft => draft.id), brands, revision, zone, scheduled});
    },
    schedule({ids, revision, zone}) {
      return commit({ids, revision, zone, scheduled: true});
    }
  };
}
