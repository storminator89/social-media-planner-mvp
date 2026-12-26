import {inspectStillSource, validateDecodedStill, VIDEO_STILL_LIMITS} from './video-still-model.js';

export const SHORT_RENDER_SIZE = Object.freeze({width:720,height:1280});
const {width,height} = SHORT_RENDER_SIZE;
const outputBytes = VIDEO_STILL_LIMITS.inputBytes;
const assetBytes = 20 * 1024 * 1024;
const fps = 25;
const imageTypes = new Set(['image/jpeg','image/png','image/webp']);
const footageTypes = new Set(['video/mp4','video/webm']);
const audioTypes = new Set([
  'audio/mpeg','audio/mp3','audio/aac','audio/mp4','audio/m4a','audio/x-m4a',
  'audio/ogg','audio/wav','audio/x-wav','audio/wave','audio/webm'
]);
const mp4 = 'video/mp4';
const webm = 'video/webm';
const videoFormats = [mp4+';codecs=avc1.42001f',mp4+';codecs=avc1',webm+';codecs=vp8',webm+';codecs=vp9'];
const audioFormats = [mp4+';codecs=avc1.42001f,mp4a.40.2',mp4+';codecs=avc1,mp4a.40.2',
  webm+';codecs=vp8,opus',webm+';codecs=vp9,opus'];
const font = 'system-ui, sans-serif';

export function chooseMimeType(audio) {
  if(typeof globalThis.MediaRecorder?.isTypeSupported !== 'function') return null;
  return (audio ? audioFormats : videoFormats).find(type => MediaRecorder.isTypeSupported(type)) ?? null;
}

export function shortRenderCapability({audio=false}={}) {
  const mimeType = chooseMimeType(audio);
  const supported = Boolean(mimeType && typeof globalThis.HTMLCanvasElement?.prototype.captureStream === 'function' &&
    (!audio || typeof (globalThis.AudioContext ?? globalThis.webkitAudioContext) === 'function'));
  return {supported,mimeType:supported ? mimeType.split(';')[0] : null,
    extension:supported ? mimeType.startsWith(mp4) ? 'mp4' : 'webm' : null};
}

function readableText(value,limit) {
  if(typeof value !== 'string' || value.length > limit) {
    throw new Error('Das Storyboard enthält ungültige oder zu lange Texte.');
  }
  return value.trim();
}

function normalizeStoryboard(storyboard) {
  if(!Array.isArray(storyboard?.scenes) || !storyboard.scenes.length || storyboard.scenes.length > 8) {
    throw new Error('Ein Short braucht eine bis acht Szenen.');
  }
  const title = readableText(storyboard.title ?? '',120);
  const scenes = storyboard.scenes.map(scene => {
    if(!Number.isInteger(scene?.seconds) || scene.seconds < 1 || scene.seconds > 15) {
      throw new Error('Eine Szene dauert eine bis 15 volle Sekunden.');
    }
    const heading = readableText(scene.heading ?? '',80);
    const text = readableText(scene.text ?? '',240);
    if(!heading && !text) throw new Error('Jede Szene braucht eine Einblendung oder einen Text.');
    return {heading,text,seconds:scene.seconds};
  });
  const duration = scenes.reduce((total,scene)=>total+scene.seconds,0);
  if(duration > 60) throw new Error('Ein Short darf höchstens 60 Sekunden dauern.');
  return {title,scenes,duration};
}

function setCanvas(canvas) {
  if(canvas.width !== width) canvas.width = width;
  if(canvas.height !== height) canvas.height = height;
  const context = canvas.getContext('2d',{alpha:false});
  if(!context) throw new Error('Die Videofläche ist in diesem Browser nicht verfügbar.');
  return context;
}

