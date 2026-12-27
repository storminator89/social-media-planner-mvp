/** Local UI-only rollback artifact. It ALWAYS bundles the current guarded backend.
 * This is a build operation, never a deployment or a database migration.
 */
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {buildHosted,writeArtifact} from './build/targets.mjs';
import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url));
if(process.argv.length!==4||process.argv[2]!=='--output-directory')throw Error('Use --output-directory <local artifact directory>');
const destination=resolve(process.argv[3]);
let archive=join(root,'docs/workspace-recovery/rollback-v46-public.tar.gz');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
let archiveHash='e0cb46908fc71b30c8e88a3e00a034e2c5127487589e195ca26ec2c5afa62a7f';
// Older checkouts omitted the original tarball via *.tar.gz. Only when
// absent, use the same pinned public/ source archived directly from Git:
// git archive --format=tar.gz eccdfb777ed413a66e6e797e5222796f88cfab04 public
// public tree e95c9ba3f10f97dd08603b88f11b3e7707a45026. Never use HEAD.
let frozen;
try{frozen=await readFile(archive)}
catch(error){
 if(error.code!=='ENOENT')throw error;
 archive=join(root,'docs/workspace-recovery/v46-public.git.tgz');
 archiveHash='a44e491bf97f235b688ff1671f55e0f4b9bf7de1f29ec067bd5064062dbc4442';
 frozen=await readFile(archive);
}
if(sha(frozen)!==archiveHash)throw Error('Frozen v46 UI archive changed; rollback build refused');
const temporary=await mkdtemp(join(tmpdir(),'takt-guarded-rollback-'));
try{
 const unpack=spawnSync('tar',['-xzf','-','-C',temporary],{input:frozen,stdio:['pipe','inherit','inherit']});if(unpack.status!==0)throw Error('Frozen UI extraction failed');
 const {output}=await buildHosted({frozenPublic:join(temporary,'public'),recovery:'workspace'});
 await writeArtifact(destination,output);
 const backendHashes={};for(const file of ['workspace-domain.mjs','workspace-repository.mjs','workspace-api.mjs','runtime.mjs'])backendHashes[file]=sha(await readFile(join(root,'modules/workspaces',file)));
 const manifest={mode:'v46-ui-current-guarded-backend',workspaceWrites:'disabled',baseline:'eccdfb777ed413a66e6e797e5222796f88cfab04',frozenPublicArchiveSha256:archiveHash,workspaceBackendSha256:backendHashes,artifactSha256:sha(await readFile(join(destination,'index.js'))),deployed:false};
 await writeFile(join(destination,'rollback-manifest.json'),JSON.stringify(manifest,null,2)+'\n');console.log('Built local UI rollback with current workspace guards. No old backend, migrations or deployment.');
}finally{await rm(temporary,{recursive:true,force:true});}
