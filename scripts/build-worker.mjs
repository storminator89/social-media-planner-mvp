import {readFile,readdir,mkdir,writeFile,open,realpath} from 'node:fs/promises';
import {constants} from 'node:fs';
import {resolve,dirname,relative,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.woff':'font/woff', '.webp':'image/webp'};
const assets={};
async function walk(directory) {
  const entries=await readdir(directory,{withFileTypes:true});
  for (const entry of entries.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)) {
    const path=resolve(directory,entry.name);
    if (entry.isSymbolicLink()) throw new Error('Symlink not allowed in public inventory');
    if (entry.isDirectory()) {
      await walk(path);
      continue;
    }
    const extension=extname(path), type=types[extension];
    if (!type) throw new Error('Unsupported public asset');
    const key='/'+relative(resolve(root,'public'),path).split(sep).join('/');
    if (!entry.isFile()) throw new Error('Unsupported public asset');
    const file=await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    try {
      if (!(await file.stat()).isFile()) throw new Error('Unsupported public asset');
      assets[key] = ['.webp','.woff'].includes(extension)
        ? {type,encoding:'base64',body:await file.readFile('base64')}
        : {type,body:await file.readFile('utf8')};
    } finally { await file.close(); }
  }
}
// Restricted named-ESM bundler for this dependency-free source graph. Unsupported
// syntax fails the build rather than silently altering arbitrary package code.
async function createBundle(entryFile,exportEntry){
  const ids=new Map(),pending=new Set();let output='// Generated local Worker artifact. No Site identity, provisioning or deployment.\n';
  async function bundle(path){path=resolve(path);if(!path.startsWith(root)||path.includes('/public/')||await realpath(path)!==path)throw new Error('Unexpected server dependency');if(pending.has(path))throw new Error('Circular server dependency');if(ids.has(path))return ids.get(path);pending.add(path);let source=await readFile(path,'utf8');let imports='';
    const matches=[...source.matchAll(/^import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"];?\s*$/gm)];
    for(const match of matches){if(!match[2].startsWith('.'))throw new Error('Only relative server imports supported');const id=await bundle(resolve(dirname(path),match[2]));const bindings=match[1].split(',').map(s=>s.trim().replace(/\s+as\s+/,':')).join(',');imports+=`const {${bindings}}=${id};\n`;source=source.replace(match[0],'');}
    const names=[...source.matchAll(/^export\s+(?:async\s+)?(?:function|class|const|let)\s+(\w+)/gm)].map(m=>m[1]);source=source.replace(/^export\s+/gm,'');if(/^\s*(?:import|export)\s/m.test(source))throw new Error('Unsupported module syntax');const id='serverModule'+ids.size;ids.set(path,id);pending.delete(path);output+=`\nconst ${id}=(()=>{\n${imports}${source}\nreturn {${names.join(',')}};\n})();\n`;return id;
  }
  const entry=await bundle(resolve(root,entryFile));
  return output+exportEntry(entry);
}

const [flag,path]=process.argv.slice(2);
if(process.argv.length!==2&&(process.argv.length!==4||!path||!['--output-directory','--scheduler-output-directory','--automation-output-directory','--tiktok-media-output-directory'].includes(flag)))throw new Error('Use --output-directory <path>, --scheduler-output-directory <path>, --automation-output-directory <path>, --tiktok-media-output-directory <path> or no arguments');
if(!flag||flag==='--output-directory'){
  await walk(resolve(root,'public'));
  assets['/bootstrap.mjs'].body=await readFile(resolve(root,'worker/bootstrap.mjs'),'utf8');
  const output=await createBundle('worker/handler.mjs',entry=>`\nconst assets=${JSON.stringify(assets)};\nexport default ${entry}.createSitesHandler({assets,oauthTransport:request=>globalThis.fetch(request)});\n`);
  const destination=path?resolve(path):resolve(root,'dist/server');
  await mkdir(destination,{recursive:true});
  await writeFile(resolve(destination,'index.js'),output);
  console.log(`Built dependency-free Worker with ${Object.keys(assets).length} assets (${Buffer.byteLength(output)} bytes). Not registered or deployed.`);
}
if(!flag||flag==='--scheduler-output-directory'){
  const output=await createBundle('worker/schedules.mjs',entry=>`\nexport default {\n  async scheduled(_controller,env){\n    await ${entry}.runSchedules(env,{transport:request=>globalThis.fetch(request)});\n  }\n};\n`);
  const destination=path?resolve(path):resolve(root,'dist/scheduler');
  await mkdir(destination,{recursive:true});
  await writeFile(resolve(destination,'index.js'),output);
  console.log(`Built scheduled-only Worker (${Buffer.byteLength(output)} bytes). Not registered or deployed.`);
}
if(!flag||flag==='--automation-output-directory'){
  const output=await createBundle('modules/automation/http.mjs',entry=>`\nexport default ${entry}.createAutomationHandler();\n`);
  const destination=path?resolve(path):resolve(root,'dist/automation');
  await mkdir(destination,{recursive:true});
  await writeFile(resolve(destination,'index.js'),output);
  console.log(`Built HTTP-only automation Worker (${Buffer.byteLength(output)} bytes). Not registered or deployed.`);
}
if(!flag||flag==='--tiktok-media-output-directory'){
  const output=await createBundle('modules/social/tiktok-media.mjs',entry=>'\nexport default {fetch(request,env){return '+entry+'.handleTikTokMedia(request,env);}};\n');
  const destination=path?resolve(path):resolve(root,'dist/tiktok-media');
  await mkdir(destination,{recursive:true});
  await writeFile(resolve(destination,'index.js'),output);
  console.log(`Built video-only TikTok relay (${Buffer.byteLength(output)} bytes). Not registered or deployed.`);
}
