import {narratedWebM} from './narration-webm.js';

// Narrated still images have a known audio timeline. Give every frame its
// own timestamp so slow CPUs extend export time rather than shifting speech.
const videoSettings={codec:'vp8',width:720,height:1280,framerate:25,latencyMode:'quality',hardwareAcceleration:'prefer-software'};
const speechSettings={codec:'opus',sampleRate:48000,numberOfChannels:1,bitrate:72000,opus:{frameDuration:20000}};
export async function preciseSpeechAvailable(){
  if(!globalThis.VideoEncoder||!globalThis.AudioEncoder||!globalThis.OfflineAudioContext||
     !globalThis.VideoFrame||!globalThis.AudioData)return false;
  try{
    const video=await VideoEncoder.isConfigSupported({...videoSettings,bitrate:1500000});
    const audio=await AudioEncoder.isConfigSupported(speechSettings);
    return video.supported&&audio.supported;
  }catch{return false}
}

export async function narratedFrames({canvas,story,audio,paint,bitrate,limit,signal,bounded,onProgress}){
  const {duration,scenes}=story;
  const decoder=new OfflineAudioContext(1,1,48000);
  const buffer=await bounded(decoder.decodeAudioData(await audio.arrayBuffer()),signal,'Tonspur konnte nicht gelesen werden.');
  if(buffer.numberOfChannels!==1||buffer.sampleRate!==48000||Math.abs(buffer.length-duration*48000)>1)
    throw Error('Die Erzählspur passt nicht zur Videolänge.');
  const samples=buffer.getChannelData(0),video=[],packets=[];
  let opus,issue,total=0;
  function collect(chunk){
    total+=chunk.byteLength;
    if(total>limit){issue=Error('Das Video überschreitet 8 MiB. Bitte ein einfacheres Motiv wählen.');return null}
    const data=new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);return data;
  }
  const check=()=>{
    signal?.throwIfAborted();
    if(issue)throw issue;
  };
  const error=()=>{issue=Error('Der Browser konnte die Videospuren nicht kodieren.')};
  const voice=new AudioEncoder({output(chunk,metadata){
    const header=metadata?.decoderConfig?.description;
    if(header)opus=new Uint8Array(header).slice();
    packets.push(collect(chunk));
  },error});
  const movie=new VideoEncoder({output(chunk){
    video.push({timestamp:chunk.timestamp,key:chunk.type==='key',data:collect(chunk)});
  },error});
  const drain=async encoder=>{
    await bounded(encoder.flush(),signal,'Videoexport unterbrochen. Bitte erneut versuchen.');
    check();
  };
  try{
    voice.configure(speechSettings);
    for(let i=0;i<duration*50;i++){
      check();
      const data=new Float32Array(960);
      data.set(samples.subarray(i*960,i*960+960));
      const part=new AudioData({format:'f32',numberOfChannels:1,numberOfFrames:960,sampleRate:48000,timestamp:i*20000,data});
      try{voice.encode(part)}finally{part.close()}
    }
    await drain(voice);
    if(!opus)throw Error('Tonformat nicht bestätigt.');
    movie.configure({...videoSettings,bitrate});
    let id=0;
    for(const [sceneIndex,scene] of scenes.entries()){
      const count=scene.seconds*25;
      for(let i=0;i<count;i++,id++){
        check();
        paint(sceneIndex,i/count);
        const frame=new VideoFrame(canvas,{timestamp:id*40000,duration:40000});
        try{movie.encode(frame,{keyFrame:!i||id%50===0})}finally{frame.close()}
        if(movie.encodeQueueSize>=8||id%25===24){
          await drain(movie);
          onProgress((id+1)/(duration*25));
        }
      }
    }
    await drain(movie);
    const blob=narratedWebM({video,audio:packets,opus,duration});
    if(blob.size>limit)throw Error('Das Video überschreitet 8 MiB.');
    return blob;
  }finally{
    for(const encoder of [voice,movie])if(encoder.state!=='closed')encoder.close();
  }
}
