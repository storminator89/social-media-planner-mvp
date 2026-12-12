import {directInstagramEnabled} from '../instagram/direct-config.mjs';
import {getDirectInstagramConnection} from '../oauth/social-http.mjs';
import {hashOAuthState,randomBrowserBinding} from '../oauth/http-primitives.mjs';
import {META_OAUTH_TTL_MS,failMetaOAuth,isMetaConnectionId,isMetaId,isMetaOwner,isMetaPageName,isMetaUsername,metaFingerprint,metaNow,resolveMetaOAuthRuntime} from './oauth-contract.mjs';
import {isMetaCodeResult,isMetaSelection} from './oauth-graph.mjs';

const STATE_LIMIT=5;
const revision=value=>Number.isSafeInteger(value)&&value>=0&&value<Number.MAX_SAFE_INTEGER;
// Domain separation binds the requested target to the one-time browser secret.
// Existing Page logins keep the original digest, including in-flight attempts.
const instagramBinding=binding=>metaFingerprint(['takt-meta-instagram-v1',binding]);

export function createMetaOAuthStore({db,cipher,config},owner,clock){
  if(!isMetaOwner(owner))failMetaOAuth('SIGN_IN_REQUIRED',401);
  const {siteId,siteOrigin,apiVersion,configFingerprint,contextFingerprint,scopes}=config;
  const query=(sql,...params)=>db.prepare(sql).bind(...params);
  const claimed=new WeakSet();
  function rememberClaim(stateHash,expectedRevision,consumedAtMs,requireInstagram){
    if(!revision(expectedRevision))failMetaOAuth('META_STATE_UNAVAILABLE');
    const claim=Object.freeze({stateHash,expectedRevision,consumedAtMs,requireInstagram});
    claimed.add(claim);
    return claim;
  }
  async function current(){
    const row=await query('SELECT * FROM planner_meta_credentials WHERE site_id=? AND owner_id=? AND config_fingerprint=?',siteId,owner,configFingerprint).first();
    if(!row||row.expires_at_ms===null)return null;
    if(!isMetaConnectionId(row.connection_id)||!revision(row.revision)||!row.revision||!isMetaId(row.user_id)||
       !isMetaId(row.page_id)||!isMetaPageName(row.page_name)||
       (!config.discoverPages&&(row.page_id!==config.pageId||row.instagram_account_id!==config.instagramAccountId))||
       (row.instagram_account_id===null?row.instagram_username!==null:!isMetaId(row.instagram_account_id)||!isMetaUsername(row.instagram_username))||
       !Number.isSafeInteger(row.expires_at_ms)||row.expires_at_ms<1)failMetaOAuth('META_STORE_UNAVAILABLE');
    return row;
  }
  const publicConnection=row=>({id:row.connection_id,revision:row.revision,pageId:row.page_id,pageName:row.page_name,instagramAccountId:row.instagram_account_id,instagramUsername:row.instagram_username,expiresAtMs:row.expires_at_ms});

  function targetContext(row){
    // Pinned credentials already include their exact target in the runtime fingerprint.
    return config.discoverPages?metaFingerprint([contextFingerprint,row.page_id,row.page_name,row.instagram_account_id,row.instagram_username]):contextFingerprint;
  }
  function bind(row,purpose,context){
    return [
      {siteId,ownerId:owner,provider:'meta',connectionId:`${row.connection_id}:${purpose}`,configFingerprint,contextFingerprint:context},
      {revision:row.revision,epoch:row.revision,subject:purpose==='user'?row.user_id:row.page_id,scopes,expiresAtMs:row.expires_at_ms}
    ];
  }
  async function open(row){
    const context=await targetContext(row);
    const userEnvelope=JSON.parse(row.user_envelope),pageEnvelope=JSON.parse(row.page_envelope);
    const [userAccessToken,pageAccessToken]=await Promise.all([
      cipher.open(...bind(row,'user',context),userEnvelope),
      cipher.open(...bind(row,'page',context),pageEnvelope)
    ]);
    return {userAccessToken,pageAccessToken};
  }

  // Authenticate the exact choices and the consumed OAuth attempt with the temporary token.
  async function selectionBinding(row){
    const fingerprint=await metaFingerprint([contextFingerprint,row.state_hash,row.consumed_at_ms,row.targets_json]);
    const next=row.expected_revision+1;
    return [
      {siteId,ownerId:owner,provider:'meta',connectionId:'selection:'+row.selection_hash,configFingerprint,contextFingerprint:fingerprint},
      {revision:next,epoch:next,subject:row.user_id,scopes,expiresAtMs:row.grant_expires_at_ms}
    ];
  }
  async function pendingSelection(selectionHash){
    if(!config.discoverPages||!selectionHash)return null;
    const now=metaNow(clock);
    const row=await query(`SELECT t.*,s.expected_revision,s.consumed_at_ms,s.expires_at_ms
      FROM planner_meta_oauth_targets t JOIN planner_meta_oauth_states s USING(site_id,owner_id,state_hash)
      WHERE t.site_id=? AND t.owner_id=? AND t.selection_hash=? AND s.config_fingerprint=?
        AND s.consumed_at_ms IS NOT NULL AND s.expires_at_ms>? AND t.grant_expires_at_ms>?
        AND s.expected_revision=COALESCE((SELECT revision FROM planner_meta_credentials WHERE site_id=? AND owner_id=?),0)`,
    siteId,owner,selectionHash,configFingerprint,now,now,siteId,owner).first();
    if(!row)return null;
    const token=await cipher.open(...await selectionBinding(row),JSON.parse(row.user_envelope));
    const expiresAtMs=Math.min(row.expires_at_ms,row.grant_expires_at_ms);
    if(expiresAtMs<=metaNow(clock))return null;
    return {row,targets:JSON.parse(row.targets_json),expiresAtMs,token};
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
    async begin(binding,requireInstagram=false){
      if(requireInstagram&&(config.directInstagram||!config.discoverPages&&!config.instagramAccountId))failMetaOAuth('META_INSTAGRAM_UNAVAILABLE',409);
      const state=randomBrowserBinding();
      const [stateHash,browserHash]=await Promise.all([hashOAuthState(state),requireInstagram?instagramBinding(binding):hashOAuthState(binding)]);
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
      const [browserHash,instagramHash]=await Promise.all([hashOAuthState(binding),instagramBinding(binding)]);
      const now=metaNow(clock);
      const receipt=await query(`UPDATE planner_meta_oauth_states SET consumed_at_ms=?
        WHERE site_id=? AND owner_id=? AND state_hash=? AND browser_hash IN (?,?) AND config_fingerprint=?
          AND consumed_at_ms IS NULL AND created_at_ms<=? AND expires_at_ms>?
          AND expected_revision=COALESCE((SELECT revision FROM planner_meta_credentials WHERE site_id=? AND owner_id=?),0)
        RETURNING expected_revision,browser_hash`,now,siteId,owner,stateHash,browserHash,instagramHash,configFingerprint,now,now,siteId,owner).first();
      if(!receipt)return null;
      return rememberClaim(stateHash,receipt.expected_revision,now,receipt.browser_hash===instagramHash);
    },
    async stageSelection(claim,selection){
      if(!config.discoverPages||!claimed.delete(claim)||!isMetaSelection(selection)||selection.configFingerprint!==configFingerprint)failMetaOAuth('META_STATE_UNAVAILABLE');
      if(claim.requireInstagram&&selection.targets.some(target=>!target.instagramAccountId))failMetaOAuth('META_INSTAGRAM_UNAVAILABLE',409);
      const selector=randomBrowserBinding();
      const row={selection_hash:await hashOAuthState(selector),state_hash:claim.stateHash,expected_revision:claim.expectedRevision,
        consumed_at_ms:claim.consumedAtMs,user_id:selection.userId,grant_expires_at_ms:selection.expiresAtMs,targets_json:JSON.stringify(selection.targets)};
      const envelope=await cipher.seal(...await selectionBinding(row),selection.userAccessToken);
      const now=metaNow(clock);
      if(selection.expiresAtMs<=now)failMetaOAuth('META_TOKEN_EXPIRED');
      const saved=await query(`INSERT INTO planner_meta_oauth_targets
        (site_id,owner_id,state_hash,selection_hash,user_id,grant_expires_at_ms,targets_json,user_envelope)
        SELECT site_id,owner_id,state_hash,?,?,?,?,? FROM planner_meta_oauth_states
        WHERE site_id=? AND owner_id=? AND state_hash=? AND config_fingerprint=? AND consumed_at_ms=? AND expires_at_ms>?
          AND expected_revision=? AND expected_revision=COALESCE((SELECT revision FROM planner_meta_credentials WHERE site_id=? AND owner_id=?),0)`,
      row.selection_hash,row.user_id,row.grant_expires_at_ms,row.targets_json,JSON.stringify(envelope),
      siteId,owner,claim.stateHash,configFingerprint,claim.consumedAtMs,now,claim.expectedRevision,siteId,owner).run();
      if(saved?.meta?.changes!==1)failMetaOAuth('META_STATE_UNAVAILABLE');
      return selector;
    },
    async readSelection(selectionHash){
      const result=await pendingSelection(selectionHash);
      return result?{targets:result.targets,expiresAtMs:result.expiresAtMs}:{targets:[],expiresAtMs:null};
    },
    async discardSelection(selectionHash){
      if(config.discoverPages&&selectionHash)await query(`DELETE FROM planner_meta_oauth_targets
        WHERE site_id=? AND owner_id=? AND selection_hash=?`,siteId,owner,selectionHash).run();
    },
    async takeSelection(selectionHash,pageId){
      const result=await pendingSelection(selectionHash);
      const target=result?.targets.find(item=>item.pageId===pageId);
      if(!target)failMetaOAuth('META_SELECTION_EXPIRED',409);
      const {row,token}=result;
      // Only one concurrent submit can claim this selection. Installation fences the revision again.
      const removed=await query(`DELETE FROM planner_meta_oauth_targets WHERE site_id=? AND owner_id=? AND selection_hash=?
        AND state_hash=? AND user_envelope=?`,siteId,owner,selectionHash,row.state_hash,row.user_envelope).run();
      if(removed?.meta?.changes!==1||result.expiresAtMs<=metaNow(clock))failMetaOAuth('META_SELECTION_EXPIRED',409);
      const selection={target,userId:row.user_id,expiresAtMs:row.grant_expires_at_ms};
      Object.defineProperty(selection,'userAccessToken',{value:token});
      // The authenticated list pins the chosen Page and its Instagram identity.
      return {claim:rememberClaim(row.state_hash,row.expected_revision,row.consumed_at_ms,!!target.instagramAccountId),selection};
    },
    async install(claim,grant){
      if(!claimed.delete(claim)||!isMetaCodeResult(grant)||grant.configFingerprint!==configFingerprint)failMetaOAuth('META_STATE_UNAVAILABLE');
      if(claim.requireInstagram&&!grant.instagramAccountId)failMetaOAuth('META_INSTAGRAM_UNAVAILABLE',409);
      const row={connection_id:crypto.randomUUID(),revision:claim.expectedRevision+1,user_id:grant.userId,page_id:grant.pageId,
        page_name:grant.pageName,instagram_account_id:grant.instagramAccountId,instagram_username:grant.instagramUsername,expires_at_ms:grant.expiresAtMs};
      const context=await targetContext(row);
      const [userEnvelope,pageEnvelope]=await Promise.all([
        cipher.seal(...bind(row,'user',context),grant.userAccessToken),
        cipher.seal(...bind(row,'page',context),grant.pageAccessToken)
      ]);
      const now=metaNow(clock);
      if(row.expires_at_ms<=now)failMetaOAuth('META_TOKEN_EXPIRED');
      const installed=await query(`INSERT INTO planner_meta_credentials
        (site_id,owner_id,config_fingerprint,connection_id,revision,user_id,page_id,page_name,instagram_account_id,instagram_username,expires_at_ms,user_envelope,page_envelope,updated_at_ms)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? FROM planner_meta_oauth_states
        WHERE site_id=? AND owner_id=? AND state_hash=? AND config_fingerprint=? AND consumed_at_ms=? AND expires_at_ms>?
          AND expected_revision=? AND expected_revision=COALESCE((SELECT revision FROM planner_meta_credentials WHERE site_id=? AND owner_id=?),0)
        ON CONFLICT(site_id,owner_id) DO UPDATE SET config_fingerprint=excluded.config_fingerprint,
          connection_id=excluded.connection_id,revision=excluded.revision,user_id=excluded.user_id,page_id=excluded.page_id,
          page_name=excluded.page_name,instagram_account_id=excluded.instagram_account_id,instagram_username=excluded.instagram_username,
          expires_at_ms=excluded.expires_at_ms,user_envelope=excluded.user_envelope,page_envelope=excluded.page_envelope,updated_at_ms=excluded.updated_at_ms`,
      siteId,owner,configFingerprint,row.connection_id,row.revision,row.user_id,row.page_id,grant.pageName,grant.instagramAccountId,grant.instagramUsername,
      row.expires_at_ms,JSON.stringify(userEnvelope),JSON.stringify(pageEnvelope),now,siteId,owner,claim.stateHash,configFingerprint,claim.consumedAtMs,now,claim.expectedRevision,siteId,owner).run();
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
export async function getMetaConnection(env,{owner,siteOrigin,clock=Date.now,provider}={}){
  if(!isMetaOwner(owner))return null;
  if(provider==='instagram'&&directInstagramEnabled(env))return getDirectInstagramConnection(env,{owner,siteOrigin,clock});
  const runtime=await resolveMetaOAuthRuntime(env,siteOrigin);
  return runtime?createMetaOAuthStore(runtime,owner,clock).getConnection():null;
}
