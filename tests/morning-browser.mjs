// npm run build first. Only the intercepted planner and synthetic provider
// are used, including the wake-up while the planner tab is no longer loaded.
import assert from 'node:assert/strict';
import {inspectEditorial} from './ai/editorial-browser.mjs';
import {settings} from './ai/weekly-fixture.mjs';

let now;
const bedtime=Date.parse('2029-01-03T19:00Z');
const wake=Date.parse('2029-01-04T04:55Z');
const calls=[];
await inspectEditorial({
  allow:(method,path)=>method==='POST'&&['/api/ai/morning','/api/ai/radar'].includes(path),
  confirm:text=>text.startsWith('Nur diesen Vorschlag verwerfen?'),
  fixture:{clock:()=>now,publicTransport:async req=>{
    calls.push(req.url);return new Response('Unsere Werkstatt öffnet ihre Türen für neue Kurse.',{headers:{'Content-Type':'text/plain'}});
  },resultFor:()=>({posts:[{title:'Ein Blick ins Atelier',text:'Heute gibt es Einblicke in unsere Druckwerkstatt. Wie entsteht ein Unikat?'}]})},
  async test({page,app,capture,width,origin}){
    now=bedtime;calls.length=0;
    Object.assign(app.env,{TAKT_LINKEDIN_SETUP_OWNER:'alice',TAKT_CLOUD_QUEUE_MINUTES:'60'});
    const read=async(route='morning')=>(await app.send(undefined,'alice',{},route)).json();
    const ui=page.locator('.am-dialog[open]');
    const button=name=>ui.getByRole('button',{name,exact:true});
    const toggle=name=>ui.getByRole('switch',{name,exact:true});
    const home=page.locator('#morning-home');
    const tick=()=>app.fetch(new Request(origin+'/api/cloud/tick',{method:'POST',headers:{'X-Takt-Queue':'tick-v1'}}));
    const radar=await read('radar');
    const config={goal:'Teams für Druckkurse gewinnen',topics:'Siebdruck, Buchkunst',audience:'Kleine Unternehmen',
      brandId:null,auto:false,sources:[{url:'https://atelier.de/',kind:'own'}]};
    assert.ok((await app.send({action:'save',version:radar.version,config},'alice',{},'radar')).ok);
    await page.clock.setFixedTime(new Date(now));
    await page.goto(origin+'/#morgen');
    await button('Aktivieren').waitFor();
    assert.equal((await read()).active,false);
    assert.equal(calls.length+app.calls.length,0);
    assert.equal(await ui.locator('[name=ready-time]').inputValue(),'07:00');
    assert.ok(await ui.locator('.am-schedule').evaluate(node=>{
      const rect=node.getBoundingClientRect();
      return rect.height>=120&&[...node.querySelectorAll('input,button')].every(el=>{
        const item=el.getBoundingClientRect();
        return item.top>=rect.top&&item.bottom<=rect.bottom&&item.left>=rect.left&&item.right<=rect.right;
      });
    }));
    await capture('setup');
    await button('Sonntag').click();
    await toggle('Tagesbeitrag').check();
    await ui.getByLabel('Textmodell').selectOption(settings.model);
    assert.ok(await button('Aktivieren').isDisabled());
    await ui.getByRole('checkbox',{name:/Kostenpflichtige/}).check();
    await ui.locator('[name=post-time]').fill('11:30');
    assert.ok(await button('Aktivieren').isDisabled());
    await ui.getByRole('checkbox',{name:/Kostenpflichtige/}).check();
    await capture('billing');
    await button('Aktivieren').click();
    await ui.waitFor({state:'detached'});
    assert.equal((await read()).active,true);
    assert.equal(app.calls.length,0);
    await page.goto('about:blank');
    now=wake;await tick();await tick();
    const result=await read();
    assert.equal(app.calls.length,1);assert.equal(calls.length,1);
    assert.equal(result.pending.length,1);assert.equal(result.pending[0].row.local,'2029-01-04T11:30');
    assert.equal((await app.load()).posts.length,0);
    await page.clock.setFixedTime(new Date(wake+3600000));
    await page.goto(origin+'/#home');
    await home.getByText('Ein Blick ins Atelier').waitFor();
    await capture('briefing','#daily-home');
    await home.locator('.am-launch').click();
    await button('Verlauf').click();
    await ui.getByText('bereit',{exact:true}).waitFor();
    await capture('history');
    await button('Zeitplan').click();
    await button('Pausieren').click();
    await ui.waitFor({state:'detached'});
    assert.equal((await read()).active,false);
    await home.locator('.daily-edit').click();
    const review=page.locator('dialog.redplan[open]');
    await review.locator('.rp-results article').waitFor();
    await capture('review','dialog.redplan');
    await review.getByLabel('Beitragstext 1').fill('Meine überarbeitete Einladung zum Siebdruck.');
    await review.locator('[data-next]').click();
    await page.locator('body[data-planner-view=calendar]').waitFor();
    await review.waitFor({state:'detached'});
    const {posts}=await app.load();
    assert.equal(posts.length,1);assert.equal(posts[0].stage,'draft');
    assert.equal(posts[0].body,'Meine überarbeitete Einladung zum Siebdruck.');
    assert.equal((await read()).pending.length,0);
    assert.equal(app.calls.length,1);
    console.log('Morning review, pause and draft at '+width+'px');
  }
});
