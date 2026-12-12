import {CHANNELS} from './data-client/planner-targets.mjs';
import {isProviderSiteOrigin} from './provider-setup.js';

const providers=new Set(CHANNELS.map(channel=>channel.id));

export function guideOrigin(origin) {
  if (!isProviderSiteOrigin(origin) || origin.length>253) return false;
  const labels=new URL(origin).hostname.split('.');
  return !['local','internal','lan','home'].includes(labels.at(-1)) &&
    labels.every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}

// Public registration addresses only. They are not evidence of an active grant.
export function guideAddresses(id,origin,route='direct') {
  const viaFacebook=id==='instagram' && route==='facebook';
  if (!providers.has(id) || route!=='direct' && !viaFacebook || !guideOrigin(origin)) return [];
  const service=id==='facebook' || viaFacebook?'meta':id;
  const base=origin+'/api/providers/'+service;
  const callbacks=[base+'/oauth/callback'];
  if (id==='mastodon') callbacks.push(base+'/publishing/oauth/callback');
  return callbacks;
}
