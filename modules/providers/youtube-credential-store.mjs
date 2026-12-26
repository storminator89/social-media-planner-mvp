import {fail,fingerprint,textId,channelId,isYouTubeCipher,validToken,snapshot,strings} from './youtube-cipher.mjs';
import {REPLY_SCOPE,assertYouTubeOfflineConfiguration,createYouTubeDiscoveryConfiguration,YOUTUBE_DISCOVERY_TARGET} from '../oauth/youtube-contract.mjs';
const dataSnapshot=snapshot,stringArraySnapshot=strings;
const validateAccessToken=value=>{if(!validToken(value))fail('TOKEN_INVALID');return value;};
const tickets=new WeakMap();
const REQUIRED_SCOPES=Object.freeze(['https://www.googleapis.com/auth/youtube.readonly','https://www.googleapis.com/auth/youtube.upload','openid']);
const stateHash=value=>fingerprint(value);
const revision=value=>Number.isSafeInteger(value)&&value>=0;
const initialInstall="lifecycle='empty' AND revision=0 AND auth_epoch=0";
const owner=value=>{if(!textId(value))fail('IDENTITY_REQUIRED',401);return value;};
const canonicalScopes=(value,replies)=>{
  const required=replies?[REPLY_SCOPE,...REQUIRED_SCOPES]:REQUIRED_SCOPES;
  const scopes=stringArraySnapshot(value,required.length,'GRANT_SCOPES_INVALID').sort();
  if(scopes.join(' ')!==required.join(' '))fail('GRANT_SCOPES_INVALID');return scopes;};
function grantSnapshot(source,now,replies){
  const grant=dataSnapshot(source,['accessToken','tokenType','subject','channelId','scopes','expiresAtMs'],'GRANT_INVALID');
  if(grant.tokenType!=='Bearer'||!textId(grant.subject)||!channelId(grant.channelId)||!Number.isSafeInteger(grant.expiresAtMs)||grant.expiresAtMs<=now)fail('GRANT_INVALID');
  return{accessToken:validateAccessToken(grant.accessToken),tokenType:'Bearer',subject:grant.subject,channelId:grant.channelId,scopes:canonicalScopes(grant.scopes,replies),expiresAtMs:grant.expiresAtMs};
}
/** Server-only store. A grant parameter must be a complete, independently
 * verified result of the closed OAuth transport, never JSON accepted from HTTP.
 * No refresh token is accepted or stored. No provider capability is activated. */
