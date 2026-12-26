// Seconds throughout. No HTML parser or dynamic markup for caption files.
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
export const tenths=v=>Math.round(v*10)/10;
export const stamp=time=>{
  const n=Math.max(0,Math.round(time*1000));
  return [Math.floor(n/3600000),Math.floor(n/60000)%60,Math.floor(n/1000)%60].map(v=>String(v).padStart(2,'0')).join(':')+'.'+String(n%1000).padStart(3,'0');
};
function seconds(value){
  const found=value.match(/^(?:(\d{1,2}):)?([0-5]\d):([0-5]\d)[.,](\d{3})$/);
  return found?Number(found[1]||0)*3600+Number(found[2])*60+Number(found[3])+Number(found[4])/1000:NaN;
}
export function readCues(text,duration){
  if(text.length>2000000)throw Error('Untertiteldatei zu groß.');
  const entries=[];
  for(const block of text.replace(/\r\n?/g,'\n').split(/\n{2,}/)){
    const lines=block.trim().split('\n');
    const i=lines.findIndex(line=>line.includes('-->'));
    if(i<0)continue;
    const pair=lines[i].split('-->');
    const start=seconds(pair[0].trim()),end=Math.min(duration,seconds(pair[1].trim().split(/\s+/)[0]));
    const body=lines.slice(i+1).join(' ').replace(/\s+/g,' ').trim();
    if(Number.isFinite(start)&&Number.isFinite(end)&&start<end&&body)
      entries.push({start,end,text:body.slice(0,800).toWellFormed()});
    if(entries.length>6000)throw Error('Höchstens 6.000 Untertitel pro Datei.');
  }
  if(!entries.length)throw Error('Keine passenden Zeitmarken in SRT oder WebVTT.');
  return entries.sort((a,b)=>a.start-b.start);
}

export function subdivide(cues,max=58){
  const output=[];
  for(const cue of cues){
    const words=cue.text.trim().split(/\s+/);
    const lines=[];
    let current='';
    for(const word of words){
      if(current&&current.length+1+word.length>max){lines.push(current);current=''}
      current+=(current?' ':'')+word;
    }
    if(current)lines.push(current);
    const sum=lines.reduce((n,s)=>n+s.length,0);
    let offset=0;
    for(const line of lines){
      const start=cue.start+(cue.end-cue.start)*offset/sum;
      offset+=line.length;
      const end=cue.start+(cue.end-cue.start)*offset/sum;
      output.push({start,end,text:line});
    }
  }
  return output;
}
export function clipCues(cues,start,end){
  return cues.filter(c=>c.start<end&&c.end>start).map(c=>({...c,start:Math.max(c.start,start),end:Math.min(c.end,end)}));
}
export function asVtt(cues,start,end){
  return 'WEBVTT\n\n'+clipCues(cues,start,end).map(c=>stamp(c.start-start)+' --> '+stamp(c.end-start)+'\n'+
    c.text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+'\n\n').join('');
}
const hook=/\b(warum|wie|was|fehler|beispiel|tipp|statt|ergebnis|lerne|lösung|wichtig|how|why|mistake|example|tip|learn|what|here)\b/iu;
function excerpt(text){return text.slice(0,98).toWellFormed()+(text.length>98?' …':'')}
export function highlights(cues,duration,length,energy=[]){
  if(!Number.isFinite(duration)||duration<1||duration>14400||!Number.isFinite(length)||length<1||length>60)return [];
  const limit=Math.min(length,duration);
  const candidates=[];
  // Bound work for long transcripts. Candidate starts follow actual speech,
  // while a pause or a closing sentence receives a higher rank.
  const sorted=cues.filter(c=>c.start<duration&&c.end>c.start);
  const step=Math.max(1,Math.ceil(sorted.length/1500));
  for(let i=0;i<sorted.length;i+=step){
    const first=sorted[i],start=Math.max(0,first.start-.12);
    if(start+limit*.56>duration&&sorted.length>1&&i>0)continue;
    let best=null,summary='';
    for(let j=i;j<Math.min(sorted.length,i+80);j++){
      const row=sorted[j];
      if(row.start>=start+limit)break;
      const end=Math.min(start+limit,duration,row.end+.15),actual=end-start;
      summary+=' '+row.text;
      if(actual<limit*.52&&j+1<sorted.length)continue;
      const boundary=i===0||start-sorted[i-1].end>.25||/[.?!]$/.test(sorted[i-1].text);
      const closing=row.end<=end&&(/[.!?]$/.test(row.text)||!sorted[j+1]||sorted[j+1].start-row.end>.45);
      const reasons=[];
      let score=actual/limit*4+(boundary?1:0)+(closing?1.8:0);
      if(hook.test(first.text)||first.text.includes('?')){score+=2;reasons.push('Einstieg')}
      if(/\d/.test(summary)){score+=.6;reasons.push('Zahlen')}
      if(closing)reasons.push('Satzende');
      if(!best||best.score<score)best={start,end,title:excerpt(first.text),score,reason:reasons.join(' · ')||'Sprechpassage'};
    }
    if(best)candidates.push(best);
  }
  if(!candidates.length){
    for(let t=0;t<=duration-limit+.001;t+=Math.max(3,limit/2)){
      const sample=energy.slice(Math.floor(t),Math.ceil(t+limit));
      const mean=sample.reduce((s,n)=>s+n,0)/(sample.length||1);
      const contrast=sample.reduce((s,n)=>s+Math.abs(n-mean),0)/(sample.length||1);
      const score=mean+2*contrast;
      candidates.push({start:t,end:t+limit,title:score?'Dynamische Tonpassage':'Ausschnitt ab '+stamp(t).slice(0,8),
        score,reason:score?'Pegel & Wechsel':'Zeitfenster'});
    }
  }
  const picked=[];
  for(const item of candidates.sort((a,b)=>b.score-a.score||a.start-b.start)){
    if(picked.some(p=>Math.min(p.end,item.end)-Math.max(p.start,item.start)>Math.min(p.end-p.start,item.end-item.start)*.15))continue;
    picked.push({...item,start:clamp(tenths(item.start),0,duration-1),end:Math.min(tenths(item.end),duration)});
    if(picked.length===5)break;
  }
  return picked;
}
