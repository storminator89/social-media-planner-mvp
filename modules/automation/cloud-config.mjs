// Only the private single-owner deployment opts into the shared Sites timer.
// The owner comes from the same server configuration as the company-page grant.
export function cloudMinutes(env) {
  const value=env?.TAKT_CLOUD_QUEUE_MINUTES;
  return env?.TAKT_LINKEDIN_SETUP_OWNER && ['1','5','10','15','30','60'].includes(value)?Number(value):0;
}
export function heartbeatAge(env) {
  // Permit one missed cloud run plus startup jitter. No change to review TTLs.
  return (5+2*cloudMinutes(env))*60000;
}
export function cloudTarget(env,row) {
  return !cloudMinutes(env) || (row.owner_id===env.TAKT_LINKEDIN_SETUP_OWNER && row.site_origin===env.TAKT_SITE_ORIGIN &&
    (row.provider!=='linkedin'||/^urn:li:organization:[1-9]\d{0,18}$/.test(row.target_subject)));
}
