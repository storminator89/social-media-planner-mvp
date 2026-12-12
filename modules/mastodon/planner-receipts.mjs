import {mastodonPostKey,matchMastodonSources} from './planner-source.mjs';
import {MastodonPublishingLedger} from './publishing-ledger.mjs';
import {currentMastodonReceipts} from './current-receipts.mjs';
import {INSTANCE} from './publishing-oauth.mjs';

const invalid=()=>{throw Error('MASTODON_RECEIPT_INVALID');};
const hash=value=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
const account=value=>typeof value==='string' && /^[A-Za-z0-9_]{1,100}$/.test(value);
const visibility=value=>['public','private','unlisted','direct'].includes(value);
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');

// Each planner preview has a fresh approval, even when two drafts have the
// same text. The permanent provider idempotency key remains the content hash.
export const approvalId=()=>hex(crypto.getRandomValues(new Uint8Array(32)));

export async function attemptKeys(context,source,reviewId) {
  return {reviewId,postKey:await mastodonPostKey(context,source),sourceHash:source.sourceHash};
}

function receiptContext({siteId,ownerId},{reviewId,postKey,sourceHash},recordedAtMs) {
  return {provider:'mastodon',siteId,ownerId,instance:INSTANCE,purpose:'planner-receipt',
    reviewId,postKey,sourceHash,recordedAtMs};
}

// Bind the metadata to the one durable, owner-specific provider reservation.
// No second write is required to recover a receipt after a lost response.
export async function receiptReservation(cipher,context,keys,{source,acct,audience,grantVersion,profileVersion,recordedAtMs}) {
  if(!account(acct)||!visibility(audience)||!Number.isSafeInteger(recordedAtMs)||recordedAtMs<0)invalid();
  const envelope=await cipher.seal(receiptContext(context,keys,recordedAtMs),1,
    {source,account:acct,visibility:audience});
  return {envelope,recordedAtMs,grantVersion,profileVersion,postId:source.postId,revision:source.revision,
    postKey:keys.postKey,sourceHash:keys.sourceHash};
}

async function unpack(cipher,context,row) {
  const {review_id:id,planner_recorded_at:ms,planner_key:postKey,planner_variant:sourceHash}=row;
  const published=row.state==='published';
  if(!hash(id)||!hash(postKey)||!hash(sourceHash)||!Number.isSafeInteger(ms)||ms<0||
    (published ? typeof row.provider_id!=='string'||!/^\d{1,40}$/.test(row.provider_id)
      : row.state!=='outcome_unknown'||row.provider_id!==null))invalid();
  const aad=receiptContext(context,{reviewId:id,postKey,sourceHash},ms);
  const data=await cipher.open(aad,1,row.planner_source);
  const source=data?.source;
  if(!account(data?.account)||!visibility(data.visibility)||source?.sourceHash!==sourceHash||
     typeof source.postId!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(source.postId)||
     source.channelId!=='mastodon'||(await attemptKeys(context,source,id)).postKey!==postKey)invalid();
  return {source,receipt:{
    id,provider:'mastodon',postId:source.postId,channelId:'mastodon',
    state:published?'published':'unconfirmed',recordedAt:new Date(ms).toISOString(),
    account:data.account,visibility:data.visibility,
    remoteUrl:published?INSTANCE+'/@'+data.account+'/'+row.provider_id:null
  }};
}

// Read-only, independent of the current OAuth grant. A page is either fully
// verified or unavailable so the queue never treats an unreadable entry as due.
export async function readMastodonReceipts(db,cipher,context,receiptId=null,revision=null) {
  const ledger=new MastodonPublishingLedger(db,context);
  const limit=100;
  const rows=receiptId?[await ledger.getReceipt(receiptId)]:
    revision!==null?await currentMastodonReceipts(db,context,revision):await ledger.listReceipts(limit+1);
  if(receiptId&&!rows[0])return null;
  const decoded=await Promise.all(rows.slice(0,limit).map(row=>unpack(cipher,context,row)));
  const matches=decoded.length?await matchMastodonSources(db,context.ownerId,decoded.map(item=>item.source)):[];
  if(matches.length!==decoded.length||matches.some(v=>typeof v!=='boolean'))invalid();
  if(revision!==null){
    // A save between selecting the active keys and matching the text must
    // not make a partial history look authoritative for the old queue.
    const active=await db.prepare('SELECT revision FROM planner_profiles WHERE owner_id=?').bind(context.ownerId).first();
    if((active?.revision??0)!==revision)throw Error('MASTODON_SOURCE_CHANGED');
  }
  const receipts=decoded.map(({receipt},index)=>({...receipt,sourceMatches:matches[index]}));
  return receiptId?receipts[0]:{receipts,hasMore:rows.length>limit};
}
