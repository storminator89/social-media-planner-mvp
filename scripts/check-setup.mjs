// Run the actual Worker readiness routes against empty, in-memory bindings.
// Only GET requests from the planner's account checks are allowed. Never start OAuth.
import {readFileSync} from 'node:fs';
import {parseEnv} from 'node:util';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createSitesHandler} from '../worker/handler.mjs';
import {D1TestAdapter,R2TestAdapter} from '../tests/data/support.mjs';
import {directInstagramEnabled} from '../modules/instagram/direct-config.mjs';
import {blueskyConfiguration} from '../modules/bluesky/publishing-provider.mjs';
import {CHANNELS} from '../public/data-client/planner-targets.mjs';
import {isProviderSiteOrigin} from '../public/provider-setup.js';
import {readQueueLogins} from '../public/queue-login.js';
import {loadSocialLoginAccounts,socialIds} from '../public/social-accounts.js';
import {readMetaReadiness,readInstagramReadiness} from '../public/meta-auth.js';
import {normalizeMastodonStatus} from '../public/mastodon-status.js';
import {normalizeLinkedInReadiness,offersLinkedInLogin} from '../public/linkedin-connection.js';
import {normalizeYouTubeReadiness,offersYouTubeLogin} from '../public/youtube-connection.js';
import {normalizeXReadiness} from '../public/x-connection.js';

const names=new Map(CHANNELS.map(channel=>[channel.id,channel.name]));
const required={
  meta:['META_ENABLED','META_CONFIGURATION','META_APP_SECRET','META_KEYRING_JSON'],
  instagram:['SITE_ID','INSTAGRAM_LOGIN_ENABLED','INSTAGRAM_CLIENT_ID','INSTAGRAM_CLIENT_SECRET','SOCIAL_KEYRING_JSON'],
  linkedin:['LINKEDIN_ENABLED','LINKEDIN_CONFIGURATION','LINKEDIN_CLIENT_SECRET','TOKEN_KEYRING_JSON'],
  youtube:['YOUTUBE_ENABLED','YOUTUBE_CONFIGURATION','YOUTUBE_CLIENT_SECRET','TOKEN_KEYRING_JSON'],
  mastodon:['MASTODON_ENABLED','MASTODON_CONFIGURATION','MASTODON_OWNER_ID','MASTODON_KEYRING_JSON'],
  bluesky:['BLUESKY_OAUTH_ENABLED','BLUESKY_KEYRING_JSON'],
  x:['X_ENABLED','X_CONFIGURATION','X_CLIENT_SECRET','X_KEYRING_JSON','X_ACCESS_POLICY']
};
const deliveryKeys={
  facebook:['META_PUBLISHING_ENABLED'],
  instagram:['META_ENABLED','META_PUBLISHING_ENABLED','META_INSTAGRAM_MEDIA_PUBLIC_ENABLED'],
  bluesky:['BLUESKY_OAUTH_PUBLISHING_ENABLED'],
  youtube:['YOUTUBE_PRIVATE_UPLOAD_ENABLED'],
  tiktok:['TIKTOK_UPLOAD_ENABLED','TIKTOK_MEDIA_ORIGIN']
};
const parse=value=>{try{return JSON.parse(value);}catch{return null;}};
const callback=service=>'/api/providers/'+service+'/oauth/callback';
const fail=()=>{throw Error('Prüfung nicht verfügbar.');};
const attempt=async fn=>{try{return await fn();}catch{return null;}};
function validOrigin(value){
  if(!isProviderSiteOrigin(value)||value.length>253)return false;
  const labels=new URL(value).hostname.split('.');
  return !['local','internal','lan','home'].includes(labels.at(-1))&&
    labels.every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}
function callbackList(origin,service){
  const paths=[origin+callback(service)];
  if(service==='mastodon')paths.push(origin+callback('mastodon/publishing'));
  return paths;
}

