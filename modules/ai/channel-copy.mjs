import {CHANNELS} from '../data/planner-targets.mjs';

const limits=new Map(CHANNELS.map(c=>[c.id,c.limit]));
const phrases={
  linkedin:'a professional observation, example and takeaway',
  facebook:'a concrete, conversational story and one invitation',
  instagram:'a short visual hook and readable caption with line breaks',
  bluesky:'an independent, specific thought in everyday language',
  mastodon:'plain, contextual language with relevant topical tags',
  threads:'a conversational opinion or question that starts discussion',
  x:'one concise observation with a strong first phrase',
  tiktok:'a spoken hook and a caption for a vertical video',
  youtube:'a searchable first line and a concise video description',
  reddit:'context and an honest discussion question without promotional hype',
  pinterest:'a descriptive first line with a useful idea worth saving'
};
export const validCopyTargets=channels=>channels.length>=2&&channels.every(id=>limits.has(id));
const record=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const string={type:'string'};
export function channelCopyFormat({channels}){
  const captions=record(Object.fromEntries(channels.map(id=>[id,string])));
  return {type:'json_schema',name:'takt_channel_posts',strict:true,
    schema:record({posts:{type:'array',items:record({title:string,channelTexts:captions})}})};
}

export function channelCopyTask({channels,count}){
  // Keep the combined response inside the existing weekly token budget.
  const length=Math.floor(9500/(channels.length*count));
  const targets=channels.map(id=>id+' ('+Math.min(length,limits.get(id),800)+' characters): '+phrases[id]).join('. ');
  const example=Object.fromEntries(channels.map(id=>[id,'original '+id+' caption']));
  return 'Return JSON '+JSON.stringify({posts:[{title:'short internal title',channelTexts:example}]})+
    '. Each post must have an independently written, publishable caption per selected channel. '+
    'Keep each post about the same subject across channels, preserving key facts, names, language and supplied URLs. '+
    'Vary the opening, rhythm and ending for each platform. No duplicate captions, fabricated media, claims of ownership or engagement statistics. '+
    'Do not print platform names as headings. Only use evidence and preferences for their matching channel. '+targets+'.';
}

export function parseChannelCopy(posts,{channels},text){
  const used=new Set();
  const result=[];
  for(const row of posts){
    const title=text(row?.title,100);
    const copy=row?.channelTexts;
    if(!title||Object.keys(row).length!==2||!copy||typeof copy!=='object'||
       Array.isArray(copy)||Object.keys(copy).length!==channels.length)return null;
    const variants=[];
    for(const id of channels){
      if(!Object.hasOwn(copy,id))return null;
      const caption=text(copy[id],1600);
      if(!caption||[...caption].length>limits.get(id))return null;
      const key=caption.replace(/\s+/gu,' ').toLowerCase();
      if(used.has(key))return null;
      used.add(key);
      variants.push([id,caption]);
    }
    // The first channel uses the standard post body. Every other channel has
    // an independent override, exactly as if edited manually in the composer.
    result.push({title,text:variants[0][1],variantTexts:Object.fromEntries(variants.slice(1))});
  }
  return {posts:result};
}
