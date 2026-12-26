import assert from 'node:assert/strict';
import {inspectEditorial} from './ai/editorial-browser.mjs';
import {fillBriefing,original} from './ai/daily-fixture.mjs';

await inspectEditorial({
  allow:(method,url)=>method==='POST'&&url==='/api/ai/weekly',
  confirm:text=>text==='Nur diesen Vorschlag verwerfen?',
  fixture:{postAt:(n,i)=>[
    {title:'Wie entsteht ein handgebundenes Buch?',text:'Zwischen dem ersten Falz und dem fertigen Buch liegen viele kleine Handgriffe. Heute zeigen wir drei davon.'},
    {title:'Offene Türen im Atelier',text:'Kommt vorbei und probiert den Buchdruck aus. Mit einer eigenen Karte in der Hand geht es nach Hause.'},
    {title:'Papier mit Geschichte',text:'Was passiert mit den Resten vom Zuschnitt? Wir zeigen euch, wie daraus ein neues Notizbuch entsteht.'}
  ][i]},
  async test({page,app,capture,origin,width}){
    const {read}=await fillBriefing(app);
    let requests=0;
    await page.route('**/api/providers/meta/comments?provider=facebook',route=>{
      requests++;
      return route.fulfill({json:{provider:'facebook',canPublish:true,posts:[{id:'p',title:'Atelier',
        comments:[{id:'c',author:'Anfrage',text:'Was kostet der Workshop?',time:new Date().toISOString(),canReply:true}]}]}});
    });
    await page.goto(origin+'/comments.html?provider=facebook');
    await page.waitForFunction(()=>!!sessionStorage.getItem('takt.inbox.brief.v1'));
    assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(sessionStorage)),/Workshop|Anfrage/);
    await page.goto(origin+'/#home');
    const daily=page.locator('#daily-home'),cards=daily.locator('.daily-proposal');
    const ui=page.locator('dialog.ed-dialog');
    const button=name=>daily.getByRole('button',{name,exact:true});
    await cards.nth(2).waitFor();
    await button('Auswerten').waitFor();
    assert.equal(await daily.getByRole('link',{name:'Antworten'}).getAttribute('href'),'./comments.html?signal=interest&view=open&provider=facebook');
    assert.match(await daily.getByRole('link',{name:'Öffnen'}).getAttribute('href'),/team\.html#/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await capture('launch','.launch');
    await page.getByRole('button',{name:'Zum heutigen Briefing'}).click();
    assert.equal(await page.evaluate(()=>document.activeElement.id),'daily-title');
    await capture('daily','#daily-home');
    await button('Auswerten').click();
    await ui.getByText('7 / 15 Anfragen').waitFor();
    await ui.getByRole('button',{name:'Schließen'}).click();
    await button('Serie erstellen').click();
    const text=ui.getByRole('textbox',{name:'Ausgangstext'});
    assert.equal(await text.inputValue(),original);
    await ui.getByRole('button',{name:'Schließen'}).click();
    await cards.nth(1).locator('.daily-edit').click();
    const plan=page.locator('.rp-results article');
    await plan.first().waitFor();
    assert.equal(await plan.count(),1);
    assert.match(await plan.locator('textarea').first().inputValue(),/Kommt vorbei/);
    await plan.locator('textarea').first().fill('Ein Tag in der Werkstatt');
    await page.locator('.redplan [data-next]').click();
    await page.locator('dialog.redplan').waitFor({state:'detached'});
    assert.equal((await read('weekly')).rows.length,2);
    assert.equal((await app.load()).posts.find(p=>p.id!=='p1').body,'Ein Tag in der Werkstatt');
    await page.goto(origin+'/#home');
    await cards.nth(1).waitFor();
    await cards.first().getByRole('button',{name:/Vorschlag verwerfen/}).click();
    await daily.getByText(/1 Vorschlag ab/).waitFor();
    assert.equal(await cards.count(),1);
    assert.equal((await read('weekly')).rows[0].title,'Papier mit Geschichte');
    assert.equal(requests,1);
    await daily.getByRole('link',{name:'Antworten'}).click();
    await page.locator('.inbox-comment:visible').first().waitFor();
    assert.equal(await page.locator('#inbox-tabs [data-view=open]').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('[data-signal=interest]').getAttribute('aria-pressed'),'true');
    assert.equal(requests,2);
    assert.equal(app.calls.length,1);
    assert.equal((await app.load()).posts.length,2);
    console.log(width,'px · briefing, real counts, campaign, recycling, individual editing and dismissal passed');
  }
});
