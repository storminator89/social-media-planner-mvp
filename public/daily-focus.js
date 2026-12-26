import {measures,metricName} from './campaign-core.js';
import {effectiveText} from './variants.js';
import {displayTitle} from './model.js';

export function cleanTracking(text){
  return text.replace(/https:\/\/\S+/gu,raw=>{
    try{
      const value=raw.replace(/[.,!?;:)]*$/u,'');
      const url=new URL(value);
      if(!/^tk_[a-f0-9]{20}$/.test(url.searchParams.get('utm_content')))return raw;
      for(const key of ['utm_source','utm_medium','utm_campaign','utm_content'])url.searchParams.delete(key);
      return url.href+raw.slice(value.length);
    }catch{return raw}
  });
}
export function dailyFocus({items,clients,candidates},posts,now){
  const review=[],reuse=[];
  const idMap=new Map(posts.map(p=>[p.id,p]));
  for(const item of items){
    const value=measures(item,posts,now);
    if(!['Prüfen','Auswerten'].includes(value.status)||!value.first)continue;
    const evidence=item.metric==='planned'||item.measured||item.count>0;
    review.push({id:item.id,title:item.name,score:value.percent,
      status:evidence?value.status:'Messwerte ergänzen',
      label:value.count+' / '+item.target+' '+metricName(item.metric)});
  }
  review.sort((a,b)=>a.score-b.score);
  const known=new Set();
  for(const result of candidates){
    const {post,channel,sales,leads,signups}=result;
    const item=idMap.get(post);
    if(!item||item.status==='idea'||!item.channels.includes(channel)||known.has(post))continue;
    const body=cleanTracking(effectiveText(item,channel)).trim();
    if(!body)continue;
    const detail=sales?sales+(sales===1?' Verkauf':' Verkäufe'):leads?leads+(leads===1?' Anfrage':' Anfragen'):
      signups+(signups===1?' Anmeldung':' Anmeldungen');
    reuse.push({id:post,title:item.title||displayTitle(item),body,channel,detail});
    known.add(post);
  }
  const team=clients.filter(c=>c.pending+c.changes+c.approved>0);
  return {review,reuse,team};
}
