// Original editable marks. The samples use exactly the same shape parser
// and importer as a file selected from disk.
const flower = () => {
  const petals = [];
  for (let i = 0; i < 8; i++)
    petals.push(
      `<ellipse cx="100" cy="50" rx="26" ry="48" transform="rotate(${i * 45} 100 100)" fill="${i % 2 ? '#ad85fb' : '#7245d2'}"/>`
    );
  return petals.join('');
};
const marks = [
  [
    'Feldfrisch',
    `
 <path fill="#123d32" d="M10 105A90 90 0 0 1 190 105V175Q100 206 10 175Z"/>
 <circle fill="#ffb135" cx="105" cy="79" r="44"/>
 <path fill="#ffdf73" d="M105 42A37 37 0 0 0 105 116Z"/>
 <path fill="#a5ce50" d="M6 85Q109 85 194 147V172H6Z"/>
 <path fill="#297454" d="M194 86Q123 86 8 175Q105 213 194 174Z"/>
 <path fill="none" stroke="#f8efc7" stroke-width="8" stroke-linecap="round" d="M8 99Q62 100 92 123M8 126Q34 126 58 138M194 94Q90 112 26 181M194 121Q130 138 89 190M194 148Q164 161 151 184"/>
 <path fill="#f8efc7" d="M44 69Q51 52 66 64Q54 62 44 78Q34 61 24 61Q33 54 44 69Z"/>
 `
  ],
  [
    'Kaffeepause',
    `
 <path fill="none" stroke="#552e2a" stroke-width="14" d="M147 73H169C210 73 195 136 147 130"/>
 <path fill="#cc4b28" d="M8 56H166V91A79 79 0 0 1 8 91Z"/>
 <path fill="#f78a45" d="M19 58H73V113Q72 146 99 161Q24 164 19 90Z"/>
 <ellipse cx="87" cy="56" rx="79" ry="20" fill="#ffdab1"/>
 <ellipse cx="87" cy="57" rx="68" ry="13" fill="#552e2a"/>
 <path fill="#fff3db" d="M55 61 Q47 48 72 49Q84 50 89 55Q103 46 118 50 Q141 58 90 68Z"/>
 <path fill="none" stroke="#552e2a" stroke-width="8" stroke-linecap="round" d="M74 31C83 20 62 16 72 5 M99 30C108 20 87 16 97 5"/>
 <rect x="3" y="168" width="177" height="11" rx="5.5" fill="#552e2a"/>
 `
  ],
  [
    'Obstgarten',
    `
 <path fill="#185844" d="M105 68Q60 76 41 13Q90 8 105 68Z M102 66Q92 6 172 4Q171 57 102 66Z"/>
 <path fill="#f44740" d="M100 67C25 24 -7 107 37 172Q58 200 100 183 Q141 200 164 171C207 106 174 23 100 67Z"/>
 <path fill="#af1640" d="M101 67Q121 108 100 183Q144 201 165 170C207 105 174 23 101 67Z"/>
 <path fill="none" stroke="#ffd798" stroke-width="13" stroke-linecap="round" d="M46 111Q45 89 69 83"/>
 <path fill="#fff4dd" d="M154 102Q154 123 172 125Q154 128 154 148Q152 129 135 125Q152 122 154 102Z"/>
 `
  ],
  [
    'Bergblick',
    `
 <path fill="#fa7349" d="M14 109a86 86 0 0 1 172 0Z"/>
 <circle cx="142" cy="64" r="19" fill="#ffe5ab"/>
 <path fill="#153e59" d="M1 154L79 48L111 95L136 75L199 154Q109 209 1 154Z"/>
 <path fill="#ecf1e7" d="M42 98L79 48L111 95L82 81L71 91L69 81Z M111 95L136 75L160 105L134 95L129 100Z"/>
 <path stroke="#70dec5" fill="none" stroke-linecap="round" stroke-width="8" d="M31 143H169 M59 158H141"/>
 `
  ],
  [
    'Blüte',
    flower() +
      '<circle cx="100" cy="100" r="39" fill="#ffbc38"/><circle cx="100" cy="100" r="22" fill="#5b2771"/>'
  ],
  [
    'Kompass',
    `
 <circle fill="none" stroke="#15343e" stroke-width="8" cx="100" cy="100" r="73"/>
 <g transform="rotate(20 100 100)">
 <path fill="#e0523d" d="M100 0L133 100H67Z"/>
 <path fill="#336c81" d="M100 200L133 100H67Z"/>
 <path fill="#ffbb57" d="M0 100L100 67V133Z M200 100L100 67V133Z"/>
 <circle fill="#15343e" cx="100" cy="100" r="20"/>
 <circle fill="#f3f5da" cx="100" cy="100" r="9"/>
 </g>`
  ]
];
export const vectorSamples = marks.map(([name, body]) => ({
  name,
  source: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">' + body + '</svg>'
}));
