import {dateKey,zonedNow,addDays,zonedInstant,validatePost,characterCount,CHANNELS} from './model.js';
import {findNextPostingSlots} from './workflows/posting-schedules.mjs';
import {freePlanSlots} from './workflows/ai-week.mjs';

export const releaseFormats=[
  {id:'linkedin',channel:'linkedin',name:'Persönlicher Beitrag',day:0,time:'09:00'},
  {id:'facebook',channel:'facebook',name:'Facebook-Seite',day:0,time:'12:00'},
  {id:'thread',channel:'x',name:'Technischer Thread',day:0,time:'15:00'},
  {id:'instagram',channel:'instagram',name:'Bildbeitrag',day:1,time:'17:00'},
  {id:'short',channel:'youtube',name:'Short',day:2,time:'18:00'},
  {id:'followup',channel:'linkedin',name:'Folgebeitrag',day:7,time:'09:00'}
];
const advance=(date,n)=>new Date(Date.parse(date+'T00:00Z')+n*86400000).toISOString().slice(0,10);
export const releaseStart=zone=>dateKey(addDays(zonedNow(zone),1));
export const channelName=id=>CHANNELS.find(c=>c.id===id)?.name;
export const channelLimit=id=>CHANNELS.find(c=>c.id===id)?.limit??0;

export function makeReleaseRows({start,posts,channels,zone,now=Date.now()}){
  const pool=posts.slice(),rows=[];
  for(const format of releaseFormats){
    const channel=channels.find(c=>c.id===format.channel&&c.enabled);
    if(!channel)continue;
    const base=format.id==='followup'?rows.find(r=>r.id==='linkedin')?.local?.slice(0,10):null;
    const day=advance(base||start,format.day),targets=[channel.id];
    let candidates=[],custom=false;
    if(channel.postingSchedule?.slots.length){
      custom=true;
      const after=new Date(zonedInstant(day+'T12:00',zone).getTime()-36*3600000).toISOString();
      const slots=findNextPostingSlots({posts:pool,channels,revision:0},{
        channelIds:targets,postId:crypto.randomUUID(),after,displayTimezone:zone,limit:64,horizonDays:21});
      candidates=slots.suggestions.filter(s=>s.local.slice(0,10)>=day).map(s=>s.local);
    }else{
      candidates=Array.from({length:14},(_,n)=>advance(day,n)+'T'+format.time);
    }
    const local=freePlanSlots({posts:pool,channels,zone,targets,dates:candidates,now}).find(slot=>!slot.reason)?.local||'';
    const row={...format,selected:true,local,custom,parts:format.id==='thread'?['','','']:['']};
    rows.push(row);
    if(local)pool.push({status:'draft',tags:['Vorschlag '+local.replace('T',' ')],channels:targets,timeZone:zone});
  }
  return rows;
}
export function fillRelease(rows,copy){
  for(const row of rows)row.parts=row.id==='thread'?copy.thread.slice():[row.id==='short'?copy.short.caption:copy[row.id]];
}

// An X thread is one calendar appointment. The subsequent replies are
// independent drafts, deliberately not separate scheduled root posts.
export function releaseDrafts({rows,posts,channels,zone,name,prefix,image,video,now=new Date()}){
  const drafts=[],entries=[],stamp=now.toISOString();
  const required=new Set();
  for(const row of rows.filter(r=>r.selected)){
    const {id,channel,local,parts}=row;
    if(!releaseFormats.some(f=>f.id===id&&f.channel===channel)||!channels.some(c=>c.id===channel&&c.enabled)||
      required.has(id)||parts.length!==(id==='thread'?3:1))throw Error('Auswahl der Kanäle prüfen.');
    required.add(id);
    const medium=id==='instagram'?image:id==='short'?video:null;
    const needsFile=['short','instagram'].includes(id)&&!medium;
    if(local&&!needsFile){
      if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(local))throw Error(row.name+' · Termin prüfen.');
      const [slot]=freePlanSlots({posts:[...posts,...drafts],channels,zone,targets:[channel],dates:[local],now:now.getTime()});
      if(slot.reason)throw Error(row.name+' · '+slot.reason);
    }
    if(medium&&!medium.alt?.trim())throw Error(row.name+' · Beschreibung fehlt.');
    for(const [part,text] of parts.entries()){
      const format=id==='thread'?'X-Thread · '+(part+1)+'/3':row.name;
      const body=text.trim(),limit=channelLimit(channel);
      if(!body)throw Error(format+' · Text fehlt.');
      if(characterCount(body)>limit)throw Error(format+' · maximal '+limit+' Zeichen.');
      const key=prefix+'-'+id+'-'+part;
      if(posts.some(p=>p.id===key))throw Error('Diese Kampagne ist bereits in der Planung. Bitte neu laden.');
      const tags=['Kampagne · '+name,format];
      if(local&&!part&&!needsFile)tags.unshift('Vorschlag '+local.replace('T',' '));
      if(needsFile)tags.push(id==='short'?'Video ergänzen':'Bild ergänzen');
      const draft={id:key,title:id==='short'?name:name+' · '+format,text:body,tags,
        channels:[channel],status:'draft',variantTexts:{},mediaItems:medium?[medium]:[],cover:null,
        scheduledAt:null,scheduledInstant:null,scheduleBinding:null,timeZone:zone,createdAt:stamp,updatedAt:stamp};
      const errors=validatePost(draft);
      if(errors.length)throw Error(format+' · '+errors[0]);
      drafts.push(draft);entries.push({id:key,format});
    }
  }
  if(!entries.length)throw Error('Wähle mindestens ein Format.');
  return {drafts,entries};
}
