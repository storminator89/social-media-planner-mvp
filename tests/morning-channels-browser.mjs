import assert from 'node:assert/strict';
import {inspectEditorial} from './ai/editorial-browser.mjs';
import {zone} from './ai/weekly-fixture.mjs';

let now;
const bedtime=Date.parse('2029-01-03T19:00Z');
const wake=Date.parse('2029-01-04T04:55Z');
const captions={facebook:'Kommt in die Werkstatt. Welche Farbe möchtet ihr ausprobieren?',
  linkedin:'Was lässt sich beim Siebdruck über die Zusammenarbeit in kleinen Teams lernen?'};

await inspectEditorial({
  allow:(method,path)=>method==='POST'&&['/api/ai/morning','/api/planner/resolve-time'].includes(path),
  fixture:{clock:()=>now,resultFor:()=>({posts:[{title:'Handwerk im Team',channelTexts:captions}]})},
  async test({page,app,capture,width,origin}){
    now=bedtime;
    Object.assign(app.env,{TAKT_LINKEDIN_SETUP_OWNER:'alice',TAKT_CLOUD_QUEUE_MINUTES:'60'});
    const read=async()=>(await app.send(undefined,'alice',{},'morning')).json();
    const ui=page.locator('.am-dialog[open]'),home=page.locator('#morning-home');
    const activate=ui.getByRole('button',{name:'Aktivieren',exact:true});
    const tick=()=>app.fetch(new Request(origin+'/api/cloud/tick',{method:'POST',headers:{'X-Takt-Queue':'tick-v1'}}));
    const make=(id,name)=>({id,platform:id,name,postingSchedule:null});
    await app.repo.save('alice',{revision:0,schemaVersion:3,settings:{timezone:zone},
      channels:[make('facebook','Facebook'),make('linkedin','LinkedIn')],posts:[]});
    await page.clock.setFixedTime(new Date(now));
    await page.goto(origin+'/#home');
    await home.locator('.am-launch').click();
    await activate.waitFor();
    assert.equal((await read()).active,false);
    assert.ok(await activate.isDisabled());
    await ui.getByRole('button',{name:'LinkedIn',exact:true}).click();
    await ui.getByLabel('Thema und Ziel').fill('Was kleine Teams beim gemeinsamen Siebdruck lernen');
    assert.ok(await activate.isDisabled());
    await ui.getByRole('checkbox',{name:/Kostenpflichtige/}).check();
    await capture('multi');
    await activate.click();await ui.waitFor({state:'detached'});
    assert.deepEqual((await read()).settings.daily.targets,['facebook','linkedin']);
    await page.goto('about:blank');
    now=wake;await tick();await tick();
    assert.equal(app.calls.length,1);
    await page.clock.setFixedTime(new Date(now+3600000));
    await page.goto(origin+'/#home');
    await home.getByRole('button',{name:'LinkedIn anzeigen'}).click();
    assert.equal(await home.locator('.daily-text').textContent(),captions.linkedin);
    await capture('briefing','#daily-home');
    await home.locator('.daily-edit').click();
    const review=page.locator('dialog.redplan[open]');
    await review.getByLabel('Termine je Kanal').check();
    await review.getByRole('button',{name:'Kalender',exact:true}).click();
    assert.equal(await review.getByLabel('LinkedIn · Beitragstext 1').inputValue(),captions.linkedin);
    await review.getByLabel('LinkedIn · Termin 1').fill('2029-01-04T14:00');
    await capture('calendar','dialog.redplan');
    await review.getByRole('button',{name:'2 einplanen'}).click();
    await review.waitFor({state:'detached'});
    const {posts}=await app.load();
    assert.equal(posts.length,2);
    assert.ok(posts.every(p=>p.stage==='planned'&&!p.scheduleBinding&&p.variants.length===1&&p.id.startsWith('morning-')));
    for(const p of posts)assert.equal(p.body,captions[p.variants[0].channelId]);
    assert.deepEqual(posts.map(p=>p.scheduledAt).sort(),['2029-01-04T10:00:00.000Z','2029-01-04T13:00:00.000Z']);
    assert.equal((await read()).pending.length,0);
    assert.equal(app.calls.length,1);
    console.log('Daily suggestions without feeds, one request, two calendar times at '+width+'px');
  }
});
