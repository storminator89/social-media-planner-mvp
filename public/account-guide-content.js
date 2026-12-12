// Static operator guidance only. The server's readiness checks decide which
// actions are available. These names cover login and direct delivery.
function entry(account,delivery,keys,help) {
  return Object.freeze({account,delivery,keys:Object.freeze(keys),help});
}

const social=['TAKT_SITE_ID','TAKT_SITE_ORIGIN','TAKT_SOCIAL_KEYRING_JSON'];
const metaLogin=['TAKT_META_ENABLED','TAKT_META_CONFIGURATION','TAKT_META_APP_SECRET','TAKT_META_KEYRING_JSON'];
const instagramDelivery='Ein JPG bis 2 MiB für den Feed oder ein MP4 bis 8 MiB als Reel.';
const instagramPublishing=['TAKT_META_PUBLISHING_ENABLED','TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED'];

const viaFacebook=entry(
  'Instagram-Profikonto (Business oder Creator), verknüpft mit einer Facebook-Seite, auf der du posten darfst.',
  instagramDelivery,
  [...metaLogin,...instagramPublishing],
  'https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login/get-started'
);

const guides=new Map([
  ['instagram',entry(
    'Instagram-Profikonto (Business oder Creator). Du brauchst keine Facebook-Seite.',
    instagramDelivery,
    [...social,'TAKT_INSTAGRAM_LOGIN_ENABLED','TAKT_INSTAGRAM_CLIENT_ID','TAKT_INSTAGRAM_CLIENT_SECRET',
      'TAKT_META_ENABLED',...instagramPublishing],
    'https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started/'
  )],
  ['facebook',entry(
    'Facebook-Seite, auf der du Beiträge erstellen darfst.',
    'Bis zu 5.000 Zeichen und optional ein JPG oder PNG bis 2 MiB.',
    [...metaLogin,'TAKT_META_PUBLISHING_ENABLED'],
    'https://developers.facebook.com/documentation/facebook-login/facebook-login-for-business/'
  )],
  ['linkedin',entry(
    'Persönliches LinkedIn-Profil. Die App benötigt „Share on LinkedIn“.',
    'Öffentlicher Text bis 3.000 Zeichen. Für Unternehmensseiten und Medien nutze die manuelle Übergabe.',
    ['TAKT_LINKEDIN_ENABLED','TAKT_LINKEDIN_CONFIGURATION','TAKT_LINKEDIN_CLIENT_SECRET',
      'TAKT_TOKEN_KEYRING_JSON','TAKT_LINKEDIN_PUBLISHING_ENABLED'],
    'https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/share-on-linkedin'
  )],
  ['bluesky',entry(
    'Bei Bluesky gehostetes Konto mit Anmeldung über bsky.social. Ein eigener Handle ist möglich.',
    'Öffentlicher Beitrag mit bis zu 300 Zeichen und bis zu vier Bildern mit Alternativtext.',
    ['TAKT_BLUESKY_SITE_ORIGIN','TAKT_BLUESKY_OAUTH_ENABLED','TAKT_BLUESKY_KEYRING_JSON',
      'TAKT_BLUESKY_OAUTH_PUBLISHING_ENABLED'],
    'https://atproto.com/specs/oauth'
  )],
  ['mastodon',entry(
    'Konto auf kanoa.de. Gib Profil und Schreibzugriff getrennt für dasselbe Konto frei.',
    'Text bis 500 Zeichen einschließlich Inhaltswarnung.',
    ['TAKT_MASTODON_ENABLED','TAKT_MASTODON_OWNER_ID','TAKT_MASTODON_CONFIGURATION',
      'TAKT_MASTODON_KEYRING_JSON','TAKT_MASTODON_PUBLISHING_ENABLED'],
    'https://docs.joinmastodon.org/methods/oauth/'
  )],
  ['threads',entry(
    'Threads-Profil. Vor der App-Freigabe durch Meta können nur eingetragene Tester posten.',
    'Text bis 500 Zeichen. Emojis können mehrfach zählen.',
    [...social,'TAKT_THREADS_CLIENT_ID','TAKT_THREADS_CLIENT_SECRET','TAKT_THREADS_PUBLISHING_ENABLED'],
    'https://developers.facebook.com/documentation/threads/get-started/get-access-tokens-and-permissions/'
  )],
  ['tiktok',entry(
    'TikTok-Konto und eine von TikTok für Video-Uploads genehmigte App.',
    'Ein MP4 oder WebM bis 8 MiB ins TikTok-Postfach. Dort veröffentlichst du selbst.',
    [...social,'TAKT_TIKTOK_CLIENT_ID','TAKT_TIKTOK_CLIENT_SECRET','TAKT_TIKTOK_MEDIA_ORIGIN',
      'TAKT_TIKTOK_UPLOAD_ENABLED'],
    'https://developers.tiktok.com/docs/en/content-posting-api-get-started-upload-content'
  )],
  ['pinterest',entry(
    'Eigene öffentliche Pinnwand. Zur App-Registrierung braucht der Betreiber ein Geschäftskonto.',
    'Ein Bild-Pin mit einem JPG oder PNG bis 2 MiB.',
    [...social,'TAKT_PINTEREST_CLIENT_ID','TAKT_PINTEREST_CLIENT_SECRET','TAKT_PINTEREST_PUBLISHING_ENABLED'],
    'https://developers.pinterest.com/docs/getting-started/connect-app/'
  )],
  ['reddit',entry(
    'Reddit-Konto mit Schreibrecht in einer öffentlichen Community. Reddit muss den API-Zugriff genehmigen.',
    'Textbeitrag mit Titel. Prüfe die Regeln der Community und wähle bei Bedarf einen Flair.',
    [...social,'TAKT_REDDIT_CLIENT_ID','TAKT_REDDIT_CLIENT_SECRET','TAKT_REDDIT_USER_AGENT',
      'TAKT_REDDIT_PUBLISHING_ENABLED'],
    'https://support.reddithelp.com/hc/en-us/articles/16160319875092-Reddit-Data-API-Wiki'
  )],
  ['x',entry(
    'X-Konto. Die optionale Profilabfrage über die X-API kann kostenpflichtig sein.',
    'Kostenlose Textübergabe an den X-Editor. Du veröffentlichst direkt in X.',
    ['TAKT_X_ENABLED','TAKT_X_CONFIGURATION','TAKT_X_CLIENT_SECRET','TAKT_X_KEYRING_JSON','TAKT_X_ACCESS_POLICY'],
    'https://docs.x.com/x-api/getting-started/pricing'
  )],
  ['youtube',entry(
    'Google-Konto mit YouTube-Kanal. Takt merkt sich den zuerst bestätigten Kanal.',
    'MP4 oder WebM bis 8 MiB. Öffentliche und ungelistete Uploads brauchen eine zusätzliche Freigabe.',
    ['TAKT_YOUTUBE_ENABLED','TAKT_YOUTUBE_CONFIGURATION','TAKT_YOUTUBE_CLIENT_SECRET',
      'TAKT_TOKEN_KEYRING_JSON','TAKT_YOUTUBE_PRIVATE_UPLOAD_ENABLED'],
    'https://developers.google.com/identity/protocols/oauth2/web-server'
  )]
]);

export function guideContent(id,route='direct') {
  if(route==='facebook'&&id==='instagram')return viaFacebook;
  return route==='direct'?guides.get(id)??null:null;
}
