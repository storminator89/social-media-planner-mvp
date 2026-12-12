import {createLinkedInConnectionClient} from './linkedin-connection.js';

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
api.load().then(({stage,blockerCodes})=>{
  if(stage==='not_configured'&&blockerCodes.includes('PRIVATE_APP_REQUIRED'))return edit();
  if(stage==='ready'){
    feedback.textContent='App-Daten gespeichert.';
    login.hidden=change.hidden=false;
  }else{
    feedback.textContent=stage==='linked'?'Persönliches Profil verbunden.':'Bitte Verbindung unter Konten prüfen.';
    byId('accounts').hidden=false;
  }
}).catch(()=>{feedback.textContent='Status nicht verfügbar. Bitte bei Takt anmelden und neu laden.';});