function missing(env,keys){
  return keys.map(key=>'TAKT_'+key).filter(key=>key.endsWith('_ENABLED')?env[key]!=='true':!env[key]?.trim());
}
function diagnostics(env,service,origin){
  const prefix=service.toUpperCase();
  const keys=required[service]??['SITE_ID','SOCIAL_KEYRING_JSON',prefix+'_CLIENT_ID',prefix+'_CLIENT_SECRET',
    ...(service==='reddit'?['REDDIT_USER_AGENT']:[])];
  const issues=missing(env,keys);
  const key='TAKT_'+prefix+'_CONFIGURATION';
  if(env[key]&&keys.includes(prefix+'_CONFIGURATION')){
    const config=parse(env[key]);
    if(!config||typeof config!=='object'||Array.isArray(config))issues.push(key+' · JSON');
    else{
      if(config.siteOrigin!==origin)issues.push(key+'.siteOrigin');
      if(service!=='mastodon'&&config.redirectUri!==origin+callback(service))issues.push(key+'.redirectUri');
    }
  }
  if(service==='bluesky'&&env.TAKT_BLUESKY_SITE_ORIGIN&&env.TAKT_BLUESKY_SITE_ORIGIN!==origin)
    issues.push('TAKT_BLUESKY_SITE_ORIGIN');
  if(service==='bluesky'&&env.TAKT_BLUESKY_OWNER_ID&&blueskyConfiguration(env,env.TAKT_BLUESKY_OWNER_ID,origin))
    issues.push('Das fest eingerichtete Bluesky-Konto hat für seinen Inhaber Vorrang.');
  if(!issues.length)issues.push('Werte und Freigaben prüfen · '+keys.map(item=>'TAKT_'+item).join(', '));
  return issues;
}

function localReads(env,origin){
  const handler=createSitesHandler({oauthTransport:fail,aiTransport:fail});
  const cache=new Map();
  const allowed=new Set([...Object.keys(required).map(id=>id+'/oauth/readiness'),
    'meta/oauth/targets','social/readiness','mastodon/publishing/readiness']);
  const root='/api/providers/';
  const fetcher=async(path,{method='GET',body}={})=>{
    if(method!=='GET'||body!==undefined||!path.startsWith(root)||!allowed.has(path.slice(root.length)))fail();
    // Simulate each policy's configured owner locally. Identity at the real site
    // and the existence of provider registrations cannot be verified offline.
    const owner=path.startsWith(root+'mastodon/')?env.TAKT_MASTODON_OWNER_ID:
      path.startsWith(root+'bluesky/')?env.TAKT_BLUESKY_OWNER_ID:
      path.startsWith(root+'x/')?parse(env.TAKT_X_ACCESS_POLICY)?.ownerId:null;
    if(!cache.has(path)){
      const request=new Request(origin+path,{headers:{'oai-authenticated-user-id':owner||'setup-check',
        'X-Planner-Request':'1',Accept:'application/json','Sec-Fetch-Site':'same-origin'}});
      cache.set(path,handler.fetch(request,env));
    }
    const result=await cache.get(path);
    if(!result.ok||result.redirected)fail();
    return result.clone();
  };
  return {fetcher,read:async path=>(await fetcher(root+path)).json()};
}

async function probe(env,ids,origin){
  const {fetcher,read}=localReads(env,origin);
  const routes=await readQueueLogins(ids,{fetcher,siteOrigin:origin});
  const social=ids.some(id=>socialIds.includes(id))?await attempt(()=>loadSocialLoginAccounts('social',{fetcher})):null;
  const direct=directInstagramEnabled(env);
  const report=[];
  for(const id of ids){
    const service=id==='facebook'||id==='instagram'&&!direct?'meta':id;
    const callbacks=callbackList(origin,service);
    const status=async()=>read(service+'/oauth/readiness');
    const login=await attempt(async()=>{
      switch(service){
        case 'meta': {
          const meta=readMetaReadiness(await status());
          return meta.canStart&&(id==='facebook'||meta.accountSelection===true||
            !!parse(env.TAKT_META_CONFIGURATION)?.instagramAccountId);
        }
        case 'instagram': return readInstagramReadiness(await status()).canStart;
        case 'linkedin': return offersLinkedInLogin(normalizeLinkedInReadiness(await status()));
        case 'youtube': return offersYouTubeLogin(normalizeYouTubeReadiness(await status()));
        case 'mastodon': return normalizeMastodonStatus(await status()).phase==='not_connected';
        case 'x': return normalizeXReadiness(await status()).canStart;
        case 'bluesky': return (await loadSocialLoginAccounts('bluesky',{fetcher})).bluesky.stage==='ready';
        default: return social?.[id]?.stage==='ready';
      }
    })===true;
    const delivery=login&&(id==='mastodon'?
      (await attempt(()=>read('mastodon/publishing/readiness')))?.profileRequired===true:
      routes[id]===(service==='instagram'?'instagram':'start'));
    let issues=[];
    if(!login){
      if(id!=='x'||env.TAKT_X_ENABLED==='true')issues=diagnostics(env,service,origin);
      if(id==='instagram'&&!direct)issues.push('Instagram-Ziel der Facebook-Seite oder direkten Instagram Login prüfen.');
    }else if(!delivery&&id!=='x'){
      issues=missing(env,deliveryKeys[id]??[id.toUpperCase()+'_PUBLISHING_ENABLED']);
      if(!issues.length)issues.push(id==='tiktok'?'TAKT_TIKTOK_MEDIA_ORIGIN prüfen':
        id==='youtube'?'TAKT_YOUTUBE_CONFIGURATION.reviewedCloudUploadContract prüfen':
        id==='instagram'?'Instagram-Ziel und Kontofreigabe prüfen':'Versandfreigabe prüfen');
    }
    report.push({id,login,delivery,callbacks,issues});
  }
  return report;
}

