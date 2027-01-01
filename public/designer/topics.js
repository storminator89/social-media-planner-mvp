import {aiCarousels} from './ai-carousels.js';
import {aiTemplates} from './ai-templates.js';
import {aiMarks, aiPhotos} from '../workflows/design-model.mjs';
import {illustrations} from './illustration-index.js';

// Ordered by the editorial fit of a design. A layout or a photo can be
// useful in several collections. Keep the lists independent of UI locale.
function topic(id, name, hint, tint, designs, pictures) {
  const assortment = designs ? designs.split(' ') : [];
  const drawings = illustrations.filter(item => item.topic === id).map(item => 'motiv-' + item.id);
  assortment.splice(2, 0, ...drawings);
  return {id, name, hint, tint, designs: assortment, pictures: pictures.split(' ')};
}
export const topics = Object.freeze([
  topic('ki', 'KI-Redaktion', 'Modelle News Forschung generative KI Firmenlogos', 'sky',
    [...aiCarousels, ...aiTemplates].map(item => item.id).join(' '), [...Object.keys(aiPhotos), ...Object.keys(aiMarks)].join(' ')),
  topic(
    'food',
    'Streetfood & Küche',
    'Gastro Restaurant Imbiss Menü Bar Food Truck Mittagstisch Pizza',
    'saffron',
    'thema-ramen foto-pilzpasta thema-smash freistil-pomodoro edition-pasta edition-deli qr-menu grill-story smash table-lunch mask-grill recipe grill-event grill-offer offers-grill-4 oktoberfest-offer offers-oktoberfest-4 tagliatelle brunch dip avocado oktoberfest-event oktoberfest-series grill-series golden',
    'ramenrush pilzpasta smokybit pastabloom tomatoprint pasta burger skewers vegburger brotzeit coals spritz herbdip corn sausages crisps'
  ),
  topic(
    'market',
    'Markt & Angebote',
    'Supermarkt Einzelhandel Laden Wochenangebote Prospekt Handel Rabatt Aktionen',
    'lemon',
    'thema-cart foto-wochenkorb foto-wochenblatt foto-hofladen foto-markttag foto-apfelkiste foto-bergkaese foto-krustenbrot thema-berry edition-week freistil-pomodoro freistil-kiosk edition-peach offers-ernte-4 typepath-farm edition-fig edition-market pick shop-series table-market pano-berries qr-market chart-market fruit-pick orchard basket fresh change ruby offers-frisch-6 offers-markt-4 offers-ernte-2 offers-fein-2 offers-ocean-4 offers-zitrus-4 offers-knall-4 offers-lokal-4 offers-korn-4 offers-knall-1 offers-frisch-1 offers-markt-6 offers-fein-4 offers-markt-2 offers-frisch-4 offers-zitrus-3 offers-knall-6 offers-ernte-6 offers-fein-3 offers-lokal-3 offers-korn-3 offers-blackfriday-4 offers-newyear-4 offers-valentine-4 offers-mothersday-4 offers-fathersday-4 offers-easter-4 offers-carnival-4 offers-halloween-4 offers-summer-4 offers-autumn-4 offers-school-4 offers-spring-4 offers-christmas-4 blackfriday-series open',
    'marketrush hofladen markttag apfelkiste bergkaese krustenbrot berrywave tillbasket peachfloat tomatoprint figseason mango berries apples apple grapes tomato peppers milk bread banana avocado carrot lemon cheese cucumber peach broccoli orange beans radish eggs honey butter pretzel rolls potato melon asparagus mushrooms squash berryfarm bags'
  ),
  topic(
    'travel',
    'Reisen & Hotels',
    'Outdoor Berg Camping Urlaub Strand Ausflug Tourismus Japan Meer Ferien',
    'sky',
    'thema-camp thema-tokyo thema-wind freistil-pool pano-rail weekend typepath-walk mask-coast summer-event escape seaside travel chart-climb postcards qr-hotel typepath-sun mask-hello mask-wild summer-series summer-story summer-club summer-offer quiet',
    'campvista tinyjapan sundog citronpool alpinerail beach coast riviera alley spritz hike lakecoffee beachbag flask'
  ),
  topic(
    'sound',
    'Musik & Nachtleben',
    'Musik Club DJ Konzert Festival Bühne Band Podcast',
    'lilac',
    'thema-club thema-beat freistil-tape edition-bloom qr-sound afterfive open-mic mask-dance typepath-sound sonic vinyl voice chart-audience live table-music mask-night',
    'nightmix orbitbeat tapespin chromelily beats boombox earbuds headphones stereo speaker'
  ),
  topic(
    'fashion',
    'Mode & Beauty',
    'Schmuck Kosmetik Lifestyle Fashion Pflege Friseur Salon Stil',
    'rose',
    'thema-look thema-skin edition-sole edition-rouge table-salon sun-oil trunk-show sprint sale blackfriday-story soft-launch blackfriday-offer qr-gift opening mask-heart valentine-offer valentine-story mothersday-story mothersday-offer',
    'citruslook dewglass violetsole balmglass serum sprint roses mockbag gift peonies candle chromelily letter'
  ),
  topic(
    'sport',
    'Sport & Fitness',
    'Verein Training Stadion Spieltag Gym Lauf Sport Tennis Fußball',
    'melon',
    'thema-tennis foto-laufrunde thema-ball freistil-sprung edition-run edition-squad edition-sole table-club typepath-race race sprint go goal chart-climb typepath-walk',
    'forehand laufrunde orbitball jumpzine tracklight violetsole sprint hike lakecoffee'
  ),
  topic(
    'cafe',
    'Bäckerei & Café',
    'Kaffee Bar Frühstück Eis Getränke Brunch Backen Konditorei',
    'rose',
    'thema-berry foto-kaffeezeit foto-backstube foto-krustenbrot freistil-eis edition-deli edition-matcha pano-pastry edition-bake scoop chart-scoop morning mask-brunch pink-shake typepath-bake cafe typepath-ice mask-ice limone poll brunch artisan breakfast christmas-series zest golden typepath-club',
    'kaffeezeit backstube krustenbrot berrywave sorbet pastries paperhands gelato coffee teaclub smoothie butterroll cupcake macarons pastry crumble krapfen braid shortcake lemonade soda mockcup stollen fizz punch spices dough cinnamonstars gingerbread marzipan pralines breakfasttray'
  ),
  topic(
    'arts',
    'Atelier & Handwerk',
    'Design Kunst Keramik DIY Töpfern Architektur Handwerk Workshop Kurs',
    'terracotta',
    'thema-clay foto-bauatelier foto-radmacher freistil-festa freistil-flora freistil-bunt edition-notes earth studio kiln workshop better-photos studio-mark paper-note qr-gift mask-hello opening table-open stamp',
    'workclay bauatelier radmacher poppyhead fieldnotes clay popflower mockpaper mockboard mockbag toolroll vase notebooks'
  ),
  topic(
    'business',
    'KI & Business',
    'Technologie Gründer Software Weiterbildung Stellenanzeigen Team Jobs Handel Marketing',
    'blue',
    'thema-cloud foto-projektteam foto-bauatelier edition-lab edition-knot edition-notes team release table-plans workday chart-growth qr-jobs job signal testimonial demo chart-hit brief goal tips recap workshop soft-launch checklist chart-calendar headline',
    'projektteam bauatelier microcloud softgrid fieldnotes mockphone mockboard mockpaper mockcan speaker notebooks headphones lamp'
  ),
  topic(
    'family',
    'Kinder & Tiere',
    'Kinder Freizeit Hund Tiere Familie Hobby Schule Spiel Kita Eltern',
    'sky',
    'thema-wind thema-bee freistil-wau freistil-bunt school-event school-story school-series school-offer easter-event easter-series halloween-series carnival-series fathersday-series mothersday-series quiz easter-offer fathersday-story fathersday-offer easter-story',
    'sundog bloombee palmdog popflower schoolbag schoolcone pencils notebooks lunchbox bento eggpaint bunny motherhug mask sweets eastereggs chocoeggs'
  ),
  topic(
    'garden',
    'Garten & Natur',
    'Frühling Blumen Natur Floristik Gärtnerei Bienen Umwelt',
    'butter',
    'thema-bee foto-markttag foto-hofladen foto-apfelkiste freistil-flora spring-event typepath-flowers spring-series spring-offer blooms mask-garden spring spring-story autumn-story autumn-offer bloom-note autumn-event autumn-series mask-wild pano-berries',
    'bloombee markttag hofladen apfelkiste poppyhead cosmos tulips bloom peonies roses vase foliage apples berryfarm asparagus mushrooms pumpkin'
  ),
  topic(
    'events',
    'Feste & Kultur',
    'Kino Film Musik Feiertage Saison Jubiläum Theater Aktionen Tage Stadtfest Party',
    'night',
    'freistil-kino foto-markttag foto-bauatelier freistil-matinee freistil-festa freistil-pool freistil-wau freistil-flora festival fete open-mic christmas-event newyear-event valentine-event mothersday-event fathersday-event oktoberfest-event carnival-event halloween-event blackfriday-event newyear-offer christmas-offer carnival-offer halloween-offer newyear-story oktoberfest-story christmas-story carnival-story halloween-story newyear-series valentine-series',
    'nightcorn markttag bauatelier poppyhead jumpzine tapespin citronpool palmdog popflower fireworks dinner cheers xmasmarket carnival ghost wiesn lanterns wiesnheart'
  ),
  topic(
    'frische',
    'Frischemarkt',
    'Gemüse Fisch Milchprodukte Obst Wochenangebote Angebot Supermarkt',
    'lemon',
    'foto-wochenkorb foto-wochenblatt foto-hofladen foto-apfelkiste foto-bergkaese foto-krustenbrot',
    'bgberrybasket hofladen apfelkiste bergkaese krustenbrot bgcherrypair bgtomatovine bgyoungcheese bgsalmoncut bgasparagus bgpineland bggrapeharvest bgegghtile'
  ),
  topic(
    'drinks',
    'Drinks & Saftbar',
    'Cocktail Bar Getränkemarkt Limonade Saft Tee Café',
    'lilac',
    '',
    'bgmatchaswirl bgcitrussoda bgbubblepop bgmintzero bgorchardjuice bgoatpack bgsparklewater bgpeachtea'
  ),
  topic(
    'werk',
    'Werkstatt & Handwerk',
    'Reparaturen Werkstatt Handwerk Service DIY Auto Schreiner Elektro',
    'saffron',
    'foto-radmacher',
    'radmacher bgroadster bgwheelcheck bgdrillbit bgplumbers bgpaintroller bgoakwork bgbikebench bgsparkwire'
  ),
  topic(
    'gesund',
    'Gesundheit & Pflege',
    'Apotheke Gesundheit Hören Sehen Arzt Zahnarzt Physiotherapie Wellness',
    'sky',
    '',
    'bgheartcare bgdentalshine bgrestmoon bgkneestride bglabmorn bgearecho bgforestspa bgmedicalbag bgvisionlens'
  ),
  topic(
    'wohn',
    'Wohnen & Räume',
    'Möbel Immobilien Innenarchitektur Zuhause Deko Einrichtung',
    'terracotta',
    'foto-bauatelier',
    'bgloungechair bauatelier bgdoorway bgcouchsoft bgwallclock bgkeyswing bgkitchencut bglinenlamp bgknottedrug'
  ),
  topic(
    'lernen',
    'Lernen & Entdecken',
    'Bildung Schule Weiterbildung Wissenschaft Lesen Kurs Buch Bücher',
    'night',
    'foto-projektteam',
    'bgbookforest projektteam bgspaceglass bgpenciltip bgatomlab bgwordglobe bgcapflight bgstackbooks bgorigamicrane'
  ),
  topic(
    'tiere',
    'Tierwelt',
    'Tierarzt Tiere Hund Katze Haustier Natur Tierschutz Pflege',
    'melon',
    '',
    'bgfluffywalk bgcatsleep bgbunnyhop bgfishglobe bgcoralpaws bgparakeet bgponyfield bghoneyflight'
  ),
  topic(
    'liebe',
    'Hochzeit & Liebe',
    'Einladung Hochzeit Verlobung Paar Geschenk Hochzeitstag Floristik',
    'rose',
    '',
    'bgswanpair bgwovenband bgbowcake bgfoldinvite bglovebouquet bgbridecar bgtoastpair bgribbonkey'
  ),
  topic(
    'wild',
    'Draußen',
    'Outdoor Wandern Wald Natur Berge Zelten Sport Wildtiere Abenteuer',
    'butter',
    'foto-laufrunde',
    'bgcampglow laufrunde bgriverpaddle bgtrailboot bgforestfox bgsummitrope bgsnowbird bgcampkit bgfunga bgtrailfinder'
  ),
  topic(
    'stadt',
    'Stadtleben',
    'Stadt Kultur Museum Kino Programm Verkehr öffentlicher Raum',
    'blue',
    'foto-markttag foto-kaffeezeit',
    'bgtramrail markttag kaffeezeit bglatekiosk bgskyroof bgmuseumsteps bgneonmovie bgtrainstop bgcityferry bgnightbridge'
  ),
  topic(
    'spiel',
    'Spiele & Freizeit',
    'Games Party Würfel Spielhalle Turnier E-Sport Spielabend',
    'lilac',
    '',
    'bgdiceclub bgarcadehall bgchesswing bgdartboard bgbowlroll bgtablekick bgpuzzleparty bgjoystick'
  ),
  topic(
    'zukunft',
    'Grüne Ideen',
    'Nachhaltigkeit Energie Klima Secondhand Reparatur Umwelt Solar',
    'lemon',
    'foto-radmacher',
    'bgsunroof radmacher bgwindcoast bgplugride bgrepairphone bgwaterseed bgclothloop bgboxreturn bgroofgarden bgnightenergy'
  )
]);
export const topicById = id => topics.find(entry => entry.id === id);
export const topicNamesFor = id =>
  topics
    .filter(entry => entry.designs.includes(id))
    .map(t => t.name)
    .join(' ');
export const pictureTopics = id => topics.filter(t => t.pictures.includes(id));
