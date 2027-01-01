import {designFormats} from '../workflows/design-formats.mjs';

// Configuration comes from the operator. A request can never choose a tenant,
// an upstream origin, an OAuth client or the storage bindings.
export const callbackPath = '/auth/google/callback';
// Only public stock identifiers can leave the sign-in page. These are
// catalogue entries, never a user's document ID, search term or URL.
const printedSubjects = [
  'ramenbowl burgerstack tacotime pizzaslice forkswirl fishbar sushipair baobox chefhat',
  'greenshop citrusbox avocadopair marketstand milklove wheatbundle cartdash giftprice gardencrate',
  'sailday mountainhut citypassport vancamp castletrip flyhigh palmview snowline snorkelbay',
  'catvinyl soundfruit beatsdeck mixplate micnight brasssolo rockstar pianotime',
  'silkface heelsup bagdrop scentpump goldring kicksole shadesclub freshcut',
  'racingwheel tabletennis goalboots roadrun rockhold heavybells yogaday skatelife',
  'cafetower breadrise italiancup gelatotime cakeparty pieclub macaronday filtercoffee pinkshake',
  'pixelhouse wheelpot knitcraft lightarch paintmix analogcam foldcrane workshopkit',
  'planboard liftoff robopal teamshake megaphone datacube letterpress trophywin',
  'rocketduck dinoplay littlepaws orcapool circuslion kitewind schoolbag longdog',
  'sunmask citrusbird pearbranch freshbunch sunflower pottedpal watercan butterflyfly',
  'filmshow discoball showbooth fizznight giftwrap fireworks stagemask paperlight',
].flatMap(row => row.split(' '));
const atelierSubjects = [
  'berrybasket cherrypair tomatovine youngcheese salmoncut asparagus pineland grapeharvest egghtile',
  'matchaswirl citrussoda bubblepop mintzero orchardjuice oatpack sparklewater peachtea',
  'roadster wheelcheck drillbit plumbers paintroller oakwork bikebench sparkwire',
  'heartcare dentalshine restmoon kneestride labmorn earecho forestspa medicalbag visionlens',
  'loungechair doorway couchsoft wallclock keyswing kitchencut linenlamp knottedrug',
  'bookforest spaceglass penciltip atomlab wordglobe capflight stackbooks origamicrane',
  'fluffywalk catsleep bunnyhop fishglobe coralpaws parakeet ponyfield honeyflight',
  'swanpair wovenband bowcake foldinvite lovebouquet bridecar toastpair ribbonkey',
  'campglow riverpaddle trailboot forestfox summitrope snowbird campkit funga trailfinder',
  'tramrail latekiosk skyroof museumsteps neonmovie trainstop cityferry nightbridge',
  'diceclub arcadehall chesswing dartboard bowlroll tablekick puzzleparty joystick',
  'sunroof windcoast plugride repairphone waterseed clothloop boxreturn roofgarden nightenergy'
].flatMap(row => row.split(' '));

// Only known public placements may extend a stock illustration URL.
// Keep the two catalogues separate rather than serializing every combination.
export const stockFormats = Object.freeze([
  ...designFormats.map(item => item.id),
  'motiv',
  'story-video',
  'kulisse'
]);
const atelierPaths = atelierSubjects.map(id => '/#designer?motiv=' + id);
export const hasStockScene = path => atelierPaths.includes(path);
const photoPaths = [
  'kaffeezeit', 'hofladen', 'laufrunde', 'radmacher', 'markttag', 'backstube',
  'bauatelier', 'projektteam', 'pilzpasta', 'apfelkiste', 'bergkaese', 'krustenbrot'
].map(id => '/#designer?foto=' + id);
const photoSeries = ['/#designer?foto=wochenkorb', '/#designer?foto=wochenblatt'];
export const isPhotoFormat = (path, format) =>
  (photoPaths.includes(path) && format === 'bild') ||
  ((photoPaths.includes(path) || photoSeries.includes(path)) && designFormats.some(item => item.id === format));

// Fixed read-only destinations. A push or bookmark can resume a screen
// without carrying post IDs, invite tokens or arbitrary URL data into OAuth.
export const plannerEntries = Object.freeze([
  '/#versandwarnungen',
  '/#home',
  '/#calendar',
  '/#list',
  '/#queue',
  '/#backlog',
  '/#ideas',
  '/#drafts',
  '/#media',
  '/#designer',
  '/#designer?collection=edition',
  '/#designer?collection=freistil',
  '/#designer?collection=themen',
  '/#designer?collection=illustrationen',
  '/#designer?collection=atelier',
  '/#designer?collection=fotografie',
  '/#designer?collection=ki',
  ...photoSeries,
  ...photoPaths,
  ...printedSubjects.map(id => '/#designer?motiv=' + id),
  ...atelierPaths,
  '/#archive',
  '/#insights',
  '/#connections'
]);
export const opaquePattern = /^[\w-]{43}$/;
export const invitationAge = 48 * 3600000;
export const loginAge = 10 * 60000;
export const idleAge = 2 * 3600000;
export const sessionAge = 12 * 3600000;

