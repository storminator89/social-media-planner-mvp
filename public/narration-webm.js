// A deliberately small WebM writer for local VP8 frames and 20 ms Opus
// packets from WebCodecs. No external files or container input are parsed.
const bytes=(...values)=>new Uint8Array(values);
const ascii=value=>new TextEncoder().encode(value);
const join=(...parts)=>{
  const data=new Uint8Array(parts.reduce((sum,p)=>sum+p.length,0));
  let offset=0;
  for(const p of parts){data.set(p,offset);offset+=p.length}
  return data;
};
function unsigned(value,width=1){
  if(!Number.isSafeInteger(value)||value<0||value>0xffffffff)throw Error('Ungültiger Videowert.');
  while(value>=256**width)width++;
  const data=new Uint8Array(width);
  for(let i=width-1;i>=0;i--){data[i]=value%256;value=Math.floor(value/256)}
  return data;
}
function float64(value){
  const data=new Uint8Array(8);
  new DataView(data.buffer).setFloat64(0,value);
  return data;
}
function element(id,...parts){
  const length=parts.reduce((sum,p)=>sum+p.length,0);
  let width=1;
  while(length>=2**(7*width)-1)width++;
  return join(unsigned(id),unsigned(2**(7*width)+length,width),...parts);
}
const u=(id,value,width)=>element(id,unsigned(value,width));
const text=(id,value)=>element(id,ascii(value));
const signature=element(0x1a45dfa3,u(0x4286,1),u(0x42f7,1),u(0x42f2,4),u(0x42f3,8),text(0x4282,'webm'),u(0x4287,4),u(0x4285,2));
function indexTable(info,tracks,cues){
  return element(0x114d9b74,...[0x1549a966,0x1654ae6b,0x1c53bb6b].map((id,i)=>
    element(0x4dbb,u(0x53ab,id),u(0x53ac,[info,tracks,cues][i],4))));
}

export function narratedWebM({video,audio,opus,duration}){
  const ms=duration*1000;
  if(!Number.isInteger(duration)||duration<1||duration>60||video.length!==ms/40||
    audio.length<ms/20||audio.length>ms/20+1||!video[0]?.key||
    opus.length!==19||new TextDecoder().decode(opus.subarray(0,8))!=='OpusHead'||opus[9]!==1)
    throw Error('Video oder Tonspur unvollständig.');
  const skip=opus[10]+opus[11]*256;
  const delay=Math.round(skip*1e9/48000);
  const discard=Math.max(0,Math.round((audio.length*960-skip-ms*48)*1e9/48000));
  return webmFile({video,audio,opus,delay,discard,width:720,height:1280,ms});
}

// Silent clips use the same validated frame clock and seek index.
export function silentWebM({video,width,height}){
  if(![width,height].every(n=>Number.isInteger(n)&&n>=2&&n<=1280&&!(n%2))||width*height>1280*720||
    !video.length||video.length>3000||!video[0].key||video.some(f=>!(f.data instanceof Uint8Array)||!f.data.length))
    throw Error('Videobild fehlt.');
  return webmFile({video,width,height,ms:video.length*40});
}
function webmFile({video,audio,opus,delay,discard,width,height,ms}){
  const info=element(0x1549a966,u(0x2ad7b1,1000000),element(0x4489,float64(ms)),text(0x4d80,'Takt'),text(0x5741,'Takt'));
  const tracks=element(0x1654ae6b,
    element(0xae,u(0xd7,1),u(0x73c5,1),u(0x83,1),u(0x9c,0),text(0x86,'V_VP8'),u(0x23e383,40000000),
      element(0xe0,u(0xb0,width),u(0xba,height))),
    !audio?bytes():element(0xae,u(0xd7,2),u(0x73c5,2),u(0x83,2),u(0x9c,0),text(0x86,'A_OPUS'),element(0x63a2,opus),
      u(0x56aa,delay),u(0x56bb,80000000),element(0xe1,element(0xb5,float64(48000)),u(0x9f,1))));
  const begin=indexTable(0,0,0).length;
  const clusters=[],cues=[];
  let position=begin+info.length+tracks.length,base=0,blocks=[];
  function flush(){
    if(!blocks.length)return;
    const timecode=u(0xe7,base);
    const cluster=element(0x1f43b675,timecode,...blocks);
    cues.push(element(0xbb,u(0xb3,base),element(0xb7,u(0xf7,1),u(0xf1,position),u(0xf0,timecode.length))));
    clusters.push(cluster);position+=cluster.length;blocks=[];
  }
  const ticks=audio?.length??video.length*2;
  for(let i=0;i<ticks;i++){
    const at=i*20;
    if(i%2===0&&i/2<video.length){
      const frame=video[i/2];
      if(frame.key){flush();base=at}
      if(frame.timestamp!==at*1000||at-base>32000)throw Error('Videobild außerhalb der Reihenfolge.');
      blocks.push(element(0xa3,bytes(0x81),unsigned(at-base,2),bytes(frame.key?0x80:0),frame.data));
    }
    if(!audio)continue;
    const last=i===audio.length-1&&discard>0;
    const packet=join(bytes(0x82),unsigned(at-base,2),bytes(last?0:0x80),audio[i]);
    blocks.push(last?element(0xa0,element(0xa1,packet),u(0x75a2,discard,4)):element(0xa3,packet));
  }
  flush();
  const index=indexTable(begin,begin+info.length,position);
  return new Blob([signature,element(0x18538067,index,info,tracks,...clusters,element(0x1c53bb6b,...cues))],{type:'video/webm'});
}
