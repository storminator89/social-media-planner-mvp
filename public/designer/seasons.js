// Templates store a stable theme ID. The gallery and the insert panel use
// exactly the same vocabulary and image subjects for each collection.
export const seasons = [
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
