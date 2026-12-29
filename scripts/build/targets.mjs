import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {collectAssets} from './assets.mjs';
import {createBundle} from './bundle.mjs';
import {syncBrowserModules} from './shared.mjs';
import {buildDomain} from './domain.mjs';

export async function buildHosted({frozenPublic,prepareAssets,recovery}={}){
  if(recovery!==undefined&&!['workspace','archive'].includes(recovery))throw Error('Unknown recovery policy');
  if(!!frozenPublic!==(recovery==='workspace'))throw Error('A frozen UI requires workspace write suspension');
  if(!frozenPublic)await syncBrowserModules();
  const assets=await collectAssets(frozenPublic);
  if(prepareAssets)prepareAssets(assets);
  const output=await createBundle('worker/handler.mjs',entry=>
    '\nconst assets='+JSON.stringify(assets)+';\nexport default '+entry+
    '.createSitesHandler({assets,oauthTransport:request=>globalThis.fetch(request)'+(recovery?',recovery:'+JSON.stringify(recovery):'')+'});\n');
  return {output,label:'dependency-free Worker with '+Object.keys(assets).length+' assets'};
}

export const targets=[
  {flag:'--output-directory',folder:'server',build:buildHosted},
  {flag:'--domain-output-directory',folder:'domain',build:buildDomain},
  {
    flag:'--scheduler-output-directory',folder:'scheduler',label:'scheduled-only Worker',
    entry:'worker/schedules.mjs',expose:entry=>`
export default {
  async scheduled(_controller,env){
    await ${entry}.runSchedules(env,{transport:request=>globalThis.fetch(request)});
  }
};
`
  },
  {
    flag:'--automation-output-directory',folder:'automation',label:'HTTP-only automation Worker',
    entry:'modules/automation/http.mjs',expose:entry=>'\nexport default '+entry+'.createAutomationHandler();\n'
  },
  {
    flag:'--tiktok-media-output-directory',folder:'tiktok-media',label:'video-only TikTok relay',
    entry:'modules/social/tiktok-media.mjs',expose:entry=>'\nexport default {fetch(request,env){return '+entry+'.handleTikTokMedia(request,env);}};\n'
  }
];

export async function writeArtifact(directory,source){
  await mkdir(directory,{recursive:true});
  await writeFile(join(directory,'index.js'),source);
}

export async function buildTarget(target,directory){
  const {output,label}=target.build
    ?await target.build()
    :{output:await createBundle(target.entry,target.expose),label:target.label};
  await writeArtifact(directory,output);
  console.log('Built '+label+' ('+Buffer.byteLength(output)+' bytes). Not registered or deployed.');
}