function splitLines(context,value,maxWidth) {
  const lines = [];
  for(const paragraph of value.split(/\r?\n/)){
    const words = paragraph.trim().split(/\s+/);
    let line = '';
    for(const word of words){
      const combined = line ? line+' '+word : word;
      if(context.measureText(combined).width <= maxWidth){line=combined;continue;}
      if(line) lines.push(line);
      line = '';
      // URLs and long compounds may have no useful word boundaries.
      for(const character of word){
        if(line && context.measureText(line+character).width > maxWidth){lines.push(line);line='';}
        line += character;
      }
    }
    lines.push(line);
  }
  return lines;
}

function textLayout(context,value,{weight,size,minSize,maxWidth,maxHeight,lineHeight}) {
  let lines,leading;
  for(;size>=minSize;size-=2){
    context.font = `${weight} ${size}px ${font}`;
    leading = Math.round(size*lineHeight);
    lines = splitLines(context,value,maxWidth);
    if(lines.length*leading <= maxHeight) return {lines,leading,font:context.font};
  }
  const visible = lines.slice(0,Math.floor(maxHeight/leading));
  if(visible.length < lines.length && visible.length){
    const tail = Array.from(visible.at(-1));
    while(tail.length && context.measureText(tail.join('')+'…').width>maxWidth) tail.pop();
    visible[visible.length-1] = tail.join('')+'…';
  }
  return {lines:visible,leading,font:context.font};
}

function makeSceneLayouts(context,{title,scenes}) {
  return scenes.map(scene => {
    const headline = scene.heading || scene.text;
    return {
      title: title && title !== headline ? textLayout(context,title.replace(/\s+/g,' '),
        {weight:600,size:26,minSize:22,maxWidth:560,maxHeight:65,lineHeight:1.2}) : null,
      heading:textLayout(context,headline,scene.heading ?
        {weight:750,size:70,minSize:38,maxWidth:560,maxHeight:265,lineHeight:1.08} :
        {weight:650,size:49,minSize:30,maxWidth:560,maxHeight:560,lineHeight:1.18}),
      text:scene.heading && scene.text ?
        textLayout(context,scene.text,{weight:450,size:37,minSize:26,maxWidth:540,maxHeight:330,lineHeight:1.34}) : null
    };
  });
}

function paintLines(context,layout,x,y,color) {
  context.font = layout.font;
  context.fillStyle = color;
  for(const line of layout.lines){
    context.fillText(line,x,y);
    y += layout.leading;
  }
  return y;
}

function drawableDimensions(source) {
  if(!source || (typeof source.readyState === 'number' && source.readyState < 2)) return null;
  const mediaWidth = source.videoWidth ?? source.naturalWidth ?? source.width;
  const mediaHeight = source.videoHeight ?? source.naturalHeight ?? source.height;
  return mediaWidth>0 && mediaHeight>0 ? {width:mediaWidth,height:mediaHeight} : null;
}

function cover(context,image,dimensions,moment) {
  const scale = Math.max(width/dimensions.width,height/dimensions.height)*(1.02+0.045*moment);
  const targetWidth = dimensions.width*scale;
  const targetHeight = dimensions.height*scale;
  context.drawImage(image,(width-targetWidth)/2,(height-targetHeight)/2,targetWidth,targetHeight);
}

