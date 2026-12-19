// Small, local illustrations in the light between the mountain ridges.
// Each object is drawn at the scale of the header, independently of screen DPR.
export function drawShore(ctx,{width,height,water,center,palette,night,scene}){
  const u=height/240;
  const half=Math.min(width*.13,height*.79);
  ctx.save();
  ctx.translate(center,water);
  ctx.scale(u,u);
  const ink=palette[8],light=palette[9];
  function shape(points,color=ink){
    ctx.fillStyle=color;
    ctx.beginPath();
    for(const [x,y] of points)ctx.lineTo(x,y);
    ctx.closePath();ctx.fill();
  }
  function dot(x,y,r,color){
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
    ctx.fillStyle=color;ctx.fill();
  }
  function cabin(x,y,s){
    ctx.save();ctx.translate(x,y);ctx.scale(s,s);
    shape([[-9,0],[-9,-9],[-3,-14],[8,-13],[12,-7],[12,0]]);
    shape([[-11,-8],[-4,-15],[8,-15],[14,-7],[4,-7],[-4,-13]],palette[7]);
    ctx.fillStyle=ink;ctx.fillRect(6,-18,2,6);
    ctx.fillStyle='#ffba77';
    ctx.fillRect(-6,-7,3,3);ctx.fillRect(1,-6,2,3);ctx.fillRect(6,-6,2,3);
    dot(-5,-5,4,'#ffb86925');
    ctx.restore();
  }
  const span=half/u;
  if(scene==='town'||scene==='bridge'||scene==='beacon'){
    // Keep silhouettes compact on very narrow screens.
    const side=scene==='beacon'?-1:1;
    ctx.scale(side,1);
    ctx.translate(span*.57,0);
    ctx.scale(Math.min(1,span/105),Math.min(1,span/105));
    shape([[-27,0],[-21,-3],[-8,-5],[2,-8],[13,-7],[23,-10],[49,-8],[55,0]],ink);
    if(scene==='beacon'){
      shape([[-3,-5],[-.5,-35],[6,-35],[10,-5]]);
      ctx.fillStyle=ink;ctx.fillRect(-2,-36,10,2);ctx.fillRect(-1,-42,8,7);
      shape([[-3,-42],[3,-47],[9,-42]]);
      ctx.fillStyle=light;ctx.fillRect(0,-41,6,4);
      const flare=ctx.createRadialGradient(3,-39,1,3,-39,13);
      flare.addColorStop(0,'#ffdea4ce');flare.addColorStop(1,'#ffdda000');
      dot(3,-39,13,flare);
      cabin(17,-6,.62);
    }else{
      cabin(-6,-3,.74);cabin(12,-5,1.05);cabin(30,-6,.6);
    }
    if(scene==='bridge'){
      ctx.fillStyle=ink;
      ctx.fillRect(-span*1.35,-7,span*1.35,2.4);
      for(let x=-span*1.35;x<0;x+=16){
        ctx.fillRect(x,-6,2,6);dot(x+1,-8,1,'#ffe7ac');
      }
    }
  }else if(night>.35){
    for(let i=0;i<32;i++){
      const x=(i%2?-1:1)*span*(.61+((i*23)%32)/32*1.27);
      dot(x,-1-(i%5)*1.6,.6+i%3*.25,i%3?'#ffc989a6':'#fff4d2cb');
    }
  }
  ctx.restore();
}

const motifs={
  sail:`<path fill="#18193a" d="M3 42h46l-7 5H10Z"/><path fill="#fff2cb" d="M25 3 6 39h19Z"/><path fill="#ffc48b" d="M28 11v28h16Z"/><path fill="none" stroke="#262041" stroke-width="1.5" d="M26 3v40M3 49h32m-24 3h34"/>`,
  balloon:`<path fill="#5a3057" d="M21 43h10l-2 8h-6Z"/><path fill="none" stroke="#52254a" d="M19 36l5 8m9-8-5 8"/><path fill="#ed755c" d="M19 39C11 30 5 24 6 15 8-5 44-5 46 15c1 9-5 15-13 24Z"/><path fill="#ffda91" d="M20 39C11 20 9 5 25 1 17 10 21 24 24 39Zm11 0C41 20 43 5 27 1c8 9 4 23 1 38Z"/><path fill="#6d3145" d="M19 39h14l-2 2H21Z"/>`,
  stars:`<path d="M1 22 17 29 24 12 35 19 50 4M17 29l18-10" fill="none" stroke="#ffe0ac" stroke-width=".58" opacity=".8"/><g fill="#fff5ce"><circle cx="1" cy="22" r="1.25"/><circle cx="17" cy="29" r="2"/><circle cx="24" cy="12" r="1"/><circle cx="35" cy="19" r="1.5"/><path d="m50 0 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z"/></g>`
};

export function decorateSky(el,scene){
  el.dataset.scene=scene;
  const motif=motifs[scene];
  const art=document.createElement('span');
  art.className='sky-detail';
  if(motif)art.innerHTML='<svg viewBox="0 0 54 54" aria-hidden="true">'+motif+'</svg>';
  el.querySelector('.sky-detail')?.remove();
  el.append(art);
}
