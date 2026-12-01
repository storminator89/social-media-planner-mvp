import {hashOAuthState,randomBrowserBinding} from '../oauth/http-primitives.mjs';
import {META_OAUTH_TTL_MS,failMetaOAuth,isMetaConnectionId,isMetaId,isMetaOwner,isMetaPageName,isMetaUsername,metaNow,resolveMetaOAuthRuntime} from './oauth-contract.mjs';
import {isMetaCodeResult} from './oauth-graph.mjs';

const STATE_LIMIT=5;
const revision=value=>Number.isSafeInteger(value)&&value>=0&&value<Number.MAX_SAFE_INTEGER;

export function createMetaOAuthStore({db,cipher,config},owner,clock){
  if(!isMetaOwner(owner))failMetaOAuth('SIGN_IN_REQUIRED',401);
  const {siteId,siteOrigin,apiVersion,configFingerprint,contextFingerprint,scopes}=config;
  const query=(sql,...params)=>db.prepare(sql).bind(...params);
  const claimed=new WeakSet();
  async function current(){
    const row=await query('SELECT * FROM planner_meta_credentials WHERE site_id=? AND owner_id=? AND config_fingerprint=?',siteId,owner,configFingerprint).first();
    if(!row||row.expires_at_ms===null)return null;
    if(!isMetaConnectionId(row.connection_id)||!revision(row.revision)||!row.revision||!isMetaId(row.user_id)||
       row.page_id!==config.pageId||!isMetaPageName(row.page_name)||row.instagram_account_id!==config.instagramAccountId||
       (config.instagramAccountId?!isMetaUsername(row.instagram_username):row.instagram_username!==null)||
       !Number.isSafeInteger(row.expires_at_ms)||row.expires_at_ms<1)failMetaOAuth('META_STORE_UNAVAILABLE');
    return row;
  }
  const publicConnection=row=>({id:row.connection_id,revision:row.revision,pageId:row.page_id,pageName:row.page_name,instagramAccountId:row.instagram_account_id,instagramUsername:row.instagram_username,expiresAtMs:row.expires_at_ms});

  function bind(row,purpose){
    return [
      {siteId,ownerId:owner,provider:'meta',connectionId:`${row.connection_id}:${purpose}`,configFingerprint,contextFingerprint},
      {revision:row.revision,epoch:row.revision,subject:purpose==='user'?row.user_id:row.page_id,scopes,expiresAtMs:row.expires_at_ms}
    ];
  }
  async function open(row){
    const [userAccessToken,pageAccessToken]=await Promise.all([
      cipher.open(...bind(row,'user'),JSON.parse(row.user_envelope)),
      cipher.open(...bind(row,'page'),JSON.parse(row.page_envelope))
    ]);
    return {userAccessToken,pageAccessToken};
  }

  return {
    async readiness(){
      const row=await current();
      if(!row)return {stage:'ready',canStart:true,canDisconnect:false,connection:null};
      if(row.expires_at_ms>metaNow(clock))await open(row);
      const expired=row.expires_at_ms<=metaNow(clock);
      return {stage:expired?'expired':'linked',canStart:expired,canDisconnect:true,connection:publicConnection(row)};
    },
    async getConnection(){
      const row=await current();
      if(!row||row.expires_at_ms<=metaNow(clock))return null;
      const tokens=await open(row);
      if(row.expires_at_ms<=metaNow(clock))return null;
      const {id:connectionId,expiresAtMs,...connection}=publicConnection(row);
      const result={siteId,siteOrigin,apiVersion,owner,connectionId,...connection};
      Object.defineProperties(result,{
        pageAccessToken:{value:tokens.pageAccessToken},userAccessToken:{value:tokens.userAccessToken},expiresAtMs:{value:expiresAtMs}
      });
      return Object.freeze(result);
    },
    async begin(binding){
      const state=randomBrowserBinding();
      const [stateHash,browserHash]=await Promise.all([hashOAuthState(state),hashOAuthState(binding)]);
      const now=metaNow(clock),expiresAtMs=now+META_OAUTH_TTL_MS;
      await query(`DELETE FROM planner_meta_oauth_states WHERE site_id=? AND owner_id=? AND state_hash IN
        (SELECT state_hash FROM planner_meta_oauth_states WHERE site_id=? AND owner_id=? AND expires_at_ms<=? LIMIT 100)`,siteId,owner,siteId,owner,now).run();
      const inserted=await query(`INSERT INTO planner_meta_oauth_states
        (site_id,owner_id,state_hash,browser_hash,config_fingerprint,expected_revision,created_at_ms,expires_at_ms)
        SELECT ?,?,?,?,?,COALESCE((SELECT revision FROM planner_meta_credentials WHERE site_id=? AND owner_id=?),0),?,?
        WHERE (SELECT COUNT(*) FROM planner_meta_oauth_states WHERE site_id=? AND owner_id=? AND expires_at_ms>?)<?
          AND NOT EXISTS (SELECT 1 FROM planner_meta_credentials WHERE site_id=? AND owner_id=? AND config_fingerprint=? AND expires_at_ms>?)`,
      siteId,owner,stateHash,browserHash,configFingerprint,siteId,owner,now,expiresAtMs,siteId,owner,now,STATE_LIMIT,siteId,owner,configFingerprint,now).run();
      if(inserted?.meta?.changes===0){
        const row=await current();
        if(row&&row.expires_at_ms>now)failMetaOAuth('META_ALREADY_LINKED',409);
        failMetaOAuth('META_STATE_LIMIT',429);
      }
      if(inserted?.meta?.changes!==1)failMetaOAuth('META_STATE_UNAVAILABLE');
      return {state,stateHash,expiresAtMs};
    },
    async claim(stateHash,binding){
      const browserHash=await hashOAuthState(binding),now=metaNow(clock);
      const receipt=await query(`UPDATE planner_meta_oauth_states SET consumed_at_ms=?
        WHERE site_id=? AND owner_id=? AND state_hash=? AND browser_hash=? AND config_fingerprint=?
          AND consumed_at_ms IS NULL AND created_at_ms<=? AND expires_at_ms>?
          AND expected_revision=COALESCE((SELECT revision FROM planner_meta_credentials WHERE site_id=? AND owner_id=?),0)
        RETURNING expected_revision`,now,siteId,owner,stateHash,browserHash,configFingerprint,now,now,siteId,owner).first();
      if(!receipt)return null;
      if(!revision(receipt.expected_revision))failMetaOAuth('META_STATE_UNAVAILABLE');
      const claim=Object.freeze({stateHash,expectedRevision:receipt.expected_revision,consumedAtMs:now});
      claimed.add(claim);
      return claim;
    },
    async install(claim,grant){
      if(!claimed.delete(claim)||!isMetaCodeResult(grant)||grant.configFingerprint!==configFingerprint)failMetaOAuth('META_STATE_UNAVAILABLE');
      const row={connection_id:crypto.randomUUID(),revision:claim.expectedRevision+1,user_id:grant.userId,page_id:grant.pageId,expires_at_ms:grant.expiresAtMs};
      const [userEnvelope,pageEnvelope]=await Promise.all([
        cipher.seal(...bind(row,'user'),grant.userAccessToken),
        cipher.seal(...bind(row,'page'),grant.pageAccessToken)
      ]);
      const now=metaNow(clock);
      if(row.expires_at_ms<=now)failMetaOAuth('META_TOKEN_EXPIRED');
      const installed=await query(`INSERT INTO planner_meta_credentials
        (site_id,owner_id,config_fingerprint,connection_id,revision,user_id,page_id,page_name,instagram_account_id,instagram_username,expires_at_ms,user_envelope,page_envelope,updated_at_ms)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? FROM planner_meta_oauth_states
        WHERE site_id=? AND owner_id=? AND state_hash=? AND config_fingerprint=? AND consumed_at_ms=? AND expires_at_ms>?
          AND expected_revision=COALESCE((SELECT revision FROM planner_meta_credentials WHERE site_id=? AND owner_id=?),0)
        ON CONFLICT(site_id,owner_id) DO UPDATE SET config_fingerprint=excluded.config_fingerprint,
          connection_id=excluded.connection_id,revision=excluded.revision,user_id=excluded.user_id,page_id=excluded.page_id,
          page_name=excluded.page_name,instagram_account_id=excluded.instagram_account_id,instagram_username=excluded.instagram_username,
          expires_at_ms=excluded.expires_at_ms,user_envelope=excluded.user_envelope,page_envelope=excluded.page_envelope,updated_at_ms=excluded.updated_at_ms`,
      siteId,owner,configFingerprint,row.connection_id,row.revision,row.user_id,row.page_id,grant.pageName,grant.instagramAccountId,grant.instagramUsername,
      row.expires_at_ms,JSON.stringify(userEnvelope),JSON.stringify(pageEnvelope),now,siteId,owner,claim.stateHash,configFingerprint,claim.consumedAtMs,now,siteId,owner).run();
      if(installed?.meta?.changes!==1)failMetaOAuth('META_STATE_UNAVAILABLE');
    },
    async disconnect({connectionId,revision:expected}){
      const disconnected=await query(`UPDATE planner_meta_credentials SET revision=revision+1,user_id=NULL,page_id=NULL,page_name=NULL,
        instagram_account_id=NULL,instagram_username=NULL,expires_at_ms=NULL,user_envelope=NULL,page_envelope=NULL,updated_at_ms=?
        WHERE site_id=? AND owner_id=? AND config_fingerprint=? AND revision=? AND connection_id=? AND expires_at_ms IS NOT NULL`,
      metaNow(clock),siteId,owner,configFingerprint,expected,connectionId).run();
      if(disconnected?.meta?.changes===0)failMetaOAuth('META_CONNECTION_CHANGED',409);
      if(disconnected?.meta?.changes!==1)failMetaOAuth('META_STORE_UNAVAILABLE');
    }
  };
}

// For hosted server code after the Worker has verified the Sites owner.
export async function getMetaConnection(env,{owner,siteOrigin,clock=Date.now}={}){
  if(!isMetaOwner(owner))return null;
  const runtime=await resolveMetaOAuthRuntime(env,siteOrigin);
  return runtime?createMetaOAuthStore(runtime,owner,clock).getConnection():null;
}