function paintFrame(context,layout,{accent,image,moment,progress,index,count}) {
  const dimensions = drawableDimensions(image);
  if(dimensions){
    cover(context,image,dimensions,moment);
  }else{
    const sky = context.createLinearGradient(0,0,width,height);
    sky.addColorStop(0,index%2 ? '#20213b' : '#172239');
    sky.addColorStop(1,'#0e111f');
    context.fillStyle = sky;
    context.fillRect(0,0,width,height);
    const glowX = 525 + moment*18;
    const glow = context.createRadialGradient(glowX,275,0,glowX,275,445);
    glow.addColorStop(0,accent+'50');
    glow.addColorStop(1,accent+'00');
    context.fillStyle = glow;
    context.fillRect(0,0,width,height);
    context.lineWidth = 2;
    context.strokeStyle = accent+'54';
    for(let i=0;i<3;i++){
      context.beginPath();
      context.ellipse(608+moment*14,264,172+i*47,146+i*47,-0.43,0,Math.PI*2);
      context.stroke();
    }
  }
  const shade = context.createLinearGradient(0,0,0,height);
  shade.addColorStop(0,'#10152228');
  shade.addColorStop(.24,'#10152248');
  shade.addColorStop(.47,'#101522de');
  shade.addColorStop(.85,'#101522f8');
  shade.addColorStop(1,'#101522fe');
  context.fillStyle = shade;
  context.fillRect(0,0,width,height);
  context.textBaseline = 'top';
  context.textAlign = 'left';
  const top = 444;
  if(layout.title){
    if(dimensions){
      context.font = layout.title.font;
      const labelWidth = Math.max(...layout.title.lines.map(line=>context.measureText(line).width));
      context.fillStyle = '#101522c9';
      context.fillRect(61,168,labelWidth+22,layout.title.lines.length*layout.title.leading+14);
    }
    paintLines(context,layout.title,72,177,'#ffffff');
  }
  context.fillStyle = accent;
  context.fillRect(72,top-37,62,7);
  const y = paintLines(context,layout.heading,72,top,'#fff');
  if(layout.text) paintLines(context,layout.text,72,y+24,'#e1e4f0');
  const spacing = 8;
  const segment = (550-(count-1)*spacing)/count;
  for(let n=0;n<count;n++){
    const x = 72+n*(segment+spacing);
    context.fillStyle = '#ffffff52';
    context.fillRect(x,1086,segment,5);
    if(n>index) continue;
    context.fillStyle = accent;
    context.fillRect(x,1086,n===index ? segment*Math.max(.04,progress) : segment,5);
  }
}

function accentColor(value) {
  return typeof value === 'string' && /^#[a-f0-9]{6}$/i.test(value) ? value : '#b5a4ff';
}

// Text layout is the expensive part. Measure it once per edit, then draw
// as many frames as needed using the same painter as the exported video.
export function shortPreviewPainter(canvas,storyboard,brandColor) {
  const normalized = normalizeStoryboard(storyboard);
  const context = setCanvas(canvas);
  const layouts = makeSceneLayouts(context,normalized);
  const accent = accentColor(brandColor);
  return (sceneIndex,image,moment=0,progress=moment) => {
    if(!Number.isInteger(sceneIndex) || !layouts[sceneIndex]) throw new Error('Diese Szene ist nicht vorhanden.');
    paintFrame(context,layouts[sceneIndex], {accent,image,moment,progress,index:sceneIndex,count:layouts.length});
  };
}

export function drawShortPreview(canvas,storyboard,{sceneIndex=0,brandColor,image}={}) {
  shortPreviewPainter(canvas,storyboard,brandColor)(sceneIndex,image,0,.4);
}

function cancelled() {
  return new DOMException('Der Export wurde abgebrochen.','AbortError');
}

function bounded(job,signal,message,discard=()=>{}) {
  return new Promise((resolve,reject) => {
    let done = false;
    const timeout = setTimeout(()=>finish(new Error(message)),12000);
    function finish(error,value){
      if(done){if(!error) discard(value);return;}
      done = true;
      clearTimeout(timeout);
      signal?.removeEventListener('abort',cancel);
      if(error) reject(error);
      else resolve(value);
    }
    const cancel = ()=>finish(cancelled());
    signal?.addEventListener('abort',cancel,{once:true});
    job.then(value=>finish(null,value),error=>finish(error));
    if(signal?.aborted) cancel();
  });
}

