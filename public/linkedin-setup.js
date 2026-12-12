/** Informational setup only. No OAuth link, request, credential or readiness mutation. */
function freeze(value){if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}
export const LINKEDIN_SETUP_DATA=freeze({
  provider:'linkedin',
  title:'LinkedIn einrichten',
  summary:'Für persönliche LinkedIn-Profile.',
  steps:[
    {
      id:'account',title:'Persönliches Konto wählen',
      description:'Die Freigabe erteilst du bei LinkedIn für dein persönliches Konto.',
      details:['Unternehmensseiten kannst du danach mit der Community Management API freigeben.'],
      links:[{label:'Anmeldung mit LinkedIn erklärt',url:'https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2'}]
    },
    {
      id:'app',title:'LinkedIn-App vorbereiten',
      description:'Aktiviere „Sign In with LinkedIn using OpenID Connect“ und „Share on LinkedIn“.',
      details:['Erforderliche Berechtigungen sind openid, profile und w_member_social.','Registriere die Rückkehradresse der privaten HTTPS-Site exakt.'],
      links:[{label:'Persönliche Beitragsberechtigung',url:'https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/share-on-linkedin'},{label:'Web-Anmeldung einrichten',url:'https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow'}]
    },
    {
      id:'verify',title:'Sicher verbinden',
      description:'Hinterlege die Schlüssel in der geschützten Serverkonfiguration und prüfe die Rückkehr in derselben Site-Sitzung.',
      details:['Takt prüft die LinkedIn-Antwort und bestätigt die verschlüsselte Speicherung. Erst dann erscheint „Verbunden“.'],
      links:[{label:'Zugriffslaufzeit und Refresh-Grenzen',url:'https://learn.microsoft.com/en-us/linkedin/shared/authentication/programmatic-refresh-tokens'}]
    }
  ],
  callbackPath:'/api/providers/linkedin/oauth/callback',
  limitations:['Der Versand öffentlicher Textbeiträge erfordert ein verbundenes Profil und die Freischaltung auf dem Server.','Nach Ablauf kannst du dich erneut bei LinkedIn anmelden. Eine automatische Erneuerung ist noch nicht verfügbar.','Lokales Trennen entfernt den Zugriff aus Takt, widerruft aber nicht automatisch die LinkedIn-Freigabe.']
});
