import {illustrations} from './illustration-index.js';

const scenes = illustrations.filter(item => item.scene);
const library = new Map(scenes.map(item => [item.scene, item]));
export const isScene = id => library.has(id);
export const sceneTerms = id => {
  const item = library.get(id);
  return item ? [item.title, item.label, item.tags, 'Hintergrund Atelier'].join(' ') : '';
};
export function sceneKeys(topic) {
  return scenes.filter(item => !topic || topic === 'atelier' || item.topic === topic).map(item => item.scene);
}

// Five hand-picked alternatives per design. Keep the editorial ordering
// independent of gallery sort, usage history and translated layer names.
const companionScenes = {
  berrybasket: 'orchardjuice bunnyhop asparagus grapeharvest boxreturn',
  cherrypair: 'wovenband heartcare bubblepop berrybasket chesswing',
  tomatovine: 'kitchencut boxreturn salmoncut matchaswirl berrybasket',
  youngcheese: 'salmoncut medicalbag mintzero oakwork plugride',
  salmoncut: 'youngcheese mintzero fishglobe plumbers repairphone',
  asparagus: 'tomatovine orchardjuice kitchencut fluffywalk berrybasket',
  pineland: 'sparklewater bridecar citrussoda honeyflight oatpack',
  grapeharvest: 'orchardjuice fluffywalk trailboot swanpair roofgarden',
  egghtile: 'asparagus berrybasket boxreturn oakwork honeyflight',
  matchaswirl: 'waterseed ribbonkey wordglobe peachtea tomatovine',
  citrussoda: 'pineland bridecar wordglobe kneestride toastpair',
  bubblepop: 'toastpair labmorn bowcake coralpaws citrussoda',
  mintzero: 'youngcheese plumbers fishglobe arcadehall earecho',
  orchardjuice: 'grapeharvest fluffywalk boxreturn coralpaws oatpack',
  oatpack: 'plumbers mintzero youngcheese visionlens coralpaws',
  sparklewater: 'salmoncut fishglobe youngcheese riverpaddle mintzero',
  peachtea: 'citrussoda bridecar grapeharvest toastpair kneestride',
  roadster: 'tramrail nightbridge sparkwire wheelcheck bikebench',
  wheelcheck: 'roadster sparkwire salmoncut tramrail repairphone',
  drillbit: 'oakwork museumsteps wallclock doorway campkit',
  plumbers: 'youngcheese mintzero fishglobe sparklewater salmoncut',
  paintroller: 'penciltip chesswing latekiosk atomlab wordglobe',
  oakwork: 'campkit funga salmoncut medicalbag diceclub',
  bikebench: 'roadster wheelcheck tramrail repairphone sparkwire',
  sparkwire: 'repairphone wheelcheck drillbit youngcheese salmoncut',
  heartcare: 'cherrypair catsleep wovenband neonmovie wheelcheck',
  dentalshine: 'coralpaws visionlens oatpack labmorn plugride',
  restmoon: 'snowbird spaceglass nightenergy earecho catsleep',
  kneestride: 'wordglobe doorway swanpair keyswing citrussoda',
  labmorn: 'visionlens bubblepop dentalshine oatpack chesswing',
  earecho: 'arcadehall youngcheese joystick repairphone salmoncut',
  forestspa: 'funga forestfox medicalbag snowbird ribbonkey',
  medicalbag: 'diceclub funga salmoncut oakwork tablekick',
  visionlens: 'labmorn plugride dentalshine drillbit youngcheese',
  loungechair: 'doorway kneestride couchsoft keyswing linenlamp',
  doorway: 'kneestride keyswing citrussoda bridecar ribbonkey',
  couchsoft: 'keyswing loungechair wallclock plugride linenlamp',
  wallclock: 'drillbit couchsoft oakwork loungechair linenlamp',
  keyswing: 'ribbonkey forestspa skyroof trailboot roofgarden',
  kitchencut: 'oakwork medicalbag funga salmoncut diceclub',
  linenlamp: 'loungechair museumsteps kneestride doorway keyswing',
  knottedrug: 'cherrypair clothloop wovenband parakeet latekiosk',
  bookforest: 'spaceglass stackbooks forestfox forestspa snowbird',
  spaceglass: 'nightenergy restmoon arcadehall joystick snowbird',
  penciltip: 'paintroller chesswing wordglobe puzzleparty foldinvite',
  atomlab: 'labmorn penciltip visionlens oatpack dentalshine',
  wordglobe: 'bridecar citrussoda skyroof kneestride linenlamp',
  capflight: 'snowbird spaceglass earecho arcadehall tramrail',
  stackbooks: 'bookforest catsleep oakwork wovenband forestfox',
  origamicrane: 'penciltip foldinvite campkit paintroller puzzleparty',
  fluffywalk: 'bunnyhop ponyfield trailboot orchardjuice honeyflight',
  catsleep: 'diceclub wovenband spaceglass stackbooks bookforest',
  bunnyhop: 'fluffywalk honeyflight ponyfield orchardjuice grapeharvest',
  fishglobe: 'riverpaddle youngcheese mintzero plumbers salmoncut',
  coralpaws: 'dentalshine visionlens pineland oatpack bubblepop',
  parakeet: 'lovebouquet arcadehall cherrypair forestfox knottedrug',
  ponyfield: 'trailboot grapeharvest forestfox funga forestspa',
  honeyflight: 'orchardjuice bunnyhop fluffywalk grapeharvest atomlab',
  swanpair: 'ribbonkey doorway grapeharvest wordglobe bowcake',
  wovenband: 'cherrypair catsleep neonmovie lovebouquet parakeet',
  bowcake: 'bubblepop toastpair foldinvite dentalshine swanpair',
  foldinvite: 'asparagus bowcake chesswing swanpair wordglobe',
  lovebouquet: 'wovenband parakeet forestfox catsleep knottedrug',
  bridecar: 'wordglobe grapeharvest citrussoda doorway swanpair',
  toastpair: 'bubblepop kneestride swanpair chesswing citrussoda',
  ribbonkey: 'swanpair doorway keyswing foldinvite skyroof',
  campglow: 'spaceglass restmoon nightenergy forestfox bookforest',
  riverpaddle: 'fishglobe sparklewater tramrail snowbird repairphone',
  trailboot: 'grapeharvest windcoast ponyfield summitrope fluffywalk',
  forestfox: 'funga bookforest forestspa catsleep campglow',
  summitrope: 'trailboot trailfinder campkit riverpaddle windcoast',
  snowbird: 'spaceglass restmoon nightenergy campglow salmoncut',
  campkit: 'trailfinder trailboot campglow forestspa summitrope',
  funga: 'forestfox medicalbag oakwork forestspa diceclub',
  trailfinder: 'campkit summitrope oakwork asparagus boxreturn',
  tramrail: 'nightbridge sparkwire earecho roadster repairphone',
  latekiosk: 'paintroller joystick wheelcheck knottedrug dartboard',
  skyroof: 'bridecar citrussoda kneestride doorway wordglobe',
  museumsteps: 'wallclock plugride linenlamp penciltip drillbit',
  neonmovie: 'wovenband catsleep joystick arcadehall cherrypair',
  trainstop: 'drillbit wallclock tramrail cityferry keyswing',
  cityferry: 'bridecar pineland windcoast doorway citrussoda',
  nightbridge: 'tramrail roadster joystick snowbird spaceglass',
  diceclub: 'tablekick catsleep wovenband medicalbag neonmovie',
  arcadehall: 'joystick bowlroll earecho dartboard tramrail',
  chesswing: 'puzzleparty penciltip bubblepop bowcake kneestride',
  dartboard: 'bowlroll joystick arcadehall wheelcheck parakeet',
  bowlroll: 'arcadehall joystick earecho dartboard nightbridge',
  tablekick: 'diceclub wheelcheck bikebench tramrail latekiosk',
  puzzleparty: 'penciltip chesswing bubblepop atomlab latekiosk',
  joystick: 'arcadehall bowlroll earecho repairphone tramrail',
  sunroof: 'repairphone youngcheese salmoncut plumbers nightbridge',
  windcoast: 'sparklewater trailboot bridecar fluffywalk roofgarden',
  plugride: 'dentalshine visionlens waterseed mintzero trainstop',
  repairphone: 'sparkwire youngcheese plumbers tramrail earecho',
  waterseed: 'matchaswirl funga forestspa fluffywalk tomatovine',
  clothloop: 'knottedrug salmoncut campkit catsleep youngcheese',
  boxreturn: 'asparagus tomatovine kitchencut berrybasket foldinvite',
  roofgarden: 'orchardjuice keyswing bridecar kneestride ribbonkey',
  nightenergy: 'spaceglass snowbird earecho restmoon repairphone'
};
export function sceneChoices(page) {
  const id = page?.template?.split('-')[1];
  if (!page?.template?.startsWith('motiv-') || !Object.hasOwn(companionScenes, id)) return [];
  const initial = 'bg' + id;
  const current = page.layers.find(l => l.id === 'print-scene')?.source;
  const key = current?.startsWith('art:') ? current.slice(4) : '';
  return [...new Set([key, initial, ...companionScenes[id].split(' ').map(item => 'bg' + item)])]
    .filter(isScene)
    .slice(0, 6);
}
