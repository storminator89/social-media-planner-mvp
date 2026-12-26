import {api} from './campaign-core.js';
import {CHANNELS,validatePost} from './model.js';
import {createTaktStore} from './data-client/takt-adapter.mjs';

export const workspace=()=>createTaktStore({activeOnly:true,channels:CHANNELS,timezone:'Europe/Berlin'});

// A stable id per approved version lets the owner recover a lost acknowledgement
// without writing another draft. Never replace or edit an existing copy.
export async function takeApproved(data){
  const store=workspace();
  const state=await store.load();
  const existing=state.posts.find(post=>post.id===data.draft);
  if(existing){
    if(existing.status!=='draft'||existing.text!==data.text||existing.title!==data.title||
      existing.channels.length!==1||existing.channels[0]!==data.channel||
      existing.variantTexts?.[data.channel]&&existing.variantTexts[data.channel]!==data.text||
      JSON.stringify((existing.mediaItems??[]).map(m=>m.id))!==JSON.stringify(data.media))
      throw Error('Die bereits übernommene Fassung hat sich geändert. Bitte die Entwürfe prüfen.');
  }else{
    const stamp=new Date().toISOString();
    const media=[...store.galleryImages,...store.galleryVideos];
    const mediaItems=data.media.map(id=>media.find(m=>m.id===id));
    if(mediaItems.some(m=>!m))throw Error('Medium fehlt in der Mediathek. Bitte die Freigabe prüfen.');
    const draft={id:data.draft,status:'draft',title:data.title,text:data.text,channels:[data.channel],mediaItems,variantTexts:{},cover:null,
      scheduledAt:null,scheduledInstant:null,scheduleBinding:null,timeZone:state.settings?.timezone||'Europe/Berlin',
      tags:['Teamfreigabe'],createdAt:stamp,updatedAt:stamp};
    const errors=validatePost(draft);
    if(errors.length)throw Error(errors[0]);
    const next=await store.save({...state,posts:[...state.posts,draft]});
    if(!next?.posts.some(p=>p.id===draft.id&&p.status==='draft'))throw Error('Entwürfe prüfen. Speicherung unklar.');
  }
  if(data.brandId){
    const brand=await api('knowledge/brands');
    await api('knowledge/brands',{action:'assign',version:brand.version,brandId:data.brandId,postIds:[data.draft]});
  }
}
