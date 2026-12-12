/** Explicit channel projections; no uploads, planner writes or browser persistence. */
import {normalizeMediaItems} from './workflows/media-items.mjs';
const fail=()=>{throw Error('Kanalmedien können nicht verlustfrei als Arbeitsfassung gesichert werden.');};
function checkChannels(channels){
 if(!Array.isArray(channels)||!channels.length||channels.length>20||Reflect.ownKeys(channels).length!==channels.length+1)fail();
 const seen=new Set();
 for(let i=0;i<channels.length;i++){
  const field=Object.getOwnPropertyDescriptor(channels,i);
  if(!field?.enumerable||typeof field.value!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(field.value)||seen.has(field.value))fail();
  seen.add(field.value);
 }
}
export function normalizeWorkspaceChannelRefs(value,channels,items){
 checkChannels(channels);
 if(!value||![Object.prototype,null].includes(Object.getPrototypeOf(value))||Reflect.ownKeys(value).length!==channels.length||!Array.isArray(items)||items.length>200)fail();
 const used=new Set(),out={};
 for(const channel of channels){
  const d=Object.getOwnPropertyDescriptor(value,channel);if(!d||!d.enumerable||!Object.hasOwn(d,'value'))fail();const refs=d.value;
  if(!Array.isArray(refs)||Object.getPrototypeOf(refs)!==Array.prototype||refs.length>10||Reflect.ownKeys(refs).length!==refs.length+1)fail();
  const list=[],seen=new Set();for(let i=0;i<refs.length;i++){const r=Object.getOwnPropertyDescriptor(refs,String(i));if(!r||!r.enumerable||!Object.hasOwn(r,'value')||!Number.isInteger(r.value)||r.value<0||r.value>=items.length||seen.has(r.value))fail();seen.add(r.value);used.add(r.value);list.push(r.value);}
  if(list.length>1&&list.some(i=>items[i].kind==='planner_video'))fail();
  Object.defineProperty(out,channel,{value:list,enumerable:true,writable:true,configurable:true});
 }
 if(used.size!==items.length)fail();return out;
}
export function captureWorkspaceChannelMedia(map,channels,priorVersion=4){
 checkChannels(channels);
 if(!map||![Object.prototype,null].includes(Object.getPrototypeOf(map))||Reflect.ownKeys(map).length!==channels.length)fail();
 let schemaVersion=priorVersion===5?5:4;
 const mediaItems=[],channelMediaRefs={},saved=new Map();
 for(const channel of channels){const d=Object.getOwnPropertyDescriptor(map,channel);if(!d||!d.enumerable||!Object.hasOwn(d,'value'))fail();
  const refs=normalizeMediaItems(d.value).map(item=>{
   const video=item.type.startsWith('video/');
   if(video&&!item.id)fail();
   if(video)schemaVersion=5;
   const kind=video?'planner_video':item.id?'planner_image':'local_omitted';
   const slot={kind,alt:item.alt,name:item.name,type:item.type,...(item.id?{id:item.id}:{})};
   if(item.id&&saved.has(item.id)){const index=saved.get(item.id);if(JSON.stringify(mediaItems[index])!==JSON.stringify(slot))fail();return index;}
   const index=mediaItems.length;mediaItems.push(slot);if(item.id)saved.set(item.id,index);return index;
  });Object.defineProperty(channelMediaRefs,channel,{value:refs,enumerable:true,writable:true,configurable:true});
 }
 normalizeWorkspaceChannelRefs(channelMediaRefs,channels,mediaItems);return {schemaVersion,mediaItems,channelMediaRefs};
}
export function projectWorkspaceChannelMedia(payload,mediaItems){
 const refs=normalizeWorkspaceChannelRefs(payload.channelMediaRefs,payload.channels,payload.mediaItems);
 if(![4,5].includes(payload.schemaVersion)||mediaItems.length!==payload.mediaItems.length)fail();
 return Object.fromEntries(payload.channels.map(channel=>{
  const items=normalizeMediaItems(refs[channel].map(i=>mediaItems[i]));
  for(const [index,item] of items.entries()){
   const slot=payload.mediaItems[refs[channel][index]];
   const video=item.type.startsWith('video/');
   if(video&&payload.schemaVersion!==5||slot.kind!==(video?'planner_video':'planner_image')||
     !item.id||['id','type','name','alt'].some(key=>item[key]!==slot[key]))fail();
  }
  // Keep the resolved field order for the editor snapshot and detach every shared reference.
  return [channel,refs[channel].map(i=>({...mediaItems[i]}))];
 }));
}
