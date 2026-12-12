/** Public instructions only. No status authority, grant, runtime configuration or transport. */
function freeze(value){
  for(const child of Object.values(value))if(child!==null&&typeof child==='object')freeze(child);
  return Object.freeze(value);
}
export const X_SETUP_DATA=freeze({
  provider:'x',
  title:'X einrichten',
  summary:'Poste ohne X-API-Kosten über „Zum Versand“ → „Text in X öffnen“. Prüfe das aktive Konto und veröffentliche in X. Medien fügst du dort selbst hinzu.',
  steps:[
    {
      id:'access-and-costs',
      title:'Zugang und Kosten klären',
      description:'Das Profil in Takt ist optional. Schon die Kontoprüfung kann Gebühren verursachen und erfordert eine Kostenfreigabe.',
      details:[
        'X rechnet die API nach Nutzung ab. Auch eine Kontoabfrage zur Verifikation kann kostenpflichtig sein.',
        'Die maßgeblichen Preise stehen in der X Developer Console. Guthaben, Sonderkonditionen und ein bestehendes Kostenlimit sind hier nicht geprüft.',
        'Diese Anleitung kauft keine Credits und aktiviert weder automatische Aufladung noch kostenpflichtige API-Aufrufe.'
      ],
      links:[{label:'Aktuelle X-API-Preise ansehen',url:'https://docs.x.com/x-api/getting-started/pricing'}]
    },
    {
      id:'secure-server-setup',
      title:'Profilzugriff einrichten',
      description:'Der Betreiber richtet die X-App, die Rückkehradresse und das Kostenlimit ein.',
      details:[
        'Registriere eine serverseitige Web-App mit OAuth 2.0 und PKCE S256. Die bei X registrierte Rücksprungadresse muss exakt zum geprüften Planer passen.',
        'Der Betreiber gibt die App, den Arbeitsbereich, die verschlüsselte Speicherung und mögliche API-Kosten auf dem Server frei.',
        'Client-Secrets und Tokens bleiben auf dem Server.'
      ],
      links:[{label:'Offizielle X-OAuth-Anleitung lesen',url:'https://docs.x.com/fundamentals/authentication/oauth-2-0/authorization-code'}]
    },
    {
      id:'authorize-account',
      title:'Profil verbinden',
      description:'Wähle „Mit X verbinden“ und prüfe die Berechtigungen bei X.',
      details:[
        'Der Standardzugang verwendet tweet.read und users.read zur Kontoprüfung. Bei einer individuellen Serverintegration können weitere Rechte angefragt werden. Prüfe die angezeigten Rechte bei X.',
        'Der Betreiber kann offline.access für eine manuelle Erneuerung anfordern. Dieses Recht wird dir bei X angezeigt.',
        'Eine Verbindung darf erst nach erfolgreicher serverseitiger Kontoprüfung und geprüftem Lesen der gespeicherten Verbindung erscheinen. Abbruch oder unklarer Ausgang ist keine bestätigte Verbindung.'
      ],
      links:[]
    }
  ],
  callbackPath:null,
  limitations:[
    'Die Schritte sind eine Anleitung, keine Bestätigung einer abgeschlossenen Einrichtung.',
    'Die Profilverknüpfung erlaubt keinen Direktversand aus Takt. Das aktive Konto im X-Editor kann abweichen.',
    'Diese Ansicht nimmt keine Passwörter, Client-Secrets, Tokens oder Zahlungsdaten entgegen.'
  ]
});

function escape(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
/** Optional static rendering. The host owns expansion/focus and authoritative status. */
export function renderXSetup(){
  const data=X_SETUP_DATA;
  return `<section class="x-setup" aria-labelledby="x-setup-title"><h3 id="x-setup-title">${escape(data.title)}</h3><p>${escape(data.summary)}</p><ol class="connection-steps">${data.steps.map(step=>`<li><strong>${escape(step.title)}</strong><p>${escape(step.description)}</p></li>`).join('')}</ol><details class="connection-details x-setup-technical"><summary>Technik, Berechtigungen und Kosten ansehen<span aria-hidden="true">⌄</span></summary><div class="connection-details-body">${data.steps.map(step=>`<h4>${escape(step.title)}</h4>${step.details.map(detail=>`<p>${escape(detail)}</p>`).join('')}${step.links.map(link=>`<p><a href="${escape(link.url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${escape(link.label)} (neuer Tab)</a></p>`).join('')}`).join('')}</div></details><p>${data.limitations.map(escape).join(' ')}</p></section>`;
}
