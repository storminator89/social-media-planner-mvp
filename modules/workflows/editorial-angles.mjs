import {weeklyFocus} from './strategy.mjs';

// Deliberately pass a small, untrusted excerpt rather than a whole fetched page.
// The planner attaches the original evidence itself. The model cannot invent links.
export function editorialAngles(brief,slots,offset=0,{targets=[],next,angleOffset=0}={}){
  if(!brief)return {context:{},evidence:[]};
  const strategy=['Orientierung geben','Praxis zeigen','Einwände beantworten','Zum Gespräch einladen'];
  const first=Date.parse(slots[0].slice(0,10)+'T12:00Z');
  const week=Math.floor(first/(7*86400000));
  const evidence=[];
  // A test derived from one network must not steer a shared or unrelated caption.
  const plan=brief.plan?{...brief.plan,next:next??brief.plan.next,
    topic:targets.length===1&&targets[0]===brief.plan.channel?brief.plan.topic:null}:null;
  const assignments=slots.map((slot,i)=>{
    const story=brief.stories[offset+i];
    const angle=i+angleOffset;
    const planned=plan?weeklyFocus(plan,brief.topics,slot,angle):null;
    const focus=planned?.focus??strategy[(week+angle)%strategy.length];
    const topic=planned?.topic??(brief.topics[(week+angle)%brief.topics.length]||'');
    const entry={slot,focus,topic};
    evidence.push({focus,topic,...(planned?{phase:planned.name}:{}),...(story?{id:story.id,url:story.url,title:story.title,kind:story.kind,
      excerpt:story.body.slice(0,380).toWellFormed(),date:story.date??story.found}:{})});
    if(story)entry.material={title:story.title,kind:story.kind,excerpt:story.body.slice(0,980).toWellFormed()};
    return entry;
  });
  return {context:{strategy:{goal:brief.goal,audience:brief.audience,assignments}},evidence};
}
