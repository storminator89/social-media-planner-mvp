import {createPlannerClient} from './data-client/client.mjs';
import {node,input,action,field,choose} from './editorial-ui.js';
import {showModels,modelHeader} from './ai-model.js';
import {saveImage,describeImage} from './ai-gallery.js';
import {withoutBrand} from './ai-brands.js';
import {renderShort,shortRenderCapability,drawShortPreview} from './short-renderer.js';
import {storedMedia} from './studio-drafts.js';
import {speechTrack,voiceKey,captions} from './release-sound.js';

export async function propose(path,body,model,brands,signal){
  const res=await fetch('/api/ai/'+path,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{'X-Planner-Request':'1','Content-Type':'application/json',...modelHeader(model),
      ...(path==='describe'?withoutBrand():brands.headers())},
    signal:AbortSignal.any([signal,AbortSignal.timeout(105000)]),body:JSON.stringify(body)});
  if(res.ok&&['image','speech'].includes(path))return res.blob();
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data?.result)throw Error(data?.error?.message||'Keine vollständige Antwort erhalten.');
  return data.result;
}
function asImage(blob){
  return new Promise((ok,fail)=>{
    const reader=new FileReader();
    reader.onload=()=>ok(reader.result);
    reader.onerror=()=>fail(Error('Bild konnte nicht geöffnet werden.'));
    reader.readAsDataURL(blob);
  });
}
function download(el,blob,name){
  if(el.href.startsWith('blob:'))URL.revokeObjectURL(el.href);
  el.href=URL.createObjectURL(blob);el.download=name;
}
function modelField(host,title,kind,status){
  const select=node('select');
  select.name='release-'+kind;
  showModels(select,status,kind);
  if(!select.hidden)host.append(field(title,select));
  return select;
}
const fileURI=m=>m&&typeof m.id==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(m.id)&&m.url==='/api/planner/media/'+m.id;

