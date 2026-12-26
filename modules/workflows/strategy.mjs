export const goals={
  leads:{name:'Anfragen',prompt:'Eine konkrete Hürde vor dem Erstgespräch klären'},
  signups:{name:'Anmeldungen',prompt:'Den ersten Schritt zur Anmeldung vereinfachen'},
  visits:{name:'Websitebesuche',prompt:'Einen konkreten Grund für den Websitebesuch zeigen'},
  sales:{name:'Verkäufe',prompt:'Eine echte Kaufentscheidung mit einem Beispiel erleichtern'}
};
const week=604800000;
const dayMs=week/7;
const date=ms=>new Date(ms).toISOString().slice(0,10);
const start=iso=>Date.parse(iso.slice(0,10)+'T00:00Z');
const monday=iso=>{
  const ms=start(iso);
  return ms-((new Date(ms).getUTCDay()+6)%7)*dayMs;
};
const themes=[
  ['Orientierung','Ein konkretes Problem erkennbar machen','Woran erkennt die Zielgruppe das Problem im Alltag?'],
  ['Praxis','Einen Lösungsweg zeigen','Welche drei Schritte kann jemand gleich ausprobieren?'],
  ['Vertrauen','Eine Grenze oder einen Einwand klären','Wann funktioniert dieser Ansatz und wann reicht er nicht?'],
  ['Einladung','Die nächste Entscheidung erleichtern','Welcher kleine nächste Schritt hilft wirklich?']
];

export function weeklyFocus(plan,topics,day,slot=0){
  const n=Math.max(0,Math.floor((monday(day)-start(plan.start))/week));
  const [name,base,question]=themes[n%4];
  const next=day.slice(0,10)>=plan.next&&monday(day)===start(plan.next);
  const useTest=!!plan.topic&&next&&slot===0;
  const offset=n+slot;
  const nextIndex=Math.max(0,Math.floor((start(plan.next)-start(plan.start))/week));
  let topic=topics[offset%topics.length]||'';
  if(useTest)topic=plan.topic;
  // Swap the test with the displaced topic once so the following slot can
  // still introduce something new.
  else if(plan.topic&&topic===plan.topic&&offset>nextIndex&&offset<nextIndex+topics.length)
    topic=topics[nextIndex%topics.length];
  const purpose=goals[plan.metric].prompt;
  const focus=slot===0&&next&&plan.behind?'Einen Einwand beantworten. '+purpose:
    slot===0&&n%4===3?purpose:base;
  const angle=['', ' · Mit einem Gegenbeispiel erklären',' · Als kurze Checkliste zeigen',
    ' · Eine häufige Frage beantworten',' · Mit einer offenen Frage abschließen'][slot%5];
  return {name,focus:focus+angle,topic,question,experiment:useTest};
}

export function previewWeeks(plan,topics,first,count=4){
  const from=monday(first);
  const local={...plan,next:date(from)};
  return Array.from({length:count},(_,i)=>{
    const day=date(from+week*i);
    return {start:day,end:date(from+week*i+6*dayMs),...weeklyFocus(local,topics,day)};
  });
}

// Numeric business outcomes stay in Takt. This limited editorial instruction
// is the only part that may go into a plan when the user opted in.
export function direction(objective,progress,start,next=start){
  return {metric:objective.metric,start,next,behind:objective.adapt&&progress?.status==='behind',
    topic:objective.adapt?progress?.test?.topic??null:null,channel:objective.adapt?progress?.test?.channel??null:null};
}
