import assert from 'node:assert/strict';
import {inspectEditorial} from './ai/editorial-browser.mjs';
import {config,sourceFor,sample} from './ai/release-example.mjs';

let tag=null,now=Date.now();
await inspectEditorial({
  allow:(method,url)=>method==='POST'&&['/api/ai/radar','/api/ai/campaigns','/api/planner/resolve-time'].includes(url),
  confirm:text=>text.includes('in 24 Stunden')||text.includes('ohne Bild oder Video')||text.includes('verwerfen'),
  fixture:{clock:()=>now,publicTransport:async request=>tag?
    Response.json({tag_name:tag,body:'Export des ganzen Kurses.',draft:false,prerelease:false}):
    request.url.endsWith('/releases?per_page=1')?Response.json([]):new Response(null,{status:404}),
    resultFor:()=>sample},
  async test({app,page,capture,origin,width}){
    tag=null;now=Date.now();
    const before=await sourceFor(app);
    const prefs=await app.send({action:'save',version:before.version,config:{...config,auto:true}},'alice',{},'radar');
    assert.equal(prefs.status,200);
    await page.goto(origin+'/#home');
    const ui=page.locator('dialog.ed-dialog[open]'),root=page.locator('#radar-home');
    const button=name=>ui.getByRole('button',{name,exact:true});
    const waiting=ui.getByText('Noch keine stabile Version');
    await root.getByText('0 Themen').click();
    await waiting.waitFor();
    assert.equal(await ui.getByText('Quellen prüfen').count(),0);
    await capture('empty');
    await button('Ziel & Quellen').click();
    await waiting.waitFor();
    await button('Schließen').click();
    await root.getByText('Releases · Einrichten').click();
    await waiting.waitFor();
    await ui.getByLabel('acme/academy',{exact:true}).check();
    await ui.getByLabel('acme/academy · eigenes Projekt').check();
    await ui.locator('select[name=pilot-model]').selectOption('gpt-5.4-mini');
    await capture('approve');
    await button('Aktivieren').click();
    await button('Deaktivieren').waitFor();
    await button('Schließen').click();
    assert.equal(app.calls.length,0);
    tag='v3';now+=86400000;
    await page.reload();
    await root.getByText('Kampagne prüfen').waitFor();
    await capture('ready','#radar-home');
    await page.reload();
    await root.getByText('Kampagne prüfen').click();
    const first=ui.locator('[name=release-linkedin-0]');
    assert.match(await first.inputValue(),/tag\/v3/);
    await capture('review');
    assert.equal(app.calls.length,1);
    assert.equal((await app.load()).posts.length,0);
    await first.fill('Geprüfter Start');
    await button('8 Entwürfe speichern').click();
    await button('4 einplanen').waitFor();
    await button('Schließen').click();
    await root.getByText('Releases · Aktiv').waitFor();
    assert.equal(await root.getByText('Kampagne prüfen').count(),0);
    const saved=await app.load();
    assert.equal(saved.posts.length,8);
    assert.ok(saved.posts.some(p=>p.body==='Geprüfter Start'));
    assert.ok(saved.posts.every(p=>p.stage==='draft'));
    tag='v4';now+=86400000;
    await page.reload();
    await root.getByText('Releases · 1 bereit').click();
    await button('Vorschlag verwerfen').click();
    await button('Auswahl speichern').waitFor();
    await button('Deaktivieren').click();
    await button('Aktivieren').waitFor();
    await button('Schließen').click();
    tag='v5';now+=86400000;
    await page.reload();
    await root.getByText('Releases · Einrichten').waitFor();
    assert.equal(app.calls.length,2);
    assert.equal((await app.load()).posts.length,8);
    console.log(width,'px · public repository, opt-in, first release, reopen, review, draft hand-off, dismissal and stop');
  }
});
