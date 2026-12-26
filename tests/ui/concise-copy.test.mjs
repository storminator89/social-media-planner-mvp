import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('reviewed Mastodon receipt page keeps approvals separate from receipts',()=>assert.equal(createHash('sha256').update(read('public/mastodon-publish.html')).digest('hex'),'ecd8b5896e4417c3ab386123bf4605b3b119fd843a507f62fa5d89a775e378c3'));
test('reviewed Mastodon editor transfer and retry preserve separate preview and publication',()=>assert.equal(createHash('sha256').update(read('public/mastodon-publish.js')).digest('hex'),'f786d983c9e9b7817ef323c2c8467de9a10bc24969b3d9f90bbd177a7662ea95'));
test('reviewed Mastodon profile retry preserves a separate write grant after verification',()=>assert.equal(createHash('sha256').update(read('public/mastodon.js')).digest('hex'),'96b85b601675ecbc8968fc6832335af529fcc34ca8d4aadac1479f20f8013346'));
test('the profile page discloses the writing grant before consent and leaves publication to a separate review',()=>{
 const profile=read('public/mastodon.html');
 const consent=profile.split('<p id="mastodon-publishing-consent"')[1].split('</p>')[0];
 for(const term of ['publishing-account','separate App bei kanoa.de','verschlüsselt auf dem Server',
   'profile write:statuses','Erstellen, Ändern und Löschen','bis zum Widerruf'])assert.ok(consent.includes(term),term);
 assert.match(profile,/<button id="publishing-start"[^>]+aria-describedby="mastodon-publishing-consent"[^>]*hidden disabled/);
 assert.doesNotMatch(profile,/id="(?:preview|publish)"/);
 const page=read('public/mastodon-publish.html');
 const receipt=page.split('<article id="receipt"')[1].split('</article>')[0];
 assert.doesNotMatch(receipt,/id="(?:preview|publish|start)"/);
 assert.match(page,/<button id="preview"[^>]+type="submit".*Vorschau öffnen/);
 assert.match(page,/<section id="review"[^>]*hidden[^>]*>[\s\S]*?<button id="publish"[^>]+type="button".*Jetzt veröffentlichen/);
});
test('archive-rejecting carousel import pins public/planner-import.js',()=>assert.equal(createHash('sha256').update(read('public/planner-import.js')).digest('hex'),'a8256b6e6467104ec8debe452b18cf5419c82c596254d4704c3169a66c20d52f'));
test('reviewed CSV time, saved-image, encoding and row-error import UI remains pinned',()=>assert.equal(createHash('sha256').update(read('public/planner-import-ui.js')).digest('hex'),'02c6deb1caafe7e2c352d5f7bd23c9ac08a983c801745ba43beb3c448c41d163'));
test('reviewed channel-specific Mastodon handoff pins public/mastodon-handoff.js',()=>assert.equal(createHash('sha256').update(read('public/mastodon-handoff.js')).digest('hex'),'be75ba8af9e6e2ba8aadcd38499598c7d3c40f3a28e40c2935af0765d5e6e717'));
// v71 explicit channel media: pinned changed import/handoff guards and unsupported workspace safety.
// Offline video-v3 review: sticky protocol upgrades and typed video restoration retain legacy image recovery.
// These candidate pins do not modify the live v54 baseline or authorize rollback/deployment.
test('workspace recovery with per-channel video and navigation-only tab changes pins public/workspace-controller.js',()=>assert.equal(createHash('sha256').update(read('public/workspace-controller.js')).digest('hex'),'24f84d7fe951089225183a3ac01ed5be3d000e1a35bd7731e03dcc303a5517ab'));
test('archive-aware v5 channel recovery pins public/workspace-restore.js',()=>assert.equal(createHash('sha256').update(read('public/workspace-restore.js')).digest('hex'),'ccbccb9a46c45190442ec897abff7d747412fa436791dcc2e560f52a7c8f26e4'));
test('reviewed Meta setup copy preserves public/provider-setup.js',()=>assert.equal(createHash('sha256').update(read('public/provider-setup.js')).digest('hex'),'eb3f0a5203c47eb7f72a33d3253c700f4c441035c6d8b8abcdb1ad3fd82b8f86'));
test('reviewed YouTube planner handoff preserves policy and explicit upload guards',()=>assert.equal(createHash('sha256').update(read('public/youtube-upload.js')).digest('hex'),'6011ea87c5bdfbcb8e086e74cc07ec3b4daf641aebf9095338a3b5b2cad8d382'));
test('compact profile consent keeps app registration, scope, storage and revocation explicit',()=>{
 const section=read('public/mastodon.html').split('<section id="confirmation"')[1].split('</section>')[0];
 for(const term of ['registriert einmalig eine App bei kanoa.de','„profile“','verschlüsselt auf dem Server','bis zum Widerruf','id="cancel"','id="confirm"']) assert.ok(section.includes(term),term);
});
test('concise descriptions keep media, scope and planning boundaries visible',()=>{const h=read('public/index.html');for(const label of ['id="media-file"','id="post-tags"','id="channel-checks"','aria-describedby=','role="alert"'])assert.ok(h.includes(label),label);assert.match(read('public/workspace-ui.js'),/Lokale Mediendateien fehlen/);assert.match(read('public/app.js'),/Verbindungen ansehen/)});
