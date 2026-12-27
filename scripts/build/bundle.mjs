import {readFile,realpath} from 'node:fs/promises';
import {resolve,dirname,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../../',import.meta.url));
const namedImports=/^import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"];?\s*$/gm;
const namedExports=/^export\s+(?:async\s+)?(?:function|class|const|let)\s+(\w+)/gm;

function bindings(list){
  return list.split(',').map(s=>s.trim().replace(/\s+as\s+/,':')).join(',');
}

async function serverSource(path){
  const [folder]=relative(root,path).split(sep);
  if(!['worker','modules'].includes(folder)||!path.endsWith('.mjs')||await realpath(path)!==path){
    throw Error('Unexpected server dependency: '+path);
  }
  return readFile(path,'utf8');
}

// Restricted named ESM only. Every target gets an isolated dependency graph.
// Reject unknown syntax instead of silently publishing missing imports.
export async function createBundle(entryFile,exportEntry){
  const ids=new Map(),pending=new Set();
  let output='// Generated local Worker artifact. No Site identity, provisioning or deployment.\n';

  async function bundle(path){
    if(pending.has(path))throw Error('Circular server dependency: '+path);
    if(ids.has(path))return ids.get(path);
    pending.add(path);
    let source=await serverSource(path);
    let imports='';
    for(const [statement,names,specifier] of source.matchAll(namedImports)){
      if(!specifier.startsWith('.'))throw Error('Only relative server imports supported: '+specifier);
      const dependency=await bundle(resolve(dirname(path),specifier));
      imports+='const {'+bindings(names)+'}='+dependency+';\n';
      source=source.replace(statement,'');
    }
    const names=[...source.matchAll(namedExports)].map(m=>m[1]);
    source=source.replace(/^export\s+/gm,'');
    if(/^\s*(?:import|export)\s/m.test(source))throw Error('Unsupported module syntax: '+path);

    const id='serverModule'+ids.size;
    ids.set(path,id);
    pending.delete(path);
    output+='\nconst '+id+'=(()=>{\n'+imports+source+'\nreturn {'+names.join(',')+'};\n})();\n';
    return id;
  }
  const entry=await bundle(resolve(root,entryFile));
  // Some entry points expose more than one factory from the same graph.
  // Never load a second copy: module-private configuration identity matters.
  function reference(name) {
    const id=ids.get(resolve(root,name));
    if(!id)throw Error('Module outside this entry graph: '+name);
    return id;
  }
  return output+exportEntry(entry,reference);
}
