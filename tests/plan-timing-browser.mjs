import assert from 'node:assert/strict';
import {inspectEditorial} from './ai/editorial-browser.mjs';
import {zone} from './ai/weekly-fixture.mjs';

const now=Date.parse('2027-01-03T11:30Z');
const make=(id,name,time)=>({id,platform:id,name,postingSchedule:{schemaVersion:1,timezone:zone,paused:false,overlapChoice:'reject',
  minimumGapMinutes:60,slots:[{id:'slot-'+id,weekday:1,time}]}});
await inspectEditorial({
  allow:(method,url)=>method==='POST'&&['/api/ai/weekly','/api/planner/resolve-time'].includes(url),
  confirm:message=>message.includes('kostenpflichtige Textanfrage'),
  fixture:{clock:()=>now,postAt:(_,i)=>({title:'Unser Kurs '+(i+1),
    channelTexts:{facebook:'Heute starten wir mit euch in Modul '+(i+1)+'.',linkedin:'Einblick in die Kursplanung. Woche '+(i+1)}})},
  async test({page,app,capture,width,origin}){
    await app.repo.save('alice',{schemaVersion:3,revision:0,settings:{timezone:zone},
      channels:[make('facebook','Facebook','18:00'),make('linkedin','LinkedIn','09:00')],posts:[]});
    await page.clock.setFixedTime(new Date(now));
    await page.goto(origin+'/#home');
    const ui=page.locator('dialog.redplan'),weekly=page.locator('#weekly-home');
    await page.locator('#ai-plan').click();
    await ui.locator('.rp-weekly summary').waitFor();
    await ui.locator('.rp-brief textarea').fill('Den ersten Kurs auf einer offenen Lernplattform anbieten');
    for(const id of ['facebook','linkedin'])await ui.locator('[data-network='+id+']').click();
    await ui.getByLabel('Eigener Text je Kanal').check();
    await ui.locator('.rp-weekly summary').click();
    await ui.locator('[data-enable]').click();
    await ui.waitFor({state:'detached'});
    await weekly.locator('.daily-proposal .daily-edit').first().click();
    const card=ui.locator('article').first();
    await card.locator('[data-copy=linkedin]').waitFor();
    const mode=ui.getByRole('group',{name:'Übernehmen als'}),split=ui.getByLabel('Termine je Kanal');
    assert.equal(await mode.getByRole('button',{name:'Entwurf'}).getAttribute('aria-pressed'),'true');
    assert.equal(await split.isChecked(),false);
    await split.check();
    await mode.getByRole('button',{name:'Kalender'}).click();
    const fb=card.getByLabel('Facebook · Termin 1'),li=card.getByLabel('LinkedIn · Termin 1');
    assert.equal(await fb.inputValue(),'2027-01-04T18:00');
    assert.equal(await li.inputValue(),'2027-01-04T09:00');
    await capture('times','dialog.redplan');
    const save=ui.getByRole('button',{name:'2 einplanen'});
    await li.fill('2027-03-28T02:30');
    await save.click();
    await ui.locator('[role=status]').filter({hasText:'LinkedIn'}).waitFor();
    assert.equal((await app.load()).posts.length,0);
    assert.equal((await (await app.send()).json()).rows.length,3);
    await li.fill('2027-01-04T09:30');
    await split.uncheck();
    assert.equal(await ui.getByRole('button',{name:'1 einplanen'}).count(),1);
    await split.check();
    assert.equal(await li.inputValue(),'2027-01-04T09:30');
    await save.click();
    await ui.waitFor({state:'detached'});
    const saved=(await app.load()).posts;
    assert.equal(saved.length,2);
    const channel=id=>saved.find(p=>p.variants[0].channelId===id);
    assert.equal(channel('facebook').scheduledAt,'2027-01-04T17:00:00.000Z');
    assert.equal(channel('linkedin').scheduledAt,'2027-01-04T08:30:00.000Z');
    assert.match(channel('facebook').body,/Heute starten/);
    assert.match(channel('linkedin').body,/Einblick/);
    assert.ok(saved.every(p=>p.stage==='planned'&&p.variants.length===1&&p.tags.length===0));
    assert.equal((await (await app.send()).json()).rows.length,2);
    assert.equal(app.calls.length,1);
    console.log(width,'px · channel times, DST conflict, correction and single calendar write, no publication');
  }
});