function validateFiles(images,audio,sceneCount) {
  if(!Array.isArray(images) || images.length > sceneCount ||
     images.some(file=>file != null && (!(file instanceof Blob) || (!imageTypes.has(file.type) && !footageTypes.has(file.type)) ||
       file.size===0 || file.size>assetBytes))){
    throw new Error('Je Szene ist ein JPG, PNG, WebP, MP4 oder WebM mit höchstens 20 MiB möglich.');
  }
  if(audio!==null && (!(audio instanceof Blob) || !audioTypes.has(audio.type) || audio.size===0 || audio.size>assetBytes)){
    throw new Error('Wähle eine Audiodatei als MP3, AAC, M4A, OGG, WAV oder WebM mit höchstens 20 MiB.');
  }
}

async function decodeImage(file,signal) {
  if(typeof globalThis.createImageBitmap !== 'function') throw new Error('Dieser Browser kann keine Bilder für den Short laden.');
  const close = bitmap=>bitmap.close();
  const image = await bounded(createImageBitmap(file),signal,'Das Szenenbild konnte nicht rechtzeitig geladen werden.',close);
  const scale = Math.min(1,1600/Math.max(image.width,image.height));
  if(scale===1) return image;
  try{
    return await bounded(createImageBitmap(image,{resizeWidth:Math.max(1,Math.round(scale*image.width)),
      resizeHeight:Math.max(1,Math.round(scale*image.height)),resizeQuality:'high'}),
      signal,'Das Szenenbild konnte nicht rechtzeitig vorbereitet werden.',close);
  }finally{image.close();}
}

async function decodeFootage(file,signal) {
  const video = document.createElement('video');
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const type = file.type === 'video/mp4' ? 'video/mp4' : 'video/webm';
  const url = URL.createObjectURL(new Blob([file],{type}));
  const dispose = ()=>{
    video.onloadeddata = null;
    video.onerror = null;
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  };
  try{
    await bounded(new Promise((resolve,reject)=>{
      video.onloadeddata = resolve;
      video.onerror = ()=>reject(new Error('Ein Szenenvideo ist in diesem Browser nicht abspielbar.'));
      video.src = url;
    }),signal,'Ein Szenenvideo konnte nicht rechtzeitig geladen werden.');
    const dimensions = drawableDimensions(video);
    if(!dimensions || Math.max(dimensions.width,dimensions.height)>4096 ||
       dimensions.width*dimensions.height>4096*2160){
      throw new Error('Ein Szenenvideo braucht ein lesbares Bild bis 4K.');
    }
    video.onloadeddata = null;
    video.onerror = null;
    return {image:video,footage:video,dispose};
  }catch(error){dispose();throw error;}
}

async function decodeSceneAsset(file,signal) {
  if(!file) return null;
  if(footageTypes.has(file.type)) return decodeFootage(file,signal);
  const image = await decodeImage(file,signal);
  return {image,dispose:()=>image.close()};
}

async function prepareAudio(context,file,signal) {
  const bytes = await bounded(file.arrayBuffer(),signal,'Die Audiodatei konnte nicht rechtzeitig gelesen werden.');
  const buffer = await bounded(context.decodeAudioData(bytes),signal,'Die Audiodatei konnte nicht rechtzeitig dekodiert werden.');
  if(!Number.isFinite(buffer.duration) || buffer.duration<=0) throw new Error('Die Audiodatei enthält keine abspielbare Tonspur.');
  const destination = context.createMediaStreamDestination();
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(destination);
  return {source,track:destination.stream.getAudioTracks()[0]};
}

