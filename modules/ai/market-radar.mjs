// Derived from the same owner/brand-scoped snapshots as the Content Radar.
// A mention is one URL, not a count of keyword repetitions or engagement.
const day=86400000;
const normalize=text=>text.normalize('NFKC').toLocaleLowerCase('de').replace(/\s+/gu,' ').trim();
const host=item=>new URL(item.url).hostname.replace(/^www\./,'');
const noise=new Set(('diese dieses dieser diesen einem einer einen durch gegen schon jetzt warum welche welchen welcher werden wurde haben unsere unser deiner deine neuen neues neuer mehr immer können einfach heute wieder besser machen bringt kommt zeigt erste tipps update blog news guide fragen erklärt richtig funktioniert about after first which where their these those there would could should using under with learn introducing from what your that more into').split(' '));
const boundary=char=>!char||!(/[\p{L}\p{N}\p{M}]/u).test(char);
function mentions(text,phrase){
  if(!phrase)return false;
  for(let i=text.indexOf(phrase);i>=0;i=text.indexOf(phrase,i+1)){
    if(boundary(text[i-1])&&boundary(text[i+phrase.length]))return true;
  }
  return false;
}

export function matchingTopics(story,terms){
  const text=normalize(story.title+' '+story.body);
  return terms.filter(word=>mentions(text,normalize(word)));
}

export function marketReport({config,items,checks},now){
  const sources=config.sources.filter(s=>s.kind!=='release');
  const ready=sources.filter(s=>checks.some(c=>c.source===s.url&&c.ok));
  const own=sources.filter(s=>s.kind==='own');
  const complete=own.length>0&&ready.length===sources.length;
  const seen=new Set(),recent=[],previous=[],mine=[];
  for(const story of items.toSorted((a,b)=>(b.date??b.found)-(a.date??a.found))){
    if(story.hidden||story.restored||!ready.some(s=>s.url===story.source&&s.kind===story.kind))continue;
    const age=now-(story.date??story.found);
    if(age<0||age>=30*day||seen.has(story.url))continue;
    seen.add(story.url);
    const row={...story,host:host(story),text:normalize(story.title+' '+story.body)};
    if(story.kind==='own')mine.push(row);
    else if(age<7*day)recent.push(row);
    else if(age<14*day&&story.date!=null)previous.push(row);
  }
  const watched=new Map();
  for(const value of config.topics.split(/[,\n]+/)){
    const term=normalize(value);
    if(term&&!watched.has(term)&&watched.size<12)watched.set(term,value.trim());
  }
  // Only surface unrequested terms that recur in titles on separate hosts.
  const candidates=new Map();
  for(const row of recent){
    for(const word of row.title.match(/\p{L}[\p{L}\p{N}]{4,}/gu)??[]){
      const term=normalize(word);
      if(noise.has(term)||term.length>40||[...watched.keys()].some(key=>mentions(key,term)))continue;
      if(!candidates.has(term))candidates.set(term,{word,hosts:new Set()});
      candidates.get(term).hosts.add(row.host);
    }
  }
  const ids=rows=>rows.map(r=>r.id);
  const topics=[];
  const signatures=new Set();
  function add(term,label,discovered){
    const match=r=>mentions(r.text,term);
    const hits=recent.filter(match);
    if(!hits.length)return;
    const signature=ids(hits).join(',');
    if(discovered&&signatures.has(signature))return;
    signatures.add(signature);
    const ownHits=mine.filter(match);
    topics.push({label,discovered,stories:ids(hits),hosts:new Set(hits.map(r=>r.host)).size,
      competitors:hits.filter(r=>r.kind==='competitor').length,
      dated:hits.filter(r=>r.date!=null).length,previous:ids(previous.filter(match)),
      own:ids(ownHits),gap:complete&&mine.length>0&&!ownHits.length});
  }
  for(const [term,label] of watched)add(term,label,false);
  for(const [term,{word,hosts}] of candidates)if(hosts.size>=2)add(term,word,true);
  topics.sort((a,b)=>b.hosts-a.hosts||b.competitors-a.competitors||b.stories.length-a.stories.length||a.label.localeCompare(b.label,'de'));
  const discoveries=topics.filter(t=>t.discovered).slice(0,6);
  return {topics:topics.filter(t=>!t.discovered||discoveries.includes(t)),
    recent:ids(recent),own:mine.length,ready:ready.length,total:sources.length};
}
