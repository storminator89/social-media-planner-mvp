import {chooseMimeType,record,inspectOutput} from './short-renderer.js';

function eventReady(video,event,signal){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>finish(new Error('Video konnte nicht rechtzeitig gelesen werden.')),18000);
    const ready=()=>finish();
    const failed=()=>finish(new Error('Videoformat im Browser nicht abspielbar.'));
    const cancel=()=>finish(new DOMException('Abgebrochen','AbortError'));
    function finish(error){
      clearTimeout(timer);
      video.removeEventListener(event,ready);
      video.removeEventListener('error',failed);
      signal?.removeEventListener('abort',cancel);
      if(error)reject(error);else resolve();
    }
    video.addEventListener(event,ready,{once:true});
    video.addEventListener('error',failed,{once:true});
    signal?.addEventListener('abort',cancel,{once:true});
    if(signal?.aborted)cancel();
  });
}

export async function videoSource(url,signal){
  const video=document.createElement('video');
  video.playsInline=true;video.preload='auto';
  const loaded=eventReady(video,'loadeddata',signal);
  video.src=url;
  try{
    await loaded;
    if(!Number.isFinite(video.duration)||video.duration<1||video.duration>14400||
      !video.videoWidth||video.videoWidth*video.videoHeight>4096*2160)throw Error('Video mit bis zu vier Stunden und maximal 4K wählen.');
    return video;
  }catch(e){disposeVideo(video);throw e}
}
export function disposeVideo(video){
  if(!video)return;
  video.pause();video.removeAttribute('src');video.load();
}
export async function seek(video,time,signal){
  if(!video.seeking&&Math.abs(video.currentTime-time)<.001)return;
  const ready=eventReady(video,'seeked',signal);
  video.currentTime=time;
  await ready;
}

function overlay(ctx,text,y){
  if(!text)return;
  let size=49,lines=[];
  for(;size>=25;size-=2){
    ctx.font='750 '+size+'px system-ui, sans-serif';
    lines=[];
    let line='';
    for(const word of text.split(/\s+/)){
      const test=line?line+' '+word:word;
      if(line&&ctx.measureText(test).width>576){lines.push(line);line=word}else line=test;
    }
    if(line)lines.push(line);
    if(lines.length<=3)break;
  }
  ctx.textAlign='center';ctx.textBaseline='middle';
  const height=size*1.35;
  const width=Math.min(624,Math.max(...lines.map(line=>ctx.measureText(line).width))+48);
  const top=y-lines.length*height/2;
  ctx.fillStyle='rgba(12,12,30,.88)';
  ctx.beginPath();ctx.roundRect((720-width)/2,top-12,width,lines.length*height+24,22);ctx.fill();
  ctx.fillStyle='white';
  lines.forEach((line,i)=>ctx.fillText(line,360,top+(i+.5)*height,576));
}

export function paintClip(canvas,video,{fit,position,cues,subtitles,placement}){
  if(video.readyState<2)return;
  const ctx=canvas.getContext('2d',{alpha:false});
  const w=video.videoWidth,h=video.videoHeight;
  const scale=Math.max(720/w,1280/h);
  const cover=()=>ctx.drawImage(video,(720-w*scale)*position,(1280-h*scale)/2,w*scale,h*scale);
  if(fit==='full'){
    ctx.fillStyle='#14152c';ctx.fillRect(0,0,720,1280);
    ctx.save();ctx.globalAlpha=.32;ctx.filter='blur(27px)';cover();ctx.restore();
    const ratio=Math.min(720/w,1280/h);
    ctx.drawImage(video,(720-w*ratio)/2,(1280-h*ratio)/2,w*ratio,h*ratio);
  }else cover();
  if(subtitles){
    const cue=cues.find(c=>c.start<=video.currentTime&&c.end>video.currentTime);
    if(cue)overlay(ctx,cue.text,placement==='top'?270:placement==='middle'?640:970);
  }
}

// The original never leaves the browser. The Web Audio graph goes into the
// recording only. The preview has its own video element and never plays twice.
export async function renderClip(url,edit,signal,onProgress){
  const duration=edit.end-edit.start;
  if(!Number.isFinite(duration)||duration<1||duration>60.001)throw Error('Eine bis 60 Sekunden auswählen.');
  const mimeType=chooseMimeType(edit.sound);
  if(!mimeType)throw Error('Videoexport in diesem Browser nicht verfügbar.');
  const canvas=document.createElement('canvas');
  canvas.width=720;canvas.height=1280;
  let audio,stream,video;
  try{
    if(edit.sound){
      audio=new AudioContext();
      await audio.resume();
    }
    video=await videoSource(url,signal);
    await seek(video,edit.start,signal);
    if(edit.end>video.duration+.001)throw Error('Ende liegt außerhalb des Videos.');
    const paint=()=>paintClip(canvas,video,edit);
    paint();
    stream=canvas.captureStream(25);
    if(audio){
      const source=audio.createMediaElementSource(video);
      const output=audio.createMediaStreamDestination();
      source.connect(output);
      stream.addTrack(output.stream.getAudioTracks()[0]);
    }else video.muted=true;
    const recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:Math.min(2300000,Math.floor(52000000/duration)-86000),
      ...(audio?{audioBitsPerSecond:80000}:{})});
    // Seeking to a distant keyframe can delay playback. Start counting on
    // decoded media time and only arm the recorder once playback is ready.
    const ready=eventReady(video,'playing',signal);
    await Promise.all([video.play(),ready]);
    const blob=await record(recorder,{storyboard:{duration,scenes:[{seconds:duration}]},paint,
      mediaClock:()=>video.ended?duration*1000:(video.currentTime-edit.start)*1000,
      activate:()=>{},signal,onProgress});
    if(video.currentTime<edit.end-.65)throw Error('Wiedergabe unterbrochen. Bitte Clip erneut erstellen.');
    video.pause();
    const actual=await inspectOutput(blob,signal);
    if(!Number.isFinite(actual)||Math.abs(duration-actual)>1.5)throw Error('Länge des Clips konnte nicht bestätigt werden.');
    const file=new File([blob],'takt-clip-'+Math.round(edit.start*1000)+(blob.type==='video/mp4'?'.mp4':'.webm'),{type:blob.type});
    return {duration:actual,file};
  }finally{
    disposeVideo(video);
    stream?.getTracks().forEach(t=>t.stop());
    if(audio)await audio.close().catch(()=>{});
  }
}
