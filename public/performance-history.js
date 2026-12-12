import {CHANNELS} from './model.js';
import {createTaktStore} from './data-client/takt-adapter.mjs';
import {createManualPublicationClient} from './manual-publication.js';
import {journalRows,publicationRecordHref,loadMetaHistory,loadMetaSchedule,loadMastodonHistory,
  loadYouTubeHistory,loadSocialHistory,loadBlueskyHistory,socialProviders} from './publication-journal.js';

const states = {
  published:['published','Veröffentlicht'],uploaded:['open','Hochgeladen'],inbox:['open','Im Postfach'],
  processing:['open','In Verarbeitung'],unconfirmed:['open','Unbestätigt'],
  blocked:['failed','Blockiert'],rejected:['failed','Abgelehnt'],expired:['failed','Abgelaufen'],cancelled:['failed','Storniert']
};

export function deliveryRows(plan,snapshot,channel,days,now=Date.now()){
  const {visible}=journalRows(plan,{...snapshot,channel,dueAvailable:false});
  return visible.filter(row=>Object.hasOwn(states,row.state)&&row.recordedAt&&
    Date.parse(row.recordedAt)>=now-days*86400000&&Date.parse(row.recordedAt)<=now).map(row=>{
    const [group,status]=states[row.state];
    const manual=row.source==='manual';
    const title=row.sourceMatches===false?'Frühere Fassung':row.title||row.channelName;
    const link=manual?row.url:publicationRecordHref(row);
    return {group,status:manual?'Manuell bestätigt':status,title,date:row.recordedAt,channel:row.channelId,
      target:row.targetLabel===title?'':row.targetLabel,link:link?.startsWith('#')?'/'+link:link};
  });
}

export async function readDeliveries(channel,days){
  const needs=id=>channel==='all'||channel===id;
  const loaders={
    plan:()=>createTaktStore({timezone:'Europe/Berlin',channels:CHANNELS}).load(),
    manual:()=>createManualPublicationClient().list(),
    ...(needs('facebook')||needs('instagram')?{meta:loadMetaHistory,schedule:loadMetaSchedule}:{}),
    ...(needs('bluesky')?{bluesky:loadBlueskyHistory}:{}),
    ...(needs('mastodon')?{mastodon:loadMastodonHistory}:{}),
    ...(needs('youtube')?{youtube:loadYouTubeHistory}:{}),
    ...(socialProviders.some(needs)?{social:loadSocialHistory}:{})
  };
  const snapshot={};
  let partial=false;
  await Promise.all(Object.entries(loaders).map(async ([key,load])=>{
    try{
      const data=await load();
      snapshot[key]=data.receipts??data;
      if(data.hasMore) partial=true;
    }catch{partial=true;}
  }));
  const plan=snapshot.plan??{posts:[],channels:CHANNELS};
  return {rows:deliveryRows(plan,snapshot,channel,days),partial};
}
