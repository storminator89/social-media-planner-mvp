import {subdivide} from './clip-highlights.js';

const rate=16000;
export const speechBlock=300;
export const localAudioAllowed=(file,duration)=>file.size<=256*1024*1024&&duration<=1800;

export async function speechTrack(file,duration){
  if(!localAudioAllowed(file,duration))throw Error('Für Videos über 256 MiB oder 30 Minuten bitte SRT oder VTT laden.');
  const offline=new OfflineAudioContext(1,rate,rate);
  let audio;
  try{audio=await offline.decodeAudioData(await file.arrayBuffer())}
  catch{throw Error('Tonspur nicht lesbar. Bitte SRT oder VTT laden.')}
  if(Math.abs(audio.duration-duration)>2||!audio.numberOfChannels||audio.duration>1802)
    throw Error('Zeitversatz in der Tonspur. Bitte Untertiteldatei verwenden.');
  const mono=audio.getChannelData(0);
  for(let i=1;i<audio.numberOfChannels;i++){
    const other=audio.getChannelData(i);
    for(let n=0;n<mono.length;n++)mono[n]=(mono[n]*i+other[n])/(i+1);
  }
  const energy=[];
  for(let i=0;i<mono.length;i+=rate){
    let sum=0;
    for(let j=i;j<Math.min(mono.length,i+rate);j+=8)sum+=mono[j]*mono[j];
    energy.push(Math.sqrt(sum/(rate/8)));
  }
  return {mono,energy};
}

export function asWave(samples){
  const view=new DataView(new ArrayBuffer(44+samples.length*2));
  function tag(pos,text){for(const [i,c] of [...text].entries())view.setUint8(pos+i,c.charCodeAt(0))}
  tag(0,'RIFF');view.setUint32(4,36+samples.length*2,true);tag(8,'WAVE');tag(12,'fmt ');
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);
  view.setUint16(32,2,true);view.setUint16(34,16,true);tag(36,'data');
  view.setUint32(40,samples.length*2,true);
  for(let i=0;i<samples.length;i++)view.setInt16(44+2*i,Math.round(Math.max(-1,Math.min(1,samples[i]))*32767),true);
  return new Blob([view.buffer],{type:'audio/wav'});
}

export async function transcribeVideo(mono,{signal,headers,progress}){
  const result=[];
  let approximate=false;
  const length=rate*speechBlock;
  for(let i=0;i<mono.length;i+=length){
    signal.throwIfAborted();
    progress(i/length+1,Math.ceil(mono.length/length));
    const part=mono.subarray(i,i+length),from=i/rate,to=(i+part.length)/rate;
    const response=await fetch('/api/ai/transcribe',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
      signal:AbortSignal.any([signal,AbortSignal.timeout(100000)]),
      headers:{...headers,'Content-Type':'audio/wav','X-Planner-Request':'1'},body:asWave(part)});
    const data=await response.json();
    if(!response.ok)throw Error(data?.error?.message||'Transkription nicht verfügbar.');
    const {text,segments}=data.result;
    if(segments?.length){
      for(const row of segments)if(row.start<part.length/rate)
        result.push({start:row.start+from,end:Math.min(to,row.end+from),text:row.text});
    }else{
      approximate=true;
      result.push({start:from,end:to,text});
    }
  }
  return {cues:subdivide(result),approximate};
}
