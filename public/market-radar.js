import {action,choose,iconAction,node,sourceLink} from './editorial-ui.js';

const date=ms=>new Intl.DateTimeFormat('de-DE',{day:'numeric',month:'short'}).format(ms);
const kinds={industry:'News',competitor:'Wettbewerb',own:'Eigene Quelle'};
const count=(n,single,many)=>n+' '+(n===1?single:many);

export function marketPanel({ui,data,edit,refresh,plan}){
  const {main,tools,run}=ui,{market,config}=data;
  const full=config?.sources.length>=8;
  const setup=()=>edit(full?{}:{add:'competitor'});
  const add=action(full?'Quellen verwalten':'Wettbewerber hinzufügen',setup,full?'settings':'plus','primary');
  if(!market){
    const first=node('section','mr-intro');
    first.append(node('h3','','Was bewegt deine Branche?'),
      node('p','','Vergleiche öffentliche Websites und Feeds mit deinen Schwerpunkten.'),
      add);
    if(!full)first.append(action('News & RSS',()=>edit({add:'industry'}),'plus'));
    main.append(first);return;
  }
  const stories=new Map(data.items.map(item=>[item.id,item]));
  const top=node('div','ed-line'),intro=node('div','ed-lead');
  intro.append(node('small','',data.last?'Letzte 7 Tage · Stand '+date(data.last):'Öffentliche Quellen'),
    node('h3','',count(market.recent.length,'Fundstelle','Fundstellen')+' · '+count(market.topics.length,'Thema','Themen')));
  top.append(intro,iconAction('Markt aktualisieren',()=>run(refresh,'Prüfe Quellen …'),'refresh'));
  main.append(top);
  if(market.ready<market.total){
    const alert=action(market.ready+' von '+market.total+' Quellen geprüft',()=>edit({}),'alert','quiet');
    main.append(alert);
  }
  const list=node('div','mr-list');
  const current=market.recent.map(id=>stories.get(id));
  function evidence(story,topic){
    const item=node('div','mr-evidence'),meta=node('div','ed-meta');
    meta.append(sourceLink(story),node('small','',kinds[story.kind]+' · '+(story.date?'':'Erfasst ')+date(story.date??story.found)));
    item.append(meta,node('strong','',story.title));
    if(story.body!==story.title){
      const detail=node('details','mr-excerpt');
      detail.append(node('summary','','Auszug'),node('p','',story.body));item.append(detail);
    }
    if(story.kind!=='own')item.append(action('Beitrag planen',()=>plan(story,topic),'edit'));
    return item;
  }
  function topicRow(topic){
    const row=node('details','mr-topic'),header=node('summary');
    const title=node('div','mr-title');
    title.append(node('strong','',topic.label));
    if(topic.discovered)title.append(node('span','mr-tag','Entdeckt'));
    if(topic.gap)title.append(node('span','mr-gap','Themenlücke'));
    const stats=node('small','',count(topic.hosts,'Domain','Domains')+' · Wettbewerb '+topic.competitors+'/'+topic.stories.length);
    const total=node('span','mr-number',String(topic.stories.length));
    total.setAttribute('aria-label',count(topic.stories.length,'Fundstelle','Fundstellen'));
    header.append(title,stats,total);
    row.append(header);
    const detail=node('div','mr-detail');
    if(topic.previous.length&&topic.dated)detail.append(node('small','','Datierte Treffer · '+topic.dated+' in 7 Tagen · '+topic.previous.length+' in der Vorwoche'));
    if(market.own)detail.append(node('small','','Eigene Quellen · '+topic.own.length+' Treffer in 30 Tagen'));
    if(topic.discovered)detail.append(action('Schwerpunkt hinzufügen',()=>edit({topic:topic.label}),'plus','quiet'));
    for(const id of topic.stories)detail.append(evidence(stories.get(id),topic));
    for(const [label,ids] of [['Eigene Quellen',topic.own],['Vorwoche',topic.previous]]){
      if(!ids.length)continue;
      const more=node('details','mr-more');
      more.append(node('summary','',label+' · '+ids.length));
      for(const id of ids)more.append(evidence(stories.get(id),topic));
      detail.append(more);
    }
    row.append(detail);return row;
  }
  if(current.length){
    const filters=node('div','ed-actions mr-filters');
    const options=[['Themen',market.topics,topicRow],['Wettbewerb',current.filter(s=>s.kind==='competitor'),s=>evidence(s)],['Alle Treffer',current,s=>evidence(s)]];
    const competitors=options[1][1];
    const urls=[...new Set(competitors.map(s=>s.source))];
    const picker=choose([['','Alle Wettbewerber'],...urls.map(url=>[url,url.replace('https://','')])],'','Wettbewerber filtern');
    picker.onchange=()=>filter(1);
    function filter(index){
      const [,rows,draw]=options[index];
      picker.hidden=index!==1||urls.length<2;
      list.replaceChildren(...rows.filter(r=>picker.hidden||!picker.value||r.source===picker.value).map(draw));
      for(const b of filters.children)b.setAttribute('aria-pressed',String(b.value===String(index)));
    }
    options.forEach(([label,rows],i)=>{
      if(!rows.length)return;
      const b=action(label,()=>filter(i));b.value=String(i);filters.append(b);
    });
    if(filters.childElementCount>1)main.append(filters);
    filter(market.topics.length?0:2);
    if(urls.length>1)main.append(picker);
    main.append(list);
    if(!market.topics.length)main.append(action('Schwerpunkte festlegen',()=>edit({topics:true}),'settings'));
  }else main.append(node('p','ed-empty',data.last?'Keine aktuellen Treffer. Prüfe deine Quellen oder öffne ältere Beiträge im Content Radar.':'Aktualisiere deine Quellen.'));
  const help=node('details','mr-help');
  help.append(node('summary','','Wie wird gezählt?'),
    node('p','','Jede Adresse zählt einmal pro Thema. Ohne Datum gilt die erste Erfassung der jeweiligen Version. Entdeckte Begriffe stehen in Überschriften auf mindestens zwei Domains.'),
    node('p','','Eine Themenlücke bedeutet, dass unter den eigenen Radar-Treffern der letzten 30 Tage kein passender Text liegt. Grundlage sind bis zu 40 gespeicherte Treffer. Reichweite und Interaktionen werden hier nicht gemessen.'));
  main.append(help);
  if(!full)tools.append(iconAction('Quellen verwalten',()=>edit({}),'settings','quiet'));
  tools.append(add);
}
