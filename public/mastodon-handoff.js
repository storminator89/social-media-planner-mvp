import {effectiveText} from './variants.js';
import {effectiveMediaItems} from './workflows/media-items.mjs';
// The URL carries only an opaque record reference, never draft text or account data.
export function handoffReference(id,revision){
 if(typeof id!=='string'||!id||id.length>100||!/^[A-Za-z0-9_-]+$/.test(id)||!Number.isSafeInteger(revision)||revision<0)throw Error('Ungültiger gespeicherter Stand.');
 return '#planner='+encodeURIComponent(id)+'&revision='+revision;
}
export function parseHandoff(hash){
 if(!hash)return null;
 const p=new URLSearchParams(hash.slice(1));
 if([...p.keys()].sort().join(',')!=='planner,revision'||!/^\d+$/.test(p.get('revision')||''))throw Error('Ungültige Übergabe. Bitte den gespeicherten Beitrag erneut im Planer öffnen.');
 const id=p.get('planner'),revision=Number(p.get('revision'));handoffReference(id,revision);return{id,revision};
}
export function savedMastodonText(state,reference){
 if(!state||state.revision!==reference.revision)throw Error('Der gespeicherte Planerstand hat sich geändert. Bitte den Beitrag im Planer erneut öffnen.');
 return mastodonText(state.posts?.find(post=>post.id===reference.id));
}
function mastodonText(post){
 if(!post||!['draft','scheduled'].includes(post.status)||!post.channels?.includes('mastodon'))throw Error('Kein gespeicherter Mastodon-Beitrag gefunden.');
 let media;
 try{media=effectiveMediaItems(post,'mastodon');}catch{throw Error('Anhänge der Mastodon-Variante prüfen. Der Versanddialog unterstützt nur Text.');}
 if(media.length||Object.hasOwn(post,'media')||post.cover||(post.attachments!=null&&(!Array.isArray(post.attachments)||post.attachments.length>0)))throw Error('Die Mastodon-Variante enthält Anhänge. Der Versanddialog unterstützt nur Text.');
 const text=effectiveText(post,'mastodon');
 if(typeof text!=='string'||!text.trim()||Array.from(text).length>500)throw Error('Der gespeicherte Mastodon-Text muss 1 bis 500 Zeichen enthalten.');
 return text;
}
export function mastodonHandoffURL(post,revision){
 try{
  mastodonText(post);
  return '/mastodon-publish.html'+handoffReference(post.id,revision);
 }catch{return null;}
}
// A deadline also wins if the transport ignores AbortSignal.
export async function boundedPlannerRead(load,timeoutMs=8000){
 let timer;const abort=new AbortController();
 try{return await Promise.race([load(abort.signal),new Promise((_,reject)=>{timer=setTimeout(()=>{abort.abort();reject(Error('Planerstand nicht rechtzeitig verfügbar. Nichts übernommen.'));},timeoutMs);})]);}finally{clearTimeout(timer);abort.abort();}
}
