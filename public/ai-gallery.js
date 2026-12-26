import {createPlannerClient} from './data-client/client.mjs';
import {isSavedImage} from './saved-images.js';

function remember(record, name, alt, id) {
  const media = {id:record.id, url:record.url, name:record.filename, type:record.mimeType, alt:record.altText};
  if (!isSavedImage(media) || media.type !== 'image/png' || media.name !== name ||
      media.alt !== alt || (id && media.id !== id)) {
    throw Error('Speicherung unklar. Bitte die Mediathek prüfen.');
  }
  window.TaktStore?.rememberGalleryImage(record);
  document.dispatchEvent(new Event('takt-gallery-changed'));
  return media;
}

export async function saveImage(file) {
  const date = new Date().toISOString().slice(0,19).replace('T','-').replaceAll(':','-');
  const name = 'Takt-KI-'+date+'-'+crypto.randomUUID().slice(0,5)+'.png';
  const record = await createPlannerClient().uploadMedia(new File([file],name,{type:'image/png'}));
  return remember(record,name,'');
}

export async function describeImage(media, alt) {
  if (media.alt === alt) return media;
  const response = await fetch(media.url+'/description',{
    method:'PUT',redirect:'error',credentials:'same-origin',cache:'no-store',
    headers:{'Content-Type':'application/json','X-Planner-Request':'1'},
    body:JSON.stringify({previous:media.alt,alt})
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error?.message || 'Beschreibung konnte nicht gespeichert werden.');
  return remember(result,media.name,alt,media.id);
}

export function startPost(text, media, brandId=null) {
  const key = 'ai-post-'+crypto.randomUUID();
  sessionStorage.setItem(key,JSON.stringify({text,id:media?.id,brandId,expires:Date.now()+120000}));
  location.assign('/#'+key);
}

export function takePost() {
  const key = location.hash.slice(1);
  if (!/^ai-post-[a-f0-9-]{36}$/.test(key)) return;
  history.replaceState(null,'','/#calendar');
  const data = sessionStorage.getItem(key);
  sessionStorage.removeItem(key);
  if (!data) return;
  const post = JSON.parse(data);
  if (post.expires>Date.now() && typeof post.text==='string' && post.text.length<=20000) return post;
}
