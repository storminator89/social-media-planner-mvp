import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('concise copy preserves public/mastodon-publish.html',()=>assert.equal(createHash('sha256').update(read('public/mastodon-publish.html')).digest('hex'),'53a7f01b4cd155bcf07afc03e3b230a5ad6a576415c04dd8c80355b84cd76ae7'));
test('concise copy preserves public/mastodon-publish.js',()=>assert.equal(createHash('sha256').update(read('public/mastodon-publish.js')).digest('hex'),'8b1c139e6c9d9a6fde3c8f4283713b44a25db5df44a411bd0f3f5c415d8e54a0'));
test('concise copy preserves public/mastodon.js',()=>assert.equal(createHash('sha256').update(read('public/mastodon.js')).digest('hex'),'49256d22c7dce516138f65fa6e4faf9d207dc896e029f1f26de023c627e372bf'));
test('archive-rejecting carousel import pins public/planner-import.js',()=>assert.equal(createHash('sha256').update(read('public/planner-import.js')).digest('hex'),'a8256b6e6467104ec8debe452b18cf5419c82c596254d4704c3169a66c20d52f'));
test('reviewed CSV time, saved-image, encoding and row-error import UI remains pinned',()=>assert.equal(createHash('sha256').update(read('public/planner-import-ui.js')).digest('hex'),'02c6deb1caafe7e2c352d5f7bd23c9ac08a983c801745ba43beb3c448c41d163'));
test('reviewed channel-specific Mastodon handoff pins public/mastodon-handoff.js',()=>assert.equal(createHash('sha256').update(read('public/mastodon-handoff.js')).digest('hex'),'be75ba8af9e6e2ba8aadcd38499598c7d3c40f3a28e40c2935af0765d5e6e717'));
// v71 explicit channel media: pinned changed import/handoff guards and unsupported workspace safety.
// Offline video-v3 review: sticky protocol upgrades and typed video restoration retain legacy image recovery.
// These candidate pins do not modify the live v54 baseline or authorize rollback/deployment.
test('workspace recovery with per-channel video and navigation-only tab changes pins public/workspace-controller.js',()=>assert.equal(createHash('sha256').update(read('public/workspace-controller.js')).digest('hex'),'24f84d7fe951089225183a3ac01ed5be3d000e1a35bd7731e03dcc303a5517ab'));
test('archive-aware v5 channel recovery pins public/workspace-restore.js',()=>assert.equal(createHash('sha256').update(read('public/workspace-restore.js')).digest('hex'),'ccbccb9a46c45190442ec897abff7d747412fa436791dcc2e560f52a7c8f26e4'));
test('reviewed Meta setup copy preserves public/provider-setup.js',()=>assert.equal(createHash('sha256').update(read('public/provider-setup.js')).digest('hex'),'a2081e06e6f31afe930bb5c9d36707df5eae4968fd2bec6d59c7cbf83abb7636'));
test('reviewed YouTube planner handoff preserves policy and explicit upload guards',()=>assert.equal(createHash('sha256').update(read('public/youtube-upload.js')).digest('hex'),'3f4f0ba87f80f35e4c56b1960a2aaeb8a1531f950b0b48fbce70b7e51a2ba2ac'));
test('compact profile consent keeps app registration, scope, storage and revocation explicit',()=>{
 const section=read('public/mastodon.html').split('<section id="confirmation"')[1].split('</section>')[0];
 for(const term of ['registriert einmalig eine App bei kanoa.de','„profile“','verschlüsselt auf dem Server','bis zum Widerruf','id="cancel"','id="confirm"']) assert.ok(section.includes(term),term);
});
test('concise descriptions keep media, scope and planning boundaries visible',()=>{const h=read('public/index.html');for(const label of ['id="media-file"','id="post-tags"','id="channel-checks"','aria-describedby=','role="alert"'])assert.ok(h.includes(label),label);assert.match(read('public/workspace-ui.js'),/Lokale Mediendateien fehlen/);assert.match(read('public/app.js'),/Verbindungen ansehen/)});
