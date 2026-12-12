const OAUTH = '/api/providers/meta/oauth/';
const ID = /^[A-Za-z0-9_-]{1,100}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const ACCOUNT_ID = /^\d{1,40}$/;
const USERNAME = /^[A-Za-z0-9._]{1,30}$/;
const CONFIG = /^\d{1,40}$/;
const STATE = /^[A-Za-z0-9_-]{32,160}$/;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const string = (value, pattern) => typeof value === 'string' && pattern.test(value);
const label = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 255;
const timestamp = value => Number.isSafeInteger(value) && value > 0;
const invalid = () => Error('Ungültige Serverantwort.');

const validTarget = account => object(account) && string(account.pageId,ACCOUNT_ID) && label(account.pageName) &&
  (account.instagramAccountId === null && account.instagramUsername === null ||
    string(account.instagramAccountId,ACCOUNT_ID) && string(account.instagramUsername,USERNAME));

export function readMetaTargets(value) {
  if (!object(value) || !Array.isArray(value.targets) || value.targets.length > 500 ||
    (value.targets.length ? value.targets.length < 2 || !timestamp(value.expiresAtMs) : value.expiresAtMs !== null)) throw invalid();
  const ids = new Set();
  const targets = value.targets.map(account => {
    if (!validTarget(account) || ids.has(account.pageId)) throw invalid();
    const {pageId,pageName,instagramAccountId,instagramUsername} = account;
    ids.add(pageId);
    return {pageId,pageName,instagramAccountId,instagramUsername};
  });
  return {targets,expiresAtMs:value.expiresAtMs};
}

export function readMetaReadiness(value) {
  if (!object(value) || value.schemaVersion !== 1 || value.provider !== 'meta' ||
    !['not_configured','ready','linked','expired'].includes(value.stage) ||
    typeof value.canStart !== 'boolean' || typeof value.canDisconnect !== 'boolean' || typeof value.publishingEnabled !== 'boolean' ||
    typeof value.instagramPublishingEnabled !== 'boolean' || value.instagramPublishingEnabled && !value.publishingEnabled ||
    value.accountSelection !== undefined && typeof value.accountSelection !== 'boolean' ||
    value.instagramDiscoveryEnabled !== undefined && typeof value.instagramDiscoveryEnabled !== 'boolean' ||
    value.instagramDiscoveryEnabled && (!value.accountSelection || !value.publishingEnabled || !value.canStart || value.directInstagram) ||
    value.directInstagram !== undefined && typeof value.directInstagram !== 'boolean') throw invalid();
  const {stage,canStart,canDisconnect,publishingEnabled,instagramPublishingEnabled} = value;
  const status = {stage,canStart,canDisconnect,publishingEnabled,instagramPublishingEnabled};
  if (value.instagramMediaUnavailable !== undefined) {
    if (value.instagramMediaUnavailable !== true || !publishingEnabled || value.directInstagram ||
        instagramPublishingEnabled || value.instagramDiscoveryEnabled || value.instagramUpgradeEnabled ||
        value.instagramUpgradePending) throw invalid();
    status.instagramMediaUnavailable = true;
  }
  if (value.accountSelection) status.accountSelection = true;
  if (value.instagramDiscoveryEnabled) status.instagramDiscoveryEnabled = true;
  if (value.directInstagram) status.directInstagram = true;
  const upgrades = ['instagramUpgradeEnabled','instagramUpgradePending'].filter(key => Object.hasOwn(value,key));
  if (upgrades.length) {
    if (upgrades.length !== 1 || value[upgrades[0]] !== true || stage !== 'linked' || !value.accountSelection ||
        value.directInstagram || !publishingEnabled || instagramPublishingEnabled ||
        value.connection?.instagramAccountId !== null || !string(value.connection.id,UUID)) throw invalid();
    status[upgrades[0]] = true;
  }
  if (value.connection === null) {
    if (['linked','expired'].includes(stage) || canDisconnect || canStart !== (stage === 'ready') || stage === 'not_configured' && publishingEnabled) throw invalid();
    return {...status,connection:null};
  }
  const account = value.connection;
  if (!validTarget(account) || !['linked','expired'].includes(stage) || !canDisconnect || canStart !== (stage === 'expired') ||
    !string(account.id,ID) || !Number.isSafeInteger(account.revision) || account.revision < 1 ||
    !timestamp(account.expiresAtMs) || !account.instagramAccountId && instagramPublishingEnabled) throw invalid();
  const {id,revision,pageId,pageName,instagramAccountId,instagramUsername,expiresAtMs} = account;
  return {...status,connection:{id,revision,pageId,pageName,instagramAccountId,instagramUsername,expiresAtMs}};
}

// Revalidate the normalized Page snapshot. Only the server-issued connection
// reference and revision identify the Facebook grant that may be extended.
export function instagramUpgradeBody(readiness) {
  const status = readMetaReadiness({schemaVersion:1,provider:'meta',...readiness});
  if (!status.instagramUpgradeEnabled) throw invalid();
  return {target:'instagram',connectionId:status.connection.id,revision:status.connection.revision};
}

export function readInstagramReadiness(value) {
  if (!object(value) || value.provider !== 'instagram' ||
      !['not_configured','ready','expired','linked'].includes(value.stage)) throw invalid();
  const {stage,connection} = value;
  // The disabled legacy route reports canPublish instead.
  const publishingEnabled = value.publishingEnabled ?? (stage === 'not_configured' ? value.canPublish : undefined);
  if (typeof publishingEnabled !== 'boolean') throw invalid();
  const canDisconnect = stage === 'linked' || stage === 'expired';
  const status = {stage,canStart:stage === 'ready' || stage === 'expired',canDisconnect,publishingEnabled,
    instagramPublishingEnabled:publishingEnabled};
  if (value.mediaUnavailable !== undefined) {
    if (value.mediaUnavailable !== true || publishingEnabled || stage === 'not_configured') throw invalid();
    status.instagramMediaUnavailable = true;
  }
  if (!canDisconnect) {
    if (connection !== null || stage === 'not_configured' && publishingEnabled) throw invalid();
    return {...status,connection:null};
  }
  if (!object(connection) || !string(connection.id,UUID) ||
      !timestamp(connection.revision) || !timestamp(connection.expiresAtMs) || !string(connection.label,/^@[A-Za-z0-9._]{1,30}$/) ||
      !string(connection.subject,/^[1-9][0-9]{0,30}$/)) throw invalid();
  const {id,revision,expiresAtMs,subject,label} = connection;
  return {...status,connection:{id,revision,expiresAtMs,instagramAccountId:subject,instagramUsername:label.slice(1)}};
}

export function metaAuthorizationURL(value, origin, now = Date.now()) {
  if (!object(value) || typeof value.authorizationUrl !== 'string' || value.authorizationUrl.length > 2000 ||
    !timestamp(value.expiresAtMs) || value.expiresAtMs <= now) throw invalid();
  const url = new URL(value.authorizationUrl);
  const params = url.searchParams;
  if (url.origin !== 'https://www.facebook.com' || url.username || url.password || url.hash ||
    !/^\/v(?:25|26|27)\.0\/dialog\/oauth$/.test(url.pathname) ||
    [...params.keys()].sort().join(',') !== 'client_id,config_id,redirect_uri,response_type,state' ||
    !string(params.get('client_id'),CONFIG) || !string(params.get('config_id'),CONFIG) ||
    !string(params.get('state'),STATE) || params.get('response_type') !== 'code' ||
    params.get('redirect_uri') !== origin + OAUTH + 'callback') throw invalid();
  return url.href;
}
