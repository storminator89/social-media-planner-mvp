// Templates store a stable theme ID. The gallery and the insert panel use
// exactly the same vocabulary and image subjects for each collection.
export const seasons = [
  {
    id: 'blackfriday',
    name: 'Black Friday',
    image: 'beats',
    product: 'headphones',
    tags: 'Black Friday Blackfriday Black Week Cyber Monday Cyberweek Shopping Sale Technik Elektronik Rabatt',
    paper: '#101114',
    ink: '#f6f7f3',
    accent: '#cdff17',
    display: 'poster',
    script: 'unbounded'
  },
  {
    id: 'newyear',
    name: 'Silvester',
    image: 'fireworks',
    product: 'fizz',
    tags: 'Silvester Neujahr Jahreswechsel Neujahrsparty Countdown New Year Glück Mitternacht',
    paper: '#0c1935',
    ink: '#fff5dc',
    accent: '#ffda85',
    display: 'bodonimoda',
    script: 'parisienne'
  },
  {
    id: 'valentine',
    name: 'Valentinstag',
    image: 'dinner',
    product: 'pralines',
    tags: 'Valentinstag Valentin Valentine Liebe Geschenk Herz Date Night Paare',
    paper: '#ffd6df',
    ink: '#8e0925',
    accent: '#e82137',
    display: 'abrilfatface',
    script: 'sacramento'
  },
  {
    id: 'mothersday',
    name: 'Muttertag',
    image: 'motherhug',
    product: 'peonies',
    tags: 'Muttertag Mama Mutter Mom Blumen Geschenk Mutterliebe Mothers Day',
    paper: '#efe2ff',
    ink: '#40205d',
    accent: '#c35674',
    display: 'fraunces',
    script: 'dancingscript'
  },
  {
    id: 'fathersday',
    name: 'Vatertag',
    image: 'hike',
    product: 'flask',
    tags: 'Vatertag Papa Vater Herrentag Männertag Himmelfahrt Ausflug Geschenk Fathers Day Wandern',
    paper: '#0e3734',
    ink: '#fff4d2',
    accent: '#ffb43b',
    display: 'oswald',
    script: 'kaushanscript'
  },
  {
    id: 'school',
    name: 'Schulanfang',
    image: 'schoolcone',
    product: 'schoolbag',
    tags: 'Schulanfang Schulstart Einschulung Schulbeginn Schule Schultüte Schulbedarf Schulranzen Back to School',
    paper: '#173ec8',
    ink: '#fffef2',
    accent: '#ffdc31',
    display: 'lilitaone',
    script: 'kalam'
  },
  {
    id: 'grill',
    name: 'Grillsaison',
    image: 'coals',
    product: 'skewers',
    tags: 'Grillsaison Grillparty Grillabend Grillen Angrillen BBQ Barbecue Barbeque Gartenfest Gemüse',
    paper: '#201a17',
    ink: '#fff2d6',
    accent: '#ff793e',
    display: 'antonsc',
    script: 'racingsansone'
  },
  {
    id: 'oktoberfest',
    name: 'Oktoberfest',
    image: 'wiesn',
    product: 'wiesnheart',
    tags: 'Oktoberfest Wiesn Wiesnzeit Volksfest Bayern München Bierzelt Kirmes Brotzeit',
    paper: '#fdf1d9',
    ink: '#103f87',
    accent: '#3275c6',
    display: 'alfaslabone',
    script: 'lobster'
  },
  {
    id: 'christmas',
    name: 'Weihnachten',
    image: 'xmasmarket',
    product: 'stollen',
    tags: 'Weihnachten Advent Weihnachtszeit Festtage Winter',
    paper: '#103c31',
    ink: '#ffeed4',
    accent: '#ffcf69',
    display: 'fraunces',
    script: 'parisienne'
  },
  {
    id: 'easter',
    name: 'Ostern',
    image: 'eastereggs',
    product: 'bunny',
    tags: 'Ostern Osterfest Osterzeit',
    paper: '#e8e1ff',
    ink: '#31239f',
    accent: '#ffed65',
    display: 'lilitaone',
    script: 'cookie'
  },
  {
    id: 'carnival',
    name: 'Karneval',
    image: 'carnival',
    product: 'krapfen',
    tags: 'Karneval Fastnacht Fasching Fasnacht Alaaf Helau',
    paper: '#3721c0',
    ink: '#fff5da',
    accent: '#d8ff3b',
    display: 'bungee',
    script: 'racingsansone'
  },
  {
    id: 'halloween',
    name: 'Halloween',
    image: 'ghost',
    product: 'pumpkin',
    tags: 'Halloween Grusel Spuk Süßes Saures',
    paper: '#211235',
    ink: '#e3c9ff',
    accent: '#ff6a17',
    display: 'blackopsone',
    script: 'hand'
  },
  {
    id: 'summer',
    name: 'Sommer',
    image: 'riviera',
    product: 'sorbet',
    tags: 'Sommer Sommerzeit Ferien Sonne',
    paper: '#fff4d0',
    ink: '#0b449c',
    accent: '#ff502c',
    display: 'poster',
    script: 'lobster'
  },
  {
    id: 'spring',
    name: 'Frühling',
    image: 'cosmos',
    product: 'tulips',
    tags: 'Frühling Fruehling Frühjahr Fruehjahr Frühlingserwachen Blumen Blüte',
    paper: '#ffdde7',
    ink: '#a10d33',
    accent: '#f54b54',
    display: 'bodonimoda',
    script: 'dancingscript'
  },
  {
    id: 'autumn',
    name: 'Herbst',
    image: 'foliage',
    product: 'apples',
    tags: 'Herbst Erntedank Ernte Oktober',
    paper: '#fbecd0',
    ink: '#482019',
    accent: '#db4917',
    display: 'youngserif',
    script: 'kaushanscript'
  }
];
export const seasonById = id => seasons.find(t => t.id === id);
export function seasonMeta(theme, kind, keywords) {
  return {season: theme.id, kind, tags: [theme.tags, kind, keywords].join(' ')};
}
