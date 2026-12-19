import {drawShore} from './scenery.js';
// A small, deterministic landscape. All layers share a vanishing point with
// the clock. Rendering happens on size or time changes, never on a timer.
const palettes=[
  [0, ['#090d2a','#202360','#795d9f','#caa9df','#584988','#362e69','#231e50','#111331','#080c24','#dae9ff']],
  [5, ['#0e1336','#452c7e','#c05684','#ffc89a','#985e98','#633f84','#393067','#1a1944','#0d102c','#ffdccc']],
  [8, ['#13265a','#646cbd','#f2a6a0','#ffe9b3','#c5839e','#896897','#525085','#2a335e','#111631','#fff7cb']],
  [13,['#0d2659','#427bcc','#84cef1','#fff1d2','#89acc9','#5679af','#36588e','#132e58','#0c1830','#fffde8']],
  [16,['#182158','#6564ba','#e199b1','#ffdaa3','#c587ae','#7c609f','#53427e','#21244b','#101631','#fff3b1']],
  [18,['#14153e','#57459b','#f17e8e','#ffcc7b','#c5648f','#82478a','#482f71','#211943','#0e1028','#ffeab7']],
  [21,['#0d1035','#393578','#9f5297','#fb8b82','#84519a','#46397d','#2b2659','#15193e','#0f112a','#ffdabd']],
  [24,['#090d2a','#202360','#795d9f','#caa9df','#584988','#362e69','#231e50','#111331','#080c24','#dae9ff']]
];
function mix(a,b,t){
  const rgb=color=>[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  const other=rgb(b);
  return '#'+rgb(a).map((v,i)=>Math.round(v+(other[i]-v)*t).toString(16).padStart(2,'0')).join('');
}
function sky(time){
  const index=palettes.findIndex(([hour])=>time<hour);
  const [a,start]=palettes[index-1], [b,end]=palettes[index];
  return start.map((c,i)=>mix(c,end[i],(time-a)/(b-a)));
}
function buffer(width,height){
  if(typeof document==='undefined')return new OffscreenCanvas(width,height);
  const surface=document.createElement('canvas');
  surface.width=width;
  surface.height=height;
  return surface;
}

// Shared by the clock worker and the synchronous fallback for static headers.
export function paintLandscape(ctx,{w,h,scale,x0,y0,radius,minute,panorama,scene}){
    const canvas=ctx.canvas;
    canvas.width=w;canvas.height=h;
    const water=Math.max(y0+h*.14,h*.675);
    const time=minute/60,p=sky(time);
    const night=Math.max(0,Math.min(1,(Math.abs(time-12)-5)/3));
    let seed=panorama?127+Math.floor(time)*19:127;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    function wash(gradient,colors){
      for(const [offset,color] of colors)gradient.addColorStop(offset,color);
      ctx.fillStyle=gradient;
      ctx.fillRect(0,0,w,h);
    }
    wash(ctx.createLinearGradient(0,0,0,water),[[0,p[0]],[.44,p[1]],[.82,p[2]],[1,p[3]]]);
    const glow=ctx.createRadialGradient(x0,water,0,x0,water,h*.94);
    wash(glow,[[0,p[3]],[.35,p[2]+'66'],[1,p[1]+'00']]);
    // Fractured, layered streaks of light catch the bottom of the clouds.
    for(let i=0;i<34;i++){
      const x=rand()*w,y=(.14+rand()*.78)*water;
      const length=w*(.04+rand()*.2);
      for(let j=0;j<20;j++){
        ctx.fillStyle=(j<10?p[3]:p[1])+'0a';
        ctx.beginPath();
        ctx.ellipse(x+rand()*length*.6,y-rand()*h*.018,length*(.2+rand()*.6),h*rand()*.005,-.065,0,2*Math.PI);
        ctx.fill();
      }
    }
    for(let i=0;i<740;i++){
      const x=rand()*w,y=rand()*water,s=rand();
      ctx.fillStyle='rgba(255,249,235,'+(1-y/water)*(.42+.75*night)*s+')';
      ctx.fillRect(x,y,scale*s*1.6,scale*s*1.6);
      if(s>.98){
        ctx.fillRect(x-2*scale,y,5*scale,.6*scale);
        ctx.fillRect(x,y-2*scale,.6*scale,5*scale);
      }
    }
    wash(ctx.createRadialGradient(x0,y0,radius*.35,x0,y0,radius*2.15),[[0,p[9]+'aa'],[.46,p[3]+'44'],[1,p[2]+'00']]);
    if(panorama){
      // A low sun and its orbit share the same reflection as the clock on Home.
      ctx.save();
      const r=radius*.86,lunar=night>.5;
      const aura=ctx.createRadialGradient(x0,y0,r*.3,x0,y0,r*3.1);
      wash(aura,[[0,p[9]+'bb'],[.47,p[9]+'3a'],[1,p[3]+'00']]);
      ctx.strokeStyle='#fff9e449';
      ctx.lineWidth=scale*.85;
      ctx.beginPath();ctx.arc(x0,y0,r*1.35,0,Math.PI*2);ctx.stroke();
      const light=ctx.createLinearGradient(0,y0-r,0,y0+r);
      light.addColorStop(0,'#fffef2');
      light.addColorStop(1,lunar?'#cddcff':p[3]);
      ctx.fillStyle=light;
      ctx.shadowBlur=scale*17;ctx.shadowColor=p[9];
      ctx.beginPath();ctx.arc(x0,y0,r,0,Math.PI*2);ctx.fill();
      ctx.shadowBlur=0;
      if(lunar){
        for(const [x,y,size] of [[-.36,.22,.21],[.5,-.4,.15],[.35,-.2,.09],[.3,.51,.12]]){
          ctx.fillStyle='#8493d229';
          ctx.beginPath();ctx.arc(x0+x*r,y0+y*r,r*size,0,2*Math.PI);ctx.fill();
        }
        for(const k of [-1,1]){
          const x=x0+k*r*3.3,y=y0-r*.7;
          const tail=ctx.createLinearGradient(x,y,x+2*r,y-r);
          tail.addColorStop(0,'#fffaf7cc');tail.addColorStop(1,'#ffffff00');
          ctx.strokeStyle=tail;
          ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+2*r,y-r);ctx.stroke();
        }
      }else{
        ctx.strokeStyle=p[8]+'bd';ctx.lineCap='round';
        for(const [dx,dy,size] of [[-2.8,-.25,.25],[-3.4,.18,.18],[-3.8,-.5,.16],[-2.2,-.63,.18],[-4.5,-.15,.12]]){
          const x=x0+r*dx,y=y0+r*dy,s=r*size;
          ctx.lineWidth=Math.max(.85,scale*size*5);
          ctx.beginPath();ctx.moveTo(x-s,y-s*.28);ctx.quadraticCurveTo(x-s*.24,y-s*.24,x,y+s*.27);
          ctx.quadraticCurveTo(x+s*.18,y-s*.38,x+s,y-s*.55);ctx.stroke();
        }
      }
      ctx.restore();
    }
    // Midpoint displacement at several scales creates continuous alpine ridges.
    function profile(layer){
      const samples=new Float32Array(4097);
      for(let step=2048,delta=.42;step>=1;step/=2,delta*=.54){
        for(let i=4096-step;i>0;i-=2*step)samples[i]=(samples[i-step]+samples[i+step])/2+(rand()-.5)*delta;
      }
      const arr=[];
      for(let x=0;x<w;x++){
        const d=(x-x0)/w;
        const height=(.05+(.55-layer*.028)*Math.abs(d)+samples[Math.floor(x*4096/w)])*Math.min(1,Math.abs(d)*7+.16);
        arr.push(water-h*(.59*Math.tanh(Math.max(0,height)*1.75)+.086-layer*.044));
      }
      return arr;
    }
    for(let layer=0;layer<5;layer++){
      const ridge=profile(layer);
      const base=water+layer*.027*h;
      ctx.save();
      ctx.beginPath();ctx.rect(0,0,w,base);ctx.clip();
      const depth=ctx.createLinearGradient(0,water-.27*h,0,base);
      depth.addColorStop(0,p[4+layer]);
      depth.addColorStop(1,mix(p[4+layer],p[3],layer<3?.18:.02));
      ctx.fillStyle=depth;
      ctx.beginPath();ctx.moveTo(0,base);
      for(let x=0;x<w;x++)ctx.lineTo(x,ridge[x]);
      ctx.lineTo(w,base);ctx.fill();
      if(layer>=2){
        ctx.fillStyle=p[4+layer];
        ctx.beginPath();
        for(let x=0;x<w;x+=2){
          const y=ridge[x],trunk=(.2+rand()**3)*h*.007*(layer-1)**2;
          for(const side of [-1,1]){
            ctx.moveTo(x,y-trunk);
            const branches=Math.ceil(trunk/6);
            for(let j=1;j<=branches;j++){
              const t=j/branches;
              ctx.lineTo(x+side*trunk*t*.18,y-trunk*(1-t)+2);
              ctx.lineTo(x+side*trunk*t*.08,y-trunk*(1-t));
            }
            ctx.lineTo(x,y+2);
          }
        }
        ctx.fill();
      }
      ctx.restore();
    }
    if(scene)drawShore(ctx,{width:w,height:h,water,center:x0,palette:p,night,scene});
    // Reflect the entire painting in thin horizontal bands, then break the
    // reflection with wind and glints. The clock itself is a separate control.
    // Take one snapshot of the skyline. Reading the destination canvas for
    // every ripple forces some browsers to copy the entire image per line.
    const reflection=buffer(w,Math.ceil(water));
    reflection.getContext('2d',{alpha:false}).drawImage(canvas,0,0);
    for(let y=Math.ceil(water);y<h;y++){
      const depth=(y-water)/h,dx=(rand()-.5)*(3+depth*42)*scale;
      ctx.drawImage(reflection,0,Math.max(0,Math.floor(water-(y-water)*1.5-rand()*3)),w,1,dx,y,w,1);
      ctx.fillStyle=p[7]+'47';ctx.fillRect(0,y,w,1);
    }
    for(let i=0;i<1700;i++){
      const d=rand()**2*.32,x=x0+(rand()-.5)*w*(.04+rand()*.42+d),y=water+h*d;
      ctx.fillStyle=Math.abs(x-x0)<radius*(.54-d)?p[9]+'75':p[3]+'35';
      ctx.fillRect(x,y,rand()*(4+75*d)*scale,scale*rand());
    }
    // Fine paper grain at backing resolution.
    const texture=ctx.createImageData(160,160);
    for(let i=0;i<texture.data.length;i+=4){
      const v=rand()<.5?255:0;
      texture.data[i]=texture.data[i+1]=texture.data[i+2]=v;
      texture.data[i+3]=rand()*12;
    }
    const tile=buffer(160,160);
    tile.getContext('2d').putImageData(texture,0,0);
    ctx.fillStyle=ctx.createPattern(tile,'repeat');ctx.fillRect(0,0,w,h);
}

