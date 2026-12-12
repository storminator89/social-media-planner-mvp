// A deployment with an explicitly pinned Instagram account keeps its original Facebook grant.
export function directInstagramEnabled(env){
  if(env?.TAKT_INSTAGRAM_LOGIN_ENABLED!=='true')return false;
  if(!env.TAKT_META_CONFIGURATION)return true;
  try{
    const facebook=JSON.parse(env.TAKT_META_CONFIGURATION);
    return facebook.siteOrigin===env.TAKT_SITE_ORIGIN && facebook.instagramAccountId==null;
  }catch{return false;}
}

// Each table has the same narrow columns for the final transactional send guard.
// The Instagram view cannot select a credential belonging to any other API.
export function metaGrantTable(connection){
  return connection?.instagramLogin===true?'planner_instagram_login_credentials':'planner_meta_credentials';
}
