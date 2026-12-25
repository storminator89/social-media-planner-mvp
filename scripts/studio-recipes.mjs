import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {constants} from 'node:fs';
import {mkdir,mkdtemp,open,realpath,rename,rm,stat,unlink,writeFile} from 'node:fs/promises';
import {extname,isAbsolute,join,relative,resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {promisify} from 'node:util';
import {handleAIRequest} from '../modules/ai/http.mjs';
import {normalizeAIInput,parseAIResult} from '../modules/ai/contracts.mjs';
import {createStudioDelivery} from './studio-delivery.mjs';

const ffmpeg = promisify(execFile);
const weekdays = ['mon','tue','wed','thu','fri','sat','sun'];
const fields = new Set(['id','prompt','brand','duration','channels','timezone','time','days','count','brandColor','images','audio']);
const maxVideoBytes = 8*1024*1024;
const imageFormat = /\.(?:png|jpe?g|webp)$/i;
const audioFormat = /\.(?:wav|mp3|m4a|ogg|aac|flac)$/i;
const audioDemuxers = new Map([
  ['.wav','wav'],['.mp3','mp3'],['.m4a','mov'],['.ogg','ogg'],['.aac','aac'],['.flac','flac']
]);

function assert(ok,message) {
  if(!ok) throw Error(message);
}

function inside(root,target) {
  const path = relative(root,target);
  return path !== '..' && !path.startsWith('..'+sep) && !isAbsolute(path);
}

async function shortJSON(file) {
  const limit = 32 * 1024;
  const message = 'Die Studio-JSON-Datei ist ungültig oder zu groß.';
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const info = await handle.stat();
    assert(info.isFile() && info.size <= limit, message);
    // Keep the bound even if the file grows during the read.
    const bytes = Buffer.alloc(limit + 1);
    let used = 0;
    while (used <= limit) {
      const {bytesRead} = await handle.read(bytes, used, bytes.length - used, null);
      if (!bytesRead) break;
      used += bytesRead;
    }
    assert(used <= limit && used === info.size, message);
    return JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes.subarray(0,used)));
  } finally { await handle.close(); }
}

export function normalizeStudioRecipe(value) {
  assert(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).every(key=>fields.has(key)),'Ungültiges Studio-Rezept.');
  const {id,timezone='Europe/Berlin',time='09:00',days=weekdays,count=1,brandColor='#7161b1',images=[],audio=null} = value;
  assert(typeof id === 'string' && /^[A-Za-z0-9_-]{1,48}$/.test(id),'Erwarte eine Rezept-ID ohne Leerzeichen.');
  assert(typeof time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time),'Erwarte eine Uhrzeit im Format HH:mm.');
  assert(Array.isArray(days) && days.length && new Set(days).size === days.length &&
    days.every(day=>weekdays.includes(day)),'Wähle mindestens einen gültigen Wochentag.');
  assert(Number.isInteger(count) && count >= 1 && count <= 10,'Erwarte zwischen 1 und 10 Shorts pro Lauf.');
  assert(typeof brandColor === 'string' && /^#[a-f\d]{6}$/i.test(brandColor),'Erwarte eine Markenfarbe als #RRGGBB.');
  assert(Array.isArray(images) && images.length <= 8 && images.every(path=>path === null ||
    typeof path === 'string' && imageFormat.test(path)) && (audio === null || typeof audio === 'string' && audioFormat.test(audio)),
    'Verwende relative Bild- und Audiopfade im Projekt.');
  const input = normalizeAIInput({kind:'short',prompt:value.prompt,brand:value.brand,duration:value.duration,channels:value.channels});
  assert(input && input.channels.length,'Ergänze einen kurzen Auftrag und wähle mindestens einen Zielkanal.');
  assert(typeof timezone === 'string' && timezone.length <= 100,'Ungültige Studio-Zeitzone.');
  try { new Intl.DateTimeFormat('de-DE',{timeZone:timezone}); }
  catch { throw Error('Ungültige Studio-Zeitzone.'); }
  return {id,timezone,time,days,count,brandColor,images,audio,input};
}

export function recipeCalendar(now,recipe) {
  const parts = new Intl.DateTimeFormat('en-GB',{timeZone:recipe.timezone,
    year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  }).formatToParts(now);
  const {year,month,day,hour,minute,weekday} = Object.fromEntries(parts.map(({type,value})=>[type,value]));
  return {day:`${year}-${month}-${day}`,due:recipe.days.includes(weekday.toLowerCase()) && `${hour}:${minute}` >= recipe.time};
}

