import assert from 'node:assert/strict';
import {inspectEditorial} from './ai/editorial-browser.mjs';

await inspectEditorial({
  allow:(method,url)=>method==='POST'&&['/api/ai/weekly','/api/ai/generate','/api/planner/resolve-time'].includes(url),
  confirm:message=>message.includes('kostenpflichtige Textanfrage')&&message.includes('Ausgabekosten'),
  fixture:{clock:()=>Date.parse('2027-01-03T11:30Z'),postAt:(n,i)=>({title:['Euer erster Kurs','Eine Frage aus der Praxis','Open Source im Unterricht'][i],
    channelTexts:{facebook:'Heute teilen wir mit euch unser Kursbeispiel '+(i+1)+'. Was braucht ihr zum Start?',
      linkedin:'Lernplattformen in der Praxis. In Teil '+(i+1)+' geht es um den Einstieg und echte Stolpersteine.',
      x:'Was macht eine gute Lernplattform aus? Tipp '+(i+1)+'.'}})},
  async test({page,app,capture,width,origin}){
    await page.clock.setFixedTime(new Date('2027-01-03T11:30Z'));
    await page.goto(origin+'/#home');
    const ui=page.locator('dialog.redplan'),weekly=page.locator('#weekly-home');
    const select=id=>ui.locator('[data-network='+id+']').click();
    const versions=ui.getByLabel('Eigener Text je Kanal');
    async function open(texts=9){
      await page.locator('#ai-plan').click();
      await ui.locator('.rp-weekly summary').waitFor();
      await ui.locator('.rp-brief textarea').fill('Den ersten Kurs auf einer offenen Lernplattform anbieten');
      await select('facebook');
      assert.ok(await versions.isHidden());
      await select('linkedin');await select('x');
      await versions.check();
      await ui.getByText(texts+' Texte · höhere KI-Kosten möglich').waitFor();
    }
    await open();
    await versions.scrollIntoViewIfNeeded();
    await capture('prepare','dialog.redplan');
    await ui.locator('.rp-weekly summary').click();
    await ui.locator('[data-enable]').click();
    await ui.waitFor({state:'detached'});
    await weekly.locator('.daily-proposal').last().waitFor();
    await page.reload();
    const first=weekly.locator('.daily-proposal').first();
    await first.getByRole('button',{name:'LinkedIn anzeigen'}).click();
    assert.match(await first.locator('.daily-text').innerText(),/Lernplattformen/);
    await capture('brief','#weekly-home');
    await first.locator('.daily-edit').click();
    const card=ui.locator('article').first();
    const copy=card.locator('textarea').first();
    await card.locator('[data-copy=linkedin][aria-pressed=true]').waitFor();
    assert.match(await copy.inputValue(),/Teil 1/);
    assert.ok(await ui.locator('[data-adapt]').isHidden());
    assert.equal(await ui.locator('.rp-native button').count(),3);
    await copy.fill('Mein neuer LinkedIn-Text');
    await card.locator('[data-copy=facebook]').click();
    assert.match(await copy.inputValue(),/mit euch/);
    await copy.fill('Nur diese Fassung für Facebook');
    await card.locator('[data-copy=x]').click();
    assert.match(await copy.inputValue(),/Tipp 1/);
    await capture('edit','dialog.redplan');
    await ui.locator('[data-next]').click();
    await ui.waitFor({state:'detached'});
    const saved=(await app.load()).posts;
    assert.equal(saved.length,1);
    assert.equal(saved[0].stage,'draft');
    const values=Object.fromEntries(saved[0].variants.map(v=>[v.channelId,v.body]));
    assert.equal(values.facebook,'Nur diese Fassung für Facebook');
    assert.equal(values.linkedin,'Mein neuer LinkedIn-Text');
    assert.match(values.x,/Tipp 1/);
    const remaining=await (await app.send()).json();
    assert.equal(remaining.rows.length,2);
    assert.ok(remaining.rows[0].variantTexts.linkedin.includes('Teil 2'));
    assert.equal(app.calls.length,1);
    await open(6);
    await ui.locator('[data-next]').click();
    await ui.locator('.rp-native').first().waitFor();
    assert.equal(app.calls.length,2);
    assert.equal(JSON.parse(app.calls[1].input).channelVersions,true);
    assert.equal((await app.load()).posts.length,1);
    console.log(width,'px · per-channel opt-in, homepage comparison, scoped edit, save and one-off plan');
  }
});