export function releaseMedia({ui,copy,brands,status,textModel,job,title,update}){
  let image=null,blob=null,file=null,video=null,lastPreview=0;
  let invalidate=()=>{},refreshFrame=()=>{},usesImage=()=>false;
  const created=new Set(),edits=new Map();
  const alt=input('release-alt','','Was ist zu sehen?',500,2);
  const description=input('release-description',title+' · Short mit eingeblendeten Untertiteln','Kurzbeschreibung des Videos',500,2);
  const gallery=window.TaktStore?.galleryImages?.filter(fileURI)??[];
  function picture(box){
    const choices=node('div','ed-actions'),panel=node('div','launch-visual');
    const find=choose([['','Ohne Bild'],...gallery.map(m=>[m.id,m.name])],'','Bild auswählen');
    const info=node('div','launch-visual-info');
    const imageBox=node('img');
    imageBox.hidden=true;
    const caption=field('Alternativtext',alt);
    const suggest=action('Alt-Text vorschlagen',()=>job(async signal=>{
      const result=await propose('describe',{image:await asImage(blob)},textModel,brands,signal);
      alt.value=result.text.trim().slice(0,500).toWellFormed();
      imageBox.alt=alt.value;ui.message('Vorschlag bitte prüfen.');
    },'Bild beschreiben …'),'sparkles','quiet');
    function display(media,data){
      if(image&&created.has(image.id))edits.set(image.id,alt.value);
      image=media;blob=data;
      if(media&&!media.alt?.trim()&&/^Takt-KI-.*\.png$/.test(media.name))created.add(media.id);
      caption.hidden=!media;alt.readOnly=!!media&&!created.has(media.id);
      suggest.hidden=!media||!created.has(media.id)||!status?.selected?.text;
      alt.value=edits.get(media?.id)??media?.alt??'';
      if(media){
        if(![...find.options].some(o=>o.value===media.id))find.add(new Option(media.name,media.id));
        imageBox.src=media.url;imageBox.alt=alt.value||'Vorschau';
      }else imageBox.removeAttribute('src');
      imageBox.hidden=!media;find.value=media?.id??'';
      if(usesImage())invalidate();
      refreshFrame();update();
    }
    find.onchange=()=>{
      const id=find.value;find.value=image?.id??'';
      if(!id){display(null,null);return}
      const record=gallery.find(m=>m.id===id);
      if(!record)return;
      void job(async signal=>{
        const response=await fetch(record.url,{cache:'no-store',redirect:'error',credentials:'same-origin',signal});
        if(!response.ok)throw Error('Das Bild konnte nicht geladen werden.');
        const bytes=await response.blob();
        if(bytes.type!==record.type||!bytes.size)throw Error('Bitte Bild prüfen.');
        display(record,bytes);
      },'Mediathek öffnen …');
    };
    info.append(field('Mediathek',find),caption,suggest);
    alt.oninput=()=>imageBox.alt=alt.value;
    panel.append(imageBox,info);box.append(panel);
    if(status?.imageEnabled){
      const idea=input('release-art',copy.visual,'Motiv und Bildsprache',1800,3);
      const extras=node('details','launch-detail');
      const art=modelField(choices,'Bildmodell','image',status);
      const quality=choose([['low','Schnell'],['medium','Standard'],['high','Hoch']],'medium','Qualität');
      if(!art.hidden)choices.append(field('Qualität',quality));
      extras.append(node('summary','','Bild erzeugen'),field('Bildidee',idea),choices);
      extras.append(action('Bild erstellen · 1 KI-Anfrage',()=>job(async signal=>{
        if(!idea.value.trim())throw Error('Bitte Bildidee ergänzen.');
        const data={prompt:'Erstelle ein originelles Social-Media-Motiv ohne Schrift oder Logos. '+idea.value.trim()};
        if(!art.hidden){data.size='1024x1024';data.quality=quality.value}
        const result=await propose('image',data,art,brands,signal);
        signal.throwIfAborted();
        const saved=await saveImage(result);
        created.add(saved.id);gallery.unshift(saved);display(saved,result);
        ui.message('In der Mediathek gespeichert. Alternativtext ergänzen.');
      },'Bild erstellen …'),'image'));
      box.append(extras);
    }
    display(null,null);
  }
  function short(box){
    const scenes=copy.short.scenes.map(s=>({...s,seconds:6}));
    const editor=node('div','launch-video'),fields=node('div','launch-scenes');
    const preview=node('div','launch-preview');
    const videoTag=node('video'),canvas=node('canvas');
    const element=node('p','launch-hint');
    const rendered=node('a','ed-source','Video laden'),sub=node('a','ed-source','Untertitel · VTT');
    const downloads=node('div','ed-actions');downloads.append(rendered,sub);
    videoTag.controls=true;videoTag.playsInline=true;videoTag.hidden=true;
    canvas.setAttribute('aria-label','Short-Vorschau');
    const videoInfo=field('Videobeschreibung',description);videoInfo.hidden=true;
    preview.append(canvas,videoTag,element,downloads);
    const accent=node('input');accent.type='color';accent.value='#bcabff';
    const useImage=node('input');useImage.type='checkbox';useImage.checked=true;
    usesImage=()=>useImage.checked;
    const background=node('label','ed-opt');background.append(useImage,node('span','','Bild aus dem Beitrag verwenden'));
    const controls=node('div','ed-actions');
    const model=modelField(controls,'Sprachmodell','voice',status);
    const voice=choose([['','Ohne Stimme'],['marin','Marin'],['cedar','Cedar'],['coral','Coral'],['alloy','Alloy'],['ash','Ash'],['sage','Sage']],'','Stimme');
    const style=choose([['natural','Natürlich'],['energetic','Lebendig'],['calm','Ruhig'],['professional','Professionell']],'natural','Vortragsstil');
    if(!model.hidden)controls.append(field('Stimme',voice),field('Vortragsstil',style));
    controls.append(field('Akzent',accent));
    const speech=new Map();
    const options=()=>({model:model.value,style:style.value,voice:voice.value});
    const board=()=>({title,scenes});
    const render=action('',()=>job(async signal=>{
      if(scenes.some(s=>!s.heading.trim()||!s.text.trim()))throw Error('Ergänze Titel und Text für alle fünf Szenen.');
      let audio=null;
      if(voice.value){
        const result=await speechTrack({scenes,signal,options:options(),cache:speech,progress:ui.message,
          speak:data=>propose('speech',data,model,brands,signal)});
        audio=result.audio;
        for(const [i,s] of result.scenes.entries())scenes[i].seconds=s.seconds;
      }
      const images=useImage.checked&&blob?scenes.map(()=>blob):[];
      const result=await renderShort(board(),{images,audio,narrated:!!audio,brandColor:accent.value,signal,
        onProgress:p=>ui.message('Video · '+Math.round(p*100)+' % · Tab geöffnet lassen')});
      file=result.file;
      download(rendered,file,file.name);
      download(sub,new Blob([captions(scenes)],{type:'text/vtt'}),'Untertitel.vtt');
      videoTag.src=rendered.href;
      rendered.hidden=sub.hidden=videoTag.hidden=videoInfo.hidden=false;canvas.hidden=true;
      element.textContent=voice.value?'30 s · KI-Stimme · Untertitel':'30 s · Untertitel';
      ui.message('Video bereit. Bitte Bild und Ton prüfen.');update();sync();
    },'Video vorbereiten …'),'video');
    const titleNode=node('span');render.append(titleNode);
    const sync=()=>{
      const toPay=new Set(scenes.map(s=>voiceKey(options(),s.text)).filter(key=>!speech.has(key)));
      style.disabled=!voice.value;
      const n=voice.value?toPay.size:0;
      const supported=shortRenderCapability({audio:!!voice.value}).supported;
      render.disabled=!supported;
      titleNode.textContent=supported?(file?'Neu erstellen':'Short erstellen')+(n?' · '+n+(n===1?' KI-Anfrage':' KI-Anfragen'):''):'Videoexport hier nicht verfügbar';
      if(!file)element.textContent='30 s · 9∶16 · '+(voice.value?'KI-Stimme und Untertitel':'Untertitel');
    };
    refreshFrame=()=>{
      background.hidden=!image;
      if(file)return;
      const img=box.closest('dialog')?.querySelector('.launch-visual img');
      const usable=img&&useImage.checked&&image&&img.complete&&img.naturalWidth;
      if(img&&!img.complete)img.onload=refreshFrame;
      try{drawShortPreview(canvas,board(),{sceneIndex:lastPreview,brandColor:accent.value,image:usable?img:undefined})}
      catch{canvas.width=0}
      sync();
    };
    invalidate=()=>{
      if(file)videoTag.pause();
      file=video=null;description.readOnly=false;
      for(const link of [rendered,sub]){
        if(link.href.startsWith('blob:'))URL.revokeObjectURL(link.href);
        link.removeAttribute('href');link.hidden=true;
      }
      videoTag.removeAttribute('src');videoTag.hidden=videoInfo.hidden=true;canvas.hidden=false;
      for(const scene of scenes)scene.seconds=6;
      sync();update();
    };
    scenes.forEach((s,i)=>{
      const row=node('div','launch-shot');
      const heading=input('shot-title-'+i,s.heading,'Titel',50);
      const text=input('shot-text-'+i,s.text,'Sprechtext und Untertitel',110,2);
      heading.setAttribute('aria-label','Szene '+(i+1)+' · Titel');
      text.setAttribute('aria-label','Szene '+(i+1)+' · Sprechtext');
      heading.oninput=text.oninput=()=>{
        s.heading=heading.value;s.text=text.value;
        invalidate();refreshFrame();
      };
      heading.onfocus=text.onfocus=()=>{lastPreview=i;refreshFrame()};
      row.append(node('span','',String(i+1).padStart(2,'0')),heading,text);
      fields.append(row);
    });
    for(const ctrl of [model,voice,style,accent,useImage])ctrl.onchange=()=>{invalidate();refreshFrame()};
    if(brands.id)void fetch('/api/ai/knowledge/palette',{credentials:'same-origin',cache:'no-store',redirect:'error',
      headers:{'X-Planner-Request':'1',...brands.headers()},signal:AbortSignal.timeout(9000)})
      .then(async r=>{if(!r.ok||!box.isConnected||file||accent.value!=='#bcabff'||ui.main.inert)return;
        const color=(await r.json()).colors?.[0];
        if(/^#[\da-f]{6}$/i.test(color)&&!file&&accent.value==='#bcabff'){accent.value=color;refreshFrame()}
      }).catch(()=>{});
    editor.append(fields,preview);
    box.append(editor,controls,background,render,videoInfo);
    invalidate();refreshFrame();
    ui.dialog.addEventListener('close',()=>{invalidate();speech.clear()},{once:true});
    return {scenes,sync};
  }
  return {picture,short,get hasImage(){return !!image},get hasVideo(){return !!file},
    async prepare({includeImage,includeVideo}){
      if(includeImage&&image){
        if(!alt.value.trim())throw Error('Alternativtext ergänzen.');
        if(alt.value.trim()!==image.alt){
          if(!created.has(image.id))throw Error('Vorhandenen Alternativtext in der Mediathek bearbeiten.');
          image=await describeImage(image,alt.value.trim());
          gallery[gallery.findIndex(m=>m.id===image.id)]=image;
        }
      }
      if(includeVideo&&file&&!video){
        const note=description.value.trim();
        if(!note)throw Error('Bitte das Video kurz beschreiben.');
        const receipt=await createPlannerClient().uploadMedia(file,note);
        video=storedMedia(receipt,file,note);
        window.TaktStore?.rememberGalleryImage(receipt);
        description.readOnly=true;
        document.dispatchEvent(new Event('takt-gallery-changed'));
      }
      return {image:includeImage?image:null,video:includeVideo?video:null};
    }
  };
}
