import assert from 'node:assert/strict';
import {inspectEditorial} from './ai/editorial-browser.mjs';

await inspectEditorial({
  allow:(method,url)=>method==='POST'&&['/api/ai/experiments','/api/ai/generate','/api/planner/resolve-time','/api/ai/knowledge/brands'].includes(url),
  confirm:text=>text.includes('Beide Termine')||text.includes('künftig'),
  async test({app,page,capture,origin,width}){
    const send=data=>app.send(data,'alice',{},'knowledge/brands');
    await send({action:'create',version:(await (await send()).json()).version,name:'Werkstatt'});
    await page.goto(origin+'/#home');
    const ui=page.locator('dialog.ed-dialog:visible').last(),button=name=>ui.getByRole('button',{name,exact:true});
    await page.locator('#radar-home').getByText('Kampagnen',{exact:true}).click();
    await button('A/B-Tests').click();
    await ui.locator('.ed-foot').getByText('Varianten schreiben').click();
    await ui.locator('[name=name]').fill('Kurse ausprobieren');
    await ui.locator('select').first().selectOption({label:'Werkstatt'});
    await ui.locator('select[aria-label=Kanal]').selectOption('facebook');
    await ui.locator('[name=source]').fill('Wie findet unser nächster Kurs die richtige Zielgruppe?');
    await button('A und B erstellen').click();
    await ui.getByText('Prüfe, ob sich nur das Testmerkmal unterscheidet.').waitFor();
    assert.equal(app.calls.length,1);
    assert.equal((await app.load()).posts.length,0);
    await capture('pair');
    await button('Als Entwürfe speichern').click();
    await button('Beide einplanen').waitFor();
    const saved=await app.load();
    assert.equal(saved.posts.length,2);
    assert.ok(saved.posts.every(p=>p.stage==='draft'&&p.variants.length===1));
    await button('Beide einplanen').click();
    await page.locator('dialog.ed-dialog').waitFor({state:'detached'});
    assert.ok((await app.load()).posts.every(p=>p.stage==='planned'));
    await page.goto(origin+'/performance.html');
    await page.getByText('A/B-Tests',{exact:true}).click();
    await button('Auswerten').click();
    await button('Messbeginn ändern').click();
    await ui.locator('[name=start0]').fill('2025-12-01');
    await ui.locator('[name=start1]').fill('2025-12-08');
    await button('Neu beginnen').click();
    for(const [name,value] of Object.entries({n0:3000,k0:26,n1:3200,k1:210}))await ui.locator('[name='+name+']').fill(String(value));
    await button('Werte speichern').click();
    await ui.getByText('Variante B liegt vorn').waitFor();
    await capture('measured');
    await button('Für KI übernehmen').click();
    await ui.getByText('Übernommen',{exact:true}).waitFor();
    await button('Lernhinweis entfernen').click();
    await button('Für KI übernehmen').waitFor();
    assert.equal(app.calls.length,1);
    console.log(width,'px · matched variations, draft calendar, uncertainty ranges and reversible learning');
  }
});
