// Run after npm run build. Render static assets from the local planner Worker.
// The setup, picker and clipboard are in-memory fixtures. No curl example is executed.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {normalizeAutomationPostInput} from '../modules/automation/post-service.mjs';
import {D1TestAdapter} from './data/support.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const origin='https://planner.example',owner='atelier-fixture',canary='qa-never-copy-this';
const screenshots=process.env.SOCIAL_QA_SCREENSHOTS;
const boardId='986432100000000123',longId='12345678901234567890123456789012';
const postCopy='[data-copy="api-post-code"]';
const boardPath='/api/providers/pinterest/publishing/boards',bookmark='pins+/=2';
const account='@ateliernord',firstBoard={id:longId,name:'Skizzenbuch'},studio={id:boardId,name:'Druckwerkstatt'};

async function capture(page,view='pin'){
  if(!screenshots||page.viewportSize().width!==390)return;
  mkdirSync(screenshots,{recursive:true});
  const clip=await page.evaluate(async()=>{
    await document.fonts.ready;
    document.activeElement.blur();
    const card=document.querySelector('#api-post-title').closest('section').getBoundingClientRect();
    return {x:0,y:Math.floor(scrollY+card.top)-12,width:innerWidth,height:Math.ceil(card.height)+24};
  });
  await page.mouse.move(1,1);
  await page.screenshot({path:join(screenshots,'takt-api-'+view+'-390.png'),fullPage:true,clip,animations:'disabled'});
}

