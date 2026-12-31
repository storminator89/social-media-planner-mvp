import {packDesigner} from './build/designer.mjs';
import {readFile,readdir} from 'node:fs/promises';
import {dirname,join,normalize,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {syncBrowserModules} from './build/shared.mjs';

// Parse all files once. Link the two production graphs independently without
// executing a single module (no DOM, environment reads or network effects).
const root=fileURLToPath(new URL('../',import.meta.url));
const modules=new Map();

async function parse(directory){
  for(const entry of await readdir(join(root,directory),{withFileTypes:true})){
    const path=join(directory,entry.name);
    if(entry.isDirectory())await parse(path);
    else if(/\.(mjs|js)$/.test(path)){
      const source=await readFile(join(root,path),'utf8');
      try{
        modules.set(path,new vm.SourceTextModule(source,{identifier:path}));
      }catch(error){
        console.error(path);
        throw error;
      }
    }
  }
}

function layer(path){
  const [directory]=path.split(sep);
  if(directory==='public'||path===join('worker','bootstrap.mjs')||path.startsWith('domain/browser/'))return 'browser';
  if(directory==='modules'||directory==='worker')return 'worker';
}

function resolveImport(specifier,referrer){
  const path=referrer.identifier;
  const from=path===join('worker','bootstrap.mjs')?'public':path.startsWith('domain/browser/')?'public/auth':dirname(path);
  const target=normalize(join(from,specifier));
  if(!/^\.\.?\//.test(specifier)||layer(path)!==layer(target)||!modules.has(target)){
    throw Error('Unsupported or missing '+layer(path)+' dependency: '+path+' → '+specifier);
  }
  return modules.get(target);
}

await syncBrowserModules();
for(const directory of ['server','public','modules','tests','scripts','worker','domain/browser'])await parse(directory);
for(const [path,module] of modules){
  if(layer(path)&&module.status==='unlinked')await module.link(resolveImport);
}
// Validate both entry chunks and the public module paths they replace.
const assets=Object.create(null);
for(const [path,module] of modules)if(path.startsWith('public/')){
  const key=path.slice('public'.length);
  assets[key]={body:key.startsWith('/designer/')?await readFile(join(root,path),'utf8'):''};
}
const packed=packDesigner(assets);
for(const [key,body]of packed){
  const path='public'+key;
  modules.set(path,new vm.SourceTextModule(body,{identifier:path}));
}
for(const key of packed.keys()){
  const module=modules.get('public'+key);
  if(module.status==='unlinked')await module.link(resolveImport);
}
console.log(modules.size+' JavaScript files checked. Browser and Worker imports linked.');
