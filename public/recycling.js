// A series uses one locked source, several distinct briefs and the same
// reviewed calendar flow as other suggestions. No account or media writes.
export const angles=[
  ['Auftakt','Explain the single strongest point in a personal opening.'],
  ['Praxisbeispiel','Describe one concrete use from the source without inventing a customer.'],
  ['Checkliste','Offer three concise, practical checks based on the source.'],
  ['Häufige Frage','Answer one likely question. Do not invent a quotation.'],
  ['Short','Write a natural 30-second German narration with hook, useful detail and closing question, no directions.'],
  ['Diskussion','Invite people to discuss a trade-off. Give a clear reason.'],
  ['Blick hinter die Kulissen','Explain one implementation detail or a decision grounded in the original.'],
  ['Irrtum','Correct one plausible misconception. Avoid unsupported statistics.'],
  ['Anleitung','Describe a first step and a next step in plain language.'],
  ['Nachklang','Recap the key benefit and point towards a concrete next action.']
];

export function recycleBrief(series,slots,offset){
  const tasks=slots.map((slot,i)=>{
    const [format,instruction]=angles[series.formats[offset+i]];
    return {slot,format,instruction};
  });
  const evidence=tasks.map(({format})=>({focus:format,title:series.sourceTitle,url:series.url||null,
    excerpt:series.source.slice(0,420).toWellFormed(),recycled:true}));
  // A transient source is sent once per batch. Do not persist the original
  // article or the prompt in the campaign's cross-device progress record.
  const source=series.source.slice(0,11000).toWellFormed();
  return {evidence,context:{recycling:{source,tasks,objective:series.goal}}};
}
