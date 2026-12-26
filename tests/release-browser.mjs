// Local fixtures exercise the real media handlers, editor, Web Audio,
// encoder and vault. Neither a provider nor a social account is contacted.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {inspectEditorial} from './ai/editorial-browser.mjs';
import {sourceFor,fixture} from './ai/release-example.mjs';
import {R2TestAdapter} from './data/support.mjs';
import {encryptedRecord} from '../modules/ai/openai-account.mjs';

const encode=(input,args)=>execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i',input,...args,'pipe:1']);
const png=encode('color=c=royalblue:s=1024x1024',['-frames:v','1','-threads','1','-f','image2pipe','-vcodec','png']);
const audio=encode('anoisesrc=color=pink:amplitude=0.03:sample_rate=24000',['-t','1','-f','mp3']);
const media=[];
await inspectEditorial({
  allow:(method,url)=>method==='POST'&&['/api/ai/generate','/api/ai/image','/api/ai/speech','/api/planner/media',
    '/api/ai/campaigns','/api/planner/resolve-time'].includes(url)||method==='PUT'&&url.endsWith('/description'),
  confirm:text=>text.includes('ohne Bild oder Video')||text.includes('vorgeschlagenen Termine'),
  fixture:{...fixture,mediaTransport:async req=>{
    const url=new URL(req.url);
    media.push(await req.json());
    if(url.pathname==='/v1/images/generations')return Response.json({data:[{b64_json:png.toString('base64')}]});
    if(url.pathname==='/v1/audio/speech')return new Response(audio,{headers:{'Content-Type':'audio/mpeg'}});
    throw Error('Unsupported request');
  }},
  async test({app,page,capture,origin,width}){
    media.length=0;
    app.env.BUCKET=new R2TestAdapter();
    const settings=await encryptedRecord(app.env,'alice');
    const {profile}=app;
    for(const [type,value] of [['image','gpt-image-2.6-flare'],['voice','gpt-4o-mini-tts']]){
      profile.selected[type]=value;profile.choices[type]=[value];
    }
    await settings.save(profile);
    await sourceFor(app);
    await page.goto(origin+'/#home');
    const ui=page.locator('dialog.ed-dialog[open]');
    const button=name=>ui.getByRole('button',{name,exact:true});
    const highlight=page.locator('#radar-home .ed-highlight').first();
    await highlight.click();
    await ui.locator('input[name=release-name]').fill('Kurse sichern');
    await ui.locator('select[name=release-text]').selectOption('gpt-5.4-mini');
    await capture('release');
    assert.equal(app.calls.length,0);
    await button('Texte erstellen').click();
    await ui.locator('[name=release-linkedin-0]').waitFor();
    assert.match(await ui.locator('[name=release-linkedin-0]').inputValue(),/github.com\/acme\/academy\/releases\/tag\/v2.1/);
    await capture('review');
    assert.equal(app.calls.length,1);
    assert.equal(app.calls[0].model,'gpt-5.4-mini');
    assert.equal(await ui.locator('.launch-option').count(),6);
    await ui.getByLabel('Facebook-Seite aufnehmen').uncheck();
    await button('7 Entwürfe speichern').waitFor();
    await ui.getByLabel('Facebook-Seite aufnehmen').check();
    await ui.locator('.launch-pick').filter({hasText:'Technischer Thread'}).click();
    await capture('thread');
    assert.equal(await ui.locator('[name^=release-thread-]').count(),3);
    const include=width===1440;
    await ui.locator('.launch-pick').filter({hasText:'Bildbeitrag'}).click();
    await ui.getByText('Bild erzeugen',{exact:true}).click();
    await capture('image');
    if(include){
      await button('Bild erstellen · 1 KI-Anfrage').click();
      await ui.locator('[name=release-alt]').fill('Blaue Farbfläche');
      await ui.locator('.launch-visual img').evaluate(img=>img.decode());
    }
    await ui.locator('.launch-pick').filter({hasText:'Short'}).click();
    await ui.locator('select[aria-label=Stimme]').selectOption('coral');
    await ui.locator('.ed-body').evaluate(el=>{el.scrollTop=0});
    await capture('video');
    if(include){
      await button('Short erstellen · 5 KI-Anfragen').click();
      await ui.locator('.launch-preview video').waitFor({timeout:83000});
      assert.equal(media.length,6);
      assert.equal(media[0].model,profile.selected.image);
      assert.ok(media.slice(1).every(req=>req.voice==='coral'&&req.model===profile.selected.voice));
      await ui.locator('.ed-body').evaluate(el=>{el.scrollTop=0});
      await page.waitForFunction(()=>document.querySelector('.launch-preview video')?.readyState>0);
      assert.deepEqual(await ui.locator('.launch-preview video').evaluate(el=>[el.videoWidth,el.videoHeight]),[720,1280]);
      const [download]=await Promise.all([page.waitForEvent('download'),ui.getByText('Untertitel · VTT').click()]);
      const subs=readFileSync(await download.path(),'utf8');
      assert.match(subs,/00:00:30.000/);
      await capture('rendered');
    }else assert.equal(media.length,0);
    assert.equal((await app.load()).posts.length,0);
    await button('8 Entwürfe speichern').click();
    const ready=include?6:4;
    await button(ready+' einplanen').waitFor();
    await capture('campaign');
    assert.equal(await button('Kopieren').count(),3);
    const saved=await app.load();
    assert.equal(saved.posts.length,8);
    assert.ok(saved.posts.every(p=>p.stage==='draft'));
    assert.equal(saved.posts.filter(p=>p.tags.some(s=>s.startsWith('Vorschlag '))).length,ready);
    assert.equal(saved.posts.filter(p=>p.tags.includes('Video ergänzen')).length,include?0:1);
    if(include){
      assert.equal(saved.posts.filter(p=>p.variants.some(v=>v.mediaIds.length)).length,2);
      const files=[...app.env.BUCKET.data.values()].map(item=>Buffer.from(item.value));
      assert.equal(files.length,2);
      const video=files.find(data=>!data.equals(png));
      const streams=JSON.parse(execFileSync('ffprobe',['-v','error','-count_packets','-show_streams','-of','json','pipe:0'],{input:video})).streams;
      assert.ok(streams.find(s=>s.codec_type==='audio'));
      const pcm=execFileSync('ffmpeg',['-v','error','-i','pipe:0','-vn','-f','s16le','-ac','1','-ar','16000','pipe:1'],{input:video,maxBuffer:1600000});
      assert.ok(pcm.length>920000&&pcm.length<992000);
      const exact=streams.find(s=>s.codec_name==='vp8')&&await page.evaluate(async()=>{
        const {preciseSpeechAvailable}=await import('/narration-encoder.js');
        return preciseSpeechAvailable();
      });
      if(exact){
        assert.equal(Number(streams.find(s=>s.codec_type==='video').nb_read_packets),750);
        assert.equal(pcm.length,960000);
      }
      for(let i=0;i<5;i++){
        const offset=i*6*32000;
        let first=offset;
        while(first<offset+32000&&Math.abs(pcm.readInt16LE(first))<32)first+=2;
        assert.ok(first-offset<(exact?6400:16000),'voice segment '+(i+1)+' starts with its scene');
      }
    }
    await button(ready+' einplanen').click();
    await ui.waitFor({state:'detached'});
    const next=await app.load();
    assert.equal(next.posts.filter(p=>p.stage==='planned').length,ready);
    assert.ok(next.posts.filter(p=>p.tags.some(s=>/^X-Thread · [23]/.test(s))).every(p=>p.stage==='draft'));
    await page.locator('[data-view=home]:visible').first().click();await highlight.click();
    await ui.getByText('Kurse sichern',{exact:true}).first().waitFor();
    assert.equal(app.calls.length,1);
    assert.equal((await app.load()).posts.length,8);
    console.log(width,'px · launch campaign, 8 drafts, '+ready+' appointments, no social requests');
  }
});