export function domainHost(origin) {
  if (typeof origin !== 'string' || origin.length > 261) return null;
  let url;
  try {
    url = new URL(origin);
  } catch {
    return null;
  }
  const name = url.hostname;
  if (
    origin !== 'https://' + name ||
    name.length > 253 ||
    !name.includes('.') ||
    !name.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ||
    !/\.[a-z][a-z0-9-]*$/.test(name) ||
    name.endsWith('.localhost') ||
    name.endsWith('.workers.dev') ||
    name.endsWith('.chatgpt.site')
  )
    return null;
  return name;
}

export function validLabel(name) {
  return (
    typeof name === 'string' &&
    name.trim() === name &&
    name.length > 0 &&
    name.length <= 58 &&
    name.isWellFormed() &&
    !/[\p{C}\p{Zl}\p{Zp}]/u.test(name)
  );
}

export function validLegalLink(value) {
  try {
    const url = new URL(value);
    return (
      typeof value === 'string' &&
      value.length <= 512 &&
      value === url.href &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      !!domainHost(url.origin)
    );
  } catch {
    return false;
  }
}

export function base64(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}
export function generateSecret() {
  return base64(crypto.getRandomValues(new Uint8Array(32)));
}
export async function digest(value) {
  return base64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}

export async function tenantId(origin) {
  if (!domainHost(origin)) throw Error('Invalid domain');
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(origin));
  return 'takt-' + Array.from(new Uint8Array(hash, 0, 12), b => b.toString(16).padStart(2, '0')).join('');
}

export async function domainConfig(env) {
  const {
    TAKT_SITE_ORIGIN: origin,
    TAKT_SITE_ID: siteId,
    TAKT_DOMAIN_NAME: name,
    TAKT_REGISTRATION: registration,
    TAKT_PRIVACY_URL: privacy,
    TAKT_LEGAL_URL: legal,
    TAKT_GOOGLE_CLIENT_ID: clientId,
    TAKT_GOOGLE_CLIENT_SECRET: secret
  } = env;
  const host = domainHost(origin);
  if (
    !host ||
    siteId !== (await tenantId(origin)) ||
    !validLabel(name) ||
    !['invite', 'open', 'closed'].includes(registration) ||
    (privacy !== undefined && !validLegalLink(privacy)) ||
    (legal !== undefined && !validLegalLink(legal)) ||
    typeof clientId !== 'string' ||
    !/^[0-9]{2,40}(?:-[a-zA-Z0-9_-]{1,128})?\.apps\.googleusercontent\.com$/.test(clientId) ||
    typeof secret !== 'string' ||
    !/^[\x21-\x7e]{16,512}$/.test(secret) ||
    !env.DB?.prepare ||
    !env.DB?.batch ||
    !env.BUCKET?.get ||
    !env.BUCKET?.put
  )
    throw Error('Invalid domain configuration');
  return Object.freeze({
    host,
    origin,
    siteId,
    name,
    registration,
    privacy,
    legal,
    clientId,
    redirect: origin + callbackPath
  });
}

export function allowedHost(request, origin) {
  const url = new URL(request.url);
  const host = request.headers.get('Host');
  return (
    domainHost(origin) &&
    url.origin === origin &&
    !url.username &&
    !url.password &&
    (host === null || host.toLowerCase() === url.host)
  );
}

export async function binding(db, config) {
  const row = await db.prepare('SELECT site_id,origin FROM domain_installation WHERE id=1').first();
  if (!row || row.site_id !== config.siteId || row.origin !== config.origin)
    throw Error('Storage does not belong to this domain');
}

// Separate R2 binding per deployment, plus an origin-specific keyspace if a
// bucket is inadvertently bound to more than one tenant.
export function isolatedMedia(bucket, siteId) {
  const prefix = siteId + '/';
  function scope(key) {
    if (typeof key !== 'string' || !key || key.includes('..') || key.startsWith('/')) throw Error('Invalid key');
    return prefix + key;
  }
  return Object.freeze({
    get: (key, options) => bucket.get(scope(key), options),
    head: key => bucket.head(scope(key)),
    put: (key, value, options) => bucket.put(scope(key), value, options),
    delete: key => bucket.delete(Array.isArray(key) ? key.map(scope) : scope(key))
  });
}
