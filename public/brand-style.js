// Use a small RGB histogram and prefer prominent, clearly distinct colors.
// Transparent pixels do not contribute a white or black border.
const colorHex=rgb=>'#'+rgb.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
const distance=(a,b)=>a.reduce((n,v,i)=>n+(v-b[i])**2,0);
export function colorStudy(pixels){
  const bins=new Map();
  let brightness=0,temperature=0,size=0;
  for(let i=0;i<pixels.length;i+=4){
    const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
    if(pixels[i+3]<128)continue;
    const k=(r>>4)*256+(g>>4)*16+(b>>4);
    const bin=bins.get(k)??{n:0,sum:[0,0,0]};
    bin.n++;bin.sum[0]+=r;bin.sum[1]+=g;bin.sum[2]+=b;
    bins.set(k,bin);
    brightness+=.2126*r+.7152*g+.0722*b;temperature+=r-b;size++;
  }
  if(!size)throw Error('Keine sichtbaren Farben gefunden.');
  const colors=[...bins.values()].map(({n,sum})=>{
    const rgb=sum.map(v=>v/n);
    return {rgb,score:n*(1+3*(Math.max(...rgb)-Math.min(...rgb))/255)};
  }).sort((a,b)=>b.score-a.score);
  const selected=[];
  for(const {rgb} of colors){
    if(selected.every(s=>distance(rgb,s)>2500))selected.push(rgb);
    if(selected.length===5)break;
  }
  const main=selected.findIndex(rgb=>Math.max(...rgb)-Math.min(...rgb)>45);
  if(main>0)selected.unshift(...selected.splice(main,1));
  const light=brightness/size<70?'dark':brightness/size>200?'bright':temperature/size>24?'warm':temperature/size< -24?'cool':'natural';
  return {palette:selected.map(colorHex),light};
}

export async function inspectArt(file){
  if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>12*1024*1024)
    throw Error('Bitte JPEG, PNG oder WebP bis 12 MiB auswählen.');
  const source=await createImageBitmap(file);
  try{
    if(source.width*source.height>40000000)throw Error('Bis zu 40 Megapixel möglich.');
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
    function render(maximum){
      const scale=Math.min(1,maximum/Math.max(source.width,source.height));
      canvas.width=Math.max(1,Math.round(source.width*scale));canvas.height=Math.max(1,Math.round(source.height*scale));
      ctx.drawImage(source,0,0,canvas.width,canvas.height);
    }
    render(96);
    const colors=colorStudy(ctx.getImageData(0,0,canvas.width,canvas.height).data);
    render(720);
    return {...colors,image:canvas.toDataURL('image/png')};
  }finally{source.close()}
}

export function voiceStudy(posts){
  const samples=posts.map(p=>p.excerpt?.trim()).filter(Boolean);
  if(!samples.length)return null;
  const text=samples.join('\n');
  const words=text.match(/\p{L}+/gu)||[];
  const sentences=text.split(/[.!?\n]+/u).filter(s=>/\p{L}/u.test(s));
  const icons=text.match(/\p{Extended_Pictographic}/gu)?.length||0;
  const mean=Math.round(words.length/Math.max(sentences.length,1));
  const counts=[
    ['formal',words.filter(w=>/^(Sie|Ihnen|Ihre|Ihrem|Ihren)$/.test(w)).length],
    ['du',words.filter(w=>/^(du|dir|dein|deine|deinen|dich)$/i.test(w)).length],
    ['ihr',words.filter(w=>/^(ihr|euch|euer|eure)$/i.test(w)).length]
  ].sort((a,b)=>b[1]-a[1]);
  const address=counts[0][1]>counts[1][1]?counts[0][0]:'neutral';
  return {count:samples.length,mean,icons,traits:{address,rhythm:mean<=11?'short':mean>=20?'detailed':'balanced',
    icons:icons===0?'none':icons/samples.length>2?'many':'few'}};
}
export function contrastInk(hex){
  const [r,g,b]=hex.slice(1).match(/../g).map(s=>parseInt(s,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return .2126*r+.7152*g+.0722*b>.179?'#000000':'#ffffff';
}
