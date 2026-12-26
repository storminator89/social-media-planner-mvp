import assert from 'node:assert/strict';
import {inspectEditorial} from './ai/editorial-browser.mjs';
import {editorialRecord} from '../modules/ai/editorial.mjs';
import {zone} from './ai/weekly-fixture.mjs';

await inspectEditorial({
  allow:(method,url)=>method==='POST'&&['/api/ai/radar','/api/ai/generate','/api/planner/resolve-time'].includes(url),
  fixture:{clock:()=>Date.parse('2026-12-10T12:00Z'),postAt:(n,i)=>({title:'Lernen '+n+' · '+i,text:'Praxistipp für die Klasse '+n+' · '+i})},
  async test({app,page,capture,origin,width}){
    const channel='facebook';
    const posts=Array.from({length:6},(_,i)=>({id:'p'+i,stage:'draft',title:'Kurs '+i,body:'Probe',tags:[],timezone:zone,scheduleBinding:null,
      variants:[{id:'v'+i,channelId:channel,body:'Probe',inheritsBody:true}]}));
    await app.repo.save('alice',{schemaVersion:3,revision:0,settings:{timezone:zone},
      channels:[{id:channel,platform:channel,name:'Facebook',postingSchedule:null}],posts});
    const snapshot=await app.load();
    const links=snapshot.posts.map((p,i)=>({post:p.id,channel,code:'tk_'+String(i).padStart(20,'0'),created:Date.parse('2026-12-01T04:00Z'),
      url:'https://example.com/kurs',campaign:i%2?'Praxis':'Einstieg',
      scope:{born:p.createdAt,brandId:null,assignment:null,theme:null}}));
    const days=links.flatMap((link,i)=>Array.from({length:10},(_,k)=>({code:link.code,day:'2026-12-'+String(k+1).padStart(2,'0'),
      leads:i%2&&k===1?1:0,sales:0,signups:0,visits:2})));
    await (await editorialRecord(app.env,'alice',origin,'outcomes')).save({links,days});
    await page.clock.setFixedTime(new Date('2026-12-10T12:00Z'));
    await page.goto(origin+'/#home');
    const ui=page.locator('dialog.ed-dialog'),root=page.locator('#radar-home');
    const button=name=>ui.getByRole('button',{name,exact:true});
    await root.getByText('Ziel & Quellen').click();
    await ui.locator('[name=goal]').fill('Mehr Anfragen zu unseren Kursen gewinnen');
    await ui.locator('[name=topics]').fill('Einstieg, Praxis, Gruppenarbeit, Lernpfade');
    await ui.locator('.strategy-setup summary').click();
    await ui.getByLabel('Kennzahl').selectOption('leads');
    await ui.locator('[name=objective-target]').fill('12');
    await ui.locator('.strategy-setup input[type=checkbox]').check();
    await button('Speichern').click();
    await ui.getByText('3 / 12 Anfragen').waitFor();
    await ui.getByText('Unter Zieltempo').waitFor();
    await ui.getByText('Thema erneut testen · Praxis').waitFor();
    assert.equal(await ui.locator('.strategy-week').count(),4);
    await capture('strategy');
    await ui.getByLabel('Vorschauzeitraum').selectOption('12');
    assert.equal(await ui.locator('.strategy-week').count(),12);
    await button('Schließen').click();
    await capture('summary','#radar-home');
    await root.locator('.strategy-button').click();
    await button('Website-Erfolg').click();
    await page.getByRole('dialog',{name:'Website-Erfolg'}).getByRole('button',{name:'Schließen'}).click();
    await button('4 Wochen planen').click();
    assert.equal(await page.locator('.redplan [data-network=facebook]').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('.redplan [name=weeks]').inputValue(),'4');
    assert.equal(app.calls.length,0);
    await page.locator('.redplan [data-next]').click();
    await page.locator('.rp-results article').last().waitFor();
    assert.equal(app.calls.length,4);
    assert.equal(await page.locator('.rp-results article').count(),12);
    const plans=app.calls.map(req=>JSON.parse(JSON.parse(req.input).source).strategy);
    assert.equal(plans[0].assignments[0].topic,'Praxis');
    assert.match(plans[0].assignments[0].focus,/Erstgespräch/);
    assert.equal(new Set(plans.map(p=>p.assignments[0].focus)).size,4);
    assert.doesNotMatch(JSON.stringify(plans),/tk_|example\.com|behind|\btarget\b/);
    await page.locator('.redplan [data-next]').click();
    await page.locator('dialog.redplan').waitFor({state:'detached'});
    const saved=await app.load();
    assert.equal(saved.posts.filter(p=>p.tags.some(s=>s.startsWith('Thema · '))).length,12);
    assert.ok(saved.posts.every(p=>p.stage==='draft'));
    console.log(width,'px · monthly pace, channel evidence, 12 weeks, 4-week draft handoff');
  }
});