export function record(recorder,{storyboard,paint,activate,startAudio,signal,onProgress,mediaClock}) {
  return new Promise((resolve,reject)=>{
    const chunks = [];
    const durationMs = storyboard.duration * 1000;
    let end = storyboard.scenes[0].seconds*1000;
    const frameMs = 1000/fps;
    let start, frame, done = false, size = 0, index = 0, nextDraw = 0;
    const timeout = setTimeout(()=>finish(new Error('Der Browser konnte den Videoexport nicht rechtzeitig abschließen.')),durationMs+10000);
    function finish(error,video){
      if(done) return;
      done = true;
      clearTimeout(timeout);
      cancelAnimationFrame(frame);
      signal?.removeEventListener('abort',abort);
      document.removeEventListener('visibilitychange',visibility);
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
      try{if(recorder.state!=='inactive') recorder.stop();}catch{ /* the stream is disposed by the caller */ }
      if(error) reject(error);
      else resolve(video);
    }
    const abort = ()=>finish(cancelled());
    const visibility = ()=>{
      if(document.hidden) finish(new Error('Lass das Studio während des direkten Videoexports geöffnet.'));
    };
    recorder.ondataavailable = event=>{
      size += event.data.size;
      if(size>outputBytes) finish(new Error('Das Video überschreitet 8 MiB. Kürze den Short und versuche es erneut.'));
      else if(event.data.size) chunks.push(event.data);
    };
    recorder.onstop = ()=>{
      if(!size) finish(new Error('Der Browser hat keine Videodaten ausgegeben.'));
      else finish(null,new Blob(chunks,{type:recorder.mimeType.split(';')[0]}));
    };
    recorder.onerror = ()=>finish(new Error('Der Browser konnte das Video nicht kodieren.'));
    signal?.addEventListener('abort',abort,{once:true});
    document.addEventListener('visibilitychange',visibility);
    if(signal?.aborted){abort();return;}
    if(document.hidden){visibility();return;}
    function tick(now){
      try{
        const elapsed = Math.max(0,mediaClock?mediaClock():now-start);
        if(elapsed>=durationMs){recorder.stop();return;}
        const previous = index;
        while(elapsed>=end && index+1<storyboard.scenes.length){
          index++;
          end += storyboard.scenes[index].seconds*1000;
        }
        if(index!==previous) activate(index,finish);
        if(elapsed>=nextDraw){
          const ratio = 1-(end-elapsed)/(storyboard.scenes[index].seconds*1000);
          paint(index,Math.max(0,ratio));
          onProgress(elapsed/durationMs);
          nextDraw = (Math.floor(elapsed/frameMs)+1)*frameMs;
        }
        frame = requestAnimationFrame(tick);
      }catch(error){finish(error);}
    }
    try{
      // A single final chunk lets the browser finalize duration metadata, in
      // particular for Chromium's WebM recordings.
      recorder.start();
      start = performance.now();
      activate(index,finish);
      startAudio?.();
      frame = requestAnimationFrame(tick);
    }catch(error){finish(error);}
  });
}

export async function inspectOutput(blob,signal) {
  const inspected = inspectStillSource(new Uint8Array(await blob.arrayBuffer()),blob.type);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';
  const url = URL.createObjectURL(blob);
  try{
    await bounded(new Promise((resolve,reject)=>{
      video.onloadedmetadata = resolve;
      video.onerror = ()=>reject(new Error('Das exportierte Video ist in diesem Browser nicht abspielbar.'));
      video.src = url;
    }),signal,'Das exportierte Video konnte nicht rechtzeitig geprüft werden.');
    validateDecodedStill(video,inspected);
    return video.duration;
  }finally{
    video.onloadedmetadata = null;
    video.onerror = null;
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

function fileName(title,extension) {
  const stem = title.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,'')
    .replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,70).replace(/-$/,'');
  return (stem || 'takt-short')+'.'+extension;
}

