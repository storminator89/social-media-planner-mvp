import assert from 'node:assert/strict';
import {inspectEditorial} from './ai/editorial-browser.mjs';

await inspectEditorial({
  allow:(method,url)=>method==='POST'&&['/api/ai/campaigns','/api/ai/generate','/api/planner/resolve-time'].includes(url),
  confirm:text=>text.includes('vorgeschlagenen Termine'),
  fixture:{postAt:(n,i)=>({title:'Praxis '+n+' · '+(i+1),text:'Tipp '+n+' für kleine Teams, Teil '+(i+1)})},
  async test({app,page,capture,origin,width}){
    await page.goto(origin+'/#home');
    const ui=page.locator('dialog.ed-dialog');
    const button=name=>ui.getByRole('button',{name,exact:true});
    const open=()=>page.locator('#radar-home').getByText('Kampagnen',{exact:true}).click();
    await open();
    await button('Neue Serie').click();
    await ui.locator('[name=name]').fill('Kurse im Team');
    await ui.locator('[name=goal]').fill('Unsere Lernplattform im Mittelstand bekannt machen');
    await ui.locator('[name=source]').fill('Der neue Kurseditor kann Lektionen gruppieren und direkt im Team teilen.');
    await capture('recycling');
    await button('Termine & Kanäle').click();
    await page.locator('[data-network=facebook]').click();
    await page.locator('.redplan [data-next]').click();
    await page.locator('.rp-results article').last().waitFor();
    assert.equal(await page.locator('.rp-results article').count(),10);
    assert.equal(app.calls.length,2);
    assert.equal((await app.load()).posts.length,0);
    const assignments=app.calls.flatMap(body=>JSON.parse(JSON.parse(body.input).source).recycling.tasks);
    assert.equal(new Set(assignments.map(t=>t.format)).size,10);
    await capture('formats','dialog.redplan');
    await page.locator('.redplan [data-next]').click();
    await page.locator('dialog.redplan').waitFor({state:'detached'});
    const saved=await app.load();
    assert.equal(saved.posts.length,10);
    assert.ok(saved.posts.every(p=>p.stage==='draft'&&p.tags.includes('Kampagne · Kurse im Team')));
    await page.locator('[data-view=home]:visible').first().click();await open();
    await button('Kampagne öffnen').click();
    await capture('campaign');
    await button('10 einplanen').click();
    await ui.waitFor({state:'detached'});
    const next=await app.load();
    assert.equal(next.posts.length,10);
    assert.ok(next.posts.every(p=>p.stage==='planned'&&p.scheduledAt&&!p.tags.some(s=>s.startsWith('Vorschlag '))));
    assert.equal(new Set(next.posts.map(p=>p.scheduledAt)).size,10);
    await page.locator('[data-view=home]:visible').first().click();await open();
    await button('Kampagne öffnen').click();
    await ui.getByText('Ziel erreicht').waitFor();
    await ui.locator('a[href*="studio.html?draft="]').click();
    await page.waitForFunction(()=>document.querySelector('#studio-prompt')?.value.includes('Tipp'));
    assert.equal(app.calls.length,2);
    console.log(width,'px · 10 formats, two AI calls, campaign saved, calendar verified, Short transferred');
  }
});
