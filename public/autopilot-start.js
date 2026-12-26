// Public starter links fill editable fields only. An incoming URL cannot
// select a brand, send prompts, authorize a refresh or enable preparation.
const goals={
  anfragen:['leads','qualifizierte Anfragen gewinnen'],
  besuche:['visits','mehr Menschen auf die Website bringen'],
  anmeldungen:['signups','mehr Anmeldungen erreichen'],
  verkaeufe:['sales','mehr Verkäufe erzielen']
};
const keys=new Set(['website','projekt','themen','zielgruppe',...Object.keys(goals)]);
const reserved=/(^|\.)(localhost|localhost6|local|localdomain|internal|corp|intranet|test|invalid|example|home|lan|arpa|onion|nip\.io|sslip\.io|localtest\.me|github\.com)$/;
function website(value){
  const host=value.toLowerCase();
  if(!/^[a-z0-9.-]{4,253}$/.test(host)||reserved.test(host))return null;
  const labels=host.split('.');
  if(labels.length<2||!/^[a-z]{2,63}$/.test(labels.at(-1))||
     labels.some(l=>l.startsWith('xn--')||!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l)))return null;
  return {kind:'own',url:'https://'+host+'/'};
}
function project(value){
  const slug=value.replace(/\.git$/i,'');
  if(!/^[a-z0-9-]{1,39}\/[a-z0-9_.-]{1,100}$/i.test(slug)||/\/\.+$/.test(slug))return null;
  return {kind:'release',url:'https://github.com/'+slug+'/releases/latest'};
}
const shortName=value=>/^[\p{L}\d][\p{L}\p{M}\d &.+#-]{0,59}$/u.test(value);

export function autopilotEntry(hash){
  if(hash==='#autopilot')return {};
  const prefix='#autopilot?';
  if(!hash.startsWith(prefix))return null;
  const invalid={invalid:true};
  if(hash.length>1200)return invalid;
  const params=new URLSearchParams(hash.slice(prefix.length));
  const names=[...params.keys()];
  if(names.some(k=>!keys.has(k))||new Set(names).size!==names.length)return invalid;
  const sources=[];
  if(params.has('website'))sources.push(website(params.get('website')));
  if(params.has('projekt'))sources.push(project(params.get('projekt')));
  if(!sources.length||sources.includes(null))return invalid;
  const topics=params.has('themen')?params.get('themen').split(',').map(s=>s.trim()):[];
  const audience=params.get('zielgruppe')??'';
  if(topics.length>5||!topics.every(shortName)||topics.join(', ').length>240||
    params.has('zielgruppe')&&!shortName(audience))return invalid;
  const measures=names.filter(name=>Object.hasOwn(goals,name));
  if(measures.length>1)return invalid;
  const focus=topics.length?'Expertise für '+new Intl.ListFormat('de').format(topics)+' zeigen':'Aktuelle Projekte vorstellen';
  const proposal={sources,topics:topics.join(', '),audience,goal:focus+'.'};
  if(measures.length){
    const value=params.get(measures[0]);
    if(!/^[1-9]\d{0,5}$/.test(value))return invalid;
    const [metric,intent]=goals[measures[0]];
    proposal.goal=focus+' und '+intent+'.';
    proposal.objective={metric,target:Number(value),adapt:false};
  }
  return {proposal};
}

export function previewConfig(current,proposal){
  const base=current??{sources:[],brandId:null,auto:false};
  const sourceKey=s=>s.kind==='release'?s.url.toLowerCase():s.url;
  const known=new Set(base.sources.map(sourceKey));
  const missing=proposal.sources.filter(s=>!known.has(sourceKey(s)));
  const extra=missing.slice(0,8-base.sources.length);
  const fields={};
  for(const key of ['goal','topics','audience','objective'])
    if(!base[key]&&proposal[key])fields[key]=proposal[key];
  const config={...base,...fields,sources:[...base.sources,...extra]};
  return {config,extra,full:extra.length<missing.length,changed:!!(extra.length||Object.keys(fields).length)};
}
