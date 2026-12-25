import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {normalizeStudioRecipe,recipeCalendar,runStudioRecipe} from '../../scripts/studio-recipes.mjs';

const config = {
  id:'studio-serie',prompt:'Eine Werkstatt vorstellen',channels:['facebook'],
  timezone:'Europe/Berlin',time:'09:00',days:['sun'],duration:2
};
const story = {
  title:'Handwerk',caption:'Ein Blick ins Studio',scenes:[{heading:'Studio',text:'Ein Detail',seconds:2}],
  tags:[],channelTexts:{}
};

test('recipe runs once on the selected civil date including winter-time transition', () => {
  const recipe = normalizeStudioRecipe(config);
  assert.deepEqual(recipeCalendar(new Date('2026-10-25T07:59:00Z'),recipe),{day:'2026-10-25',due:false});
  assert.deepEqual(recipeCalendar(new Date('2026-10-25T08:00:00Z'),recipe),{day:'2026-10-25',due:true});
  assert.deepEqual(recipeCalendar(new Date('2026-10-26T08:00:00Z'),recipe),{day:'2026-10-26',due:false});
  for(const entry of [{id:'../other'},{count:11},{time:'25:00'},{timezone:'Invalid'},{days:['sun','sun']}]){
    assert.throws(()=>normalizeStudioRecipe({...config,...entry}));
  }
});

test('recipe retries the same rendered asset and records one confirmed draft for the day', async t => {
  const root = await mkdtemp(join(tmpdir(),'takt-recipe-test-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const file = join(root,'recipe.json');
  await writeFile(file,JSON.stringify(config));
  const output = join(root,'.takt-studio','studio-serie','2026-10-25','1');
  await mkdir(output,{recursive:true});
  await writeFile(join(output,'storyboard.json'),JSON.stringify(story));
  await writeFile(join(output,'short.mp4'),'fixture for an already-rendered clip');
  const attempts = [];
  const options = {env:{TAKT_STUDIO_ROOT:root},now:new Date('2026-10-25T08:00:00Z'),
    delivery:{async deliverShort(input){
      attempts.push(input);
      if(attempts.length === 1) throw Error('Verbindung unterbrochen');
      return {id:'api-same-draft'};
    }}
  };
  await assert.rejects(runStudioRecipe(file,options),/unterbrochen/);
  assert.deepEqual(await runStudioRecipe(file,options),{state:'complete',day:'2026-10-25',created:1});
  assert.deepEqual(attempts[0],attempts[1]);
  assert.equal(attempts[0].assets[0].alt,'Handwerk');
  assert.equal(JSON.parse(await readFile(join(output,'receipt.json'))).id,'api-same-draft');
  assert.equal((await runStudioRecipe(file,options)).created,0);
  assert.equal(attempts.length,2);
});

test('recipe input accepts the exact byte limit and rejects oversized and malformed input before rendering',async t=>{
  const root=await mkdtemp(join(tmpdir(),'takt-recipe-bounds-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const file=join(root,'recipe.json'),options={now:new Date('2026-10-26T08:00:00Z')};
  const json=JSON.stringify(config);
  const allowed=json+' '.repeat(32768-Buffer.byteLength(json));
  await writeFile(file,allowed);
  assert.equal((await runStudioRecipe(file,options)).state,'not_due');
  if(process.platform!=='win32'){
    const alias=join(root,'alias.json');
    await symlink(file,alias);
    await assert.rejects(runStudioRecipe(alias,options),{code:'ELOOP'});
  }
  await writeFile(file,allowed+' ');
  await assert.rejects(runStudioRecipe(file,options),/zu groß/);
  await writeFile(file,Buffer.concat([Buffer.from(json),Buffer.from([255])]));
  await assert.rejects(runStudioRecipe(file,options),{code:'ERR_ENCODING_INVALID_ENCODED_DATA'});
});