function checkCommand(command){
  assert.match(command,/^curl .*"\$TAKT_API_URL/);
  assert.match(command,/-H "Authorization: Bearer \$TAKT_API_TOKEN"/);
  for(const value of [canary,origin,owner,account,studio.name,firstBoard.name])assert.equal(command.includes(value),false);
}

function checkPin(post,expectedId){
  const pin=post.channels.find(channel=>channel.id==='pinterest');
  assert.equal(pin.boardId,expectedId);
  assert.deepEqual(pin.mediaIds,['uploaded-media-id']);
  assert.ok(post.title.trim());
  const normalized=normalizeAutomationPostInput(post);
  assert.equal(normalized.channels.find(channel=>channel.id==='pinterest').boardId,expectedId);
  // Validate incomplete copies locally, without running the displayed requests.
  const validate=channel=>normalizeAutomationPostInput({...post,channels:[channel]});
  const withoutBoard={...pin};
  delete withoutBoard.boardId;
  assert.throws(()=>validate(withoutBoard),{code:'PIN_BOARD_INVALID'});
  assert.throws(()=>validate({...pin,boardId:Number(expectedId)}),{code:'PIN_BOARD_INVALID'});
  for(const mediaIds of [[],['image-one','image-two']]){
    assert.throws(()=>validate({...pin,mediaIds}),{code:'INVALID_PIN_POST'});
  }
}

async function check(browser,width){
  const context=await browser.newContext({locale:'de-DE',timezoneId:'Europe/Berlin',
    viewport:{width,height:900},serviceWorkers:'block'});
  const errors=[],calls=[],DB=new D1TestAdapter();
  const expected=[],connection={id:'df51333b-bd96-4bb5-b166-553701ac580d',revision:4,
    label:account,expiresAtMs:Date.now()+86400000};
  // Grant exactly two local reads per explicit click. Neither typing nor showing
  // any of the curl snippets may load provider data.
  function allowBoards(response,cursor=null){
    assert.deepEqual(expected,[]);
    expected.push({path:'/api/providers/social/readiness',response:{json:{providers:[
      {provider:'pinterest',stage:'linked',publishingEnabled:true,connection},
      ...['threads','reddit','tiktok'].map(provider=>({provider,stage:'not_configured',connection:null}))
    ]}}},{path:boardPath+(cursor?'?bookmark='+encodeURIComponent(cursor):''),response});
  }
  try {
    await context.addInitScript(()=>{
      window.copies=[];
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copies.push(text);}}});
    });
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url()),headers=request.headers();
      if(url.origin!==origin||url.username||url.password||request.method()!=='GET'||headers.cookie||headers.authorization||
          headers['oai-authenticated-user-id']||url.search&&url.pathname!==boardPath){
        errors.push('Unexpected request outside the static planner fixture');
        return route.abort();
      }
      if(url.pathname==='/api/automation/setup'){
        calls.push(url.pathname);
        return route.fulfill({json:{ownerId:owner,siteOrigin:origin,access_token:canary}});
      }
      if(url.pathname.startsWith('/api/')){
        const path=url.pathname+url.search;
        if(path!==expected[0]?.path||headers['x-planner-request']!=='1'){
          errors.push('Unexpected request outside the explicit board selection');
          return route.abort();
        }
        calls.push(path);
        return route.fulfill(expected.shift().response);
      }
      const response=await worker.fetch(new Request(url,{headers:{...await request.allHeaders(),
        'oai-authenticated-user-id':owner}}),{DB,TAKT_SITE_ID:'fixture-site',TAKT_SITE_ORIGIN:origin});
      if(!response.ok)errors.push(url.pathname+' HTTP '+response.status);
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),
        body:Buffer.from(await response.arrayBuffer())});
    });
    const page=await context.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror',error=>errors.push(error.message));
    const find=selector=>page.locator(selector);
    const board=find('#api-board-id'),code=find('#api-post-code'),copy=find(postCopy);
    const targets=id=>find('[data-channel="'+id+'"]');
    const mode=id=>find('#api-modes input[value="'+id+'"] + span').click();
    const media=find('#api-media'),video=find('#api-video'),boards=find('#api-pin-boards');
    async function layout(){
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Horizontal page overflow');
      const controls=find('#api-targets button:visible,#api-modes span:visible,#api-pin :is(input,button,select):visible,'+
        '#api-more-targets summary:visible,#api-video summary:visible,[data-copy=api-video-code]:visible,'+postCopy+':visible');
      assert.ok(await controls.evaluateAll(items=>items.every(el=>{
        const rect=el.getBoundingClientRect();
        return rect.left>=0&&rect.right<=innerWidth+1&&rect.height>=24&&rect.width>=24;
      })),'All mode and target controls must fit the viewport');
      assert.deepEqual(errors,[]);
    }
    async function example(expectedMode,ids,expectedBoard){
      assert.ok(await copy.isEnabled());
      const command=await code.textContent();
      checkCommand(command);
      const post=JSON.parse(command.match(/--data '([^']+)'$/)[1]);
      assert.equal(post.mode,expectedMode);
      assert.deepEqual(post.channels.map(item=>item.id).sort(),[...ids].sort());
      assert.equal(await board.isVisible(),!!expectedBoard);
      assert.equal(await board.isDisabled(),!expectedBoard);
      assert.equal(await boards.isVisible(),!!expectedBoard);
      assert.equal(await media.isVisible(),ids.some(id=>id==='instagram'||id==='pinterest'));
      assert.equal(await video.isVisible(),ids.some(id=>id==='youtube'||id==='tiktok'));
      if(expectedBoard){
        assert.equal(await board.inputValue(),expectedBoard);
        assert.equal(await board.getAttribute('aria-invalid'),'false');
        assert.equal(command.match(/"boardId"/g)?.length,1);
        checkPin(post,expectedBoard);
      }else{
        assert.doesNotMatch(command,/boardId/);
        for(const value of [boardId,longId])assert.equal(command.includes(value),false);
        normalizeAutomationPostInput(post);
      }
      for(const {id,mediaIds} of post.channels){
        if(['instagram','pinterest'].includes(id))assert.deepEqual(mediaIds,['uploaded-media-id']);
        else if(['tiktok','youtube'].includes(id))assert.deepEqual(mediaIds,['uploaded-video-id']);
        else assert.equal(mediaIds,undefined);
      }
      const key=command.match(/Idempotency-Key: ([a-z0-9._:-]{1,128})"/)?.[1];
      assert.ok(key);
      return {key,command};
    }
    async function copied(id){
      const command=await find('#'+id).textContent();
      checkCommand(command);
      const button=find('[data-copy="'+id+'"]');
      const count=await page.evaluate(()=>window.copies.length);
      await button.click();
      assert.equal(await page.evaluate(()=>window.copies.length),count+1);
      assert.equal(await page.evaluate(()=>window.copies.at(-1)),command);
      return command;
    }
    async function cannotCopy(){
      assert.ok(await copy.isDisabled());
      assert.equal(await code.textContent(),'');
      const count=await page.evaluate(()=>window.copies.length);
      await copy.evaluate(node=>node.click());
      assert.equal(await page.evaluate(()=>window.copies.length),count);
    }
    async function unavailable(){
      await cannotCopy();
      const invalid=!!await board.inputValue();
      assert.equal(await board.getAttribute('aria-invalid'),String(invalid));
      assert.match(await find('#api-mode-detail').innerText(),invalid?/1 bis 32 Ziffern/i:/Pinnwand/i);
    }

    assert.equal((await page.goto(origin+'/automation.html')).status(),200);
    assert.deepEqual(errors,[]);
    await find('#api-workspace').waitFor();
    assert.equal(await find('#api-owner-id').textContent(),owner);
    assert.equal(await find('input[type=password]').count(),0);
    await example('draft',['facebook']);
    await targets('pinterest').click();
    await targets('facebook').click();
    await example('draft',['pinterest']);
    await mode('schedule');
    await unavailable();
    assert.equal(await board.getAttribute('type'),'text');
    assert.equal(await board.getAttribute('inputmode'),'numeric');
    assert.equal(await page.getByRole('textbox',{name:/pinnwand/i}).count(),1);
    await find('#api-modes input:checked').focus();
    await page.keyboard.press('Tab');
    assert.ok(await board.evaluate(node=>document.activeElement===node),'Board ID must be reachable by keyboard');
    await layout();

    // Both setup snippets must remain accessible while the board ID is missing.
    await boards.locator('summary').click();
    const getBoards=await copied('api-boards-code');
    assert.match(getBoards,/\$TAKT_API_URL\/api\/v1\/pinterest\/boards"/);
    assert.doesNotMatch(getBoards,/--data|-X POST/);
    await boards.locator('summary').click();
    await media.locator('summary').click();
    const upload=await copied('api-media-code');
    assert.match(upload,/\$TAKT_API_URL\/api\/v1\/media"/);
    assert.match(upload,/X-Planner-Alt-Text:/);
    assert.match(upload,/--data-binary @studio\.jpg/);
    await layout();
    await media.locator('summary').click();

    for(const invalid of ['0','0123','1e20','123.4','-1',"42' & echo sample",longId+'3']){
      await board.fill(invalid);
      await unavailable();
    }
    await board.fill(longId);
    const first=await example('schedule',['pinterest'],longId);
    assert.equal(await copied('api-post-code'),first.command);
    await board.fill('');
    await unavailable();
    await board.fill(boardId);
    const other=await example('schedule',['pinterest'],boardId);
    assert.notEqual(first.key,other.key);
    await layout();
    await board.fill(longId);
    assert.deepEqual(await example('schedule',['pinterest'],longId),first);
    await find('#api-send-setup summary').click();
    for(const [suffix,flag] of [['setup','PUBLISHING'],['automation','AUTOMATION']]){
      const setting=find('#api-pinterest-'+suffix);
      assert.ok(await setting.isVisible());
      assert.equal(await setting.innerText(),'TAKT_PINTEREST_'+flag+'_ENABLED=true');
    }
    await layout();
    await mode('publish');
    await board.fill(boardId);
    const publish=await example('publish',['pinterest'],boardId);
    assert.equal(await copied('api-post-code'),publish.command);
    await board.fill('not-a-board');
    await unavailable();
    await board.fill(boardId);
    await targets('instagram').click();
    await example('publish',['instagram','pinterest'],boardId);
    await targets('pinterest').click();
    const instagram=await example('publish',['instagram']);
    assert.equal(await copied('api-post-code'),instagram.command);
    assert.ok(await find('#api-pinterest-setup').isHidden());
    assert.ok(await find('#api-pinterest-automation').isHidden());
    await targets('threads').click();
    await targets('instagram').click();
    await example('publish',['threads']);
    await targets('pinterest').click();
    await board.fill(longId);
    await example('publish',['pinterest','threads'],longId);
    for(const value of ['draft','plan']) {
      await mode(value);
      const planner=await example(value,['pinterest','threads']);
      assert.equal(await copied('api-post-code'),planner.command);
      assert.ok(await find('#api-send-setup').isHidden());
    }
    await layout();
    assert.deepEqual(calls,['/api/automation/setup']);

    const load=find('#api-choose-board'),select=find('select#api-board-select');
    const more=find('#api-board-more'),status=find('#api-board-status');
    await targets('threads').click();
    await mode('schedule');
    await board.fill('');
    if(await find('#api-send-setup').evaluate(node=>node.open))await find('#api-send-setup summary').click();
    await unavailable();
    assert.ok(await select.isHidden());
    allowBoards({json:{boards:[firstBoard],bookmark}});
    await load.click();
    await more.waitFor();
    assert.equal(await select.inputValue(),'');
    assert.ok((await status.innerText()).includes(account));
    await unavailable();
    await layout();
    allowBoards({json:{boards:[studio],bookmark:null}},bookmark);
    await more.click();
    await select.locator('option[value="'+boardId+'"]').waitFor({state:'attached'});
    assert.ok(await more.isHidden());
    assert.equal(await select.inputValue(),'');
    assert.equal(await select.locator('option[value="'+longId+'"]').innerText(),firstBoard.name);
    await unavailable();
    await select.selectOption(boardId);
    assert.equal(await status.innerText(),account+' · '+studio.name);
    assert.deepEqual(await example('schedule',['pinterest'],boardId),other);
    await layout();
    await capture(page);
    assert.equal(await copied('api-post-code'),other.command);

    // A user-entered ID stays usable even if another lookup fails.
    await board.fill(longId);
    assert.ok(await select.isHidden());
    assert.equal(await status.textContent(),'');
    allowBoards({status:503,json:{error:{message:canary}}});
    await load.click();
    await status.filter({hasText:/ID manuell/i}).waitFor();
    assert.deepEqual(await example('schedule',['pinterest'],longId),first);
    await layout();
    await board.fill('');
    allowBoards({json:{boards:[firstBoard],bookmark:null}});
    await load.click();
    await select.waitFor();
    assert.equal(await select.inputValue(),'','Even one board must be chosen explicitly');
    assert.ok(await more.isHidden());
    await unavailable();
    await select.selectOption(longId);
    assert.deepEqual(await example('schedule',['pinterest'],longId),first);
    await mode('draft');
    await example('draft',['pinterest']);
    await mode('publish');
    assert.ok(await select.isHidden());
    assert.equal(await board.inputValue(),'','A choice from an earlier mode must not be reused');
    await unavailable();

    // Image and video examples are independent, including their upload commands.
    await mode('draft');
    await targets('pinterest').click();
    const extra=find('#api-more-targets'),expand=extra.locator('summary');
    const planning=['bluesky','mastodon','reddit','tiktok','x','youtube'];
    assert.deepEqual(await extra.locator('[data-channel]').evaluateAll(nodes=>nodes.map(el=>el.dataset.channel).sort()),planning);
    await expand.click();
    for(const id of ['tiktok','youtube'])await targets(id).click();
    await example('draft',['tiktok','youtube']);
    await video.locator('summary').click();
    const mp4=await copied('api-video-code');
    assert.match(mp4,/\$TAKT_API_URL\/api\/v1\/media"/);
    assert.match(mp4,/Content-Type: video\/mp4/);
    assert.match(mp4,/X-Planner-Alt-Text:/);
    assert.match(mp4,/--data-binary @studio\.mp4/);
    await layout();
    await video.locator('summary').click();
    for(const id of ['instagram','pinterest'])await targets(id).click();
    for(const value of ['draft','plan']){
      await mode(value);
      const mixed=await example(value,['instagram','pinterest','tiktok','youtube']);
      await layout();
      if(value==='plan')await capture(page,'all');
      assert.equal(await copied('api-post-code'),mixed.command);
    }

    // Switching to a sending mode must not quietly generate a partial request.
    const publishers=['facebook','instagram','linkedin','pinterest','threads'];
    for(const id of ['facebook','linkedin','threads','bluesky','mastodon','reddit','x'])await targets(id).click();
    const all=await example('plan',[...planning,...publishers]);
    assert.equal(await copied('api-post-code'),all.command);
    for(const value of ['schedule','publish']){
      if(await extra.evaluate(node=>node.open))await expand.click();
      await mode(value);
      await cannotCopy();
      assert.ok(await extra.evaluate(node=>node.open));
      assert.equal(await find('#api-pin:visible,#api-video:visible,#api-media:visible,#api-send-setup:visible').count(),0);
      const hint=await find('#api-mode-detail').innerText();
      for(const id of planning)assert.ok(hint.includes((await targets(id).innerText()).trim()),'Missing target '+id);
      assert.equal(await find('#api-targets [data-channel][aria-pressed=true]').count(),11);
      await layout();
    }
    for(const id of planning)await targets(id).click();
    await board.fill(boardId);
    const corrected=await example('publish',publishers,boardId);
    assert.equal(await copied('api-post-code'),corrected.command);
    assert.deepEqual(expected,[]);
    await layout();
    assert.equal(page.url(),origin+'/automation.html');
    assert.equal(context.pages().length,1);
    assert.equal((await page.content()).includes(canary),false);
    assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
    assert.equal(calls.length,9,'One workspace lookup plus four explicit account and board lookups');
    assert.deepEqual(errors,[]);
    console.log(width,'px, all API targets, mixed media, modes, Pinterest picker, clipboard and isolation passed');
  } finally { await context.close(); DB.sql.close(); }
}

const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
const nativeFetch=globalThis.fetch;
let external=0;
try {
  globalThis.fetch=async()=>{external++;throw Error('Network requests are disabled');};
  for(const width of [320,390,1440])await check(browser,width);
  assert.equal(external,0);
} finally { globalThis.fetch=nativeFetch; await browser.close(); }
