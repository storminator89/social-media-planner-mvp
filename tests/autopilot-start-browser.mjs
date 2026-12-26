import assert from 'node:assert/strict';
import {inspectEditorial} from './ai/editorial-browser.mjs';
import {settings} from './ai/weekly-fixture.mjs';

const start='#autopilot?website=atelier.de&projekt=atelier/kurse&themen=Druck,Buchkunst&anfragen=5&zielgruppe=Teams';
const reads=[];
await inspectEditorial({
  allow:(method,path)=>method==='POST'&&path==='/api/ai/radar',
  confirm:text=>text.startsWith('Neue Quellen zur täglichen Prüfung hinzufügen?'),
  fixture:{publicTransport:async request=>{
    reads.push(request.url);
    if(request.url.endsWith('/releases/latest'))return new Response(null,{status:404});
    if(request.url.endsWith('/releases?per_page=1'))return Response.json([]);
    return new Response('Kurs zur Buchkunst im Atelier.',{headers:{'Content-Type':'text/plain'}});
  }},
  async test({page,app,capture,width,origin}){
    reads.length=0;
    async function radar(input){
      const response=await app.send(input,'alice',{},'radar');
      assert.equal(response.status,200);return response.json();
    }
    const before=await radar();
    const weekly=await (await app.send()).json();
    const active=await (await app.send({action:'enable',version:weekly.version,settings})).json();
    assert.equal(active.due,true);
    const ui=page.locator('dialog.ed-dialog[open]');
    const button=name=>ui.getByRole('button',{name,exact:true});
    const field=name=>ui.locator('[name='+name+']');
    const open=async hash=>{
      await page.goto(origin+'/'+hash);
      await ui.getByRole('button',{name:'Ziel & Quellen'}).waitFor();
      await ui.locator('select.brand-picker:enabled').waitFor();
      await page.locator('#weekly-home button').waitFor();
      assert.equal(new URL(page.url()).hash,'#home');
    };
    await open(start);
    await ui.getByText('Vorlage aus Link · Nicht gespeichert').waitFor();
    assert.match(await field('goal').inputValue(),/Druck und Buchkunst/);
    assert.equal(await field('objective-target').inputValue(),'5');
    assert.equal(await field('url').count(),2);
    assert.equal(await ui.getByRole('checkbox',{checked:true}).count(),0);
    assert.deepEqual(reads,[]);
    await capture('start');
    assert.equal(await field('goal').evaluate(el=>el.clientHeight>=el.scrollHeight-1),true);
    await button('Quelle prüfen · atelier/kurse').click();
    assert.equal(await field('url').last().evaluate(el=>el===document.activeElement),true);
    await button('Zurücksetzen').click();
    assert.equal(await field('url').count(),0);
    await button('Schließen').click();
    assert.equal((await radar()).version,before.version);
    const config={goal:'Eigenes Ziel',topics:'Papier',audience:'',auto:true,brandId:null,
      sources:[{kind:'own',url:'https://druckerei.de/'}]};
    const saved=await radar({action:'save',version:before.version,config});
    assert.equal(saved.due,true);
    await open(start+'&auto=true');
    await ui.getByText(/Vorlage ungültig/).waitFor();
    assert.equal(await field('url').count(),1);
    await button('Schließen').click();
    await open(start);
    assert.equal(await field('url').count(),3);
    assert.equal(await field('goal').inputValue(),config.goal);
    assert.equal(await field('topics').inputValue(),config.topics);
    assert.equal(await field('audience').inputValue(),'Teams');
    assert.equal((await radar()).version,saved.version);
    assert.equal(app.calls.length,0);
    assert.deepEqual(reads,[]);
    await field('url').last().scrollIntoViewIfNeeded();
    await capture('merge');
    await button('Speichern & prüfen').click();
    await ui.getByText('Noch keine stabile Version').waitFor();
    const after=await radar();
    assert.equal(after.config.goal,config.goal);
    assert.equal(after.config.auto,true);
    assert.equal(after.config.sources.length,3);
    assert.equal(after.config.objective.target,5);
    assert.equal(after.release,undefined);
    assert.equal(app.calls.length,0);
    assert.deepEqual(reads.sort(),['https://api.github.com/repos/atelier/kurse/releases/latest',
      'https://api.github.com/repos/atelier/kurse/releases?per_page=1','https://atelier.de/','https://druckerei.de/']);
    assert.equal((await app.load()).posts.length,0);
    console.log(width,'px · incoming setup preview, reset, invalid link, existing fields and no automatic access');
  }
});
