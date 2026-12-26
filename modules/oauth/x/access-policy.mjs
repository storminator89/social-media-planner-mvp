import {ownerContext,snapshot} from './contract.mjs';

const allowedActions = new Map([
  ['/api/providers/x/oauth/start', ['begin_x_authorization']],
  ['/api/providers/x/oauth/callback', ['complete_x_authorization','exchange_x_code','verify_x_identity','persist_x_credentials']],
  ['/api/providers/x/refresh', ['refresh_x_credentials','exchange_x_refresh','verify_x_identity','persist_x_refreshed_credentials']],
  ['/api/providers/x/disconnect', ['disconnect_x_local']],
  ['/api/providers/community/comments',['read_x_replies']],
  ['/api/providers/community/comments/reply',['send_x_reply']],
  ['/api/providers/performance',['read_x_performance']]
]);

// Only an operator-owned policy can opt a hosted account into API use.
// Browser POST data, scopes or credentials cannot extend these permissions.
export async function hostedXPolicy(env,config,owner,url) {
  const raw = env.TAKT_X_ACCESS_POLICY;
  if (!config.profileOnly || url.origin !== config.siteOrigin || typeof raw !== 'string' || raw.length > 4096) return null;
  try {
    const policy = snapshot(JSON.parse(raw),[
      'ownerId','siteId','clientId','appConfigVersion','profileAccess','storeCredentials','apiCostsApproved','offlineAccess',...(config.replyAccess?['replyAccess']:[])
    ]);
    if(config.replyAccess&&(env.TAKT_X_REPLIES_ENABLED!=='true'||policy.replyAccess!==true))return null;
    if (policy.ownerId !== owner || policy.siteId !== config.siteId || policy.clientId !== config.clientId ||
        policy.appConfigVersion !== config.appConfigVersion || policy.profileAccess !== true ||
        policy.storeCredentials !== true || policy.apiCostsApproved !== true ||
        policy.offlineAccess !== config.offlineAccess) return null;
    const expected = await ownerContext(config,owner);
    const actions = allowedActions.get(url.pathname);
    const refresh = url.pathname === '/api/providers/x/refresh';
    return (event,signal) => {
      if (signal?.aborted || !actions?.includes(event.action) || (refresh && !policy.offlineAccess)) return false;
      if(['read_x_replies','send_x_reply'].includes(event.action)&&
          (!config.replyAccess||env.TAKT_X_REPLIES_ENABLED!=='true'||policy.replyAccess!==true))return false;
      if (event.action==='read_x_performance'&&env.TAKT_X_ANALYTICS_ENABLED!=='true')return false;
      if (env.TAKT_X_ENABLED !== 'true' || env.TAKT_X_ACCESS_POLICY !== raw) return false;
      if (!Object.keys(expected).every(key => event.context?.[key] === expected[key])) return false;
      if (event.scopes && event.scopes !== config.scopes) return false;
      if ('offlineAccess' in event && event.offlineAccess !== policy.offlineAccess) return false;
      return true;
    };
  } catch {
    return null;
  }
}
