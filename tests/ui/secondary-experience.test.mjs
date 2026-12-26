import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {connectionList} from '../../public/connection-health.js';
import {guideDetails} from '../../public/account-guide.js';
import {renderProviderSetup} from '../../public/provider-setup.js';
import {INSTAGRAM_SETUP} from '../../public/instagram-setup.js';
import {renderPlanningInsights} from '../../public/editorial-dashboard.js';
import {renderPublicationJournal} from '../../public/publication-journal.js';

const options = {now: new Date('2027-01-11T08:30:00Z'), days: 7};
const state = {
  revision: 1, settings: {timezone:'UTC'}, posts: [],
  channels: ['instagram','x','facebook'].map(id => ({id, name:id, enabled:true, postingSchedule:null}))
};

test('compact setup keeps access boundaries, steps, links and both read/write return addresses', () => {
  const [steps, details] = renderProviderSetup(INSTAGRAM_SETUP).split('<details');
  assert.match(steps,/Instagram steht als Planungsziel bereit/);
  assert.equal((steps.match(/setup-step-heading/g) || []).length,3);
  assert.doesNotMatch(steps,/Facebook Login für Unternehmen/);
  assert.match(details,/Facebook Login für Unternehmen/);
  assert.match(details,/erst deine ausdrückliche Bestätigung einen Versand/);
  assert.match(details,/target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"/);
  const [basic, technical] = guideDetails('mastodon','https://takt.example').split('<details data-guide-technical>');
  assert.doesNotMatch(basic,/textarea|TAKT_MASTODON/);
  assert.match(technical,/Rückkehradressen/);
  assert.equal((technical.match(/data-guide-address=/g) || []).length,2);
  assert.match(technical,/mastodon\/publishing\/oauth\/callback/);
});

test('section labels distinguish mixed account groups but add no heading to a single filtered group', () => {
  const cards = ['linked','setup','manual'].map(group=>({group,html:'<article>'+group+'</article>'}));
  const all = connectionList(cards,'all',true,false);
  assert.equal((all.content.match(/class="account-group-title"/g)||[]).length,3);
  const linked = connectionList(cards,'linked',true,false);
  assert.doesNotMatch(linked.content,/account-group-title|>manual</);
  assert.match(linked.content,/role="group" aria-label="Verbundene Konten"/);
});

test('empty planning periods show a meaningful action instead of zero bars, without losing the coverage disclosure', () => {
  const html = renderPlanningInsights(state,options);
  assert.match(html,/Keine Termine im Zeitraum/);
  assert.match(html,/data-action="new-post"/);
  assert.match(html,/Belegung der Posting-Zeiten/);
  assert.doesNotMatch(html,/<meter /);
});

test('channel chart ranks only scheduled channels and keeps the full denominator for analysis', () => {
  const posts = [['instagram','x'],['x']].map((channels,i)=>({
    id:'p'+i, title:'Test', text:'Test', status:'scheduled', channels, timeZone:'UTC',
    scheduledAt:'2027-01-11T1'+i+':00', scheduledInstant:'2027-01-11T1'+i+':00:00.000Z',
    scheduleBinding:null
  }));
  const html = renderPlanningInsights({...state,posts},options);
  assert.equal((html.match(/<meter /g) || []).length,2);
  assert.match(html,/#x-brand[\s\S]*?max="2" value="2"[\s\S]*?#instagram[\s\S]*?max="2" value="1"/);
  assert.match(html,/aria-label="instagram, 1 Termin"/);
  assert.match(html,/aria-label="x, 2 Termine"/);
  assert.match(html,/facebook: 0/);
});

test('unavailable journal entries are not represented as an empty or successful delivery', () => {
  for (const label of ['Manuelle Veröffentlichungen','YouTube-Uploads']) {
    const html = renderPublicationJournal(state,{phase:'ready', errors:[label]});
    assert.match(html,/konnten nicht geladen werden/);
    assert.doesNotMatch(html,/journal-empty/);
  }
});

test('LinkedIn separates profile and company redirects while preserving secret fields and controls', () => {
  const page = readFileSync(new URL('../../public/linkedin.html',import.meta.url),'utf8');
  for(const [id,prefix] of [['setup',''],['company','company-']]) {
    const form = page.split('<form id="'+id+'"')[1].split('</form>')[0];
    assert.match(form,/method="post" autocomplete="off" hidden/);
    assert.ok(form.includes('<label for="'+prefix+'callback">Rückkehradresse</label>'));
    assert.ok(form.includes('id="'+prefix+'callback" readonly'));
    assert.ok(form.includes('id="'+prefix+'copy" aria-describedby="'+prefix+'callback"'));
    assert.ok(form.includes('type="password" id="'+prefix+'secret" required'));
  }
});

test('unconfigured posting times use one actionable row, not one blank card per channel', () => {
  const html = renderPlanningInsights(state, options);
  assert.equal((html.match(/Noch keine Wochenzeiten/g) || []).length, 1);
  assert.match(html,/data-action="review-posting-times" data-review-channel="instagram"/);
  assert.doesNotMatch(html,/insights-coverage-channels|Keine Wochenzeiten eingerichtet/);
  const mixed = renderPlanningInsights({...state,channels:[
    {...state.channels[0],enabled:false},
    {...state.channels[1],name:'<test>'},state.channels[2]
  ]},options);
  assert.match(mixed,/Kanal deaktiviert/);
  assert.match(mixed,/Ohne Wochenzeiten: &lt;test&gt;, facebook/);
  assert.match(mixed,/data-review-channel="x"/);
  const none = renderPlanningInsights({...state, channels:[]}, options);
  assert.match(none,/Keine Kanäle eingerichtet/);
  assert.doesNotMatch(none,/review-posting-times/);
});
