// Narrate each caption separately so the subtitle and the matching audio
// start together. Never crop an ending or quietly speed a voice up.
export function arrangeSpeech(lengths){
  if(lengths.length!==5||lengths.some(n=>!Number.isFinite(n)||n<=0))throw Error('Die Tonspur ist unvollständig.');
  const times=lengths.map(n=>Math.ceil(n+.18));
  let used=times.reduce((n,t)=>n+t,0);
  if(used>30||times.some(n=>n>15)){
    const index=lengths.indexOf(Math.max(...lengths));
    throw Error('Sprechtext zu lang. Kürze zuerst Szene '+(index+1)+'. Bereits passende Tonspuren bleiben erhalten.');
  }
  while(used++<30){
    const pause=times.map((n,i)=>n-lengths[i]);
    times[pause.indexOf(Math.min(...pause))]++;
  }
  return times;
}

export function assembleTrack(buffers,seconds){
  const rate=24000,size=30*rate;
  const bytes=new ArrayBuffer(44+size*2),view=new DataView(bytes);
  const label=(index,text)=>[...text].forEach((ch,n)=>view.setUint8(index+n,ch.charCodeAt(0)));
  const num=(i,value)=>view.setUint32(i,value,true);
  label(0,'RIFF');num(4,size*2+36);label(8,'WAVEfmt ');num(16,16);
  view.setUint16(20,1,true);view.setUint16(22,1,true);num(24,rate);
  num(28,rate*2);view.setUint16(32,2,true);view.setUint16(34,16,true);
  label(36,'data');num(40,size*2);
  let frame=0;
  for(const [index,buffer] of buffers.entries()){
    if(buffer.sampleRate!==rate||buffer.duration>seconds[index])throw Error('Bitte die Tonspur prüfen.');
    const channels=Array.from({length:buffer.numberOfChannels},(_,c)=>buffer.getChannelData(c));
    const offset=frame+Math.floor(rate*.08);
    for(let i=0;i<buffer.length;i++){
      let total=0;
      for(const samples of channels)total+=samples[i];
      const value=Math.max(-1,Math.min(1,total/channels.length));
      view.setInt16(44+2*(offset+i),Math.round(value*32767),true);
    }
    frame+=seconds[index]*rate;
  }
  return new Blob([bytes],{type:'audio/wav'});
}

export function captions(scenes){
  const time=n=>'00:00:'+String(n).padStart(2,'0')+'.000';
  let at=0;
  return 'WEBVTT\n\n'+scenes.map(scene=>{
    const start=at;at+=scene.seconds;
    const line=scene.text.trim().replace(/\s+/gu,' ').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    return time(start)+' --> '+time(at)+'\n'+line+'\n\n';
  }).join('');
}
export const voiceKey=(options,text)=>JSON.stringify([options.model,options.voice,options.style,text.trim()]);

export async function speechTrack({scenes,options,cache,speak,signal,progress}){
  const Audio=globalThis.OfflineAudioContext??globalThis.webkitOfflineAudioContext;
  if(!Audio)throw Error('Dieser Browser unterstützt keine getrennten Tonspuren.');
  const decoder=new Audio(1,1,24000),buffers=[];
  for(const [i,scene] of scenes.entries()){
    signal.throwIfAborted();
    const key=voiceKey(options,scene.text);
    progress('Stimme · Szene '+(i+1)+' von '+scenes.length);
    let voice=cache.get(key);
    if(!voice){
      const blob=await speak({text:scene.text.trim(),voice:options.voice,style:options.style});
      signal.throwIfAborted();
      try{voice=await decoder.decodeAudioData(await blob.arrayBuffer())}
      catch{throw Error('Stimme für Szene '+(i+1)+' konnte nicht gelesen werden.')}
      if(voice.duration<=0||voice.duration>=15)throw Error('Bitte Szene '+(i+1)+' kürzen.');
      if(cache.size>=20)cache.delete(cache.keys().next().value);
      cache.set(key,voice);
    }
    buffers.push(voice);
  }
  const times=arrangeSpeech(buffers.map(buffer=>buffer.duration));
  const audio=assembleTrack(buffers,times);
  return {audio,scenes:scenes.map((scene,i)=>({...scene,seconds:times[i]}))};
}