async function readAsset(root,path) {
  if(!path) return null;
  assert(!isAbsolute(path),'Medienpfade müssen relativ zum Studio-Projekt sein.');
  const actual = await realpath(resolve(root,path));
  assert(inside(root,actual) && extname(actual).toLowerCase() === extname(path).toLowerCase(),
    'Wähle eine passende Mediendatei innerhalb des Studio-Projekts.');
  const info = await stat(actual);
  assert(info.isFile() && info.size > 0 && info.size <= 50*1024*1024,'Ungültige oder zu große Studio-Mediendatei.');
  return actual;
}

function wrap(text,columns) {
  const lines = [];
  let line = '';
  for(const word of text.split(/\s+/)) {
    if(line && (line+' '+word).length > columns) { lines.push(line); line=''; }
    if(line) line += ' ';
    line += word;
  }
  if(line) lines.push(line);
  return lines.flatMap(item=>item.match(new RegExp(`.{1,${columns}}`,'gu')) ?? []).join('\n');
}

async function encode(cwd,args) {
  try {
    await ffmpeg('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-y',...args],{cwd,timeout:120_000,maxBuffer:64*1024});
  } catch(error) {
    throw Error(error.code === 'ENOENT' ? 'FFmpeg fehlt. Installiere es zusammen mit drawtext und libx264.' :
      'FFmpeg konnte den Short nicht rendern. Prüfe drawtext, libx264 und die ausgewählten Medien.');
  }
}

async function encodeScene(cwd,scene,image,index,count,color) {
  await writeFile(join(cwd,'heading.txt'),wrap(scene.heading,24));
  await writeFile(join(cwd,'copy.txt'),wrap(scene.text,37));
  const args = ['-f','lavfi','-i','color=c=0x1d192c:s=720x1280:r=25'];
  const highlight = '0x'+color.slice(1);
  const input = image ? '[0:v][pic]overlay=(W-w)/2:345,' : '[0:v]';
  const card = image ? '[1:v]scale=604:460:force_original_aspect_ratio=decrease[pic];' : '';
  const overlay = [
    `drawbox=x=58:y=106:w=55:h=6:color=${highlight}:t=fill`,
    'drawtext=font=sans-serif:textfile=heading.txt:expansion=none:fontsize=43:line_spacing=9:fontcolor=white:x=57:y=148',
    `drawtext=font=sans-serif:textfile=copy.txt:expansion=none:fontsize=29:line_spacing=11:fontcolor=0xefe9f9:x=57:y=${image ? 846 : 440}`,
    'drawbox=x=57:y=1174:w=606:h=5:color=0x5c5369:t=fill',
    `drawbox=x=57:y=1174:w=${Math.round(606*(index+1)/count)}:h=5:color=${highlight}:t=fill`,
    'format=yuv420p'
  ].join(',');
  if(image) args.push('-protocol_whitelist','file,pipe','-f','image2','-i',image);
  await encode(cwd,[...args,'-filter_complex_threads','1','-filter_complex',card+input+overlay+'[v]','-map','[v]',
    '-t',String(scene.seconds),'-c:v','libx264','-threads','2','-preset','fast','-crf','23',
    '-maxrate','750k','-bufsize','750k','-pix_fmt','yuv420p',`scene-${index}.mp4`]);
}