export class YouTubeCredentialStore{
  #replyAccess;#db;#site;#provider;#config;#context;#channel;#cipher;#clock;#brand=Object.freeze({});
  constructor(db,{siteId,provider,configFingerprint,contextFingerprint,expectedChannelId,cipher,replyAccess=false,clock=Date.now}={}){
    if(!db?.prepare||!db?.batch||!textId(siteId)||provider!=='youtube'||!fingerprint(configFingerprint)||!fingerprint(contextFingerprint)||
      (!channelId(expectedChannelId)&&expectedChannelId!==YOUTUBE_DISCOVERY_TARGET)||!isYouTubeCipher(cipher)||typeof clock!=='function')fail('STORE_CONFIG_INVALID');
    this.#replyAccess=replyAccess===true;this.#db=db;this.#site=siteId;this.#provider=provider;this.#config=configFingerprint;this.#context=contextFingerprint;this.#channel=expectedChannelId;this.#cipher=cipher;this.#clock=clock;
  }
  #now(){let now;try{now=this.#clock();}catch{fail('STORE_CLOCK_INVALID',503);}if(!Number.isSafeInteger(now)||now<0||now>Number.MAX_SAFE_INTEGER-600000)fail('STORE_CLOCK_INVALID',503);return now;}
  #stmt(sql,...values){try{return this.#db.prepare(sql).bind(...values);}catch{fail('STORE_UNAVAILABLE',503);}}
  async #run(stmt){try{return await stmt.run();}catch{fail('STORE_OUTCOME_UNCERTAIN',503);}}
  async #batch(stmts){try{return await this.#db.batch(stmts);}catch{fail('STORE_OUTCOME_UNCERTAIN',503);}}
  async #row(who,connectionId){try{return await this.#stmt('SELECT * FROM planner_youtube_credentials WHERE site_id=? AND owner_id=? AND provider=? AND connection_id=?',this.#site,who,this.#provider,connectionId).first();}catch{fail('STORE_UNAVAILABLE',503);}}
  #ctx(who,connectionId){return{siteId:this.#site,ownerId:who,provider:this.#provider,configFingerprint:this.#config,contextFingerprint:this.#context,expectedChannelId:this.#channel};}
  #meta(row){let scopes;try{scopes=JSON.parse(row.scopes_json);}catch{fail('STORE_RECORD_INVALID',503);}return{connectionId:row.connection_id,channelId:row.channel_id,revision:row.revision,epoch:row.auth_epoch,subject:row.subject,scopes,expiresAtMs:row.expires_at_ms};}
  #envelope(row){return{version:row.cipher_version,algorithm:'A256GCM',keyId:row.key_id,iv:row.iv,ciphertext:row.ciphertext};}
  async createInstallTicket(who,input){
    owner(who);const hash=input?.stateHash,expiry=input?.expiresAtMs;const now=this.#now();if(!stateHash(hash)||!Number.isSafeInteger(expiry)||expiry<=now||expiry>now+600000)fail('INSTALL_INPUT_INVALID');
    const conn=crypto.randomUUID();const s=this.#site,p=this.#provider,c=this.#config,x=this.#context,ch=this.#channel;
    const validState='SELECT 1 FROM planner_youtube_oauth_states WHERE site_id=? AND owner_id=? AND state_hash=? AND provider=? AND config_fingerprint=? AND context_fingerprint=? AND expected_channel_id=? AND expires_at_ms=? AND created_at_ms<=? AND expires_at_ms>? AND consumed_at_ms IS NULL';
    const values=[s,who,hash,p,c,x,ch,expiry,now,now];
    // An ordinary first-install ticket must never revive a disconnected grant.
    // Reauthorization requires the exact connection, revision and epoch the user saw.
    const reauth=input.reauthorize===undefined?null:dataSnapshot(input.reauthorize,['connectionId','expectedRevision','authEpoch'],'INSTALL_INPUT_INVALID');
    if(reauth&&(ch===YOUTUBE_DISCOVERY_TARGET||!textId(reauth.connectionId)||!revision(reauth.expectedRevision)||!revision(reauth.authEpoch)||
        reauth.expectedRevision<1||reauth.authEpoch<1))fail('INSTALL_INPUT_INVALID');
    const eligible=reauth?
      "connection_id=? AND revision=? AND auth_epoch=? AND (lifecycle='disconnected' OR (lifecycle='active' AND expires_at_ms<=?))":
      initialInstall;
    const target=reauth?[reauth.connectionId,reauth.expectedRevision,reauth.authEpoch,now]:[];
    const result=await this.#batch([
      this.#stmt('DELETE FROM planner_youtube_install_tickets WHERE site_id=? AND owner_id=? AND expires_at_ms<=?',s,who,now),
      this.#stmt(`INSERT INTO planner_youtube_credentials (site_id,owner_id,provider,connection_id,config_fingerprint,context_fingerprint,expected_channel_id,created_at_ms,updated_at_ms) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (${validState}) ON CONFLICT(site_id,owner_id,provider) DO NOTHING`,s,who,p,conn,c,x,ch,now,now,...values),
      this.#stmt(`INSERT INTO planner_youtube_install_tickets (site_id,owner_id,state_hash,provider,config_fingerprint,context_fingerprint,expected_channel_id,connection_id,expected_revision,expected_epoch,created_at_ms,expires_at_ms) SELECT site_id,owner_id,?,provider,config_fingerprint,context_fingerprint,expected_channel_id,connection_id,revision,auth_epoch,?,? FROM planner_youtube_credentials WHERE site_id=? AND owner_id=? AND provider=? AND config_fingerprint=? AND context_fingerprint=? AND expected_channel_id=? AND ${eligible} AND EXISTS (${validState}) AND (SELECT COUNT(*) FROM planner_youtube_install_tickets WHERE site_id=? AND owner_id=? AND expires_at_ms>?) < 5 ON CONFLICT(site_id,owner_id,state_hash) DO NOTHING`,hash,now,expiry,s,who,p,c,x,ch,...target,...values,s,who,now),
      this.#stmt(`SELECT t.connection_id,t.expected_revision,t.expected_epoch,t.expires_at_ms FROM planner_youtube_install_tickets t JOIN planner_youtube_credentials c ON c.site_id=t.site_id AND c.owner_id=t.owner_id AND c.provider=t.provider AND c.connection_id=t.connection_id WHERE t.site_id=? AND t.owner_id=? AND t.state_hash=? AND t.config_fingerprint=? AND t.context_fingerprint=? AND t.expected_channel_id=? AND t.status='pending' AND (c.lifecycle IN ('empty','disconnected') OR (c.lifecycle='active' AND c.expires_at_ms<=t.created_at_ms)) AND c.revision=t.expected_revision AND c.auth_epoch=t.expected_epoch AND EXISTS (${validState})`,s,who,hash,c,x,ch,...values)
    ]);
    const row=result[3]?.results?.[0];if(!row)fail('INSTALL_NOT_AVAILABLE',409);
    return{connectionId:row.connection_id,expectedRevision:row.expected_revision,epoch:row.expected_epoch,expiresAtMs:row.expires_at_ms};
  }
  async getInstallTicket(who,hash){
    owner(who);if(!stateHash(hash))fail('INSTALL_NOT_AVAILABLE',409);const now=this.#now(),receipt=crypto.randomUUID();const s=this.#site,p=this.#provider,c=this.#config,x=this.#context,ch=this.#channel;
    const eligible=ch===YOUTUBE_DISCOVERY_TARGET?"c.lifecycle='empty' AND c.revision=0 AND c.auth_epoch=0":
      "(c.lifecycle IN ('empty','disconnected') OR (c.lifecycle='active' AND c.expires_at_ms<=planner_youtube_install_tickets.created_at_ms))";
    const result=await this.#batch([
      this.#stmt(`UPDATE planner_youtube_install_tickets SET status='checked_out',checkout_receipt=?
        WHERE site_id=? AND owner_id=? AND state_hash=? AND provider=? AND config_fingerprint=? AND context_fingerprint=?
          AND expected_channel_id=? AND status='pending' AND created_at_ms<=? AND expires_at_ms>?
          AND EXISTS (SELECT 1 FROM planner_youtube_credentials c
            WHERE c.site_id=planner_youtube_install_tickets.site_id AND c.owner_id=planner_youtube_install_tickets.owner_id
              AND c.provider=planner_youtube_install_tickets.provider AND c.connection_id=planner_youtube_install_tickets.connection_id
              AND c.config_fingerprint=? AND c.context_fingerprint=? AND c.expected_channel_id=? AND ${eligible}
              AND c.revision=planner_youtube_install_tickets.expected_revision AND c.auth_epoch=planner_youtube_install_tickets.expected_epoch)
          AND EXISTS (SELECT 1 FROM planner_youtube_oauth_states s
            WHERE s.site_id=planner_youtube_install_tickets.site_id AND s.owner_id=planner_youtube_install_tickets.owner_id
              AND s.state_hash=planner_youtube_install_tickets.state_hash AND s.provider=? AND s.config_fingerprint=?
              AND s.context_fingerprint=? AND s.expected_channel_id=? AND s.consumed_at_ms IS NOT NULL AND s.consumed_at_ms<=?
              AND s.expires_at_ms=planner_youtube_install_tickets.expires_at_ms AND s.expires_at_ms>?)`,
        receipt,s,who,hash,p,c,x,ch,now,now,c,x,ch,p,c,x,ch,now,now),
      this.#stmt('SELECT connection_id,expected_revision,expected_epoch,expires_at_ms FROM planner_youtube_install_tickets WHERE site_id=? AND owner_id=? AND state_hash=? AND checkout_receipt=? AND status=?',s,who,hash,receipt,'checked_out')
    ]);
    if(Number(result[0]?.meta?.changes)!==1)fail('INSTALL_NOT_AVAILABLE',409);const row=result[1]?.results?.[0];if(!row)fail('STORE_OUTCOME_UNCERTAIN',503);
    const handle=Object.freeze({type:'OAuthInstallTicket'});tickets.set(handle,{brand:this.#brand,owner:who,stateHash:hash,receipt,connectionId:row.connection_id,version:row.expected_revision,epoch:row.expected_epoch,expiresAtMs:row.expires_at_ms,used:false});return handle;
  }
  async #pin(configuration,verifiedChannel){
    try{assertYouTubeOfflineConfiguration(configuration);}catch{fail('INSTALL_BINDING_INVALID',409);}
    const {siteId,siteOrigin,clientId,redirectUri,expectedChannelId,context}=configuration;
    if(expectedChannelId!==verifiedChannel)fail('GRANT_CHANNEL_INVALID');
    // Reconstruct the original contract so a valid pin from another Google app
    // cannot be substituted between checkout and the verified grant.
    const source=await createYouTubeDiscoveryConfiguration({siteId,siteOrigin,clientId,redirectUri,
      accountType:'channel',appConfigVersion:context.appConfigVersion});
    if(siteId!==this.#site||source.configFingerprint!==this.#config||source.contextFingerprint!==this.#context)
      fail('INSTALL_BINDING_INVALID',409);
    return new YouTubeCredentialStore(this.#db,{...configuration,cipher:this.#cipher,clock:this.#clock});
  }
  async commitGrant(who,input){
    const discovery=this.#channel===YOUTUBE_DISCOVERY_TARGET;
    const keys=['ticket','grant','attemptBinding'];
    if(discovery)keys.push('pinnedConfiguration');
    const {ticket,grant,attemptBinding,pinnedConfiguration}=dataSnapshot(input,keys,'INSTALL_BINDING_INVALID');
    owner(who);const record=tickets.get(ticket);if(!record||record.brand!==this.#brand||record.owner!==who||record.used)fail('INSTALL_TICKET_INVALID',409);
    // Mark the internal handle spent BEFORE async work. Failure/unknown outcome
    // must not turn into a second token install or an automatic exchange retry.
    record.used=true;
    const binding=dataSnapshot(attemptBinding,['ownerId','siteId','configFingerprint','contextFingerprint','stateHash','expectedChannelId'],'INSTALL_BINDING_INVALID');
    if(binding.ownerId!==who||binding.siteId!==this.#site||binding.configFingerprint!==this.#config||binding.contextFingerprint!==this.#context||binding.stateHash!==record.stateHash||binding.expectedChannelId!==this.#channel)fail('INSTALL_BINDING_INVALID',409);
    const now=this.#now();if(now>=record.expiresAtMs)fail('INSTALL_EXPIRED',409);
    const value=grantSnapshot(grant,now,this.#replyAccess);
    if(discovery&&(record.version!==0||record.epoch!==0))fail('INSTALL_FENCE_CHANGED',409);
    const target=discovery?await this.#pin(pinnedConfiguration,value.channelId):this;
    if(value.channelId!==target.#channel)fail('GRANT_CHANNEL_INVALID');
    const meta={connectionId:record.connectionId,channelId:value.channelId,revision:record.version+1,epoch:record.epoch+1,subject:value.subject,scopes:value.scopes,expiresAtMs:value.expiresAtMs};
    // Seal against the final channel, but compare the ticket and state against
    // the original attempt until the credential and pin commit together.
    const envelope=await this.#cipher.seal('token',target.#ctx(who,record.connectionId),meta,value.accessToken);
    const time=this.#now();if(time>=record.expiresAtMs||time>=value.expiresAtMs)fail('INSTALL_EXPIRED',409);const receipt=crypto.randomUUID();const s=this.#site,p=this.#provider,c=this.#config,x=this.#context,ch=this.#channel;
    const eligible=discovery?initialInstall:"(lifecycle IN ('empty','disconnected') OR (lifecycle='active' AND expires_at_ms<=?))";
    const result=await this.#batch([
      this.#stmt(`UPDATE planner_youtube_credentials SET lifecycle='active',config_fingerprint=?,context_fingerprint=?,expected_channel_id=?,
          revision=?,auth_epoch=?,subject=?,channel_id=?,scopes_json=?,expires_at_ms=?,key_id=?,iv=?,ciphertext=?,last_write_receipt=?,updated_at_ms=?
        WHERE site_id=? AND owner_id=? AND provider=? AND connection_id=? AND config_fingerprint=? AND context_fingerprint=?
          AND expected_channel_id=? AND ${eligible} AND revision=? AND auth_epoch=?
          AND EXISTS (SELECT 1 FROM planner_youtube_install_tickets t JOIN planner_youtube_oauth_states a
            ON a.site_id=t.site_id AND a.owner_id=t.owner_id AND a.state_hash=t.state_hash
            WHERE t.site_id=? AND t.owner_id=? AND t.state_hash=? AND t.checkout_receipt=? AND t.status='checked_out'
              AND t.provider=? AND t.config_fingerprint=? AND t.context_fingerprint=? AND t.expected_channel_id=?
              AND t.connection_id=? AND t.expected_revision=? AND t.expected_epoch=? AND t.expires_at_ms>?
              AND a.provider=? AND a.config_fingerprint=? AND a.context_fingerprint=? AND a.expected_channel_id=?
              AND a.expires_at_ms=t.expires_at_ms AND a.consumed_at_ms IS NOT NULL AND a.consumed_at_ms<=? AND a.expires_at_ms>?)`,
        target.#config,target.#context,target.#channel,meta.revision,meta.epoch,value.subject,value.channelId,JSON.stringify(value.scopes),
        value.expiresAtMs,envelope.keyId,envelope.iv,envelope.ciphertext,receipt,time,
        s,who,p,record.connectionId,c,x,ch,...(discovery?[]:[time]),record.version,record.epoch,
        s,who,record.stateHash,record.receipt,p,c,x,ch,record.connectionId,record.version,record.epoch,time,p,c,x,ch,time,time),
      this.#stmt("UPDATE planner_youtube_install_tickets SET status='committed',completed_at_ms=? WHERE site_id=? AND owner_id=? AND state_hash=? AND checkout_receipt=? AND status='checked_out' AND EXISTS (SELECT 1 FROM planner_youtube_credentials c WHERE c.site_id=? AND c.owner_id=? AND c.provider=? AND c.connection_id=? AND c.last_write_receipt=?)",time,s,who,record.stateHash,record.receipt,s,who,p,record.connectionId,receipt)
    ]);
    if(Number(result[0]?.meta?.changes)!==1||Number(result[1]?.meta?.changes)!==1)fail('INSTALL_FENCE_CHANGED',409);
    return target.getMetadata(who);
  }
  async getMetadata(who){
    owner(who);let row;try{row=await this.#stmt('SELECT * FROM planner_youtube_credentials WHERE site_id=? AND owner_id=? AND provider=?',this.#site,who,this.#provider).first();}catch{fail('STORE_UNAVAILABLE',503);}
    if(!row)return{provider:this.#provider,state:'not_connected',channelId:null,connectionId:null,revision:0,authEpoch:0,expiresAtMs:null,canPublish:false,canRefresh:false};
    if(row.expected_channel_id===YOUTUBE_DISCOVERY_TARGET&&(row.lifecycle!=='empty'||row.revision!==0||row.auth_epoch!==0))
      fail('STORE_RECORD_INVALID',503);
    // A visible verified identity requires an authentic envelope under a currently
    // available key. The decrypted string is never returned by this repository.
    if(row.lifecycle==='active'&&row.config_fingerprint===this.#config&&row.context_fingerprint===this.#context&&row.expected_channel_id===this.#channel)await this.#cipher.open('token',this.#ctx(who,row.connection_id),this.#meta(row),this.#envelope(row));
    const state=(row.config_fingerprint!==this.#config||row.context_fingerprint!==this.#context||row.expected_channel_id!==this.#channel)?'configuration_changed':row.lifecycle==='active'?(row.expires_at_ms<=this.#now()?'expired':'identity_verified'):row.lifecycle==='empty'?'not_connected':'disconnected';
    return{provider:this.#provider,state,...(state==='identity_verified'&&this.#meta(row).scopes.includes(REPLY_SCOPE)?{replyAccess:true}:{}),channelId:row.expected_channel_id===YOUTUBE_DISCOVERY_TARGET?null:row.channel_id??row.expected_channel_id,connectionId:row.connection_id,revision:row.revision,authEpoch:row.auth_epoch,expiresAtMs:row.expires_at_ms,canPublish:false,canRefresh:false};
  }
  async disconnect(who,connectionId,expectedRevision){
    owner(who);if(this.#channel===YOUTUBE_DISCOVERY_TARGET||!textId(connectionId)||!revision(expectedRevision))fail('DISCONNECT_INPUT_INVALID');const time=this.#now(),receipt=crypto.randomUUID();const s=this.#site,p=this.#provider;
    const result=await this.#batch([
      this.#stmt("UPDATE planner_youtube_credentials SET lifecycle='disconnected',revision=revision+1,auth_epoch=auth_epoch+1,subject=NULL,channel_id=NULL,scopes_json='[]',expires_at_ms=NULL,key_id=NULL,iv=NULL,ciphertext=NULL,last_write_receipt=?,updated_at_ms=? WHERE site_id=? AND owner_id=? AND provider=? AND connection_id=? AND revision=? AND expected_channel_id=?",receipt,time,s,who,p,connectionId,expectedRevision,this.#channel),
      this.#stmt("UPDATE planner_youtube_install_tickets SET status='cancelled',completed_at_ms=? WHERE site_id=? AND owner_id=? AND provider=? AND connection_id=? AND status IN ('pending','checked_out') AND EXISTS (SELECT 1 FROM planner_youtube_credentials c WHERE c.site_id=? AND c.owner_id=? AND c.provider=? AND c.connection_id=? AND c.last_write_receipt=?)",time,s,who,p,connectionId,s,who,p,connectionId,receipt)
    ]);
    if(Number(result[0]?.meta?.changes)!==1)fail('CREDENTIAL_REVISION_CONFLICT',409);return this.getMetadata(who);
  }
  async rewrap(who,connectionId,expectedRevision){
    owner(who);if(!textId(connectionId)||!revision(expectedRevision))fail('ROTATION_INPUT_INVALID');const row=await this.#row(who,connectionId);if(!row||row.lifecycle!=='active'||row.config_fingerprint!==this.#config||row.context_fingerprint!==this.#context||row.expected_channel_id!==this.#channel||row.revision!==expectedRevision)fail('CREDENTIAL_REVISION_CONFLICT',409);
    const ctx=this.#ctx(who,connectionId),meta=this.#meta(row);const accessToken=await this.#cipher.open('token',ctx,meta,this.#envelope(row));const next={...meta,revision:meta.revision+1};const envelope=await this.#cipher.seal('token',ctx,next,accessToken);const now=this.#now();
    const result=await this.#run(this.#stmt("UPDATE planner_youtube_credentials SET revision=?,key_id=?,iv=?,ciphertext=?,updated_at_ms=? WHERE site_id=? AND owner_id=? AND provider=? AND connection_id=? AND config_fingerprint=? AND context_fingerprint=? AND expected_channel_id=? AND lifecycle='active' AND revision=? AND auth_epoch=?",next.revision,envelope.keyId,envelope.iv,envelope.ciphertext,now,this.#site,who,this.#provider,connectionId,this.#config,this.#context,this.#channel,expectedRevision,row.auth_epoch));
    if(Number(result?.meta?.changes)!==1)fail('CREDENTIAL_REVISION_CONFLICT',409);return this.getMetadata(who);
  }
  async withAccessToken(who,input,trustedCallback){
    owner(who);const value=snapshot(input,['connectionId','authEpoch'],'CREDENTIAL_CONTEXT_INVALID');if(!textId(value.connectionId)||!revision(value.authEpoch)||typeof trustedCallback!=='function')fail('CREDENTIAL_CONTEXT_INVALID');
    const row=await this.#row(who,value.connectionId);if(!row||row.lifecycle!=='active'||row.config_fingerprint!==this.#config||row.context_fingerprint!==this.#context||row.expected_channel_id!==this.#channel||row.channel_id!==this.#channel||row.auth_epoch!==value.authEpoch||row.expires_at_ms<=this.#now())fail('CREDENTIAL_NOT_AVAILABLE',409);
    const token=await this.#cipher.open('token',this.#ctx(who,value.connectionId),this.#meta(row),this.#envelope(row));
    const current=await this.#row(who,value.connectionId);if(!current||current.lifecycle!=='active'||current.revision!==row.revision||current.auth_epoch!==value.authEpoch||current.expires_at_ms<=this.#now())fail('CREDENTIAL_NOT_AVAILABLE',409);
    return trustedCallback(token,Object.freeze({connectionId:value.connectionId,authEpoch:value.authEpoch,channelId:this.#channel}));
  }

}
