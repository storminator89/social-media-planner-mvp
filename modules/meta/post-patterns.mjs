// Fixed features only. Never return post text, URLs, tags or identities to a model.
const traits = {
  question: text => /[?？]/u.test(text.replace(/https?:\/\/\S+/giu,'')),
  short: text => Array.from(text).length <= 280,
  paragraphs: text => /\n\s*\n/u.test(text),
  hashtags: text => /(?:^|\s)#[\p{L}\p{N}_]/u.test(text),
  link: text => /https?:\/\//iu.test(text),
  list: text => /(?:^|\n)[ \t]*(?:[-•*]|\d{1,2}[.)])\s/u.test(text)
};

export function learningGoals(provider) {
  if(provider==='pinterest')return ['saves','clicks','outbound'];
  if(provider==='reddit')return ['comments','score'];
  const goals=['interactions','comments','reactions'];
  if(!['instagram','youtube','linkedin'].includes(provider))goals.push('shares');
  if(['youtube','threads','tiktok'].includes(provider))goals.push('views');
  return goals;
}

function median(values) {
  if(!values.length)return null;
  const sorted=[...values].sort((a,b)=>a-b);
  return (sorted[Math.floor((sorted.length-1)/2)]+sorted[Math.floor(sorted.length/2)])/2;
}

function score(metrics,goal) {
  const values=goal==='interactions'?[metrics.reactions,metrics.comments]:[metrics[goal]];
  if(!values.every(n=>Number.isSafeInteger(n)&&n>=0))return null;
  const sum=values.reduce((a,b)=>a+b,0);
  return Number.isSafeInteger(sum)?sum:null;
}

// Compare medians within one account. Require replication and majority support
// across pairs so that one unusually popular post cannot define a writing rule.
function compare(rows,trait) {
  const yes=[],no=[];
  for(const row of rows)(row.traits.includes(trait)?yes:no).push(row.value);
  if(yes.length<2||no.length<2)return null;
  const a=median(yes),b=median(no);
  if(Math.abs(a-b)<1||Math.max(a,b)<1.25*Math.min(a,b))return null;
  const wins=yes.reduce((sum,x)=>sum+no.filter(y=>a>b?x>y:y>x).length,0);
  if(wins*3<yes.length*no.length*2)return null;
  return {trait,preferred:a>b,with:{count:yes.length,median:a},without:{count:no.length,median:b}};
}

export function postPatterns(provider,posts,rows,now) {
  const eligible=[];
  let recent=0;
  for(const [index,post] of posts.entries()){
    if(now-Date.parse(post.date)<86400000){recent++;continue;}
    const text=rows[index].post_text.trim();
    if(!text)continue;
    eligible.push({index,metrics:post.metrics,traits:Object.keys(traits).filter(key=>traits[key](text))});
  }
  const results={};
  for(const goal of learningGoals(provider)){
    const ranked=eligible.map(row=>({...row,value:score(row.metrics,goal)}))
      .filter(row=>row.value!==null).sort((a,b)=>b.value-a.value);
    const typical=median(ranked.map(row=>row.value));
    const top=ranked[0];
    const leader=top&&top.value>typical ? {index:top.index,value:top.value,traits:top.traits,
      tied:ranked.filter(row=>row.value===top.value).length} : null;
    const patterns=Object.keys(traits).map(trait=>compare(ranked,trait)).filter(Boolean)
      .sort((a,b)=>Math.abs(b.with.median-b.without.median)-Math.abs(a.with.median-a.without.median)).slice(0,3);
    results[goal]={count:ranked.length,median:typical,recent,leader,patterns};
  }
  return results;
}