export async function renderRecipeShort(story,output,{images=[],audio=null,brandColor='#7161b1'}={}) {
  const valid = parseAIResult(JSON.stringify(story),{kind:'short',channels:Object.keys(story.channelTexts ?? {})});
  assert(valid && /^#[a-f\d]{6}$/i.test(brandColor),'Ungültiges Storyboard.');
  const cwd = await mkdtemp(join(output,'render-'));
  try {
    for(const [index,scene] of valid.scenes.entries()){
      await encodeScene(cwd,scene,images[index],index,valid.scenes.length,brandColor);
    }
    await writeFile(join(cwd,'scenes.txt'),valid.scenes.map((_,index)=>`file 'scene-${index}.mp4'\n`).join(''));
    const args = ['-f','concat','-safe','1','-i','scenes.txt'];
    if(audio) args.push('-stream_loop','-1','-protocol_whitelist','file,pipe','-f',audioDemuxers.get(extname(audio).toLowerCase()),'-i',audio,
      '-map','0:v:0','-map','1:a:0','-af','volume=0.3','-c:a','aac','-b:a','112k','-shortest');
    await encode(cwd,[...args,'-c:v','copy','-movflags','+faststart','short.mp4']);
    const video = await stat(join(cwd,'short.mp4'));
    assert(video.size > 0 && video.size <= maxVideoBytes,'Der Short überschreitet das Medienlimit von 8 MiB.');
    await rename(join(cwd,'short.mp4'),join(output,'short.mp4'));
  } finally {
    await rm(cwd,{recursive:true,force:true});
  }
}

async function createStory(env,input,transport) {
  const request = new Request('http://127.0.0.1/api/ai/generate',{
    method:'POST',headers:{'oai-authenticated-user-id':'local-studio-recipe','X-Planner-Request':'1','Content-Type':'application/json'},
    body:JSON.stringify(input)
  });
  const response = await handleAIRequest(request,env,{allowLoopbackHttp:true,transport});
  const body = await response.json();
  if(!response.ok) throw Error(body.error.message);
  return body.result;
}

async function readOptional(file) {
  try { return await shortJSON(file); }
  catch(error) { if(error.code === 'ENOENT') return null; throw error; }
}

async function atomicJSON(path,value) {
  const temporary = path+'.'+randomUUID()+'.tmp';
  try {
    await writeFile(temporary,JSON.stringify(value)+'\n',{mode:0o600,flag:'wx'});
    await rename(temporary,path);
  } finally { await rm(temporary,{force:true}); }
}

async function recipeDirectory(root,path) {
  await mkdir(path,{recursive:true,mode:0o700});
  const actual = await realpath(path);
  assert(inside(root,actual),'Das Studio-Ausgabeverzeichnis muss im Projekt liegen.');
  return actual;
}

export async function runStudioRecipe(file,{env=process.env,now=new Date(),force=false,transport,delivery:providedDelivery}={}) {
  const recipe = normalizeStudioRecipe(await shortJSON(file));
  const {day,due} = recipeCalendar(now,recipe);
  if(!due && !force) return {state:'not_due',day,created:0};
  assert(env.TAKT_STUDIO_ROOT,'Setze TAKT_STUDIO_ROOT auf dein Studio-Projekt.');
  const root = await realpath(env.TAKT_STUDIO_ROOT);
  const output = await recipeDirectory(root,join(root,'.takt-studio',recipe.id,day));
  const lockPath = join(output,'.run.lock');
  let lock;
  try { lock=await open(lockPath,'wx',0o600); }
  catch(error) {
    if(error.code === 'EEXIST') return {state:'running',day,created:0};
    throw error;
  }
  let created = 0;
  try {
    await lock.writeFile(String(process.pid)+'\n');
    const images = await Promise.all(recipe.images.map(path=>readAsset(root,path)));
    const audio = await readAsset(root,recipe.audio);
    const delivery = providedDelivery ?? await createStudioDelivery(env);
    const titles = [];
    for(let index=0;index<recipe.count;index++){
      const directory = await recipeDirectory(root,join(output,String(index+1)));
      const storyFile = join(directory,'storyboard.json');
      const receiptFile = join(directory,'receipt.json');
      let story = await readOptional(storyFile);
      const previousReceipt = await readOptional(receiptFile);
      if(previousReceipt){
        assert(typeof previousReceipt.id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(previousReceipt.id),
          'Der gespeicherte Entwurfsbeleg ist ungültig.');
        if(story) titles.push(story.title);
        continue;
      }
      if(!story){
        const source = `Serie ${recipe.id}. Datum ${day}. Folge ${index+1} von ${recipe.count}.` +
          (titles.length ? '\nBisherige Themen derselben Serie: '+titles.join(' · ') : '');
        story = await createStory(env,{...recipe.input,source},transport);
        await atomicJSON(storyFile,story);
      }
      const video = join(directory,'short.mp4');
      try { await stat(video); }
      catch(error) {
        if(error.code !== 'ENOENT') throw error;
        await renderRecipeShort(story,directory,{images,audio,brandColor:recipe.brandColor});
      }
      const receipt = await delivery.deliverShort({
        title:story.title,caption:story.caption,tags:story.tags,channels:recipe.input.channels,channelTexts:story.channelTexts,
        assets:[{path:relative(root,video),alt:story.title}]
      });
      assert(typeof receipt?.id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(receipt.id),'Takt hat den Entwurf nicht eindeutig bestätigt.');
      await atomicJSON(receiptFile,{id:receipt.id});
      titles.push(story.title);
      created++;
    }
    return {state:'complete',day,created};
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
}

if(process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href){
  const [file,flag,extra] = process.argv.slice(2);
  if(!file || extra || flag && flag !== '--now'){
    process.stderr.write('Aufruf: node scripts/studio-recipes.mjs rezept.json [--now]\n');
    process.exitCode = 1;
  }else{
    try { process.stdout.write(JSON.stringify(await runStudioRecipe(file,{force:flag === '--now'}))+'\n'); }
    catch(error) { process.stderr.write(`Studio: ${error.message}\n`);process.exitCode = 1; }
  }
}
