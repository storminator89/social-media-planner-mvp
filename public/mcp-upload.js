import {createPlannerClient} from './data-client/client.mjs';

const element=id=>document.getElementById('mcp-'+id);
const form=element('upload');
const status=element('result');
const address=new URL('/mcp',location.origin);
element('url').textContent=address.href;
if(['localhost','127.0.0.1','[::1]'].includes(address.hostname)){
  element('url').parentElement.nextElementSibling.textContent='Lokale API · Bearer-Schlüssel erforderlich';
}
const fileInput=element('file');
const preview=element('preview');
const picker=fileInput.closest('.mcp-picker');
const maxBytes=20*1024*1024;
const fileHint='JPG, PNG, WebP, MP4 oder WebM · bis 20 MiB';
let previewUrl;
function clearPreview(){
  preview.replaceChildren();
  if(previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl=undefined;
}
function previewFile(file){
  clearPreview();
  if(!file?.size || file.size>maxBytes || !fileInput.accept.split(',').includes(file.type)) return;
  const video=file.type.startsWith('video/');
  const media=document.createElement(video?'video':'img');
  if(video){
    media.muted=true;
    media.playsInline=true;
    media.preload='metadata';
  } else media.alt='';
  previewUrl=URL.createObjectURL(file);
  media.addEventListener('error',()=>{if(media.parentNode===preview) clearPreview();},{once:true});
  media.src=previewUrl;
  preview.append(media);
}
// The native input covers the drop area. Choosing or dropping a file only
// renders a local object URL, the existing explicit submit uploads it.
fileInput.addEventListener('dragover',()=>picker.classList.add('dragging'));
for(const name of ['drop','dragleave','dragend'])fileInput.addEventListener(name,()=>picker.classList.remove('dragging'));
fileInput.addEventListener('change',()=>{
  const file=fileInput.files[0];
  previewFile(file);
  element('name').textContent=file?.name||'Bild oder Video wählen';
  element('ready').hidden=true;
  status.textContent=file&&(!file.size||file.size>maxBytes)?'Bitte eine Datei bis 20 MiB wählen.':fileHint;
});
form.addEventListener('reset',clearPreview);
form.addEventListener('submit',async event=>{
  event.preventDefault();
  const file=element('file').files[0];
  const alt=element('alt').value.trim();
  element('ready').hidden=true;
  if(!file||!alt){status.textContent='Datei und Beschreibung fehlen.';return;}
  if(!file.size||file.size>maxBytes){status.textContent='Bitte eine Datei bis 20 MiB wählen.';return;}
  for(const field of form.elements)field.disabled=true;
  status.textContent='Wird hochgeladen …';
  try{
    const media=await createPlannerClient().uploadMedia(file,alt);
    const kind=file.type.startsWith('video/')?'einen Short':'einen Bildbeitrag';
    element('prompt').textContent='Erstelle in Takt '+kind+' als Entwurf mit der Medien-ID '+media.id+'. Frage mich nach Text und Kanälen, falls sie fehlen.';
    status.textContent=media.filename+' · Gespeichert';
    element('ready').hidden=false;
    form.reset();
    element('name').textContent='Bild oder Video wählen';
  }catch(error){
    status.textContent=error.status?error.message:'Upload unbestätigt. Bitte prüfe die Mediathek.';
  }finally{
    for(const field of form.elements)field.disabled=false;
  }
});
