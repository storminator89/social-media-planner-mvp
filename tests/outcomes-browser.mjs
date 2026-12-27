import assert from 'node:assert/strict';
import {inspectEditorial} from './ai/editorial-browser.mjs';

const workspaces=/^\/api\/planner\/workspaces\/[a-f0-9-]{36}$/;
const discard=/^\/api\/planner\/workspaces\/[a-f0-9-]{36}\/discard$/;
await inspectEditorial({
  allow:(method,url)=>(method==='PUT'&&workspaces.test(url))||
    (method==='POST'&&(discard.test(url)||['/api/ai/results','/api/planner/resolve-time'].includes(url))),
  async test({app,page,capture,origin,width}){
    const text='Unser neuer Kurs https://atelier.de/neues';
    const timezone='Europe/Berlin';
    const channels=['facebook','linkedin'].map(id=>({id,platform:id,name:id,postingSchedule:null}));
    await app.repo.save('alice',{revision:0,schemaVersion:3,settings:{timezone},channels,
      posts:[{id:'course',stage:'draft',title:'Kurse für kleine Teams',body:text,timezone,tags:[],scheduleBinding:null,
        variants:channels.map(c=>({id:'v'+c.id,channelId:c.id,body:text,inheritsBody:true}))}]});
    const save=data=>app.send(data,'alice',{},'campaigns');
    const id=crypto.randomUUID();
    assert.equal((await save({action:'save',id,version:(await (await save()).json()).version,
      data:{name:'Frühling',metric:'leads',goal:'Kurse vermarkten',count:0,target:5,brandId:null,entries:[{id:'course',format:'Tipps'}]}})).status,200);
    await page.goto(origin+'/#home');
    const ui=page.locator('dialog.ed-dialog:visible').last();
    const button=name=>ui.getByRole('button',{name,exact:true});
    const open=()=>page.locator('#radar-home').getByText('Kampagnen',{exact:true}).click();
    await open();
    await button('Kampagne öffnen').click();
    await button('Bearbeiten').click();
    await page.locator('#composer-actions summary').first().click();
    await page.locator('#compose-link').click();
    await ui.locator('[name=campaign]').fill('Kurse');
    assert.equal(await ui.locator('[name=url]').inputValue(),'https://atelier.de/neues');
    await capture('create');
    await ui.locator('.ed-foot').getByRole('button',{name:'Link erstellen'}).click();
    // Exercise the real autosave before committing, regardless of browser speed.
    const autosave=page.waitForResponse(response=>{
      const req=response.request();
      return req.method()==='PUT'&&workspaces.test(new URL(response.url()).pathname)&&
        req.postDataJSON().payload.variantTexts.facebook?.includes('utm_campaign=kurse');
    });
    await button('Einfügen').click();
    assert.ok((await autosave).ok());
    assert.match(await page.locator('#post-text').inputValue(),/utm_source=facebook.*utm_campaign=kurse/);
    await page.locator('#text-tab-linkedin').click();
    assert.equal(await page.locator('#post-text').inputValue(),text);
    await page.locator('#text-tab-base').click();
    assert.equal(await page.locator('#post-text').inputValue(),text);
    assert.equal((await app.load()).posts[0].body,text);
    await page.locator('#save-draft').click();
    await page.locator('#composer[open]').waitFor({state:'detached'});
    const saved=(await app.load()).posts[0];
    assert.match(saved.variants.find(v=>v.channelId==='facebook').body,/utm_campaign=kurse/);
    assert.equal(saved.variants.find(v=>v.channelId==='linkedin').body,text);
    await page.goto(origin+'/performance.html');
    await page.locator('#performance-results').click();
    await button('Werte').click();
    await ui.locator('[name=visits]').fill('460');
    await ui.locator('[name=leads]').fill('9');
    await capture('daily');
    await button('Speichern').click();
    await ui.getByText('Tageswert gespeichert.').waitFor();
    assert.equal(await ui.locator('.ed-totals strong').first().textContent(),'460');
    await capture('overview');
    await ui.locator('select').first().selectOption('linkedin');
    assert.equal(await ui.locator('.ed-totals strong').first().textContent(),'–');
    await page.goto(origin+'/#home');
    await open();
    await ui.getByText('9 / 5 Anfragen').waitFor();
    await ui.getByText('Ziel erreicht').waitFor();
    assert.equal(app.calls.length,0);
    console.log(width,'px · composer link per channel, totals, report filter, measured campaign goal');
  }
});
