// Optional system ffmpeg / ffprobe are used only for this offline QA fixture.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {inspectEditorial} from './ai/editorial-browser.mjs';
import {R2TestAdapter} from './data/support.mjs';
const movie=execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','testsrc2=size=320x180:rate=10',
  '-f','lavfi','-i','anoisesrc=color=pink:amplitude=0.12','-t','186','-c:v','libvpx','-deadline','realtime',
  '-c:a','libopus','-f','webm','pipe:1'],{maxBuffer:8000000});
const source='1\n00:02:50,800 --> 00:02:52,800\nWarum gibt es hier drei Farben?\n\n2\n00:02:53,000 --> 00:02:56,600\nDas erklärt unser Team.\n';
await inspectEditorial({
  allow:(method,url)=>method==='POST'&&url==='/api/planner/media',
  async test({app,page,capture,origin,width}){
    app.env.BUCKET=new R2TestAdapter();
    await page.goto(origin+'/studio.html');
    await page.locator('#clips-open').click();
    const ui=page.locator('.clip-maker');
    const button=name=>ui.getByRole('button',{name,exact:true});
    await ui.getByLabel('Untertitel wählen').setInputFiles({name:'film.srt',mimeType:'text/srt',buffer:Buffer.from(source)});
    await ui.getByLabel('Video wählen').setInputFiles({name:'film.webm',mimeType:'video/webm',buffer:movie});
    await ui.locator('.clip-choice').first().waitFor();
    await button('Ton analysieren').click();
    await ui.locator('.ed-body:not([inert])').waitFor();
    await ui.locator('input[name=start]').fill('171');
    await ui.locator('input[name=end]').fill('174');
    await ui.locator('input[name=end]').press('Tab');
    await ui.locator('.clip-cues summary').click();
    await ui.locator('[name=caption]').first().fill('Das ist eine Vorschau.');
    await ui.locator('.clip-cues summary').click();
    await ui.locator('.ed-body').evaluate(el=>{el.scrollTop=0});
    assert.equal(await ui.locator('input[name=start]').inputValue(),'171');
    assert.equal(await ui.locator('input[name=end]').inputValue(),'174');
    await capture('clip-editor');
    await button('Clip erstellen').click();
    await ui.locator('.clip-output video').waitFor({timeout:25000});
    await ui.locator('textarea[name=clip-alt]').fill('Animierte Testflächen');
    await ui.locator('.clip-output [data-network=facebook]').click();
    await ui.locator('.ed-body').evaluate(el=>{el.scrollTop=0});
    await capture('clip-ready');
    await button('Entwurf speichern').click();
    await ui.getByText('Entwurf öffnen',{exact:true}).waitFor();
    const plan=await app.load();
    assert.equal(plan.posts.length,1);
    assert.equal(plan.posts[0].stage,'draft');
    assert.match(plan.posts[0].body,/Das ist eine Vorschau/);
    const files=[...app.env.BUCKET.data.values()];assert.equal(files.length,1);
    const data=Buffer.from(files[0].value);
    const streams=JSON.parse(execFileSync('ffprobe',['-v','error','-count_packets','-show_streams','-of','json','pipe:0'],{input:data})).streams;
    const video=streams.find(s=>s.codec_type==='video');
    assert.equal(video.width,720);assert.equal(video.height,1280);
    assert.ok(streams.find(s=>s.codec_type==='audio'));
    const pcm=execFileSync('ffmpeg',['-v','error','-i','pipe:0','-vn','-f','s16le','-ac','1','-ar','16000','pipe:1'],{input:data});
    assert.ok(pcm.length>64000&&pcm.some(v=>v>8));
    assert.equal(app.calls.length,0);
    console.log(width,'px · local recording, subtitle edit, source audio, draft and decoded export verified');
  }
});
