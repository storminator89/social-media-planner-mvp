import {dailyFocus} from './daily-focus.js';
import {readInboxBrief} from './inbox-brief.js';
import {api} from './campaign-core.js';
import {action,editorialDialog,node} from './editorial-ui.js';
import {channelIconName,createActionIcon} from './takt-icons.js';
import {CHANNELS} from './model.js';

let pending;
function line(icon,title,detail,button,go){
  const element=node('div','daily-line');
  const label=node('div','daily-copy');
  label.append(node('strong','',title),node('small','',detail));
  const symbol=node('span','daily-symbol');
  symbol.append(createActionIcon(icon));
  const control=typeof go==='string'?node('a','daily-link',button):action(button,go,'','daily-link');
  if(typeof go==='string')control.href=go;
  control.append(createActionIcon('arrow-right'));
  element.append(symbol,label,control);
  return element;
}
function group(body,{icon,title,entries,desc,button,go}){
  if(!entries.length)return;
  if(entries.length===1){body.append(line(icon,title(1),desc(entries[0]),button,go(entries[0])));return}
  body.append(line(icon,title(entries.length),desc(entries[0]),'Auswählen',()=>{
    const ui=editorialDialog(title(entries.length),icon);
    for(const entry of entries){
      const card=node('article','ed-story');
      const top=node('div','ed-meta');
      if(entry.channel){
        top.append(createActionIcon(channelIconName(entry.channel)),node('span','',CHANNELS.find(c=>c.id===entry.channel)?.name));
      }
      top.append(node('strong','',desc(entry)));card.append(top);
      if(entry.body)card.append(node('p','',entry.body.slice(0,200)+(entry.body.length>200?' …':'')));
      const fn=go(entry);
      if(typeof fn==='string'){
        const link=node('a','ed-source',button);link.href=fn;card.append(link);
      }else card.append(action(button,()=>{ui.close();fn()},'arrow-right'));
      ui.main.append(card);
    }
  }));
}
function paint(body,state,{posts,zone,campaigns}){
  const {team,review,reuse}=dailyFocus(state,posts,Date.now());
  const inbox=readInboxBrief(state.scope);
  const items=document.createDocumentFragment();
  if(inbox){
    const time=new Intl.DateTimeFormat('de-DE',{timeZone:zone,day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(inbox.time);
    items.append(line('message',inbox.count+(inbox.count===1?' mögliche Kundenanfrage':' mögliche Kundenanfragen'),
      'Offene Kommentare · Stand '+time,'Antworten','./comments.html?signal=interest&view=open'+(inbox.provider==='all'?'':'&provider='+inbox.provider)));
  }
  group(items,{icon:'check-circle',entries:team,title:n=>n===1?'Im Team abstimmen':n+' Kundenbereiche mit Aufgaben',
    desc:c=>[c.name,c.pending&&c.pending+' prüfen',c.changes&&c.changes+' überarbeiten',c.approved&&c.approved+' übernehmen'].filter(Boolean).join(' · '),
    button:'Öffnen',go:c=>'./team.html#'+c.id});
  group(items,{icon:'chart',entries:review,title:n=>n+(n===1?' Kampagne prüfen':' Kampagnen prüfen'),
    desc:c=>[c.title,c.status==='Messwerte ergänzen'?c.status:c.label].join(' · '),
    button:'Auswerten',go:c=>()=>campaigns(null,c.id)});
  group(items,{icon:'copy',entries:reuse,title:n=>n+(n===1?' Beitrag wiederverwenden':' Beiträge wiederverwenden'),
    desc:c=>[c.detail+' in 30 Tagen',c.title].join(' · '),button:'Serie erstellen',
    go:c=>()=>campaigns({title:c.title,body:c.body,reusePost:c.id,goal:'Knüpfe an diesen Beitrag an und entwickle einen neuen Blickwinkel.'})});
  body.replaceChildren(items);
  body.hidden=!body.childElementCount;
}

export async function showDaily(body,options){
  if(!body)return;
  try{
    pending??=api('briefing').finally(()=>{pending=null});
    const result=await pending;
    if(body.isConnected)paint(body,result,options);
  }catch{/* The planner remains useful when the optional encrypted workspace is offline. */}
}
