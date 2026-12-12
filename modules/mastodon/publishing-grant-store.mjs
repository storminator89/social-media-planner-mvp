// Site/owner/configuration-bound authenticated encryption and compare-and-swap.
export class MastodonPublishingGrantStore {
 constructor(db,cipher,context,profileVersion){
  if(!db?.prepare)throw new Error('STORE_REQUIRED');
  if(context?.purpose!=='publishing'||context.scope!=='profile write:statuses')throw new Error('PUBLISHING_CONTEXT_REQUIRED');
  this.db=db;
  this.cipher=cipher;
  this.context=Object.freeze({...context});
  this.profileVersion=profileVersion;
 }
 async read(){const r=await this.db.prepare('SELECT version,envelope FROM mastodon_publishing_grants WHERE site_id=? AND owner_id=?').bind(this.context.siteId,this.context.ownerId).first();return r?{version:r.version,value:await this.cipher.open(this.context,r.version,r.envelope)}:null;}
 async write(previous,value){
  const version=(previous?.version||0)+1,envelope=await this.cipher.seal(this.context,version,value);
  const {siteId,ownerId}=this.context;
  // A concurrent profile disconnect must win over the pending authorization or its claim.
  // Recovery/revocation must remain possible independently of the profile grant.
  const pin=value.profileVersion!==undefined && ['pending','authorization_outcome_unknown','declined'].includes(value.phase);
  if(pin && (!previous||!Number.isSafeInteger(this.profileVersion)||this.profileVersion<1||value.profileVersion!==this.profileVersion))
   throw Error('PROFILE_CHANGED');
  const guard=pin?' AND EXISTS (SELECT 1 FROM mastodon_oauth_attempts WHERE site_id=? AND owner_id=? AND version=?)':'';
  const r=previous?await this.db.prepare('UPDATE mastodon_publishing_grants SET version=?,envelope=? WHERE site_id=? AND owner_id=? AND version=?'+guard)
   .bind(version,envelope,siteId,ownerId,previous.version,...(pin?[siteId,ownerId,this.profileVersion]:[])).run():
   await this.db.prepare('INSERT INTO mastodon_publishing_grants (site_id,owner_id,version,envelope) VALUES (?,?,?,?) ON CONFLICT(site_id,owner_id) DO NOTHING')
   .bind(siteId,ownerId,version,envelope).run();
  if(r?.meta?.changes!==1)throw new Error('STORE_CONFLICT');
  return{version,value};
 }
}