export function attachLandscape(canvas,dial,{panorama=false,transition}={}){
  const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx)return {paint(){},destroy(){}};
  let frame=0,minute=0,signature='';
  // Only spin up a worker when the clock changes. While a frame is being
  // painted, replace the pending time instead of queuing pointer events.
  let worker,active,latest,timer;
  let local=typeof Worker!=='function'||typeof OffscreenCanvas!=='function';
  function stop(){
    clearTimeout(timer);
    worker?.terminate();
    worker=active=null;
  }
  function fallback(){
    stop();
    local=true;
    if(latest)paintLandscape(ctx,latest);
  }
  function received({data}){
    clearTimeout(timer);
    if(!latest||!active){data.close();return}
    if(data.width===latest.w&&data.height===latest.h){
      if(canvas.width!==data.width)canvas.width=data.width;
      if(canvas.height!==data.height)canvas.height=data.height;
      ctx.drawImage(data,0,0);
    }
    data.close();
    const more=latest!==active;
    active=null;
    if(more)submit();
    else timer=setTimeout(stop,6000);
  }
  function submit(){
    if(active)return;
    clearTimeout(timer);
    if(local){
      timer=setTimeout(()=>paintLandscape(ctx,latest),90);
      return;
    }
    try{
      if(!worker){
        worker=new Worker(new URL('./horizon-worker.js',import.meta.url),{type:'module'});
        worker.onerror=event=>{event.preventDefault();fallback()};
        worker.onmessage=received;
        worker.onmessageerror=fallback;
      }
      active=latest;
      worker.postMessage(active);
      timer=setTimeout(fallback,4500);
    }catch{fallback()}
  }
  function draw(){
    const area=canvas.getBoundingClientRect(),face=dial.getBoundingClientRect();
    const scene=canvas.parentElement?.dataset.scene;
    const key=[area.width,area.height,face.width,face.left-area.left,face.top-area.top,minute,scene].join('/');
    if(!area.width||!area.height||!face.width||signature===key)return;
    signature=key;
    const scale=Math.min(1.65,devicePixelRatio,2450/area.width);
    const w=Math.round(area.width*scale),h=Math.round(area.height*scale);
    const x0=(face.left-area.left+face.width/2)*scale;
    const y0=(face.top-area.top+face.height/2)*scale;
    const radius=face.width*scale*.41;
    const previous=latest;
    latest={w,h,scale,x0,y0,radius,minute,panorama,scene};
    if(previous&&panorama&&(previous.minute!==minute||previous.scene!==scene))transition?.(canvas);
    if(!previous||panorama){paintLandscape(ctx,latest);return}
    submit();
  }
  function paint(value=minute){minute=value;cancelAnimationFrame(frame);frame=requestAnimationFrame(draw)}
  const observer=new ResizeObserver(()=>paint());
  observer.observe(canvas);observer.observe(dial);
  return {paint,destroy(){
    observer.disconnect();cancelAnimationFrame(frame);
    stop();latest=null;
  }};
}
