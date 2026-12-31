import {packDesigner} from './designer.mjs';
import {open,readdir,readFile} from 'node:fs/promises';
import {constants} from 'node:fs';
import {extname,join,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {assetType} from '../../modules/security/asset-type.mjs';

export const publicRoot=fileURLToPath(new URL('../../public/',import.meta.url));

async function readAsset(path,type){
  const flags=constants.O_RDONLY | (constants.O_NOFOLLOW??0) | (constants.O_NONBLOCK??0);
  const file=await open(path,flags);
  try{
    if(!(await file.stat()).isFile())throw Error('Unsupported public asset');
    if(['.webp','.woff','.woff2'].includes(extname(path)))return {type,encoding:'base64',body:await file.readFile('base64')};
    return {type,body:await file.readFile('utf8')};
  }finally{await file.close()}
}

// Keep the inventory ordered so a rebuild of a release is reproducible.
export async function collectAssets(directory=publicRoot){
  const assets=Object.create(null);
  async function walk(folder){
    const entries=await readdir(folder,{withFileTypes:true});
    for(const entry of entries.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
      const path=join(folder,entry.name);
      if(entry.isSymbolicLink())throw Error('Symlink not allowed in public inventory');
      if(entry.isDirectory()){
        await walk(path);
        continue;
      }
      const type=assetType(extname(path));
      if(!entry.isFile()||!type)throw Error('Unsupported public asset: '+path);
      const key='/'+relative(directory,path).split(sep).join('/');
      assets[key]=await readAsset(path,type);
    }
  }
  await walk(directory);
  // A hosted build must always use the authenticated bootstrap, even for
  // a frozen UI being served by the current backend during recovery.
  assets['/bootstrap.mjs'].body=await readFile(new URL('../../worker/bootstrap.mjs',import.meta.url),'utf8');
  // Frozen recovery snapshots retain their own, unmodified module graph.
  if(directory===publicRoot)packDesigner(assets);
  return assets;
}
