// Bootstrap a NEW installation only. No environment reads, credential input,
// provider requests or deployment. The existing worker performs all validation.
import {randomBytes} from 'node:crypto';
import {realpathSync,writeFileSync} from 'node:fs';
import {basename,dirname,isAbsolute,join,relative,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {guideAddresses,guideOrigin} from '../public/account-guide-addresses.js';
import {guideContent} from '../public/account-guide-content.js';
import {CHANNELS} from '../public/data-client/planner-targets.mjs';
import {accountContract} from './account-contracts.mjs';

const channels=new Map(CHANNELS.map(({id,name})=>[id,name]));
const invalid=()=>{throw new Error('Ungültige Einrichtung.');};
const help='npm run setup:accounts -- --origin https://planner.example --site meine-site --out .dev.vars.neu [--delivery] [--via-facebook] ['+[...channels.keys()].join(' ')+']';
const baseKeys=['TAKT_SITE_ID','TAKT_SITE_ORIGIN'];
const deliveryFlags=new Set([
  'TAKT_BLUESKY_OAUTH_PUBLISHING_ENABLED','TAKT_LINKEDIN_PUBLISHING_ENABLED',
  'TAKT_MASTODON_PUBLISHING_ENABLED','TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED',
  'TAKT_META_PUBLISHING_ENABLED','TAKT_PINTEREST_PUBLISHING_ENABLED','TAKT_REDDIT_PUBLISHING_ENABLED',
  'TAKT_THREADS_PUBLISHING_ENABLED','TAKT_TIKTOK_UPLOAD_ENABLED','TAKT_YOUTUBE_PRIVATE_UPLOAD_ENABLED'
]);
const loginFlags=new Set([
  'TAKT_BLUESKY_OAUTH_ENABLED','TAKT_INSTAGRAM_LOGIN_ENABLED','TAKT_LINKEDIN_ENABLED',
  'TAKT_MASTODON_ENABLED','TAKT_META_ENABLED','TAKT_YOUTUBE_ENABLED'
]);

function keyring() {
  return JSON.stringify({activeKeyId:'k1',keys:{k1:randomBytes(32).toString('base64')}});
}

export function accountTemplate({origin,siteId,ids=[...channels.keys()],viaFacebook=false,delivery=false}) {
  if(!guideOrigin(origin)||typeof siteId!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(siteId)||
      !Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!channels.has(id))||
      typeof delivery!=='boolean'||typeof viaFacebook!=='boolean'||viaFacebook&&!ids.includes('instagram'))invalid();
  const lines=[
    '# Takt · Nur für eine neue Installation. Geheim halten und sicher sichern.',
    '# Bestehende Schlüssel weiterverwenden. Keinesfalls mit dieser Vorlage ersetzen.',
    '# Leere Werte ergänzen. Vertrags- und Kostenfreigaben einzeln prüfen.',
    '# Anführungszeichen um JSON gehören zur Datei, nicht zum Wert im Worker.',
    'TAKT_SITE_ID='+siteId,'TAKT_SITE_ORIGIN='+origin
  ];
  const written=new Set(baseKeys);
  for(const id of ids){
    const linked=viaFacebook&&id==='instagram';
    const route=linked?'facebook':'direct';
    const service=linked||id==='facebook'?'meta':id;
    const {keys}=guideContent(id,route);
    const contract=accountContract(service,{origin,siteId});
    lines.push('','# '+channels.get(id)+(linked?' über Facebook':''));
    for(const url of guideAddresses(id,origin,route))lines.push('# '+url);
    if(id==='x')lines.push('# X-Editor ohne API. Optionale Profilprüfung und Kosten sind ausgeschaltet.');
    if(id==='bluesky')lines.push('# Öffentliche Metadaten unter '+origin+'/bluesky-client-metadata.json prüfen.');
    for(const key of keys){
      if(written.has(key))continue;
      written.add(key);
      let value='';
      if(key.endsWith('_KEYRING_JSON'))value=keyring();
      else if(key.endsWith('_CONFIGURATION')||key==='TAKT_X_ACCESS_POLICY'){
        if(!Object.hasOwn(contract??{},key))invalid();
        value=contract[key];
      }else if(key==='TAKT_BLUESKY_SITE_ORIGIN')value=origin;
      else if(loginFlags.has(key))value='true';
      else if(deliveryFlags.has(key))value=String(delivery);
      else if(key.endsWith('_ENABLED'))value='false';
      if(value.includes("'")||/[\r\n]/.test(value))invalid();
      lines.push(key+'='+(value.startsWith('{')?"'"+value+"'":value));
    }
  }
  return lines.join('\n')+'\n';
}

function outputFile(destination) {
  if(!destination||!/^\.dev\.vars(?:\.[A-Za-z0-9_-]+)?$/.test(basename(destination))||destination.endsWith(sep))invalid();
  const parent=realpathSync(dirname(destination));
  // Do not place a private configuration in the static assets or a build directory.
  const root=realpathSync(fileURLToPath(new URL('../',import.meta.url)));
  const dir=relative(root,parent);
  if(dir&&dir!=='..'&&!dir.startsWith('..'+sep)&&!isAbsolute(dir))invalid();
  return join(parent,basename(destination));
}

function run(args){
  if(args.length===1&&args[0]==='--help'){
    console.log(help+'\nNur für neue Installationen. --delivery aktiviert die Versandeinstellungen und bei Instagram die befristete Medienfreigabe. X bleibt manuell.');
    return;
  }
  const flags=new Map(),ids=[];
  for(let i=0;i<args.length;i++){
    const arg=args[i];
    if(flags.has(arg))invalid();
    if(['--origin','--site','--out'].includes(arg)){
      const value=args[++i];
      if(!value||value.startsWith('-'))invalid();
      flags.set(arg,value);
    }else if(['--via-facebook','--delivery'].includes(arg))flags.set(arg,true);
    else if(channels.has(arg))ids.push(arg);
    else invalid();
  }
  const file=outputFile(flags.get('--out'));
  const env=accountTemplate({origin:flags.get('--origin'),siteId:flags.get('--site'),
    ids:ids.length?ids:undefined,delivery:flags.has('--delivery'),viaFacebook:flags.has('--via-facebook')});
  writeFileSync(file,env,{flag:'wx',mode:0o600,flush:true});
  console.log('Private Vorlage erstellt. Leere Felder und Freigaben prüfen, Schlüssel sicher aufbewahren. Anschließend check:setup ausführen.');
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{run(process.argv.slice(2));}
  catch(error){
    console.error(error?.code==='EEXIST'?'Datei existiert bereits. Bestehende Schlüssel bleiben erhalten.':
      'Vorlage konnte nicht erstellt werden. Prüfe Domain, Site-ID, Kanäle und den Pfad zur neuen .dev.vars-Datei.\n'+help);
    process.exitCode=1;
  }
}
