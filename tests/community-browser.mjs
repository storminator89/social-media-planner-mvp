import assert from 'node:assert/strict';
import {inspectEditorial} from './ai/editorial-browser.mjs';

await inspectEditorial({
  allow:(method,url)=>method==='POST'&&url==='/api/ai/generate',
  fixture:{resultFor:body=>({items:JSON.parse(body.input).source.map(({index})=>({index,question:true,interest:true,concern:false,topic:'pricing'}))})},
  async test({app,page,capture,origin,width}){
    const sample=['Was kostet ein Workshop? Kontakt post@example.com','Welche Preise habt ihr für Teams?','Die Anmeldung funktioniert nicht.','Klasse, danke!'];
    await page.route('**/api/providers/**/comments?*',async route=>{
      const provider=new URL(route.request().url()).searchParams.get('provider');
      const i=['facebook','linkedin','youtube','instagram'].indexOf(provider);
      if(i<0)return route.fulfill({status:409,json:{error:{code:'CHANNEL_CONNECTION_REQUIRED'}}});
      return route.fulfill({json:{provider,canPublish:true,posts:[{id:'p',title:'Kurse für kleine Teams',comments:[
        {id:'same',author:'Person '+i,text:sample[i],time:new Date(Date.now()-10000*i).toISOString(),canReply:true}
      ]}]}});
    });
    await page.goto(origin+'/comments.html');
    const box=page.locator('#inbox-signals'),rows=page.locator('.inbox-comment:visible');
    const filter=k=>box.locator('[data-signal='+k+']');
    const faq=box.locator('[data-topic=pricing]');
    await faq.waitFor();
    await page.locator('#inbox-refresh:enabled').waitFor();
    assert.equal(await rows.count(),4);
    assert.equal(await filter('interest').locator('b').textContent(),'2');
    assert.equal(await filter('concern').locator('b').textContent(),'1');
    assert.equal(app.calls.length,0);
    await capture('community','.inbox-feed');
    await filter('concern').click();
    assert.equal(await rows.count(),1);
    await rows.locator('[data-done]').click();
    await page.locator('#inbox-tabs [data-view=open]').click();
    assert.equal(await rows.count(),0);
    await filter('interest').click();
    assert.equal(await rows.count(),2);
    await page.locator('#inbox-query').fill('Person 0');
    assert.equal(await rows.count(),1);
    await rows.locator('[data-reply]').click();
    await page.locator('#inbox-dialog[open]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('#inbox-query').clear();
    await box.getByText('Mit KI prüfen',{exact:true}).click();
    const ui=page.locator('dialog.ed-dialog'),fields=ui.locator('textarea');
    assert.equal(await fields.count(),2);
    assert.doesNotMatch(await fields.first().inputValue(),/post@example|Person 0/);
    await fields.last().clear();
    assert.equal(app.calls.length,0);
    await capture('review');
    await ui.getByText('Jetzt prüfen').click();
    await box.getByText(/1 Text mit KI/).waitFor();
    assert.equal(app.calls.length,1);
    assert.deepEqual(JSON.parse(app.calls[0].input).source,[{index:0,text:'Was kostet ein Workshop? Kontakt […]'}]);
    assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(localStorage)),/Person|Workshop|post@example/);
    await faq.click();
    await box.getByText('Serie erstellen').click();
    await ui.locator('[name=source]').waitFor();
    assert.match(await ui.locator('[name=source]').inputValue(),/Preise und Lizenzen/);
    assert.doesNotMatch(await ui.locator('[name=source]').inputValue(),/post@example|Person|Workshop/);
    assert.equal(app.calls.length,1);
    console.log(width,'px · local signals, filter and reply, optional edited model review, safe FAQ handoff');
  }
});
