/** Static guidance for planning and the separate Meta connection. */
function freeze(value){if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;}
export const INSTAGRAM_SETUP=freeze({
  provider:'instagram',
  title:'Facebook und Instagram vorbereiten',
  summary:'Instagram steht als Planungsziel bereit. Für den manuellen Versand auf der eingerichteten Site nutzt Takt eine gemeinsame Meta-Verbindung mit einer Facebook-Seite.',
  steps:[
    {id:'professional-account',title:'Facebook-Seite und Instagram-Profikonto festlegen',
      description:'Für Facebook reicht die eingerichtete Seite. Verbinde für Instagram das gewünschte Business- oder Creator-Konto mit dieser Seite.',
      details:['Das Facebook-Konto, mit dem du die App autorisierst, braucht Zugriff auf die betreffende Seite. Für Instagram zeigt Takt das von Meta bestätigte Profikonto an.'],
      links:[{label:'Voraussetzungen für Instagram mit Facebook Login',url:'https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login/get-started'}]},
    {id:'meta-app',title:'Meta-App und Berechtigungen einrichten',
      description:'Richte Facebook Login für Unternehmen in deiner Meta-App ein. Die App-Konfiguration und Geheimnisse gehören in die Server-Einrichtung.',
      details:['Meta verlangt passende Berechtigungen für Seitenzugriff und Veröffentlichung. Für andere Konten kann zusätzlich eine App-Prüfung erforderlich sein. Takt zeigt die verfügbare Freigabe auf der Meta-Verbindungsseite an.'],
      links:[{label:'Facebook Login für Unternehmen',url:'https://developers.facebook.com/documentation/facebook-login/facebook-login-for-business/'}]},
    {id:'authorize-and-verify',title:'Zugriff bestätigen und Beitrag prüfen',
      description:'Autorisiere den Zugriff bei Facebook. Prüfe anschließend Seite, Instagram-Konto und Inhalt in der Takt-Vorschau.',
      details:['Die Meta-Verbindung steht nur für den eingerichteten Inhaber der Site bereit. Instagram-Beiträge benötigen ein gespeichertes JPG-Bild. Für Facebook-Seiten unterstützt die Ansicht Text sowie JPG und PNG.'],
      links:[{label:'Veröffentlichen auf Facebook-Seiten',url:'https://developers.facebook.com/documentation/pages-api/posts'},{label:'Veröffentlichen auf Instagram',url:'https://developers.facebook.com/documentation/instagram-platform/content-publishing'}]}
  ],
  callbackPath:null,
  limitations:['Kalendertermine für Instagram und Facebook dienen der Planung. Im lokalen Prototyp ist die Meta-Verbindung nicht verfügbar. Auf der eingerichteten Site löst erst deine ausdrückliche Bestätigung einen Versand aus.']
});

const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderInstagramSetup(){
  const guide=INSTAGRAM_SETUP;
  return `<section class="instagram-setup-guide" aria-label="${escape(guide.title)}"><h3>${escape(guide.title)}</h3><p>${escape(guide.summary)}</p><ol class="connection-steps">${guide.steps.map(step=>`<li><strong>${escape(step.title)}</strong><p>${escape(step.description)}</p><details class="instagram-setup-technical"><summary>Details zu „${escape(step.title)}“</summary><ul>${step.details.map(detail=>`<li>${escape(detail)}</li>`).join('')}</ul>${step.links.map(link=>`<p><a href="${escape(link.url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${escape(link.label)}</a></p>`).join('')}</details></li>`).join('')}</ol>${guide.limitations.map(note=>`<p class="connection-purpose">${escape(note)}</p>`).join('')}</section>`;
}
