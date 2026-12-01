import {effectiveText} from './variants.js';

const esc=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

export function loadedImageSize(image,source) {
  if (!source || image?.getAttribute('src')!==source || !image.complete) return null;
  const {naturalWidth:width,naturalHeight:height}=image;
  return width>0&&height>0?{width,height}:null;
}

export function channelMediaNotes(channelId,items,{size=()=>null,editable=true}={}) {
  const notes=[];
  const note=(message,action,index)=>notes.push({message,action:editable?action:null,index});
  const instagram=channelId==='instagram';
  const meta=instagram||channelId==='facebook';
  if (instagram&&!items.length) note('Für die Meta-Übergabe brauchst du ein gespeichertes JPG.', 'add-image');
  if (meta&&items.length>1) note('Für die Meta-Übergabe ist ein einzelnes Bild vorgesehen.');
  items.forEach((item,index)=>{
    const video=item.type.startsWith('video/');
    const label=video?'Video':`Bild ${index+1}`;
    if (!item.alt.trim()) note(`${label}: ${video?'Beschreibung':'Alternativtext'} fehlt.`,video&&item.id?null:'edit-description',index);
    if (meta&&video) {
      note('Für die Meta-Übergabe wird dieses Videoformat nicht angeboten.');
      return;
    }
    if (!meta) return;
    const reasons=[];
    if (item.type!=='image/jpeg'&&(instagram||item.type!=='image/png')) {
      reasons.push(instagram?'JPG für die Meta-Übergabe verwenden.':'JPG oder PNG für die Meta-Übergabe verwenden.');
    }
    const dimensions=instagram?size(item,index):null;
    if (dimensions) {
      const {width,height}=dimensions;
      if (width*5<height*4||width*100>height*191) {
        reasons.push(`Das Seitenverhältnis (${width} × ${height} px) liegt außerhalb des empfohlenen Feed-Bereichs von 4∶5 bis 1,91∶1.`);
      }
    }
    if (reasons.length) note(`${label}: ${reasons.join(' ')}`,'edit-image',index);
  });
  return notes;
}

const actionLabels={'add-image':'Bild hinzufügen','edit-description':'Beschreibung bearbeiten','edit-image':'Bild bearbeiten'};

export function renderChannelMediaReview(post,channels,{size=()=>null,editable=true}={}) {
  return post.channels.map(id=>{
    const channel=channels.find(channel=>channel.id===id);
    if (!channel) return '';
    const items=post.channelMediaItems?.[id]??post.mediaItems;
    if (!items.length&&!effectiveText(post,id)?.trim()) return '';
    const notes=channelMediaNotes(id,items,{editable,size:(item,index)=>size(id,item,index)});
    if (!notes.length) return '';
    return `<li class="attachment-review-channel"><strong>${esc(channel.name)}</strong><ul>${notes.map(({message,action,index})=>{
      const actionLabel=actionLabels[action];
      const target=index===undefined?'':` ${items[index].type.startsWith('video/')?'für das Video':`für Bild ${index+1}`}`;
      return `<li><span>${esc(message)}</span>${actionLabel?`<button type="button" class="button subtle" data-attachment-review-action="${action}" data-attachment-review-channel="${esc(id)}"${index===undefined?'':` data-attachment-review-index="${index}"`} aria-label="${esc(actionLabel+target+' · '+channel.name)}">${esc(actionLabel)}</button>`:''}</li>`;
    }).join('')}</ul></li>`;
  }).join('');
}
