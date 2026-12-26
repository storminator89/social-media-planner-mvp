import {reportTimes,timeLabel,timeEvidence,timingStatus,createTimingPanel} from './posting-insights.js';
import {createPostingTimesUI} from './posting-times-ui.js';
import {createTaktStore} from './data-client/takt-adapter.mjs';
import {CHANNELS} from './model.js';
import {metricLabels,sourceLabel} from './report-channels.js';
const names={
  question:['Mit Frage','Ohne Frage','Stelle eine konkrete Frage.','Teste einen Abschluss ohne Frage.'],
  short:['Bis 280 Zeichen','Über 280 Zeichen','Bleib bei höchstens 280 Zeichen.','Probiere einen ausführlicheren Text mit mehr als 280 Zeichen.'],
  paragraphs:['Mit Absätzen','Ohne Absätze','Trenne deine Gedanken durch Leerzeilen.','Formuliere einen kompakten Absatz.'],
  hashtags:['Mit Hashtags','Ohne Hashtags','Teste einen passenden Hashtag.','Lass die Hashtags diesmal weg.'],
  link:['Mit Link','Ohne Link','Ergänze einen passenden Link.','Teste einen Beitrag ohne Link.'],
  list:['Mit Liste','Ohne Liste','Fasse die wichtigsten Punkte in einer Liste zusammen.','Erzähle in ganzen Sätzen ohne Liste.']
};
const number=n=>n.toLocaleString('de-DE');
function element(tag,text){
  const node=document.createElement(tag);
  node.textContent=text;
  return node;
}
async function request(brand,body){
  const url='/api/ai/knowledge/'+(brand?'learning':'brands');
  const response=await fetch(url,{method:body?'POST':'GET',cache:'no-store',
    headers:{...(brand?{'X-Takt-Brand':brand}:{}),...(body?{'Content-Type':'application/json','X-Planner-Request':'1'}:{})},
    body:JSON.stringify(body)});
  const data=await response.json();
  if(!response.ok)throw Error(data.error?.message||'KI-Wissen nicht verfügbar.');
  return data;
}

