export const fields=['visits','leads','signups','sales'];
export const fieldNames=['Besuche','Anfragen','Anmeldungen','Verkäufe'];
const columns=['day','code',...fields];

export function totals(data,{postIds,channel,from,to}={}){
  const groups=new Map();
  for(const link of data.links){
    if(postIds&&!postIds.includes(link.post)||channel&&link.channel!==channel)continue;
    groups.set(link.code,{...link,entries:0,visits:0,leads:0,signups:0,sales:0});
  }
  const combined={visits:0,leads:0,signups:0,sales:0,entries:0};
  for(const row of data.days){
    if(from&&row.day<from||to&&row.day>to)continue;
    const link=groups.get(row.code);
    if(!link)continue;
    for(const key of fields){link[key]+=row[key];combined[key]+=row[key]}
    link.entries++;combined.entries++;
  }
  return {...combined,links:[...groups.values()].sort((a,b)=>b.leads-a.leads||b.visits-a.visits||b.created-a.created)};
}

// Numeric daily totals only. No raw GA exports, cookie or customer identifiers.
export function readDaily(text){
  if(text.length>100000)throw Error('Bitte höchstens 250 Tageswerte importieren.');
  const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
  const sep=lines[0].includes(';')?';':',';
  const cells=line=>line.split(sep).map(v=>v.trim().replace(/^"([^"]*)"$/,'$1'));
  const order=cells(lines.shift());
  if(order.length!==columns.length||!columns.every(key=>order.includes(key))||!lines.length||lines.length>250)
    throw Error('Spalten und Größe der CSV-Datei prüfen.');
  return lines.map((line,i)=>{
    const values=cells(line);
    if(values.length!==columns.length||values.some((v,j)=>fields.includes(order[j])&&!/^\d{1,8}$/.test(v)))
      throw Error('Zeile '+(i+2)+' enthält ungültige Werte.');
    return Object.fromEntries(order.map((key,j)=>[key,fields.includes(key)?Number(values[j]):values[j]]));
  });
}
export function dailyCsv(rows){
  return [columns.join(','),...rows.map(row=>columns.map(key=>row[key]).join(','))].join('\r\n')+'\r\n';
}
export function insertAttribution(text,link){
  if(text.includes(link.url))return text;
  const url=new URL(link.url);
  for(const key of [...url.searchParams.keys()])if(/^utm_/i.test(key))url.searchParams.delete(key);
  const original=url.href;
  // Do not partially replace a different URL that merely shares its origin.
  const pieces=text.split(/(\s+)/);
  const index=pieces.findIndex(piece=>{
    try{return new URL(piece).href===original}catch{return false}
  });
  if(index<0)return [text.trimEnd(),link.url].filter(Boolean).join('\n\n');
  pieces[index]=link.url;
  return pieces.join('');
}
