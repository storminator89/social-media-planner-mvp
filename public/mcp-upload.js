import {createPlannerClient} from './data-client/client.mjs';

const element=id=>document.getElementById('mcp-'+id);
const form=element('upload');
const status=element('result');
const address=new URL('/mcp',location.origin);
element('url').textContent=address.href;
if(['localhost','127.0.0.1','[::1]'].includes(address.hostname)){
  element('url').parentElement.nextElementSibling.textContent='Lokale API · Bearer-Schlüssel erforderlich';
}
element('file').addEventListener('change',()=>{
  element('name').textContent=element('file').files[0]?.name||'Bild oder Video wählen';
  element('ready').hidden=true;
  status.textContent='JPG, PNG, WebP, MP4 oder WebM · bis 20 MiB';
});
form.addEventListener('submit',async event=>{
  event.preventDefault();
  const file=element('file').files[0];
  const alt=element('alt').value.trim();
  element('ready').hidden=true;
  if(!file||!alt){status.textContent='Datei und Beschreibung fehlen.';return;}
  if(!file.size||file.size>20*1024*1024){status.textContent='Bitte eine Datei bis 20 MiB wählen.';return;}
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
