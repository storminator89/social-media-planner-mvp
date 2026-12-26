// The labels are the only evidence submitted to the writing assistant after approval.
export const dimensions={
  opening:['Einstieg','Mit einer Frage starten','Mit einer konkreten Aussage starten'],
  structure:['Aufbau','Kurze Absätze','Liste mit drei Punkten'],
  tone:['Ton','Sachlich und präzise','Persönlich und nahbar'],
  closing:['Abschluss','Zur Diskussion einladen','Zu einem konkreten nächsten Schritt einladen']
};
export const trialMetrics={
  leads:['Anfragen','Besuche'],signups:['Anmeldungen','Besuche'],sales:['Verkäufe','Besuche'],
  clicks:['Klicks','Impressionen'],replies:['Antworten','Impressionen'],reactions:['Reaktionen','Impressionen']
};
export const onlineMetrics=['leads','signups','sales'];
export const trialDay=(date,offset=0)=>new Date(Date.parse(date+'T00:00Z')+offset*86400000).toISOString().slice(0,10);

function interval(a,n){
  const z=1.96,p=a/n,c=1+z*z/n;
  const midpoint=(p+z*z/(2*n))/c;
  const width=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n)/c;
  return [Math.max(0,midpoint-width),Math.min(1,midpoint+width)];
}

export function compareTrial(rows){
  const sample=rows.map(({observations,events})=>{
    if(!Number.isSafeInteger(observations)||!Number.isSafeInteger(events)||observations<=0||events<0||events>observations)return null;
    return {rate:events/observations,range:interval(events,observations)};
  });
  const result={sample,winner:null};
  if(rows.length!==2||sample.includes(null))return {...result,state:'missing'};
  const [a,b]=sample;
  const delta=Math.abs(b.rate-a.rate);
  if(rows.some(r=>r.observations<100)||rows[0].events+rows[1].events<10)return {...result,delta,state:'thin'};
  const winner=a.range[0]>b.range[1]?0:b.range[0]>a.range[1]?1:null;
  return {...result,delta,winner,state:winner===null?'overlap':'lead'};
}

export function webCounts(trial,report){
  return trial.pair.map(({post,start})=>{
    const codes=new Set(report.links.filter(l=>l.post===post&&l.channel===trial.channel).map(l=>l.code));
    const end=trialDay(start,trial.days-1);
    const rows=report.days.filter(d=>codes.has(d.code)&&d.day>=start&&d.day<=end);
    // Missing days must not be interpreted as measured zeros, even with multiple links.
    const expected=trial.days*codes.size;
    return {observations:rows.reduce((n,r)=>n+r.visits,0),events:rows.reduce((n,r)=>n+r[trial.metric],0),
      loaded:rows.length,expected,complete:expected>0&&expected===rows.length};
  });
}
