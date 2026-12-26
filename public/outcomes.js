import {api} from './campaign-core.js';
import {node,input,field,action,iconAction,choose,editorialDialog} from './editorial-ui.js';
import {CHANNELS,displayTitle,dateKey,zonedNow} from './model.js';
import {fields,fieldNames,totals,dailyCsv,readDaily} from './outcome-stats.js';
import {effectiveText} from './variants.js';

const channelName=id=>CHANNELS.find(c=>c.id===id)?.name??id;
const n=value=>value.toLocaleString('de-DE');
export function reportMetrics(data){
  const grid=node('div','ed-totals');
  for(const [i,key] of fields.entries()){
    const item=node('div');
    item.append(node('strong','',data.entries?n(data[key]):'–'),node('small','',fieldNames[i]));
    grid.append(item);
  }
  return grid;
}
function exportRows(data){
  const file=new Blob([dailyCsv(data)],{type:'text/csv;charset=utf-8'});
  const a=node('a');
  a.href=URL.createObjectURL(file);a.download='takt-tageswerte.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}

export function openResults({posts,zone,only,subset,channel,apply,changed=()=>{}}){
  const {main,tools,panel,tab,message,run,close}=editorialDialog('Website-Erfolg','chart');
  let state,from='',to='',network=channel||'';
  const date=dateKey(zonedNow(zone));
  const targets=()=>posts.filter(p=>['draft','scheduled'].includes(p.status)&&p.channels.length&&(!only||p.id===only));
  const postById=id=>posts.find(p=>p.id===id);
  function paint(mode){
    panel([tab('Auswertung',list,mode==='list'),tab('Link erstellen',create,mode==='new'),tab('Tageswerte',()=>daily(),mode==='entries')]);
  }
  async function save(action,body){
    state=await api('results',{action,version:state.version,...body});
    changed(state);
  }
  function list(highlight){
    paint('list');
    const filter=choose([['','Alle Kanäle'],...CHANNELS.map(c=>[c.id,c.name])],network,'Kanal');
    const toolbar=node('div','ed-period');
    toolbar.append(field('Kanal',filter));
    const a=input('from',from,'',10),b=input('to',to,'',10);
    for(const element of [a,b]){element.type='date';element.max=date}
    toolbar.append(field('Von',a),field('Bis',b));
    main.append(toolbar);
    const results=node('div','ed-list');main.append(results);
    function show(){
      network=filter.value;from=a.value;to=b.value;
      results.replaceChildren();
      if(from&&to&&to<from){message('Datumsbereich prüfen.',true);return}
      const report=totals(state,{from,to,channel:network,postIds:only?[only]:subset});
      if(typeof highlight==='string')report.links.sort((a,b)=>Number(b.code===highlight)-Number(a.code===highlight));
      results.append(reportMetrics(report));
      for(const row of report.links){
        const post=postById(row.post);
        const card=node('article','ed-story'),top=node('div','ed-meta');
        top.append(node('strong','ed-badge',channelName(row.channel)),node('span','',row.campaign));
        const title=node('h3','',post?.title||post&&displayTitle(post)||'Beitrag nicht mehr in der Planung');
        const line=node('div','ed-actions');
        const disclosure=node('details','ed-detail');disclosure.append(node('summary','','Link & Messcode'),node('p','',row.url),node('strong','',row.code));
        const remove=iconAction('Link und Messwerte entfernen',()=>run(async()=>{
          if(!confirm('Linkzuordnung und alle zugehörigen Zahlen entfernen? Bereits geteilte Links bleiben erreichbar.'))return;
          await save('remove',{code:row.code});list();
        }),'trash','quiet');
        line.append(remove,action('Werte',()=>daily(row.code),'chart'),action('Kopieren',()=>run(async()=>{
          try{await navigator.clipboard.writeText(row.url);message('Link kopiert.')}
          catch{disclosure.open=true;throw Error('Bitte den Link direkt kopieren.')}
        }),'copy'));
        if(apply&&row.post===only)line.append(action('Einfügen',()=>{
          try{apply(row);close()}catch(e){message(e.message,true)}
        },'link','primary'));
        card.append(top,title,reportMetrics(row),disclosure,line);results.append(card);
      }
      if(!report.links.length)results.append(node('p','ed-empty','Noch keine Messlinks für diese Auswahl.'));
      else if(!report.entries)results.append(node('p','ed-empty','Teile den Link im Beitrag und übernimm Tageswerte aus deiner Webanalyse.'));
      message(report.entries?n(report.entries)+(report.entries===1?' Tageswert':' Tageswerte'):'Noch keine Messwerte.');
    }
    filter.onchange=a.onchange=b.onchange=show;show();
    tools.append(action('Link erstellen',create,'plus','primary'));
  }
  function create(){
    paint('new');
    const candidates=targets();
    if(!candidates.length){
      main.append(node('p','ed-empty','Speichere zuerst einen Beitrag mit Kanal als Entwurf.'));
      return;
    }
    const post=choose(candidates.map(p=>[p.id,p.title||displayTitle(p)]),candidates[0].id,'Beitrag');
    const target=node('select');
    const name=input('campaign','','z. B. Frühlingsaktion',60);
    const url=input('url','','https://…',1800);url.type='url';
    const preview=node('div','ed-preview');
    const pair=node('div','ed-pair');
    const help=node('small','','Der Kampagnenname steht im öffentlichen Link. Bestehende UTM-Parameter werden ersetzt.');
    pair.append(field('Kanal',target),field('Kampagne',name));
    main.append(field('Beitrag',post),pair,field('Öffentliche Zielseite',url),help,preview);
    function suggest(){
      const value=effectiveText(postById(post.value),target.value)||'';
      url.value=value.split(/\s+/).find(v=>/^https:\/\//i.test(v))??'';
      inspect();
    }
    function inspect(){
      preview.textContent='';
      try{
        const address=new URL(url.value);
        if(address.protocol==='https:')preview.textContent=address.hostname+'  ·  '+channelName(target.value)+'  ·  '+(name.value||'Social');
      }catch{/* Wait for a complete public URL. */}
    }
    post.onchange=()=>{
      const p=postById(post.value);
      target.replaceChildren(...p.channels.map(id=>new Option(channelName(id),id)));
      if(p.channels.includes(network))target.value=network;
      name.value=p.tags?.find(t=>t.startsWith('Kampagne · '))?.slice(11)??'Social';
      suggest();
    };
    target.onchange=suggest;
    url.oninput=name.oninput=inspect;
    post.onchange();
    tools.append(action('Link erstellen',()=>run(async()=>{
      await save('create',{post:post.value,channel:target.value,campaign:name.value.trim(),url:url.value.trim()});
      network=target.value;from=to='';list(state.links[0].code);message('Link erstellt.');main.querySelector('details').open=true;
    },'Link erstellen …'),'link','primary'));
  }
  function daily(code){
    paint('entries');
    const options=state.links.filter(l=>(!only||l.post===only)&&(!subset||subset.includes(l.post)));
    if(!options.length){
      main.append(node('p','ed-empty','Erstelle zuerst einen Link zu deiner Website.'));tools.append(action('Link erstellen',create,'plus','primary'));return;
    }
    const link=choose(options.map(l=>[l.code,[channelName(l.channel),l.campaign,l.code].join(' · ')]),code||options[0].code,'Messlink');
    const day=input('day',date,'',10);day.type='date';day.max=date;
    const pair=node('div','ed-pair');pair.append(field('Messlink',link),field('Datum',day));
    const stats=node('div','ed-totals');
    const counters=fields.map((key,i)=>{
      const cell=input(key,0,'0',8);cell.type='number';cell.min='0';cell.max='10000000';cell.step='1';
      stats.append(field(fieldNames[i],cell));return cell;
    });
    function update(){
      const existing=state.days.find(d=>d.code===link.value&&d.day===day.value);
      counters.forEach((c,i)=>c.value=existing?.[fields[i]]??0);
      message(existing?'Gespeicherte Tageswerte':'Neuer Tageswert');
    }
    day.onchange=link.onchange=update;update();
    main.append(pair,stats);
    const csv=node('div','ed-story'),bar=node('div','ed-actions');
    const file=node('input');file.type='file';file.accept='.csv,text/csv';
    const selected=()=>state.days.filter(row=>options.some(l=>l.code===row.code));
    bar.append(action('CSV-Vorlage',()=>exportRows(options.map(o=>({day:date,code:o.code,visits:0,leads:0,signups:0,sales:0}))),'file'));
    if(selected().length)bar.append(action('CSV-Export',()=>exportRows(selected()),'download'));
    csv.append(node('h3','','CSV-Import'),node('small','','Ein Wert pro Tag und Messlink. Ein erneuter Import ersetzt den Tageswert.'),bar,field('Datei auswählen',file));
    file.onchange=()=>run(async()=>{
      if(!file.files[0])return;
      if(file.files[0].size>100000)throw Error('Bitte höchstens 250 Tageswerte importieren.');
      const rows=readDaily(await file.files[0].text());
      if(rows.some(row=>!options.some(o=>o.code===row.code)))throw Error('Unbekannte Messlinks in der Auswahl.');
      if(!confirm(rows.length+' Tageswerte übernehmen? Vorhandene Werte desselben Tages und Links werden ersetzt.'))return;
      await save('import',{rows});list();message(rows.length+' Tageswerte importiert.');
    });
    main.append(csv);
    tools.append(action('Speichern',()=>run(async()=>{
      if(!day.value||!day.validity.valid||counters.some(c=>!c.value||!c.validity.valid))throw Error('Datum und ganze Zahlen ab null angeben.');
      const row={day:day.value,code:link.value,...Object.fromEntries(fields.map((k,i)=>[k,Number(counters[i].value)]))};
      await save('import',{rows:[row]});list();message('Tageswert gespeichert.');
    }),'check','primary'));
  }
  async function load(){
    return run(async()=>{
      state=await api('results');
      if(only&&!state.links.some(link=>link.post===only))create();else list();
    });
  }
  tools.append(action('Neu laden',load,'refresh'));void load();
}
