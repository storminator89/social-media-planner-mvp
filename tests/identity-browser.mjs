import assert from 'node:assert/strict';
import {inspectEditorial} from './ai/editorial-browser.mjs';
await inspectEditorial({
  allow:(method,url)=>method==='POST'&&['/api/ai/knowledge','/api/ai/describe'].includes(url),
  confirm:text=>text.includes('verkleinerter Form'),
  fixture:{resultFor:()=>({text:'Flächige Formen und klares Seitenlicht'})},
  async test({app,page,capture,origin,width}){
    const send=(data,user='alice',headers={},path='knowledge/brands')=>app.send(data,user,headers,path);
    const brand=async name=>(await (await send({action:'create',version:(await (await send()).json()).version,name})).json()).brandId;
    const nord=await brand('Nordlicht'),west=await brand('Westwind');
    await page.goto(origin+'/#home');
    await page.locator('[data-knowledge]').first().evaluate(button=>button.click());
    const ui=page.locator('dialog.knowledge[open]');
    await ui.locator('[data-section=identity]').waitFor();
    if(await ui.locator('.kn-brand select').inputValue()!==nord)
      await ui.locator('.kn-brand select').selectOption(nord);
    await ui.locator('[data-section=identity]').click();
    const art=await page.evaluate(()=>{
      const sample=document.createElement('canvas');
      sample.width=96;sample.height=96;
      const ctx=sample.getContext('2d');
      ctx.fillStyle='#ff7000';ctx.fillRect(0,0,96,96);
      ctx.fillStyle='#271f60';ctx.fillRect(72,0,24,96);
      ctx.fillStyle='#f8b8b8';ctx.fillRect(72,48,24,48);
      return sample.toDataURL('image/png').split(',')[1];
    });
    await ui.locator('.kn-dna [type=file]').setInputFiles({name:'probe.png',mimeType:'image/png',buffer:Buffer.from(art,'base64')});
    await ui.getByText('Bildstil ableiten').waitFor();
    assert.equal(app.calls.length,0);
    assert.equal(await ui.getByLabel('Akzentfarbe',{exact:true}).inputValue(),'#ff7000');
    await ui.locator('[aria-label=Ton]').selectOption('warm');
    await ui.locator('[aria-label=Ansprache]').selectOption('du');
    await ui.locator('[aria-label=Bildwelt]').selectOption('flat');
    await capture('identity','dialog.knowledge[open]');
    await ui.getByText('Bildstil ableiten').click();
    await ui.getByText('Bildsprache prüfen und speichern.').waitFor();
    assert.equal(app.calls.length,1);
    assert.doesNotMatch(JSON.stringify(app.calls),/Nordlicht|Westwind/);
    await ui.locator('[data-save]').click();
    await ui.locator('[role=status]').getByText('Gespeichert',{exact:true}).or(ui.locator('footer').getByText('Gespeichert',{exact:true})).first().waitFor();
    const saved=await (await send(undefined,'alice',{'X-Takt-Brand':nord},'knowledge')).json();
    assert.deepEqual(saved.notes.identity.palette,['#ff7000','#271f60','#f8b8b8']);
    assert.equal(saved.notes.identity.tone,'warm');
    assert.match(saved.notes.identity.visual,/Seitenlicht/);
    assert.doesNotMatch(JSON.stringify(saved.notes),/image\/png|probe.png/);
    await ui.locator('.kn-brand select').selectOption(west);
    await ui.locator('[data-section=identity][aria-pressed=true]').waitFor();
    assert.equal(await ui.locator('.dna-swatches input').count(),0);
    await ui.locator('[data-close]').click();
    await page.goto(origin+'/studio.html');
    const picker=page.locator('#studio-brand'),color=page.locator('#studio-color');
    await picker.selectOption(nord);
    await page.waitForFunction(()=>document.querySelector('#studio-color').value==='#ff7000');
    assert.equal(await page.locator('#studio-palette button').count(),3);
    await picker.selectOption(west);
    await page.waitForFunction(()=>document.querySelector('#studio-color').value==='#9d79ec');
    assert.equal(await page.locator('#studio-palette button').count(),0);
    await color.evaluate(input=>{input.value='#123456';input.dispatchEvent(new Event('input',{bubbles:true}))});
    await picker.selectOption(nord);
    await page.locator('#studio-palette button').first().waitFor({state:'attached'});
    assert.equal(await color.inputValue(),'#123456');
    console.log(width,'px · local palette, controlled vision request, saved identity, isolated Studio colors');
  }
});