export async function renderShort(storyboard,{images=[],audio=null,brandColor,signal,onProgress=()=>{},narrated=false}={}) {
  const normalized = normalizeStoryboard(storyboard);
  validateFiles(images,audio,normalized.scenes.length);
  if(signal?.aborted) throw cancelled();
  if(!shortRenderCapability({audio:Boolean(audio)}).supported){
    throw new Error('Dieser Browser unterstützt den Videoexport in dieser Konfiguration nicht.');
  }
  const AudioContext = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  const narration=narrated&&audio&&chooseMimeType(true)?.startsWith(webm)&&!images.some(file=>footageTypes.has(file?.type))?
    await import('./narration-encoder.js'):null;
  const exact=narration&&await narration.preciseSpeechAvailable();
  const audioContext = audio&&!exact ? new AudioContext() : null;
  const assets = [];
  let stream, audioSource, currentFootage;
  try{
    const audioReady = audioContext ?
      bounded(audioContext.resume(),signal,'Der Browser hat die Tonspur nicht freigegeben.') : null;
    if(audioReady) await audioReady;
    for(const file of images) assets.push(await decodeSceneAsset(file,signal));
    const canvas = document.createElement('canvas');
    const context = setCanvas(canvas);
    const layouts = makeSceneLayouts(context,normalized);
    const accent = accentColor(brandColor);
    const paint = (index,moment)=>paintFrame(context,layouts[index],
      {accent,image:assets[index]?.image,moment,progress:moment,index,count:normalized.scenes.length});
    const activate = (index,reject)=>{
      if(currentFootage){
        currentFootage.onerror = null;
        currentFootage.pause();
      }
      const footage = assets[index]?.footage;
      currentFootage = footage;
      if(!footage) return;
      const failed = ()=>{
        if(currentFootage===footage) reject(new Error('Das Szenenvideo konnte nicht abgespielt werden.'));
      };
      footage.onerror = failed;
      // The footage is muted. A short source stays on its last decoded frame.
      footage.play().catch(failed);
    };
    paint(0,0);
    const availableBits = ((outputBytes - 256*1024)*8*.86)/normalized.duration;
    const audioBits = audio ? 72000 : 0;
    const videoBitsPerSecond = Math.min(2300000,Math.floor(availableBits-audioBits));
    onProgress(0);
    if(exact){
      const blob=await narration.narratedFrames({canvas,story:normalized,audio,paint,
        bitrate:videoBitsPerSecond,limit:outputBytes,signal,bounded,onProgress});
      const duration=await inspectOutput(blob,signal);
      if(Math.abs(duration-normalized.duration)>.1)throw Error('Videolänge nicht bestätigt.');
      if(signal?.aborted)throw cancelled();
      onProgress(1);
      return {file:new File([blob],fileName(normalized.title,'webm'),{type:webm}),width,height,duration};
    }
    stream = canvas.captureStream(fps);
    if(audioContext){
      const result = await prepareAudio(audioContext,audio,signal);
      audioSource = result.source;
      stream.addTrack(result.track);
    }
    const recorder = new MediaRecorder(stream,{
      mimeType:chooseMimeType(Boolean(audio)),videoBitsPerSecond,...(audioBits ? {audioBitsPerSecond:audioBits} : {})
    });
    let started;
    const checkSync=elapsed=>{
      if(narrated&&audioContext&&Math.abs(audioContext.currentTime-started-elapsed*normalized.duration)>.35)
        throw Error('Die Tonspur läuft zeitversetzt. Schließe andere rechenintensive Anwendungen und erstelle das Video erneut.');
      onProgress(elapsed);
    };
    const blob = await record(recorder,{storyboard:normalized,paint,activate,
      startAudio:audioSource && (()=>{started=audioContext.currentTime;audioSource.start()}),signal,onProgress:checkSync});
    checkSync(1);
    const duration = await inspectOutput(blob,signal);
    if(signal?.aborted) throw cancelled();
    const extension = blob.type === mp4 ? 'mp4' : 'webm';
    const file = new File([blob],fileName(normalized.title,extension),{type:blob.type});
    onProgress(1);
    return {file,width,height,duration};
  }finally{
    currentFootage = null;
    stream?.getTracks().forEach(track=>track.stop());
    try{audioSource?.stop();}catch{ /* source already disposed */ }
    audioSource?.disconnect();
    if(audioContext) await audioContext.close().catch(()=>{});
    assets.forEach(asset=>asset?.dispose());
  }
}
