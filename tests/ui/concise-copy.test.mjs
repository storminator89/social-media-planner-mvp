import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('concise copy preserves public/mastodon-publish.html',()=>assert.equal(createHash('sha256').update(read('public/mastodon-publish.html')).digest('hex'),'03726bb70d7dbc6eb82d79747ebdf2543da9d6390b4ea85663fdc36aba6a5dfb'));
test('concise copy preserves public/mastodon-publish.js',()=>assert.equal(createHash('sha256').update(read('public/mastodon-publish.js')).digest('hex'),'51236610dafa6c2edf1742280538868a50d435a04f25093c69f7c07b450cc5f0'));
test('concise copy preserves public/mastodon.js',()=>assert.equal(createHash('sha256').update(read('public/mastodon.js')).digest('hex'),'ec5e7d658dc1fbe4c2f6756d9fbb93b890209f4df47ae31e7049d10de83701a9'));
test('archive-rejecting carousel import pins public/planner-import.js',()=>assert.equal(createHash('sha256').update(read('public/planner-import.js')).digest('hex'),'a8256b6e6467104ec8debe452b18cf5419c82c596254d4704c3169a66c20d52f'));
test('reviewed CSV time, saved-image, encoding and row-error import UI remains pinned',()=>assert.equal(createHash('sha256').update(read('public/planner-import-ui.js')).digest('hex'),'02c6deb1caafe7e2c352d5f7bd23c9ac08a983c801745ba43beb3c448c41d163'));
test('reviewed carousel migration preserves public/mastodon-handoff.js',()=>assert.equal(createHash('sha256').update(read('public/mastodon-handoff.js')).digest('hex'),'570912c7a98d1fb757eeb7d7d39c95b80a5aa44217d558fb32d93af8e829bd45'));
// v71 explicit channel media: pinned changed import/handoff guards and unsupported workspace safety.
// Offline video-v3 review: sticky protocol upgrades and typed video restoration retain legacy image recovery.
// These candidate pins do not modify the live v54 baseline or authorize rollback/deployment.
test('v72 candidate workspace recovery pins public/workspace-controller.js',()=>assert.equal(createHash('sha256').update(read('public/workspace-controller.js')).digest('hex'),'ecda1830effc9862cfb86799ac48a5331c5daf99fe0bda6a5c1a020db0726f78'));
test('archive-aware v72 candidate recovery pins public/workspace-restore.js',()=>assert.equal(createHash('sha256').update(read('public/workspace-restore.js')).digest('hex'),'68ac894cd76317c25d9f6c909e4e39fc3f5caa8af56324a63441f21f746cd55b'));
test('reviewed Meta setup copy preserves public/provider-setup.js',()=>assert.equal(createHash('sha256').update(read('public/provider-setup.js')).digest('hex'),'09025235a8e0777e103d052af86501a51c4e9b18ff75370b386b624d5fc34fef'));
test('reviewed YouTube policy notice correction preserves upload guard UI',()=>assert.equal(createHash('sha256').update(read('public/youtube-upload.js')).digest('hex'),'9e490795d0755c795e0c1c7d66cab47d206aafa0c392383fbdf6483180816350'));
test('compact profile consent keeps app registration, scope, storage and revocation explicit',()=>{
 const section=read('public/mastodon.html').split('<section id="confirmation"')[1].split('</section>')[0];
 for(const term of ['registriert einmalig eine App bei kanoa.de','„profile“','verschlüsselt auf dem Server','bis zum Widerruf','id="cancel"','id="confirm"']) assert.ok(section.includes(term),term);
});
test('concise descriptions keep media, scope and planning boundaries visible',()=>{const h=read('public/index.html');for(const label of ['id="media-file"','id="post-tags"','id="channel-checks"','aria-describedby=','role="alert"'])assert.ok(h.includes(label),label);assert.match(read('public/workspace-ui.js'),/Lokale Mediendateien fehlen/);assert.match(read('public/app.js'),/Verbindungen ansehen/)});
