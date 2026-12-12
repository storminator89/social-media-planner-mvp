import {createLinkedInConnectionClient,validateLinkedInAuthorization} from './linkedin-connection.js';

const byId=id=>document.getElementById(id);
const api=createLinkedInConnectionClient();
const form=byId('setup'),secret=byId('secret'),feedback=byId('feedback');
const login=byId('login'),change=byId('change'),callback=byId('callback');
callback.value=location.origin+'/api/providers/linkedin/oauth/callback';
window.addEventListener('pagehide',()=>{secret.value='';});
byId('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(callback.value);byId('copy').textContent='Kopiert';}
  catch{callback.select();feedback.textContent='Markierte Adresse kopieren.';}
};
function edit(){
  login.hidden=change.hidden=true;
  feedback.textContent='';
  form.hidden=false;
}
change.onclick=edit;
async function connect(){
  login.disabled=change.disabled=true;
  try{
    const attempt=await api.start();
    location.assign(attempt.authorizationUrl);
  }catch{
    feedback.textContent='Anmeldung konnte nicht gestartet werden. Bitte erneut versuchen.';
    login.hidden=change.hidden=false;
    login.disabled=change.disabled=false;
  }
}
login.onclick=connect;
form.onsubmit=async event=>{
  event.preventDefault();
  const submit=form.querySelector('button[type=submit]');
  if(submit.disabled)return;
  submit.disabled=true;
  const body=JSON.stringify({clientId:byId('client').value.trim(),clientSecret:secret.value.trim()});
  secret.value='';
  feedback.textContent='Wird verschlüsselt gespeichert …';
  try{
    const response=await fetch('/api/providers/linkedin/private-setup',{method:'POST',body,cache:'no-store',
      credentials:'same-origin',redirect:'error',headers:{'Content-Type':'application/json','X-Planner-Request':'1'}});
    if(!response.ok||!(await response.json()).saved){
      feedback.textContent=response.status===409?'Profil bereits verbunden. Bitte unter Konten prüfen.':
        response.status===400?'Bitte Client ID und Secret prüfen.':'Einrichtung nicht bestätigt. Bitte Seite neu laden.';
      return;
    }
    form.hidden=true;
    feedback.textContent='Weiter zu LinkedIn …';
    await connect();
  }catch{feedback.textContent='Speicherung unklar. Bitte Seite neu laden.';}
  finally{submit.disabled=false;}
};
async function pageAccess(action){
  const response=await fetch('/api/providers/linkedin/oauth/pages',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{'Content-Type':'application/json','X-Planner-Request':'1'},body:JSON.stringify({action})});
  if(!response.ok)throw Error();
  return response.json();
}
async function showPages(){
  const add=byId('pages'),remove=byId('remove-pages');
  const help='Prüfe in der LinkedIn-App die Freigabe der Community Management API und deine Seitenrolle.';
  add.onclick=async()=>{
    add.disabled=true;
    try{
      const attempt=validateLinkedInAuthorization(await pageAccess('connect'),{pages:true});
      location.assign(attempt.authorizationUrl);
    }catch{feedback.textContent='Seitenfreigabe nicht gestartet. '+help;add.disabled=false;}
  };
  remove.onclick=async()=>{
    if(!confirm('Seitenzugriff in Takt entfernen? Geplante Seitenbeiträge können dann nicht versendet werden.'))return;
    remove.disabled=true;
    try{
      if(!(await pageAccess('disconnect')).disconnected)throw Error();
      history.replaceState(null,'','/linkedin.html');
      location.reload();
    }catch{feedback.textContent='Trennung nicht bestätigt.';remove.disabled=false;}
  };
  try{
    const response=await fetch('/api/providers/linkedin/publishing/pages',{credentials:'same-origin',redirect:'error',cache:'no-store'});
    if(!response.ok){remove.hidden=response.status!==409;throw Error();}
    const {connected,pages}=await response.json();
    add.hidden=connected;
    remove.hidden=!connected;
    byId('send-page').hidden=!pages.length;
    if(connected)feedback.textContent=pages.length?'Verbunden · '+pages.map(p=>p.name).join(', '):'Keine freigegebene Seite gefunden. '+help;
    else if(location.hash==='#pages-failed')feedback.textContent='Seitenzugriff nicht bestätigt. '+help;
    else if(location.hash==='#pages-different')feedback.textContent='Bitte mit demselben LinkedIn-Profil anmelden.';
    else if(location.hash==='#pages-cancelled')feedback.textContent='Seitenfreigabe abgebrochen.';
    else feedback.textContent='Profil verbunden. Für Seiten benötigt deine App die Community Management API.';
  }catch{feedback.textContent='Seiten konnten nicht geladen werden. '+help;}
}
async function confirmProfile(hash,pages){
  async function send(action){
    const response=await fetch(pages?'/api/providers/linkedin/oauth/pages/profile':'/api/providers/linkedin/oauth/profile',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
      headers:{'Content-Type':'application/json','X-Planner-Request':'1'},body:JSON.stringify({hash,action})});
    if(!response.ok)throw Error();
    return response.json();
  }
  const failed=()=>{
    feedback.textContent='Bestätigung nicht verfügbar. Bitte den Kontostatus prüfen und bei Bedarf neu verbinden.';
    byId('accounts').hidden=false;
    byId('review').hidden=true;
  };
  try{
    const profile=await send('inspect');
    if(!profile.name||!profile.subject)throw Error();
    feedback.textContent=pages?'Seitenzugriff mit diesem Profil bestätigen?':'Ist das dein persönliches LinkedIn-Profil?';
    byId('profile').textContent=profile.name;
    byId('subject').textContent='Profil-ID · '+profile.subject;
    byId('review').hidden=false;
    for(const action of ['accept','cancel'])byId(action).onclick=async()=>{
      byId('accept').disabled=byId('cancel').disabled=true;
      try{
        const result=await send(action);
        if(result.linked!==(action==='accept'))throw Error();
        if(pages){
          history.replaceState(null,'',result.linked?'#pages-linked':'#pages-cancelled');
          location.reload();
          return;
        }
        location.replace(result.linked?'/?linkedin=linked#connections':'/#connections');
      }catch{failed();}
    };
  }catch{failed();}
}
const review=/^#(page-)?review=([a-f0-9]{64})$/.exec(location.hash);
if(review)void confirmProfile(review[2],!!review[1]);
else api.load().then(({stage,blockerCodes})=>{
  if(stage==='not_configured'&&blockerCodes.includes('PRIVATE_APP_REQUIRED'))return edit();
  if(stage==='ready'){
    feedback.textContent='App-Daten gespeichert.';
    login.hidden=change.hidden=false;
  }else{
    if(stage==='linked')void showPages();
    feedback.textContent=stage==='linked'?'Persönliches Profil verbunden.':'Bitte Verbindung unter Konten prüfen.';
    byId('accounts').hidden=false;
  }
}).catch(()=>{feedback.textContent='Status nicht verfügbar. Bitte bei Takt anmelden und neu laden.';});
