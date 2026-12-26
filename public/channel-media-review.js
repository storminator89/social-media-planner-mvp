import {effectiveText} from './variants.js';
import {BLUESKY_MAX_IMAGES,BLUESKY_MAX_IMAGE_BYTES,blueskyImageType,metaMediaLimit,metaMediaSupported,
  PINTEREST_MAX_IMAGE_BYTES,pinterestImageType} from './data-client/planner-targets.mjs';
import {YT_MAX_BYTES} from './youtube-upload-data.js';

const esc=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

export function loadedImageSize(image,source) {
  if (!source || image?.getAttribute('src')!==source || !image.complete) return null;
  const {naturalWidth:width,naturalHeight:height}=image;
  return width>0&&height>0?{width,height}:null;
}

const manualAttachments=new Set(['threads','mastodon','reddit','x']);
const mib=1024*1024;
function fileLimit(id,type) {
  if (id==='instagram'||id==='facebook') return metaMediaLimit(type);
  if (id==='pinterest') return PINTEREST_MAX_IMAGE_BYTES;
  if (id==='bluesky') return BLUESKY_MAX_IMAGE_BYTES;
  if (id==='youtube') return YT_MAX_BYTES;
  if (id==='tiktok') return 8*mib;
}

export function channelMediaNotes(channelId,items,{size=()=>null,editable=true,getStoredMediaSize}={}) {
  const notes=[];
  const note=(message,action=null,index)=>notes.push({message,action:editable?action:null,index});
  const instagram=channelId==='instagram';
  const meta=instagram||channelId==='facebook';
  const videoUpload=channelId==='tiktok'||channelId==='youtube';
  const pinterest=channelId==='pinterest';
  const bluesky=channelId==='bluesky';
  const validVideo=items.length===1&&['video/mp4','video/webm'].includes(items[0].type);
  const validImages=bluesky&&items.length<=BLUESKY_MAX_IMAGES&&items.every(item=>blueskyImageType(item.type));
  const checkFiles=(meta||pinterest)&&items.length===1||videoUpload&&validVideo||validImages;
  if (instagram&&!items.length) note('JPG für den Feed oder MP4 als Reel.','add-image');
  if (meta&&items.length>1) note('Für die Meta-Übergabe ein einzelnes Bild wählen.');
  if (pinterest&&items.length!==1) note('Für einen Pin ein JPG oder PNG wählen.',items.length?null:'add-image');
  if (videoUpload&&!validVideo) {
    note('Für den Upload ein MP4- oder WebM-Video wählen.',items.length?null:'add-video');
  }
  if (bluesky&&!validImages) {
    note(`Für den Versand bis zu ${BLUESKY_MAX_IMAGES} Bilder wählen.`);
  }
  items.forEach((item,index)=>{
    const video=item.type.startsWith('video/');
    const label=video?'Video':`Bild ${index+1}`;
    if (!item.alt.trim()) note(`${label}: ${video?'Beschreibung':'Alternativtext'} fehlt.`,video&&item.id?null:'edit-description',index);
    if (!checkFiles) return;
    const reasons=[];
    if (meta&&!metaMediaSupported(channelId,item.type)) {
      reasons.push(instagram?(video?'Für Reels MP4 wählen.':'JPG für den Feed wählen.'):'Für die Meta-Übergabe JPG oder PNG oder ein MP4-Reel wählen.');
    } else if (pinterest&&!pinterestImageType(item.type)) {
      reasons.push('Für einen Pin JPG oder PNG wählen.');
    } else if (item.id&&getStoredMediaSize) {
      const limit=fileLimit(channelId,item.type);
      if (limit&&getStoredMediaSize(item.id)>limit) {
        reasons.push(`Für die Übergabe maximal ${bluesky?'2 MB':limit/mib+' MiB'}.`);
      }
    }
    const dimensions=instagram&&!video?size(item,index):null;
    if (dimensions) {
      const {width,height}=dimensions;
      if (width*5<height*4||width*100>height*191) {
        reasons.push(`Seitenverhältnis (${width} × ${height} px) außerhalb der Feed-Empfehlung 4∶5 bis 1,91∶1.`);
      }
    }
    if (reasons.length) note(`${label}: ${reasons.join(' ')}`,video?null:'edit-image',index);
  });
  if(channelId==='linkedin'&&items.length){
    if(items.length!==1||!['image/jpeg','image/png','video/mp4'].includes(items[0].type))note('JPG, PNG oder ein MP4 für die Unternehmensseite wählen.');
    else if(items[0].type==='video/mp4' && getStoredMediaSize?.(items[0].id)>8*mib)note('MP4 auf maximal 8 MiB verkleinern.');
    else if(getStoredMediaSize?.(items[0].id)>10000000)note('LinkedIn-Bild auf maximal 10 MB verkleinern.','edit-image',0);
  }
  if (items.length&&manualAttachments.has(channelId)) note('Anhänge manuell übergeben.');
  return notes;
}

const actionLabels={'add-image':'Bild hinzufügen','add-video':'Video hinzufügen','edit-description':'Beschreibung bearbeiten','edit-image':'Bild bearbeiten'};

export function renderChannelMediaReview(post,channels,{size=()=>null,editable=!post.channelMediaItems,getStoredMediaSize}={}) {
  return post.channels.map(id=>{
    const channel=channels.find(channel=>channel.id===id);
    if (!channel) return '';
    const items=post.channelMediaItems?(post.channelMediaItems[id]??[]):post.mediaItems;
    if (!items.length&&!effectiveText(post,id)?.trim()) return '';
    const notes=channelMediaNotes(id,items,{editable,getStoredMediaSize,size:(item,index)=>size(id,item,index)});
    if (!notes.length) return '';
    return `<li class="attachment-review-channel"><strong>${esc(channel.name)}</strong><ul>${notes.map(({message,action,index})=>{
      const actionLabel=actionLabels[action];
      const target=index===undefined?'':` ${items[index].type.startsWith('video/')?'für das Video':`für Bild ${index+1}`}`;
      return `<li><span>${esc(message)}</span>${actionLabel?`<button type="button" class="button subtle" data-attachment-review-action="${action}" data-attachment-review-channel="${esc(id)}"${index===undefined?'':` data-attachment-review-index="${index}"`} aria-label="${esc(actionLabel+target+' · '+channel.name)}">${esc(actionLabel)}</button>`:''}</li>`;
    }).join('')}</ul></li>`;
  }).join('');
}
