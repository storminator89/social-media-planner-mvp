import {communityTopics} from './workflows/community-topics.mjs';

export const signalNames={interest:'Kaufinteresse',concern:'Kritik',question:'Frage'};
const topics=[
  ['pricing',/\b(preis\w*|kosten?|kostet|lizenz\w*|tarif\w*|abos?|pric\w+|costs?|how much|rabatt|subscription|zahlung\w*|teuer)\b/],
  ['privacy',/\b(datenschutz\w*|dsgvo|gdpr|privacy|sicher\w*|tracking|daten\w*)\b/],
  ['integration',/\b(integration\w*|integrier\w*|schnittstelle\w*|einbind\w*|api|webhooks?|plugins?|kompatibel|compatible)\b/],
  ['demo',/\b(demos?|beratung\w*|erstgesprach|showcase|gesprach|angebot\w*|quote|vorfuhrung)\b/],
  ['timing',/\b(wann|dauer\w*|wie lange|termin\w*|uhr|release\w*|how long|when|lieferzeit\w*|verfugbar|available)\b/],
  ['support',/\b(fehler\w*|support|probleme?|bugs?|error|sturz\w*|hilfe|broken|help|funktioniert nicht|doesn t work)\b/],
  ['setup',/\b(install\w*|einricht\w*|einstieg|loslegen|starten|start|setup|anmelden|registration|einstell\w*)\b/],
  ['learning',/\b(kurs\w*|workshops?|schulung\w*|tutorial\w*|weiterbildung|courses?|training\w*)\b/],
  ['booking',/\b(kauf\w*|bestell\w*|buch\w*|buy|order|book|purchase|anmeld\w*)\b/],
  ['features',/\b(funktion\w*|features?|option\w*|moglichkeit\w*|export\w*|import\w*|unterstutz\w*)\b/]
];
const normalize=value=>value.slice(0,8000).toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').replaceAll('ß','ss')
  .replace(/https?:\/\/\S+/gu,' ').replace(/[^a-z0-9]+/g,' ').trim();
const inquiry=/^(?:(?:hallo|hey|hi|danke|moin) )?(?:wie|wann|was|wo|wer|warum|wieso|weshalb|wieviel|welch\w*|gibt es|konnt\w* (?:ihr|du)|kann (?:ich|man)|habt ihr|ist (?:das|es)|what|when|where|why|which|how|could you|do you|is (?:it|this|there)|can (?:we|i|you))\b/;
const negative=/\b(kein\w* interesse|nicht interessiert|keine? (?:demo|angebot|beratung)|nicht (?:mehr )?(?:buchen|bestellen|kaufen)|will ich nicht|not interested|no thanks|don t want|do not want|not looking)\b/;
const purchase=/\b((?:bitte|schick\w*|send\w*|gerne?|gern|brauche\w*|mochte\w*|wurde\w*|interesse an|suche\w*|konnt ihr|wir wollen|interested in|need|please|can (?:we|i)|would like)(?: \w+){0,5} (?:angebot|kontakt\w*|termin|anruf|beratung\w*|infos?|ruckruf|demo|kaufen|buchen|bestellen|preise?|price|quote|book|buy|call|trial|gesprach|workshop)|interessiere mich fur|wir sind interessiert|contact me|bitte melden|meldet euch|wo kann ich (?:das )?bestellen|how much)\b/;
const issue=/\b(schlecht\w*|fehler\w*|kaputt|enttauscht\w*|enttauschung|enttauschend\w*|unzufrieden|zu teuer|viel zu|nervt|kritik|stort|leider|beschwerde|abstur\w*|absturz|bugs?|probleme?|unbrauchbar|geht nicht|funktioniert nicht|klappt nicht|nicht mehr|stimmt nicht|falsch|broken|doesn t work|not working|terrible|awful|disappoint\w*|too expensive|overpriced|complaint|frustrat\w*)\b/;

export function detectSignals(value){
  const raw=typeof value==='string'?value:'';
  const text=normalize(raw);
  const question=!!text&&(/[?？]/u.test(raw.replace(/https?:\/\/\S+/gu,''))||inquiry.test(text));
  const topic=topics.find(([,re])=>re.test(text))?.[0]??'other';
  const concern=issue.test(text.replace(/\b(?:(?:kein\w*|ohne|no) (?:problem\w*|bugs?|fehler\w*|kritik|complaint\w*)|nicht (?:schlecht\w*|enttauscht|zu teuer|mehr interessiert))\b/g,' '));
  const interest=!negative.test(text)&&(purchase.test(text)||question&&
    (topic==='pricing'&&!concern||topic==='demo'||/\b(buchen|kaufen|bestellen|buy|purchase|book)\b/.test(text)));
  return {interest,concern,question,topic};
}

export function frequentTopics(signals){
  const counts=new Map();
  for(const entry of signals)if(entry.question&&Object.hasOwn(communityTopics,entry.topic))
    counts.set(entry.topic,(counts.get(entry.topic)||0)+1);
  return [...counts].filter(([,n])=>n>=2).sort((a,b)=>b[1]-a[1]).map(([id,count])=>({id,count,title:communityTopics[id]}));
}
export function fitsSignal(signals,choice){
  if(!choice)return true;
  return Object.hasOwn(signalNames,choice)?signals[choice]:Object.hasOwn(communityTopics,choice)&&signals.question&&signals.topic===choice;
}

// Strip common contact details locally before showing the editable, opt-in AI preview.
export function previewText(value){
  return String(value||'').slice(0,1200).toWellFormed().split(/\s+/u).map(part=>
    part.includes('@')||part.includes('://')||/^www\.|^\+/i.test(part)||/\d{5}/.test(part)?'[…]':part).join(' ');
}
