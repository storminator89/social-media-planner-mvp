/** Read-compatible emergency artifact. No deployment or migration. */
import {writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {buildHosted,writeArtifact} from './build/targets.mjs';
if(process.argv.length!==4||process.argv[2]!=='--output-directory')throw Error('Use --output-directory <local artifact directory>');
const destination=resolve(process.argv[3]);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function removeActionButton(source,action){
 const pattern=new RegExp(`<button\\b[^>]*\\sdata-action="${action}"(?=[\\s>])[^>]*>[\\s\\S]*?<\\/button>`,'g');
 if([...source.matchAll(pattern)].length!==1)throw Error(`Missing or ambiguous action button: ${action}`);
 return source.replace(pattern,'');
}
function prepareAssets(assets){
 const html=assets['/index.html'].body;
 assets['/index.html'].body=removeActionButton(removeActionButton(html,'archive-post'),'edit-channel-media');
 let app=assets['/app.js'].body;
 const copyButton='class="button subtle" data-action="copy-archive"';if(!app.includes(copyButton))throw Error('Archive copy boundary changed');
 app=removeActionButton(app,'archive-drafts');
 app=app.replace(copyButton,'class="button subtle" disabled data-action="archive-copy-paused"');
 const reuseButton='data-reuse-idea="${esc(idea.id)}"';if(!app.includes(reuseButton))throw Error('Idea reuse boundary changed');
 app=app.replace(reuseButton,'disabled data-idea-reuse-paused="${esc(idea.id)}"');
 app=app.replace('async function archivePostAction(action,id=editingId){','async function archivePostAction(action,id=editingId){\n notify(\'Bearbeitung pausiert.\');return;');
 assets['/app.js'].body=app;
}

const {output}=await buildHosted({prepareAssets,recovery:'archive'});
await writeArtifact(destination,output);
 await writeFile(join(destination,'fallback-manifest.json'),JSON.stringify({mode:'current-archive-readable-ui-planner-writes-paused',plannerWrites:'disabled-including-cached-clients-and-media',workspaceReads:'paused-to-prevent-expiry-writes',archiveReadable:true,channelMediaReadable:true,workspaceProtocol:4,batchArchiveWrites:'paused',ideaReuseWrites:'paused',artifactSha256:hash(output),deployed:false},null,2)+'\n');
 console.log('Archive-readable local fallback built; planner mutations paused. No deployment.');
