import {mkdir,readFile,readdir,realpath,rename,rm,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../../',import.meta.url));

// This is the entire allowlist. Never copy a server directory recursively:
// modules/data contains repositories and authenticated request handlers too.
export const browserSources=[
  ['modules/data','data-client',[
    'client.mjs','domain.mjs','planner-targets.mjs','reddit-rules.mjs','takt-adapter.mjs',
    'planner-media.mjs','planner-previews.mjs','planner-projection.mjs','planner-receipts.mjs','planner-save.mjs'
  ]],
  ['modules/workflows','workflows',[
    'ai-week.mjs','brand-identity.mjs','community-topics.mjs','date-shift.mjs',
    'design-formats.mjs','design-model.mjs','draft-batch.mjs','draft-labels.mjs','draft-replace.mjs','draft-series.mjs',
    'editorial-angles.mjs','generated-copy.mjs','ideas.mjs','media-items.mjs','posting-insights.mjs',
    'posting-schedules.mjs','queue-priority.mjs','queue-reflow.mjs','queue-swap.mjs',
    'queue.mjs','return-drafts.mjs','strategy.mjs','trial-results.mjs','workflows.mjs'
  ]],
  ['public','mp4-tail/vendor',[
    'composer-original-profile.js','video-still-model.js','video-still-mp4-inspection.js','video-still-webm-inspection.js'
  ]]
];

async function regularPath(path){
  if(await realpath(path)!==path)throw Error('Link in shared browser modules: '+path);
}

async function ensureDirectory(path){
  try{await mkdir(path)}catch(err){if(err.code!=='EEXIST')throw err}
  await regularPath(path);
}

// Generated modules support native ESM in the local server, Node tests and
// the hosted asset bundle. A reader must never see a partially written file.
export async function syncBrowserModules(directory=root){
  const base=resolve(directory,'public');
  await regularPath(base);
  for(const [from,to,files] of browserSources){
    let target=base;
    for(const segment of to.split('/')){
      target=join(target,segment);
      await ensureDirectory(target);
    }
    for(const file of await readdir(target,{withFileTypes:true})){
      if(!file.isFile()||!files.includes(file.name)){
        throw Error('Unexpected file in generated directory: '+join(target,file.name));
      }
    }
    for(const name of files){
      const source=resolve(directory,from,name);
      const output=join(target,name);
      await regularPath(source);
      const bytes=await readFile(source);
      try{
        if(bytes.equals(await readFile(output)))continue;
      }catch(err){if(err.code!=='ENOENT')throw err}
      const temporary=resolve(directory,'.takt-module-'+randomUUID());
      try{
        await writeFile(temporary,bytes,{flag:'wx'});
        await rename(temporary,output);
      }finally{await rm(temporary,{force:true})}
    }
  }
}
