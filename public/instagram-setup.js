/** Static guidance, not a status source, credential form or OAuth controller.
 * callbackPath is intentionally null: no Instagram callback route is integrated.
 */
function freeze(value){if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;}
export const INSTAGRAM_SETUP=freeze({
  provider:'instagram',
  title:'Instagram vorbereiten',
  summary:'Instagram steht als Planungsziel bereit. Die technische Kontoverbindung und der Versand befinden sich in Vorbereitung.',
  steps:[
    {id:'professional-account',title:'Professionelles Konto wählen',
      description:'Wähle das Instagram-Business- oder Creator-Konto, das du später mit Takt verbinden möchtest.',
      details:['Diese Vorbereitung nutzt Instagram Login. Ein persönliches Standardkonto ist dafür nicht vorgesehen.','Ein Profilname oder Demo-Kanal im Kalender bestätigt keine Kontoverbindung. Die Identität muss später direkt bei Instagram geprüft werden.'],
      links:[{label:'Instagram Login bei Meta',url:'https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login'}]},
    {id:'meta-app',title:'Meta-App und Einrichtung prüfen',
      description:'Prüfe in Meta, ob deine App für Instagram Login und die erforderlichen Berechtigungen eingerichtet ist.',
      details:['Für die künftige Verbindung sind die Instagram-App-ID und die Berechtigungen instagram_business_basic und instagram_business_content_publish vorgesehen. Verwende die zur Instagram-App gehörenden Zugangsdaten.','Für eigene oder verwaltete Testkonten und weitere Nutzer gelten unterschiedliche Access-Level. Prüfe den App- und Reviewstatus in Meta.','Die Rücksprungadresse wird mit der technischen Verbindung bereitgestellt. App-Secrets und Tokens gehören in den serverseitigen Geheimnisspeicher.'],
      links:[{label:'App- und Login-Anforderungen',url:'https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login'}]},
    {id:'authorize-and-verify',title:'Konto später bewusst freigeben',
      description:'Autorisiere das gewählte Konto bei Instagram, sobald die technische Verbindung bereitsteht.',
      details:['In Takt kannst du bereits kanalbezogene Texte, Medien und Termine für Instagram vorbereiten.','Ein Versand über die Instagram-API benötigt eine bestätigte Kontoautorisierung, die entsprechende Berechtigung und eine für Meta geeignete Medienübergabe.'],
      links:[{label:'Offizieller Publishing-Ablauf',url:'https://developers.facebook.com/documentation/instagram-platform/content-publishing'}]}
  ],
  callbackPath:null,
  limitations:['Kalendertermine für Instagram dienen der Planung. Eine Live-Verbindung und Veröffentlichung über Takt sind aktuell nicht verfügbar.']
});

const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/** Optional pure renderer; the integrator can use the same data in its shared renderer.
 * No arbitrary data/HTML/URLs are accepted and no listeners/network calls are installed.
 */
export function renderInstagramSetup(){
  const guide=INSTAGRAM_SETUP;
  return `<section class="instagram-setup-guide" aria-label="${escape(guide.title)}"><h3>${escape(guide.title)}</h3><p>${escape(guide.summary)}</p><ol class="connection-steps">${guide.steps.map(step=>`<li><strong>${escape(step.title)}</strong><p>${escape(step.description)}</p><details class="instagram-setup-technical"><summary>Details zu „${escape(step.title)}“</summary><ul>${step.details.map(detail=>`<li>${escape(detail)}</li>`).join('')}</ul>${step.links.map(link=>`<p><a href="${escape(link.url)}" target="_blank" rel="noopener noreferrer">${escape(link.label)}</a></p>`).join('')}</details></li>`).join('')}</ol>${guide.limitations.map(note=>`<p class="connection-purpose">${escape(note)}</p>`).join('')}</section>`;
}
