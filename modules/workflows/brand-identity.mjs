export const brandStyles={
  tone:{neutral:'Offen',plain:'Sachlich',warm:'Herzlich',direct:'Direkt',expert:'Fachlich',story:'Erzählend',witty:'Humorvoll'},
  address:{neutral:'Offen',du:'Du',ihr:'Ihr',formal:'Sie'},
  rhythm:{neutral:'Offen',short:'Kurze Sätze',balanced:'Abwechslungsreich',detailed:'Ausführlich'},
  icons:{neutral:'Offen',none:'Keine Emojis',few:'Gezielte Akzente',many:'Lebhaft'},
  motif:{neutral:'Offen',photo:'Fotografie',editorial:'Redaktionell',flat:'Flache Illustration',technical:'Technische Grafik',render:'3D-Illustration'},
  light:{neutral:'Offen',bright:'Hell und weich',dark:'Dunkel und kontrastreich',natural:'Natürlich',warm:'Warm',cool:'Kühl'}
};
export const styleDefaults=()=>({
  ...Object.fromEntries(Object.keys(brandStyles).map(k=>[k,'neutral'])),palette:[],visual:'',avoid:''
});
export function validIdentity(data){
  return !!data&&typeof data==='object'&&!Array.isArray(data)&&Object.keys(data).length===Object.keys(brandStyles).length+3&&
    Object.entries(brandStyles).every(([k,choices])=>typeof data[k]==='string'&&Object.hasOwn(choices,data[k]))&&
    Array.isArray(data.palette)&&data.palette.length<=6&&data.palette.every(v=>typeof v==='string'&&/^#[a-fA-F0-9]{6}$/.test(v))&&
    [data.avoid,data.visual].every((v,i)=>typeof v==='string'&&v.isWellFormed()&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v)&&v.length<=(i?1000:480));
}
export function identityReference(data,visual=false){
  if(!data||!validIdentity(data))return null;
  const keys=visual?['motif','light']:['tone','address','rhythm','icons'];
  const selected=Object.fromEntries(keys.filter(k=>data[k]!=='neutral').map(k=>[k,brandStyles[k][data[k]]]));
  if(visual&&data.palette.length)selected.palette=data.palette;
  if(visual&&data.visual.trim())selected.direction=data.visual.trim();
  if(data.avoid.trim())selected.avoid=data.avoid.trim();
  return Object.keys(selected).length?selected:null;
}