export async function checkSetup(values,ids=[...names.keys()]){
  if(!ids.length||ids.some(id=>!names.has(id)))fail();
  const selected=[...new Set(ids)];
  const env=Object.fromEntries(Object.entries(values).filter(([key,value])=>key.startsWith('TAKT_')&&typeof value==='string'));
  const origin=env.TAKT_SITE_ORIGIN;
  if(!validOrigin(origin))return selected.map(id=>({id,login:false,delivery:false,callbacks:[],issues:['TAKT_SITE_ORIGIN']}));
  const DB=new D1TestAdapter();
  try{
    const journal=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url),'utf8'));
    for(const {tag} of journal.entries.slice(8))DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
    return await probe({...env,DB,BUCKET:new R2TestAdapter()},selected,origin);
  }finally{DB.sql.close();}
}

const help='npm run check:setup -- [--file .dev.vars | --callbacks https://planner.example] [--require-delivery] [--json] ['+[...names.keys()].join(' ')+']';
async function run(args){
  if(args.includes('--help')){console.log(help);return;}
  let file=null,origin=null,strict=false,json=false;
  const ids=[];
  for(let i=0;i<args.length;i++){
    const arg=args[i];
    if(arg==='--file'&&!file&&!origin&&args[i+1]&&!args[i+1].startsWith('-'))file=args[++i];
    else if(arg==='--callbacks'&&!origin&&!file&&validOrigin(args[i+1]))origin=args[++i];
    else if(arg==='--require-delivery')strict=true;
    else if(arg==='--json')json=true;
    else if(names.has(arg))ids.push(arg);
    else fail();
  }
  if(origin){
    if(strict)fail();
    const callbacks=Object.fromEntries((ids.length?ids:[...names.keys()]).map(id=>
      [id,callbackList(origin,id==='facebook'?'meta':id)]));
    if(json)console.log(JSON.stringify({offline:true,callbacks}));
    else for(const [id,urls] of Object.entries(callbacks))console.log(names.get(id)+'\n  '+urls.join('\n  '));
    return;
  }
  const input=file?parseEnv(readFileSync(file,'utf8')):process.env;
  const rows=await checkSetup(input,ids.length?ids:undefined);
  const ok=rows.every(row=>strict?row.delivery:row.login||row.id==='x'&&!row.issues.length);
  if(json)console.log(JSON.stringify({offline:true,ok,channels:rows}));
  else{
    console.log('Takt · Lokale Prüfung mit leerer Datenbank und Medienspeicher');
    console.log('Geprüft wird die Konfiguration. Anbieter, Schlüsselgültigkeit und Live-Freigaben bleiben ungeprüft.');
    if(!validOrigin(input.TAKT_SITE_ORIGIN)){
      console.error('Bitte TAKT_SITE_ORIGIN als HTTPS-Adresse ohne abschließenden Schrägstrich setzen.\n'+help);
      process.exitCode=1;
      return;
    }
    for(const row of rows){
      const mode=row.id==='x'?(row.login?'Profil und X-Editor':'X-Editor ohne API'):
        !row.login?'Einrichtung offen':!row.delivery?'Nur Anmeldung':row.id==='tiktok'?'Anmeldung und Postfach':
        row.id==='youtube'?'Anmeldung und Video-Upload':row.id==='mastodon'?'Profil und separate Schreibfreigabe':'Anmeldung und Versand';
      console.log('\n'+names.get(row.id)+' · '+mode);
      for(const path of row.callbacks)console.log('  '+path);
      if(row.issues.length)console.log('  Prüfen · '+row.issues.join(', '));
    }
  }
  if(!ok)process.exitCode=1;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  run(process.argv.slice(2)).catch(()=>{console.error('Eingabe oder lokale Prüfumgebung ungültig.\n'+help);process.exitCode=2;});
}
