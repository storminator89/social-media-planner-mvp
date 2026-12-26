export function socialSite(env,provider) {
  if (provider==='linkedin' && env.TAKT_LINKEDIN_CONFIGURATION) {
    try {
      const {siteId,siteOrigin}=JSON.parse(env.TAKT_LINKEDIN_CONFIGURATION);
      return {siteId,siteOrigin};
    } catch { return {}; }
  }
  return {siteId:env.TAKT_SITE_ID,siteOrigin:env.TAKT_SITE_ORIGIN};
}
