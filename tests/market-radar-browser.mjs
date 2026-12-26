import assert from 'node:assert/strict';
import {inspectEditorial} from './ai/editorial-browser.mjs';

await inspectEditorial({
  allow:(method,path)=>method==='POST'&&path==='/api/ai/radar',
  fixture:{publicTransport:async request=>{
    const title=request.url.includes('atelier')?'Buchkunst im Atelier':request.url.includes('presse')?'KI für Druckereien':'Wie Druckereien KI einsetzen';
    const feed='<rss><channel><item><title>'+title+'</title><link>/beitrag</link><description>Ein Beispiel aus der Praxis.</description></item></channel></rss>';
    return new Response(feed,{headers:{'Content-Type':'application/rss+xml'}});
  }},
  async test({page,app,capture,width,origin}){
    const ui=page.locator('dialog.ed-dialog[open]');
    const button=name=>ui.getByRole('button',{name,exact:true});
    await page.goto(origin+'/#markt');
    await button('Wettbewerber hinzufügen').waitFor();
    await capture('market-empty');
    await button('Wettbewerber hinzufügen').click();
    const urls=ui.locator('[name=url]'),types=ui.getByLabel('Art der Quelle');
    assert.equal(await types.first().inputValue(),'competitor');
    await urls.first().fill('https://druckerei.de/feed');
    await button('Quelle').click();
    await urls.nth(1).fill('https://presse.de/rss');
    await button('Quelle').click();
    await types.nth(2).selectOption('own');
    await urls.nth(2).fill('https://atelier.de/feed');
    await button('Quelle').click();
    await types.nth(3).selectOption('competitor');
    await urls.nth(3).fill('https://buchdruck.de/feed');
    await ui.locator('[name=topics]').fill('KI');
    await ui.locator('select.brand-picker:enabled').waitFor();
    await button('Speichern').click();
    await ui.getByText('Themenlücke').first().waitFor();
    await capture('market');
    await button('Wettbewerb').click();
    assert.equal(await ui.locator('.mr-evidence').count(),2);
    await ui.getByLabel('Wettbewerber filtern').selectOption('https://buchdruck.de/feed');
    assert.equal(await ui.locator('.mr-evidence').count(),1);
    assert.equal(await ui.locator('.mr-evidence a').getAttribute('href'),'https://buchdruck.de/beitrag');
    await button('Themen').click();
    await ui.locator('.mr-topic>summary').first().click();
    await capture('market-detail');
    assert.equal(await ui.locator('.mr-evidence a').first().getAttribute('href'),'https://druckerei.de/beitrag');
    await button('Schließen').click();
    await page.locator('#radar-home').getByRole('button',{name:'Markt',exact:true}).click();
    await ui.locator('.mr-topic>summary').first().click();
    await button('Beitrag planen').first().click();
    await page.locator('.rp-evidence').waitFor();
    assert.equal(await page.locator('.rp-evidence a').getAttribute('href'),'https://druckerei.de/beitrag');
    assert.match(await page.locator('dialog[open] textarea').first().inputValue(),/Schwerpunkt: KI/);
    assert.equal(app.calls.length,0);
    assert.equal((await app.load()).posts.length,0);
    console.log(width,'px · market setup, evidence, filtering and handoff without model or social writes');
  }
});