export function mountLearning(root,report){
  const {learning,provider,account,targetId,days,posts}=report;
  const panel=document.getElementById('learning-template').content.cloneNode(true);
  const find=s=>panel.querySelector(s);
  const goal=find('[data-goal]'),result=find('.learn-content'),summary=find('summary');
  const brand=find('.learn-options select'),enable=find('[data-enable]'),remove=find('[data-remove]');
  const status=find('[role=status]'),setup=find('[data-knowledge]');
  const labels=metricLabels(provider);
  const formula=find('[data-source]');
  formula.hidden=!learning.interactions;
  formula.textContent='Interaktionen = '+labels.reactions+' + '+labels.comments+'.';
  for(const key of Object.keys(learning))goal.add(new Option(labels[key],key));
  const best=find('[data-best-time]'),context=find('[data-time-context]'),plan=find('[data-time-plan]');
  const zone='Europe/Berlin';
  plan.onclick=async()=>{
    plan.disabled=true;
    try{
      const store=createTaktStore({timezone:zone,channels:CHANNELS});
      let state=await store.load();
      if(!plan.isConnected)return;
      const dialog=document.getElementById('posting-times-dialog');
      const ui=createPostingTimesUI({dialog,getState:()=>state,saveState:async next=>state=await store.save(next),
        createTimingPanel:(id,add)=>createTimingPanel(id,add,report,goal.value)});
      if(!ui.open(provider)){ui.destroy();throw Error()}
      const guard=event=>{if(ui.dirty){event.preventDefault();event.returnValue=''}};
      window.addEventListener('beforeunload',guard);
      dialog.addEventListener('close',()=>{window.removeEventListener('beforeunload',guard);ui.destroy()},{once:true});
    }catch{context.textContent='Planung konnte nicht geladen werden. Bitte erneut versuchen.'}
    finally{plan.disabled=false}
  };
  let settings,brief='',sequence=0;
  function render(){
    const {leader,patterns,count,median,recent}=learning[goal.value];
    const label=labels[goal.value];
    const insight=reportTimes(report,goal.value,zone);
    const top=insight.suggestions[0];
    best.textContent=top?timeLabel(top)+' · '+zone:'Beste Posting-Zeit';
    context.textContent=top?timeEvidence(top,label):timingStatus(insight);
    brief='';
    result.replaceChildren();
    const skipped=posts.length-count-recent;
    summary.textContent=[account,sourceLabel(provider),count+' auswertbar',recent&&recent+' unter 24 Std.',skipped&&skipped+' ohne Text oder Messwert'].filter(Boolean).join(' · ');
    if(count<3){
      result.append(element('strong',count+' von 3 Beiträgen für den ersten Vergleich'),
        element('p','Takt berücksichtigt Texte ab 24 Stunden mit Messwerten für dein Ziel.'));
      return;
    }
    const card=document.createElement('div');
    card.append(element('small',leader?'Spitzenwert · '+label:'Median · '+label),
      element('b',number(leader?.value??median)));
    if(leader)card.append(element('small','Median '+number(median)));
    const insights=document.createElement('div');
    const title=leader?.tied===1?posts[leader.index].title:leader?leader.tied+' Beiträge teilen sich den Spitzenplatz':'Kein Beitrag liegt über dem Median.';
    insights.append(element('strong',title));
    result.append(card,insights);
    brief='Ziel '+label+', '+count+' Beiträge ab 24 Stunden, Median '+number(median)+'. ';
    if(leader?.tied===1){
      const features=leader.traits.map(t=>names[t][0]).join(' · ');
      if(features)insights.append(element('p',features));
      brief+='Spitzenwert '+number(leader.value)+' ('+features+'). ';
    }
    if(!patterns.length){
      insights.append(element('p','Noch kein wiederkehrendes Muster. Teste zwei Varianten und ändere nur ein Merkmal.'));
      brief+='Kein wiederkehrendes Muster. ';
    }else{
      const first=patterns[0];
      insights.append(element('p','Nächster Test · '+names[first.trait][first.preferred?2:3]));
      const comparisons=document.createElement('div');
      comparisons.className='learn-pairs';
      for(const row of patterns){
        const [yes,no]=names[row.trait];
        const high=row.preferred?row.with:row.without,low=row.preferred?row.without:row.with;
        const pair=document.createElement('div');
        const a=row.preferred?yes:no,b=row.preferred?no:yes;
        pair.append(element('strong',a+' · '+number(high.median)),element('span',b+' · '+number(low.median)),
          element('small','Mediane aus '+high.count+' bzw. '+low.count+' Beiträgen'));
        comparisons.append(pair);
        brief+=a+' (n='+high.count+') Median '+number(high.median)+', '+b+' (n='+low.count+') '+number(low.median)+'. ';
      }
      result.append(comparisons);
    }
    if(top)brief+='Zeitfenster '+timeLabel(top)+' ('+zone+'). '+timeEvidence(top,label)+'. ';
    brief+='Schlage einen konkreten Vergleichstest vor. Keine kausalen Schlüsse.\n';
  }
  function controls(){
    const rule=settings?.rules[provider];
    const same=rule?.targetId===targetId;
    enable.disabled=!settings;
    enable.textContent=!rule?'Für KI verwenden':same&&rule.goal===goal.value&&days===rule.days?'Neu auswerten':'Einstellung ersetzen';
    remove.hidden=!rule;
    const active=rule?(!same?'Für anderes Konto hinterlegt':rule.ready?'Aktiv':'Gespeichert, noch kein Muster')+' · '+labels[rule.goal]+' · '+rule.days+' Tage · '+rule.count+' Beiträge. ':'';
    status.textContent=active+'Takt speichert auch Zeit und Messwert je Beitrag verschlüsselt. Die KI erhält nur Muster und Zahlen. Aktualisierung bei der nächsten passenden Anfrage nach 24 Std.'+
      (provider==='x'?' X kann das Speichern und weitere Abrufe berechnen.':'');
  }
  async function sync(action){
    const id=++sequence;
    const selected=brand.value;
    const body=action?{action,provider,version:settings.version,
      ...(action==='enable'?{targetId,days,goal:goal.value}:{})}:undefined;
    settings=null;
    controls();
    if(!selected)return;
    brand.disabled=goal.disabled=!!action;
    status.textContent=action?'Wird gespeichert …':'Wissen laden …';
    try{
      const data=await request(selected,body);
      if(id!==sequence)return;
      settings=data;
      controls();
    }catch(error){
      if(id!==sequence)return;
      status.textContent=error.message+' Marke erneut auswählen.';
      brand.value='';
    }finally{
      if(id===sequence)brand.disabled=goal.disabled=false;
    }
  }
  goal.onchange=()=>{render();controls()};
  brand.onchange=()=>sync();
  enable.onclick=()=>sync('enable');
  remove.onclick=()=>sync('remove');
  root.replaceChildren(panel);
  root.hidden=false;
  render();
  controls();
  async function loadBrands(){
    try{
      const {brands}=await request();
      setup.hidden=!!brands.length;
      brand.hidden=enable.hidden=!brands.length;
      brand.length=1;
      for(const {id,name} of brands)brand.add(new Option(name,id));
      brand.disabled=!brands.length;
    }catch{
      status.textContent='KI-Wissen nicht verfügbar. Du kannst die Auswertung weiterhin ansehen.';
      brand.hidden=enable.hidden=true;
    }
  }
  void loadBrands();
  setup.addEventListener('brands-updated',loadBrands);
  return {brief:()=>brief};
}
