import {field,action,node,input,choose} from './editorial-ui.js';
import {goals,previewWeeks} from './workflows/strategy.mjs';
import {nextMonday} from './workflows/ai-week.mjs';
import {CHANNELS} from './model.js';
import {createActionIcon} from './takt-icons.js';

const format=value=>value.toLocaleString('de-DE');
const date=day=>new Date(day+'T12:00Z').toLocaleDateString('de-DE',{day:'numeric',month:'short',timeZone:'UTC'});
const states={empty:'Noch keine Werte',partial:'Wenige Tageswerte',behind:'Unter Zieltempo',onTrack:'Im Plan',reached:'Ziel erreicht'};
const labels=Object.fromEntries(Object.entries(goals).map(([id,v])=>[id,v.name]));

export function objectiveFields(host,value){
  const area=node('details','strategy-setup'),label=node('summary');
  area.open=!!value;
  const metric=choose([['','Ohne Monatsziel'],...Object.entries(goals).map(([id,v])=>[id,v.name])],value?.metric??'','Kennzahl');
  const target=input('objective-target',value?.target??'','z. B. 5',7);
  target.type='number';target.min='1';target.max='1000000';target.step='1';
  const adapt=node('input');adapt.type='checkbox';adapt.checked=!!value?.adapt;
  const check=node('label','ed-opt');
  check.append(adapt,node('span','','Themen und Vorschläge an Website-Ergebnisse anpassen'));
  const pair=node('div','ed-pair');pair.append(field('Kennzahl',metric),field('Zielwert',target));
  metric.onchange=()=>{
    target.disabled=!metric.value;check.hidden=!metric.value;
    label.textContent=metric.value?'Monatsziel · '+labels[metric.value]:'Monatsziel hinzufügen';
  };
  metric.onchange();area.append(label,pair,check);host.append(area);
  return ()=>{
    if(!metric.value)return {};
    if(!target.value||!target.validity.valid){
      area.open=true;target.focus();throw Error('Zielwert von 1 bis 1.000.000 eingeben.');
    }
    return {objective:{metric:metric.value,target:Number(target.value),adapt:adapt.checked}};
  };
}

function valueLabel(data){
  const p=data.strategy.progress,{target,metric}=data.config.objective;
  return (p?.total==null?'–':format(p.total))+' / '+format(target)+' '+goals[metric].name;
}

export function objectiveButton(data,open){
  const p=data.strategy.progress;
  const button=action('',open,'','strategy-button');
  const left=node('span');
  left.append(node('strong','',valueLabel(data)),node('small','',p?states[p.status]:'Werte nicht verfügbar'));
  button.append(left,createActionIcon('chevron-right'));
  button.title='Strategie und Monatsziel';
  return button;
}

export function strategyPanel({ui,data,edit,transfer,results,zone}){
  const {main,tools}=ui,{plan,progress}=data.strategy;
  const {objective}=data.config;
  const group=node('article','strategy-goal');
  const bar=node('div','ed-line');
  const month=progress?new Date(progress.month+'-01T12:00Z').toLocaleDateString('de-DE',{month:'long',year:'numeric',timeZone:'UTC'}):'Monatsziel';
  bar.append(node('strong','',month),action('Anpassen',edit,'edit','quiet'));
  const result=node('div','ed-line');
  result.append(node('strong','strategy-value',valueLabel(data)),node('span','ed-badge',progress?states[progress.status]:'Nicht verfügbar'));
  group.append(bar,result);
  if(progress?.total!=null){
    const meter=node('progress');meter.value=Math.min(progress.total,objective.target);meter.max=objective.target;
    meter.setAttribute('aria-label',valueLabel(data));group.append(meter);
    const notes=node('div','ed-line');
    const text=progress.remaining?'Noch '+format(progress.remaining):'Ziel erreicht';
    notes.append(node('small','',text),node('small','',progress.days+' von '+progress.elapsed+' Tagen · bis '+date(progress.last)+' · '+progress.zone));
    group.append(notes);
  }else group.append(node('small','',progress?'Tageswerte aus deinen Messlinks':'Website-Ergebnisse konnten nicht geladen werden.'));
  group.append(action('Website-Erfolg',results,'chart','quiet'));
  main.append(group);
  const test=progress?.test;
  if(test){
    const panel=node('article','ed-story');
    const channel=CHANNELS.find(c=>c.id===test.channel)?.name??test.channel;
    panel.append(node('strong','','Thema erneut testen · '+test.topic),
      node('small','',channel+' · '+format(test.typical)+' statt '+format(test.baseline)+' '+labels[objective.metric]+
        ' im Median der ersten 7 Tage · '+test.count+' gegenüber '+test.others+' Beiträgen'));
    main.append(panel);
  }
  const header=node('div','ed-line');
  const count=choose([[4,'4 Wochen'],[8,'8 Wochen'],[12,'12 Wochen']],'4','Vorschauzeitraum');
  header.append(node('h3','','Redaktionsplan'),field('Vorschau',count));
  const weeks=node('div','strategy-weeks');
  const first=nextMonday(Date.now(),zone);
  function paint(){
    const topics=[...new Set(data.config.topics.split(/[,\n]+/).map(x=>x.trim()).filter(Boolean))].slice(0,12);
    weeks.replaceChildren();
    for(const entry of previewWeeks(plan,topics,first,Number(count.value))){
      const item=node('article','strategy-week'),heading=node('div','ed-line');
      heading.append(node('small','',date(entry.start)+' – '+date(entry.end)),node('span','ed-badge',entry.name));
      const title=node('strong','',entry.topic||entry.focus);
      const content=node('p','',entry.topic?entry.focus:entry.question);
      item.append(heading,title,content);
      if(entry.experiment)item.append(node('small','','Erneut testen · '+(CHANNELS.find(c=>c.id===plan.channel)?.name??plan.channel)));
      item.append(action('Woche planen',()=>transfer(entry.start),'calendar','quiet'));
      weeks.append(item);
    }
  }
  count.onchange=paint;paint();
  main.append(header,weeks);
  tools.append(action('4 Wochen planen',()=>transfer(first,4),'calendar','primary'));
}
