import {node,input,field,action,iconAction,choose,editorialDialog} from './editorial-ui.js';
import {brandPicker} from './ai-brands.js';
import {showModels,modelHeader} from './ai-model.js';
import {highlights,clipCues,stamp,tenths,subdivide,readCues,asVtt} from './clip-highlights.js';
import {speechTrack,localAudioAllowed,speechBlock,transcribeVideo} from './clip-audio.js';
import {videoSource,disposeVideo,seek,renderClip,paintClip} from './clip-render.js';
import {newStudioDraftId,saveStudioDraft,loadStudioChannels} from './studio-drafts.js';

function upload(accept,label){
  const file=node('input');file.type='file';file.accept=accept;file.setAttribute('aria-label',label);
  return file;
}
function toggle(label,checked=true){
  const box=node('input');box.type='checkbox';box.checked=checked;
  const control=node('label','ed-opt');control.append(box,document.createTextNode(label));return control;
}
function timeInput(name){
  const control=input(name,'0','',12);control.type='number';control.min='0';control.step='.1';
  return control;
}
function download(text,url,name){
  const link=node('a','ed-source',text);link.href=url;link.download=name;
  return link;
}

export function openClips({brandId,selected,channels}){
  const ui=editorialDialog('Video in Shorts','scissors');
  const {main,tools,dialog,message,run}=ui;
  dialog.classList.add('clip-maker');
  const opener=node('div','clip-files');
  const file=upload('video/mp4,video/webm,.mp4,.webm','Video wählen');
  const subs=upload('.srt,.vtt,text/vtt','Untertitel wählen');
  opener.append(field('Video · MP4 oder WebM',file),field('Untertitel · SRT oder VTT',subs));
  const workspace=node('div','clip-space'),left=node('div','clip-left'),right=node('div','clip-right');
  main.append(opener,workspace);workspace.append(left,right);
  const empty=node('div','clip-empty');
  empty.append(node('h3','','Finde die stärksten Momente.'),node('p','','Video auswählen, Ausschnitt prüfen und als Hochformat speichern.'));
  main.append(empty);workspace.hidden=true;
  const canvas=node('canvas');canvas.width=720;canvas.height=1280;canvas.setAttribute('aria-label','Ausschnitt im Hochformat');
  const play=action('Vorschau',playRange,'play'),playingAt=node('output','clip-at','00:00:00');
  const previewControls=node('div','ed-line');previewControls.append(play,playingAt);
  const slider=node('input');slider.type='range';slider.min='0';slider.value='0';slider.step='.1';slider.setAttribute('aria-label','Im Video suchen');
  left.append(canvas,slider,previewControls);
  const length=choose([15,30,45,60].map(n=>[n,n+' Sek.']),30,'Gewünschte Länge');
  const start=timeInput('start'),end=timeInput('end');
  const group=node('div','clip-times');
  group.append(field('Länge',length),field('Start in s',start),field('Ende in s',end));
  const pick=node('div','clip-choices'),meta=node('small');
  const fit=choose([['cover','Hochformat füllen'],['full','Ganzes Bild']],'cover','Bildformat');
  const position=choose([['0','Links'],['0.5','Mitte'],['1','Rechts']],'0.5','Bildausschnitt');
  const layout=node('div','ed-pair');layout.append(field('Bild',fit),field('Ausschnitt',position));
  const options=node('div','ed-line');
  const captions=toggle('Untertitel'),sound=toggle('Originalton');
  const placement=choose([['bottom','Unten'],['middle','Mittig'],['top','Oben']],'bottom','Untertitelposition');
  options.append(sound,captions,placement);
  const brand=node('select','brand-picker'),models=node('select');
  const brands=brandPicker(brand,{initial:brandId,manage:false,warn:text=>message(text,true)});
  const transcription=node('div','clip-voice');
  const cancel=action('Abbrechen',()=>operation?.abort(),'x');
  cancel.hidden=true;dialog.querySelector('.ed-foot').append(cancel);
  const analyse=action('Ton analysieren',analyseAudio,'chart');
  const ai=action('Transkribieren',transcribe,'sparkles');
  const audioSettings=node('div','ed-pair');audioSettings.append(field('Marke',brand),field('Transkriptionsmodell',models));
  transcription.append(audioSettings,options);
  const toolsRow=node('div','ed-actions');toolsRow.append(analyse,ai);transcription.append(toolsRow);
  const cuesList=node('details','clip-cues');
  const note=node('small','clip-info');
  right.append(group,meta,pick,layout,transcription,note,cuesList);
  let media,source,sourceFile,frame,operation,track,cues=[],approximate=false,exportURL,subtitleURL;
  const format=()=>({fit:fit.value,position:Number(position.value),sound:sound.firstChild.checked,
    subtitles:captions.firstChild.checked,placement:placement.value,cues,start:Number(start.value),end:Number(end.value)});
  const valid=()=>{
    const s=format();
    if(!media||!start.value||!end.value||s.start<0||s.end>media.duration+.001||
       s.end-s.start<1||s.end-s.start>60.001)throw Error('Eine bis 60 Sekunden innerhalb des Videos auswählen.');
    return s;
  };
  function resetExport(){
    if(exportURL)URL.revokeObjectURL(exportURL);
    exportURL=null;
    if(subtitleURL)URL.revokeObjectURL(subtitleURL);
    subtitleURL=null;
    tools.replaceChildren();
  }
  function stop(){
    if(media)media.pause();
    cancelAnimationFrame(frame);
    play.lastChild.textContent='Vorschau';
  }
  function release(){
    stop();disposeVideo(media);media=null;
    if(source)URL.revokeObjectURL(source);
    track=null;source=null;resetExport();
  }
  dialog.addEventListener('close',()=>{operation?.abort();release()});
  function paint(){
    if(!media)return;
    paintClip(canvas,media,format());
    slider.value=media.currentTime;
    playingAt.textContent=stamp(media.currentTime).slice(0,8);
  }
  async function playRange(){
    if(!media.paused){stop();return}
    try{
      const s=valid();
      await seek(media,s.start);
      media.muted=!s.sound;
      await media.play();
      play.lastChild.textContent='Pause';
      const tick=()=>{
        if(!media)return;
        if(media.currentTime>=s.end||media.ended){stop();return}
        paint();frame=requestAnimationFrame(tick);
      };
      tick();
    }catch(error){message(error.message,true)}
  }
  function displayCues(){
    cuesList.hidden=!cues.length;captions.hidden=placement.hidden=!cues.length;
    const visible=cues.filter(c=>c.start<Number(end.value)&&c.end>Number(start.value));
    const sum=node('summary','',visible.length+' Untertitel bearbeiten');
    cuesList.replaceChildren(sum);
    for(const cue of visible.slice(0,120)){
      const text=input('caption',cue.text,'Untertitel',160,2);
      text.oninput=()=>{cue.text=text.value.trim();paint()};
      cuesList.append(field(stamp(cue.start).slice(0,10),text));
    }
    note.textContent=approximate?'Zeitmarken geschätzt · bitte vor dem Export prüfen.':
      cues.length?'Zeitmarken aus dem Transkript.':track?'Vorschläge nach Tonpegel und Wechseln.':'Für inhaltliche Vorschläge Untertitel laden oder Ton analysieren.';
  }
  function jump(a,b){
    stop();
    start.value=tenths(a);end.value=Math.min(tenths(b),Math.floor(media.duration*10)/10);
    media.currentTime=Number(start.value);displayCues();
    for(const button of pick.children)button.setAttribute('aria-pressed',String(button.dataset.at===start.value));
  }
  function suggestions(){
    const items=highlights(cues,media.duration,Number(length.value),track?.energy);
    pick.replaceChildren();
    for(const item of items){
      const choice=action('',()=>jump(item.start,item.end),'','clip-choice');
      choice.dataset.at=String(tenths(item.start));
      choice.append(node('small','',stamp(item.start).slice(0,8)+' · '+item.reason),node('strong','',item.title));
      pick.append(choice);
    }
    const first=items[0];
    jump(first?.start??0,first?.end??Math.min(media.duration,Number(length.value)));
  }
  function importText(){
    if(!media||!subs.files[0])return;
    return run(async()=>{
      if(subs.files[0].size>2000000)throw Error('Untertiteldatei zu groß.');
      cues=subdivide(readCues(await subs.files[0].text(),media.duration));
      approximate=false;suggestions();message(cues.length+' Untertitel geladen.');
    });
  }
  function offer(){
    resetExport();
    const button=action('Clip erstellen',make,'video','primary');
    tools.append(button);
  }
  subs.onchange=importText;
  file.onchange=()=>run(async()=>{
    release();cues=[];approximate=false;empty.hidden=false;workspace.hidden=true;
    sourceFile=file.files[0];
    if(!sourceFile)return;
    if(!['video/mp4','video/webm'].includes(sourceFile.type)||!sourceFile.size)throw Error('MP4 oder WebM wählen.');
    source=URL.createObjectURL(sourceFile);
    media=await videoSource(source);
    media.onseeked=paint;
    start.max=end.max=slider.max=String(Math.floor(media.duration*10)/10);
    meta.textContent=media.videoWidth+' × '+media.videoHeight+' · '+stamp(media.duration).slice(0,8);
    empty.hidden=true;workspace.hidden=false;
    analyse.disabled=ai.disabled=!localAudioAllowed(sourceFile,media.duration);
    audioSettings.hidden=ai.hidden=!models.value;
    if(analyse.disabled)message('Für große Videos bitte SRT oder VTT laden.');
    if(subs.files[0]&&subs.files[0].size<=2000000)try{
      cues=subdivide(readCues(await subs.files[0].text(),media.duration));
    }catch(error){message(error.message,true)}
    suggestions();paint();offer();
  },'Video wird geladen …');
  length.onchange=suggestions;
  slider.oninput=()=>{
    const t=Math.min(Number(slider.value),Math.max(0,media.duration-1));
    jump(t,Math.min(media.duration,t+Number(length.value)));
  };
  start.onchange=end.onchange=()=>{
    stop();try{const range=valid();jump(range.start,range.end);message()}catch(error){message(error.message,true)}
  };
  for(const field of [position,fit,placement,captions,sound])field.onchange=()=>{
    position.disabled=fit.value==='full';media.muted=!sound.firstChild.checked;paint();
  };
  async function analyseAudio(){
    await run(async()=>{
      stop();track??=await speechTrack(sourceFile,media.duration);suggestions();
    },'Tonspur lokal analysieren …');
  }
  async function cancellable(label,work){
    await run(async()=>{
      stop();
      operation=new AbortController();cancel.hidden=false;
      try{await work(operation.signal)}
      catch(e){if(operation.signal.aborted)message('Abgebrochen.');else throw e}
      finally{operation=null;cancel.hidden=true}
    },label);
  }
  function transcribe(){
    const n=Math.ceil(media.duration/speechBlock);
    if(!confirm('Tonspur mit '+models.value+' an OpenAI senden? Bis zu '+n+' kostenpflichtige Anfragen. Vorhandene Untertitel werden nach Erfolg ersetzt.'))return;
    return cancellable('Tonspur extrahieren …',async signal=>{
      const headers={...modelHeader(models),...brands.headers()};
      track??=await speechTrack(sourceFile,media.duration);
      const result=await transcribeVideo(track.mono,{signal,headers,progress:(i,total)=>message('Transkription '+i+' von '+total+' …')});
      signal.throwIfAborted();cues=result.cues;approximate=result.approximate;
      suggestions();message(cues.length+' Untertitel erstellt.');
    });
  }
  function make(){
    return cancellable('Video wird erstellt …',async signal=>{
      const edit=valid();
      const result=await renderClip(source,edit,signal,r=>message('Video · '+Math.round(r*100)+' %'));
      signal.throwIfAborted();
      resetExport();exportURL=URL.createObjectURL(result.file);
      const entries=clipCues(cues,edit.start,edit.end);
      if(!channels?.length)channels=await loadStudioChannels();
      opener.hidden=workspace.hidden=true;
      const output=node('div','clip-output');
      const movie=node('video');movie.src=exportURL;movie.controls=true;movie.playsInline=true;
      const details=node('div','clip-form');
      const name=input('clip-title',sourceFile.name.replace(/\.[^.]+$/,'').slice(0,100)+' · '+stamp(edit.start).slice(0,8),'Titel',120);
      const copy=input('clip-text',entries.map(c=>c.text).join(' ').slice(0,2000).toWellFormed(),'Beitragstext',4000,4);
      const alt=input('clip-alt','','Was ist zu sehen?',2000,2);
      const buttons=node('div','ed-actions');
      for(const c of channels.filter(c=>c.enabled)){
        const control=action(c.name,()=>control.setAttribute('aria-pressed',String(control.getAttribute('aria-pressed')!=='true')));
        control.dataset.network=c.id;
        control.setAttribute('aria-pressed',String(selected.includes(c.id)));buttons.append(control);
      }
      const links=node('div','ed-actions');
      links.append(download('Video laden',exportURL,result.file.name));
      if(entries.length){
        subtitleURL=URL.createObjectURL(new Blob([asVtt(cues,edit.start,edit.end)],{type:'text/vtt'}));
        links.append(download('WebVTT laden',subtitleURL,'untertitel.vtt'));
      }
      details.append(field('Titel',name),field('Beitrag',copy),field('Videobeschreibung',alt),buttons,links);
      output.append(movie,details);main.append(output);main.scrollTop=0;
      const id=newStudioDraftId();
      const back=action('Weiter schneiden',()=>{
        movie.pause();output.remove();opener.hidden=workspace.hidden=false;offer();message();
      },'edit');
      const save=action('Entwurf speichern',()=>run(async()=>{
        const networks=[...buttons.querySelectorAll('[aria-pressed=true]')].map(b=>b.dataset.network);
        if(!networks.length||!alt.value.trim())throw Error('Kanal und Videobeschreibung ergänzen.');
        await saveStudioDraft({id,file:result.file,title:name.value.trim(),caption:copy.value.trim(),channels:networks,altText:alt.value.trim()});
        const link=node('a','ed-source','Entwurf öffnen');link.href='/#drafts?post='+encodeURIComponent(id);
        save.replaceWith(link);
        for(const c of details.querySelectorAll('input,textarea,button'))c.disabled=true;
        message('Als Entwurf gespeichert.');
        if(brands.id)try{await brands.bind([id],brands.id,false)}catch{message('Gespeichert. Marke im Entwurf prüfen.',true)}
      },'Entwurf speichern …'),'archive','primary');
      tools.append(back,save);
      message(tenths(result.duration)+' Sek. · 720 × 1280');
    });
  }
  void fetch('/api/ai/status',{cache:'no-store',redirect:'error'}).then(r=>r.json()).then(data=>{
    showModels(models,data,'transcribe');
    audioSettings.hidden=ai.hidden=!models.value;
  }).catch(()=>{audioSettings.hidden=ai.hidden=true});
}
