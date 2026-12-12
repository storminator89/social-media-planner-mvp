const fields = ['id','provider','postId','channelId','state','recordedAt','sourceMatches','remoteUrl','account','visibility'];
const instant = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const original = /^https:\/\/kanoa\.de\/@([A-Za-z0-9_]{1,100})\/\d{1,40}$/;
const invalid = () => Error('Ungültiger Mastodon-Beleg.');

export const mastodonVisibility = Object.freeze({
  public:'Öffentlich',unlisted:'Nicht gelistet',private:'Nur Follower',direct:'Direkt'
});

// A status URL must identify the same local account as the confirmed receipt.
export function mastodonOriginal(row) {
  return row.provider === 'mastodon' && row.state === 'published' && typeof row.account === 'string' &&
    typeof row.remoteUrl === 'string' && original.exec(row.remoteUrl)?.[1] === row.account ? row.remoteUrl : null;
}

export function readMastodonReceipt(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row) || Reflect.ownKeys(row).length !== fields.length ||
      !fields.every(key => {
        const d = Object.getOwnPropertyDescriptor(row,key);
        return d?.enumerable && Object.hasOwn(d,'value');
      })) throw invalid();
  const {id,provider,postId,channelId,state,recordedAt,sourceMatches,remoteUrl,account,visibility} = row;
  if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id) || provider !== 'mastodon' || channelId !== 'mastodon' ||
      typeof postId !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(postId) || typeof sourceMatches !== 'boolean' ||
      typeof recordedAt !== 'string' || !instant.test(recordedAt) || !Number.isFinite(Date.parse(recordedAt)) ||
      new Date(recordedAt).toISOString() !== recordedAt || typeof account !== 'string' || !/^[A-Za-z0-9_]{1,100}$/.test(account) ||
      typeof visibility !== 'string' || !Object.hasOwn(mastodonVisibility,visibility) ||
      (state === 'published' ? !mastodonOriginal(row) : state !== 'unconfirmed' || remoteUrl !== null)) throw invalid();
  return {id,provider,postId,channelId,state,recordedAt,sourceMatches,remoteUrl,account,visibility};
}
