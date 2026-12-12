// Caller supplies a trusted Dispatch owner, never a request-body identity.
const valid = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(v);
const fingerprint = value => typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
const receiptFields = 'review_id,provider_id,state,planner_source,planner_recorded_at,planner_variant,planner_key';
const receiptQuery = `SELECT ${receiptFields}
 FROM mastodon_publications WHERE site_id=? AND owner_id=? AND planner_source IS NOT NULL`;

function plannerReceipt({envelope, recordedAtMs, revision, grantVersion, profileVersion, sourceHash, postKey, postId}) {
 if (typeof envelope!=='string' || !envelope.length || envelope.length>262144 ||
     !fingerprint(sourceHash) || !fingerprint(postKey) || !valid(postId) ||
     !Number.isSafeInteger(recordedAtMs) || recordedAtMs<0 || recordedAtMs>8640000000000000 ||
     !Number.isSafeInteger(revision) || revision<0 || !Number.isSafeInteger(grantVersion) || grantVersion<1 ||
     !Number.isSafeInteger(profileVersion) || profileVersion<1) throw Error('LEDGER_RECEIPT_INVALID');
 return Object.freeze({envelope,recordedAtMs,revision,grantVersion,profileVersion,sourceHash,postKey,postId});
}

export class MastodonPublishingLedger {
 #receipt;
 constructor(db, {siteId, ownerId}, receipt=null) {
  if (!db?.prepare || !valid(siteId) || !valid(ownerId)) throw Error('LEDGER_CONTEXT_INVALID');
  this.db=db; this.context=Object.freeze({siteId,ownerId});
  this.#receipt=receipt===null?null:plannerReceipt(receipt);
 }
 validate({ownerId,reviewId}) {
  if(ownerId!==this.context.ownerId || !fingerprint(reviewId)) throw Error('LEDGER_OWNER_OR_REVIEW_INVALID');
 }
 async read(args) {
  this.validate(args);
  return await this.db.prepare('SELECT state,provider_id FROM mastodon_publications WHERE site_id=? AND owner_id=? AND review_id=?').bind(this.context.siteId,this.context.ownerId,args.reviewId).first() ?? null;
 }
 async reserve(args) {
  this.validate(args);
  if(args.state!=='outcome_unknown') throw Error('LEDGER_STATE_INVALID');
  if(this.#receipt) {
   const {envelope,recordedAtMs,revision,grantVersion,profileVersion,sourceHash,postKey,postId}=this.#receipt;
   // Reserve once against the same planner, profile and write grant the owner reviewed.
   const r=await this.db.prepare(`INSERT INTO mastodon_publications
     (site_id,owner_id,review_id,state,planner_source,planner_recorded_at,planner_variant,planner_key)
     SELECT g.site_id,g.owner_id,?,'outcome_unknown',?,?,?,? FROM mastodon_publishing_grants AS g
     JOIN mastodon_oauth_attempts AS profile ON profile.site_id=g.site_id AND profile.owner_id=g.owner_id
     JOIN planner_profiles AS planner ON planner.owner_id=g.owner_id
     WHERE g.site_id=? AND g.owner_id=? AND g.version=? AND profile.version=? AND planner.revision=?
       AND NOT EXISTS (SELECT 1 FROM planner_manual_publications AS manual
         WHERE manual.owner_id=g.owner_id AND manual.post_id=? AND manual.channel_id='mastodon')
       AND NOT EXISTS (SELECT 1 FROM mastodon_publications AS pending
         WHERE pending.site_id=g.site_id AND pending.owner_id=g.owner_id
           AND pending.planner_key=? AND pending.state='outcome_unknown')
     ON CONFLICT DO NOTHING`)
    .bind(args.reviewId,envelope,recordedAtMs,sourceHash,postKey,this.context.siteId,this.context.ownerId,
      grantVersion,profileVersion,revision,postId,postKey).run();
   return r?.success!==false && r?.meta?.changes===1;
  }
  const r=await this.db.prepare("INSERT INTO mastodon_publications (site_id,owner_id,review_id,state) VALUES (?,?,?,'outcome_unknown') ON CONFLICT(site_id,owner_id,review_id) DO NOTHING").bind(this.context.siteId,this.context.ownerId,args.reviewId).run();
  return r?.meta?.changes===1;
 }
 async finish(args) {
  this.validate(args);
  if(args.state!=='published'||!/^\d{1,40}$/.test(args.providerId)) throw Error('LEDGER_RESULT_INVALID');
  const r=await this.db.prepare("UPDATE mastodon_publications SET state='published',provider_id=? WHERE site_id=? AND owner_id=? AND review_id=? AND state='outcome_unknown'").bind(args.providerId,this.context.siteId,this.context.ownerId,args.reviewId).run();
  if(r?.meta?.changes!==1) throw Error('LEDGER_CONFLICT');
 }
 async listReceipts(limit=201) {
  if(!Number.isSafeInteger(limit)||limit<1) throw Error('LEDGER_LIMIT_INVALID');
  const result=await this.db.prepare(`${receiptQuery} ORDER BY planner_recorded_at DESC,review_id LIMIT ?`)
   .bind(this.context.siteId,this.context.ownerId,limit).all();
  if(result?.success===false||!Array.isArray(result?.results)) throw Error('LEDGER_READ_UNAVAILABLE');
  return result.results;
 }
 async getReceipt(reviewId) {
  this.validate({ownerId:this.context.ownerId,reviewId});
  return await this.db.prepare(`${receiptQuery} AND review_id=?`)
   .bind(this.context.siteId,this.context.ownerId,reviewId).first() ?? null;
 }
 async findAttempt({reviewId,sourceHash,postKey}) {
  if(!fingerprint(reviewId)||!fingerprint(sourceHash)||!fingerprint(postKey)) throw Error('LEDGER_RECEIPT_INVALID');
  // An uncertain send blocks every version of this post. Then prefer the
  // matching planner variant over the general content-based review fence.
  const {siteId,ownerId}=this.context;
  return await this.db.prepare(`SELECT site_id,owner_id,${receiptFields} FROM mastodon_publications
    WHERE site_id=? AND owner_id=? AND review_id=COALESCE(
      (SELECT review_id FROM mastodon_publications WHERE site_id=? AND owner_id=? AND planner_key=? AND state='outcome_unknown'),
      (SELECT review_id FROM mastodon_publications WHERE site_id=? AND owner_id=? AND planner_variant=?),
      ?)`).bind(siteId,ownerId,siteId,ownerId,postKey,siteId,ownerId,sourceHash,reviewId).first() ?? null;
 }
}
