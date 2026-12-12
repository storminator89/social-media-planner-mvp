// Offline fixture only. Keys, credentials, approvals and owner "alice" are synthetic.
// The caller supplies isolated DB and BUCKET bindings when running a test Worker.
export function exampleEnv(origin='https://planner.example',site='fixture-site') {
  const ownerId='alice';
  const context={siteId:site,siteOrigin:origin};
  const callback=provider=>origin+'/api/providers/'+provider+'/oauth/callback';
  const keyring=n=>JSON.stringify({activeKeyId:'k1',keys:{k1:btoa(String.fromCharCode(n).repeat(32))}});
  const x={siteId:site,clientId:'fixture_client_id',appConfigVersion:'v1',offlineAccess:true};
  return {
    TAKT_SITE_ID:site,
    TAKT_SITE_ORIGIN:origin,
    TAKT_TOKEN_KEYRING_JSON:keyring(1),
    TAKT_SOCIAL_KEYRING_JSON:keyring(2),
    TAKT_META_KEYRING_JSON:keyring(3),
    TAKT_MASTODON_KEYRING_JSON:keyring(4),
    TAKT_X_KEYRING_JSON:keyring(5),
    TAKT_BLUESKY_KEYRING_JSON:keyring(6),

    TAKT_META_ENABLED:'true',
    TAKT_META_PUBLISHING_ENABLED:'true',
    TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED:'true',
    TAKT_META_CONFIGURATION:JSON.stringify({...context,appId:'213456',loginConfigId:'765432',
      appConfigVersion:'1',apiVersion:'v26.0',redirectUri:callback('meta')}),
    TAKT_META_APP_SECRET:'fixture-facebook-secret',
    TAKT_INSTAGRAM_LOGIN_ENABLED:'true',
    TAKT_INSTAGRAM_CLIENT_ID:'91827364',
    TAKT_INSTAGRAM_CLIENT_SECRET:'fixture-instagram-secret',

    TAKT_LINKEDIN_ENABLED:'true',
    TAKT_LINKEDIN_PUBLISHING_ENABLED:'true',
    TAKT_LINKEDIN_CLIENT_SECRET:'fixture-linkedin-secret',
    TAKT_LINKEDIN_CONFIGURATION:JSON.stringify({...context,clientId:'fixture-client',accountType:'personal',
      appConfigVersion:'v1',redirectUri:callback('linkedin'),expectedIssuer:'https://www.linkedin.com/oauth',
      reviewedSiteIdentity:true,reviewedNonceContract:true,approvedPersonalAccount:true}),

    TAKT_YOUTUBE_ENABLED:'true',
    TAKT_YOUTUBE_PRIVATE_UPLOAD_ENABLED:'true',
    TAKT_YOUTUBE_PUBLIC_UPLOAD_ENABLED:'true',
    TAKT_YOUTUBE_CLIENT_SECRET:'fixture-youtube-secret',
    TAKT_YOUTUBE_CONFIGURATION:JSON.stringify({...context,clientId:'123456789012-fixture.apps.googleusercontent.com',
      accountType:'channel',appConfigVersion:'v1',redirectUri:callback('youtube'),expectedChannelId:'UC1234567890123456789012',
      reviewedSiteIdentity:true,reviewedGoogleWebContract:true,approvedTargetChannel:true,reviewedCloudUploadContract:true}),

    TAKT_BLUESKY_SITE_ORIGIN:origin,
    TAKT_BLUESKY_OAUTH_ENABLED:'true',
    TAKT_BLUESKY_OAUTH_PUBLISHING_ENABLED:'true',

    TAKT_MASTODON_ENABLED:'true',
    TAKT_MASTODON_PUBLISHING_ENABLED:'true',
    TAKT_MASTODON_OWNER_ID:ownerId,
    TAKT_MASTODON_CONFIGURATION:JSON.stringify({...context,instance:'https://kanoa.de'}),

    TAKT_THREADS_CLIENT_ID:'92817365',
    TAKT_THREADS_CLIENT_SECRET:'fixture-threads-secret',
    TAKT_THREADS_PUBLISHING_ENABLED:'true',
    TAKT_PINTEREST_CLIENT_ID:'92817366',
    TAKT_PINTEREST_CLIENT_SECRET:'fixture-pinterest-secret',
    TAKT_PINTEREST_PUBLISHING_ENABLED:'true',
    TAKT_REDDIT_CLIENT_ID:'91827367',
    TAKT_REDDIT_CLIENT_SECRET:'fixture-reddit-secret',
    TAKT_REDDIT_USER_AGENT:'web:takt.test:v1.0 (by /u/tester)',
    TAKT_REDDIT_PUBLISHING_ENABLED:'true',
    TAKT_TIKTOK_CLIENT_ID:'fixture-client',
    TAKT_TIKTOK_CLIENT_SECRET:'fixture-tiktok-secret',
    TAKT_TIKTOK_MEDIA_ORIGIN:'https://media.example.org',
    TAKT_TIKTOK_UPLOAD_ENABLED:'true',

    TAKT_X_ENABLED:'true',
    TAKT_X_CLIENT_SECRET:'fixture-x-secret',
    TAKT_X_CONFIGURATION:JSON.stringify({...x,siteOrigin:origin,redirectUri:callback('x')}),
    TAKT_X_ACCESS_POLICY:JSON.stringify({...x,ownerId,profileAccess:true,storeCredentials:true,apiCostsApproved:true}),
  };
}
