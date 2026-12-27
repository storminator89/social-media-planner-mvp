import {directInstagramEnabled} from '../instagram/direct-config.mjs';
import {hasMetaMediaStorage,isMetaOwner} from './oauth-contract.mjs';
import {getMetaConnection} from './oauth-store.mjs';
import {metaMediaSupported} from '../data/planner-targets.mjs';
import {prepareMetaPublicationReview, readMetaPublicationReceipt, scheduleMetaPublicationReview} from './publication-review.mjs';
import {schedulingEnabled} from './publication-contract.mjs';
import {validateCompose} from './publication-media.mjs';
import {scheduleAvailability} from './schedule-store.mjs';

const idPattern = /^[a-f0-9]{64}$/;
const failed = (status,code) => ({status,body:{error:{code}}});

function validContext(siteOrigin,owner) {
  if (!isMetaOwner(owner) || typeof siteOrigin !== 'string') return false;
  try {
    const url = new URL(siteOrigin);
    return url.protocol === 'https:' && url.origin === siteOrigin;
  } catch {
    return false;
  }
}

function validPublicationId(id) {
  return typeof id === 'string' && idPattern.test(id);
}

export function validateMetaAutomationPayload({provider,text,mediaIds,mediaType} = {}) {
  if (!Array.isArray(mediaIds) || mediaIds.length > 1 || (mediaIds.length && typeof mediaIds[0] !== 'string')) return false;
  const mediaId = mediaIds[0] ?? null;
  if(provider==='facebook' && mediaType==='video/mp4')return false;
  return validateCompose({provider,text,mediaId}) && (mediaId === null || metaMediaSupported(provider,mediaType));
}

async function result(response) {
  const body = await response.json();
  if (body.state === 'review') {
    // The programmatic status representation needs no saved caption or asset metadata.
    return {status:response.status,body:{id:body.id,provider:body.provider,state:body.state}};
  }
  return {status:response.status,body};
}

/** Server-only adapter for actions already authorized by the automation API. */
export function createMetaAutomationPublisher(env,{clock = Date.now,loadConnection = getMetaConnection} = {}) {
  return {
    async preflight({siteOrigin,owner}) {
      const enabled = validContext(siteOrigin,owner) && schedulingEnabled(env);
      const runnerReady = enabled && await scheduleAvailability(env.DB,siteOrigin,clock(),env);
      let connection;
      if (enabled) {
        try {
          connection = await loadConnection(env,{owner,siteOrigin,clock});
        } catch {
          connection = null;
        }
      }
      const instagramEnabled=enabled&&env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED==='true'&&hasMetaMediaStorage(env);
      let instagram=instagramEnabled?connection:null;
      if(instagramEnabled&&directInstagramEnabled(env)){
        try{instagram=await loadConnection(env,{owner,siteOrigin,clock,provider:'instagram'});}
        catch{instagram=null;}
      }
      return {
        enabled,
        runnerReady,
        providers:{
          facebook:Boolean(connection?.pageId),
          instagram:Boolean(instagram?.instagramAccountId),
        },
      };
    },
    async publish({siteOrigin,owner,provider,text,mediaId,source,publicationId,mode}) {
      if (!validContext(siteOrigin,owner) || !validPublicationId(publicationId) || !['publish','schedule'].includes(mode)) {
        return failed(400,'INVALID_REQUEST');
      }
      const context = {siteOrigin,owner,clock,loadConnection};
      try {
        const review = await result(await prepareMetaPublicationReview(env,{
          ...context,body:{provider,text,mediaId,source},publicationId,
        }));
        if (review.status !== 200 || review.body.state !== 'review') return review;
        return await result(await scheduleMetaPublicationReview(env,{
          ...context,id:publicationId,immediate:mode === 'publish',automation:true,
        }));
      } catch {
        return failed(503,'META_REQUEST_UNCONFIRMED');
      }
    },
    async status({siteOrigin,owner,publicationId}) {
      if (!validContext(siteOrigin,owner) || !validPublicationId(publicationId)) return failed(400,'INVALID_REQUEST');
      try {
        return await result(await readMetaPublicationReceipt(env,{siteOrigin,owner,id:publicationId}));
      } catch {
        return failed(503,'META_REQUEST_UNCONFIRMED');
      }
    },
  };
}
