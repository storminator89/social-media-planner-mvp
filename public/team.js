import {api} from './campaign-core.js';
import {node,action,iconAction,editorialDialog,field,input,choose} from './editorial-ui.js';
import {CHANNELS,displayTitle} from './model.js';
import {brandPicker} from './ai-brands.js';
import {effectiveText} from './variants.js';
import {effectiveMediaItems} from './workflows/media-items.mjs';
import {channelIconName,createActionIcon} from './takt-icons.js';
import {takeApproved,workspace} from './team-draft.js';

const $=id=>document.getElementById('team-'+id);
const status=$('status'),content=$('content'),picker=$('select'),identity=$('identity');
const roles={owner:'Inhaber',editor:'Redaktion',reviewer:'Freigabe',viewer:'Lesen'};
const roleOptions=Object.entries(roles).slice(1);
const states={open:'Offen',changes:'Änderungen',approved:'Freigegeben',imported:'Übernommen'};
const activity={submit:'Zur Prüfung',edit:'Überarbeitet',comment:'Kommentar',approve:'Freigegeben',changes:'Änderung erbeten',
  revoked:'Freigabe aufgehoben',imported:'Als Entwurf übernommen'};
const date=t=>new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeStyle:'short'}).format(t);
const channelName=id=>CHANNELS.find(c=>c.id===id)?.name??id;
const revision=item=>item.versions.at(-1);
const memberName=id=>space.members.find(m=>m.id===id)?.name||'Ehemaliges Mitglied';
const editable=()=>['owner','editor'].includes(space.role);
const owner=()=>space.role==='owner';
const teams=body=>api('teams',body);
const requested=location.hash.slice(1);
// Preserve unsent notes only for this member and exact revision in this tab.
const notes=new Map();
let space,focus,filter='all',busy=false;
const keepNotice=text=>{status.textContent=text};
const pending=(fn,caption='Wird geladen …')=>async()=>{
  if(busy)return;
  busy=true;
  const main=document.querySelector('main');
  main.inert=true;main.setAttribute('aria-busy','true');keepNotice(caption);
  try{
    await fn();
    if(status.textContent===caption)keepNotice('');
  }catch(error){keepNotice(error.message||'Kundenbereich nicht verfügbar.')}
  finally{busy=false;main.inert=false;main.removeAttribute('aria-busy')}
};
function operation(action,data={}){
  return teams({action,space:space.id,version:space.version,...data});
}
function label(item){
  return node('span','team-label '+item.state,states[item.state]);
}
function accountBadge(name){
  return node('span','team-badge',name.trim().split(/\s+/).slice(0,2).map(s=>Array.from(s)[0]).join('').toLocaleUpperCase('de-DE'));
}
function channelBadge(id){
  const mark=node('span','team-channel',channelName(id));
  mark.prepend(createActionIcon(channelIconName(id)));return mark;
}
function reset(){
  content.replaceChildren();identity.replaceChildren();space=null;focus=null;filter='all';
}
async function load(id,desired){
  reset();
  $('picker').hidden=true;
  const {items}=await teams();
  picker.replaceChildren(...items.map(entry=>new Option(entry.name+(entry.pending?' · '+entry.pending+' offen':''),entry.id)));
  if(!items.length){
    const start=node('section','team-blank');
    start.append(createActionIcon('check-circle'),node('h2','','Die erste Freigabe'),
      node('p','','Lege einen Kundenbereich an oder nutze deinen Einladungscode.'));
    content.append(start);return;
  }
  const key=items.find(r=>r.id===id)?.id||items[0].id;
  picker.value=key;$('picker').hidden=false;
  await open(key,desired);
}
async function open(id,desired){
  reset();
  const data=await teams({action:'view',space:id});
  display(data,desired);
}
function display(data,desired){
  space=data;
  focus=data.focus??desired??data.items.find(e=>e.mayReview)?.id??data.items[0]?.id;
  if(![...picker.options].some(o=>o.value===space.id))picker.add(new Option(space.name,space.id));
  picker.value=space.id;
  picker.selectedOptions[0].textContent=space.name+(space.pending?' · '+space.pending+' offen':'');
  $('picker').hidden=false;
  history.replaceState(null,'','#'+space.id);
  if(filter!=='all'&&!space.items.some(i=>i.id===focus&&i.state===filter))filter='all';
  paint();
}
function create(){
  const {main,tools,dialog,run}=editorialDialog('Kunde anlegen','plus');
  const name=input('customer','','Kundenname',60),alias=input('alias','','Dein Name im Team',40),brand=node('select');
  const picker=brandPicker(brand,{manage:false});
  main.append(field('Kundenbereich',name),field('Dein Anzeigename',alias),field('Zugeordnete Marke',brand),
    node('small','','Teammitglieder sehen nur geteilte Fassungen. Markenwissen und Konten bleiben privat.'));
  tools.append(action('Anlegen',()=>run(async()=>{
    picker.headers();
    const data=await teams({action:'create',name:name.value.trim(),alias:alias.value.trim(),brandId:picker.id});
    dialog.close();filter='all';display(data);keepNotice('Bereich angelegt.');
  }),'check','primary'));
}
function join(){
  const {main,tools,dialog,run}=editorialDialog('Bereich beitreten','link');
  const code=input('invite-code','','Einmalcode einfügen',80,3);
  code.autocomplete='off';code.spellcheck=false;code.autocapitalize='none';
  main.append(field('Einladungscode',code));
  tools.append(action('Beitreten',()=>run(async()=>{
    const data=await teams({action:'join',code:code.value.trim()});
    code.value='';dialog.close();filter='all';display(data);keepNotice('Beigetreten.');
  }),'link','primary'));
}
function manage(){
  const ui=editorialDialog('Team','layers'),{main,tools,message,run,panel,tab,dialog}=ui;
  const page=kind=>panel([tab('Mitglieder',members,kind==='members'),
    ...(owner()?[tab('Einladen',invite,kind==='invite'),tab('Einstellungen',settings,kind==='settings')]:[])]);
  const change=async(action,body={})=>{
    const data=await operation(action,body);
    if(data.removed){dialog.close();await pending(()=>load())();return}
    display(data,focus);members();
  };
  function members(){
    page('members');
    for(const member of space.members){
      const row=node('div','ed-line');
      const info=node('div','ed-actions');info.append(accountBadge(member.name),node('strong','',member.name+(member.id===space.me?' · Du':'')));
      row.append(info);
      if(owner()&&member.role!=='owner'){
        const rail=node('div','ed-actions');
        const role=choose(roleOptions,member.role,'Rolle für '+member.name);
        role.onchange=()=>{
          const next=role.value;role.value=member.role;
          if(confirm('Rolle für '+member.name+' in „'+roles[next]+'“ ändern?'))void run(()=>change('role',{id:member.id,role:next}));
        };
        rail.append(role,iconAction(member.name+' entfernen',()=>run(async()=>{
          if(confirm('Zugriff von '+member.name+' beenden? Offene Freigaben dieser Person verfallen.'))await change('removeMember',{id:member.id});
        }),'x','quiet'));row.append(rail);
      }else row.append(node('span','ed-badge',roles[member.role]));
      main.append(row);
    }
    for(const item of space.invites??[]){
      const row=node('div','ed-line');
      row.append(node('small','',item.name+' · '+roles[item.role]+' · gültig bis '+date(item.until)),
        action('Widerrufen',()=>run(()=>change('cancel',{id:item.id})),'x','quiet'));
      main.append(row);
    }
    if(!owner())tools.append(action('Bereich verlassen',()=>run(async()=>{
      if(confirm('Zugriff auf diesen Kundenbereich beenden?'))await change('leave');
    }),'logout'));
  }
  function invite(){
    page('invite');
    const name=input('member','','Name für die Person im Team',40);
    const role=choose(roleOptions,'reviewer','Rolle');
    const hint=node('p','ed-preview');
    role.onchange=()=>hint.textContent=({editor:'Darf Texte schreiben und überarbeiten.',reviewer:'Darf prüfen, freigeben und Änderungen anfordern.',viewer:'Darf Fassungen und den Verlauf ansehen.'})[role.value];
    role.onchange();
    main.append(field('Anzeigename',name),field('Rolle',role),hint,
      node('small','','Für eine Person mit Zugang zu dieser Takt-Site. Der Code gilt 48 Stunden und kann einmal verwendet werden.'));
    tools.append(action('Code erstellen',()=>run(async()=>{
      const data=await operation('invite',{name:name.value.trim(),role:role.value});
      const code=data.code;delete data.code;
      display(data,focus);page('invite');
      const box=input('copy-code',code,'',80,3);box.readOnly=true;box.spellcheck=false;
      main.append(node('h3','',name.value.trim()+' · '+roles[role.value]),field('Einladungscode',box),
        node('small','','Nur hier sichtbar. Den Code vertraulich weitergeben. Die erste Person mit Site-Zugriff kann ihn einlösen.'));
      tools.append(action('Fertig',members,'check'),action('Kopieren',()=>run(async()=>{
        try{await navigator.clipboard.writeText(code);message('Code kopiert.')}
        catch{box.select();throw Error('Bitte den Code direkt kopieren.')}
      }),'copy','primary'));
    }),'link','primary'));
  }
  function settings(){
    page('settings');
    const name=input('customer',space.name,'Name',60);
    main.append(field('Name des Kundenbereichs',name));
    tools.append(action('Bereich löschen',()=>run(async()=>{
      if(confirm('Alle Fassungen, Einladungen und Zugänge für „'+space.name+'“ entfernen? Persönliche Entwürfe bleiben bestehen.'))await change('delete');
    }),'trash','quiet'),action('Speichern',()=>run(()=>change('rename',{name:name.value.trim()})),'check','primary'));
  }
  members();
}

function write(previous){
  const ui=editorialDialog(previous?'Neue Fassung':'Zur Freigabe','edit');
  const {main,tools,dialog,panel,tab,message,run}=ui;
  const before=previous?revision(previous):null;
  const fields=kind=>panel([
    ...(owner()&&!previous?[tab('Aus Entwürfen',()=>run(share),kind==='share')]:[]),
    tab(previous?'Überarbeiten':'Text schreiben',compose,kind==='compose')
  ]);
  const store=async(action,body)=>{
    const data=await operation(action,body);
    dialog.close();filter='all';display(data);keepNotice('Zur Prüfung eingereicht.');
  };
  function compose(){
    fields('compose');
    const title=input('title',before?.title,'Titel für das Team',100);
    const text=input('text',before?.text,'Beitrag schreiben …',20000,8);
    const channel=choose(CHANNELS.map(c=>[c.id,c.name]),previous?.channel||'linkedin','Kanal');channel.disabled=!!previous;
    const pair=node('div','ed-pair');pair.append(field('Titel',title),field('Kanal',channel));
    function count(){
      const limit=CHANNELS.find(c=>c.id===channel.value)?.limit;
      const n=[...text.value].length;
      message(n+' / '+limit+' Zeichen',n>limit);
    }
    text.oninput=channel.onchange=count;count();
    main.append(pair,field('Beitrag',text));
    if(previous)main.append(node('small','','Jede Änderung legt eine neue Fassung zur Prüfung vor. Vorhandene Medien bleiben erhalten.'));
    tools.append(action('Einreichen',()=>run(async()=>{
      if(!title.value.trim()||!text.value.trim())throw Error('Titel und Text ergänzen.');
      await store(previous?'edit':'submit',{title:title.value.trim(),text:text.value.trim(),
        ...(previous?{id:previous.id}:{channel:channel.value})});
    }),'check','primary'));
  }
  async function share(){
    fields('share');
    tools.append(action('Erneut laden',()=>run(share),'refresh'));
    const plan=await workspace().load();
    const available=plan.posts.filter(p=>p.status==='draft'&&p.channels.length);
    tools.replaceChildren();
    if(!available.length){
      main.append(node('p','ed-empty','Keine Entwürfe mit Kanal verfügbar.'));tools.append(action('Text schreiben',compose,'edit','primary'));return;
    }
    const post=choose(available.map(p=>[p.id,p.title||displayTitle(p)]),available[0].id,'Entwurf');
    const pick=()=>available.find(p=>p.id===post.value);
    const channel=node('select');
    const preview=node('article','ed-story');
    const media=node('input');media.type='checkbox';
    const consent=node('label','ed-opt');
    consent.append(media,node('span','','Originalmedien für alle Mitglieder dieses Bereichs freigeben'));
    const pair=node('div','ed-pair');pair.append(field('Entwurf',post),field('Kanal',channel));
    const send=action('Fassung teilen',()=>run(async()=>{
      if(media.checked&&!confirm('Originaldateien einschließlich möglicher Metadaten in „'+space.name+'“ teilen?'))return;
      await store('share',{post:post.value,channel:channel.value,revision:plan.revision,withMedia:media.checked});
    }),'check','primary');
    channel.onchange=()=>{
      const p=pick(),id=channel.value,body=effectiveText(p,id);
      const assets=effectiveMediaItems(p,id);
      const title=(p.title||'Beitrag').trim().split(/\r?\n/)[0].slice(0,100).toWellFormed();
      preview.replaceChildren(node('h3','',title),node('p','',body||'Kein Text'));
      if(assets.length){
        const files=node('div','team-files');
        for(const entry of assets)files.append(asset(entry));
        preview.append(files);
      }
      consent.hidden=!assets.length;media.checked=false;
      send.disabled=!body?.trim();
      message('Für '+space.name+' · '+channelName(id));
    };
    post.onchange=()=>{
      channel.replaceChildren(...pick().channels.map(id=>new Option(channelName(id),id)));
      channel.onchange();
    };
    post.onchange();
    main.append(pair,preview,consent);
    tools.append(send);
  }
  if(owner()&&!previous)void run(share);else compose();
}
function asset(entry){
  const video=entry.type.startsWith('video/');
  const el=node(video?'video':'img');el.src=entry.url;
  if(video){el.muted=true;el.playsInline=true;el.controls=true;el.preload='metadata';el.setAttribute('aria-label',entry.alt||'Video')}
  else{el.alt=entry.alt||'Geteiltes Bild';el.loading='lazy'}
  el.onerror=()=>el.replaceWith(node('small','','Medium nicht verfügbar'));
  return el;
}
function timeline(item){
  const history=node('details','team-history');
  history.append(node('summary','','Verlauf · '+item.events.length));
  for(const event of item.events.toReversed()){
    const article=node('article');
    const title=node('strong','',memberName(event.by)+' · '+activity[event.kind]);
    article.append(title,node('small','','Fassung '+event.number+' · '+date(event.at)));
    if(event.note)article.append(node('p','',event.note));
    history.append(article);
  }
  for(const version of item.versions.slice(0,-1).reverse()){
    const old=node('details');
    old.append(node('summary','','Fassung '+version.number+' · '+version.title),node('p','',version.text));
    history.append(old);
  }
  return history;
}

function details(item){
  const box=node('article','team-card team-review');
  const current=revision(item);
  const info=node('div','team-bar');
  info.append(channelBadge(item.channel),label(item));
  const actions=node('div','team-bar');
  if(editable())actions.append(action('Überarbeiten',()=>write(item),'edit'));
  if(owner())actions.append(iconAction('Aus dem Kundenbereich entfernen',pending(async()=>{
    if(!confirm('Diese Fassungen und Kommentare für das Team entfernen? Persönliche Entwürfe bleiben erhalten.'))return;
    display(await operation('remove',{id:item.id}));
  }),'trash','quiet'));
  const top=node('div','team-line');top.append(info,actions);
  box.append(top,node('h2','',current.title),node('small','',memberName(item.author)+' · Fassung '+current.number+' · '+date(current.at)),
    node('p','team-text',current.text));
  if(item.assets.length){
    const files=node('div','team-files');
    for(const entry of item.assets)files.append(asset(entry));box.append(files);
  }
  const last=item.events.findLast(e=>e.number===current.number&&e.note);
  if(last){
    const note=node('div','team-note');
    note.append(node('strong','',memberName(last.by)+' · '+activity[last.kind]),node('p','',last.note));box.append(note);
  }
  box.append(timeline(item));
  if(item.state==='approved'&&owner()){
    const rail=node('div','team-line');
    rail.append(node('small','','Eine eigene Kopie wird als Entwurf gespeichert.'),action('In Entwürfe übernehmen',pending(async()=>{
      const payload=await operation('copy',{id:item.id});
      await takeApproved(payload);
      try{display(await operation('imported',{id:item.id}),item.id)}
      catch{throw Error('Entwurf gespeichert. Aktuelle Freigabe im Team erneut prüfen.')}
      keepNotice('Kopie als Entwurf gespeichert. Kein Versand.');
    },'Entwurf speichern …'),'file','primary'));
    box.append(rail);
  }
  if(item.state==='imported'&&owner()){
    const link=node('a','ed-source','Entwurf öffnen');
    link.href='/#drafts?post=review-'+item.id+'-'+current.number;box.append(link);
  }
  if(space.role!=='viewer'){
    const key=[space.id,space.me,item.id,current.number].join('/');
    const comment=input('note',notes.get(key),'Kommentar für das Team',600,2);
    comment.oninput=()=>{if(comment.value)notes.set(key,comment.value);else notes.delete(key)};
    comment.setAttribute('aria-label','Kommentar');
    const send=kind=>pending(async()=>{
      if(kind!=='approve'&&!comment.value.trim())throw Error('Bitte einen Kommentar ergänzen.');
      const response=await operation(kind,{id:item.id,note:comment.value.trim()});
      notes.delete(key);display(response,item.id);
      keepNotice(kind==='approve'?'Freigabe erteilt. Kein Versand.':kind==='changes'?'Änderung angefordert.':'Kommentar gespeichert.');
    });
    const row=node('div','team-bar');
    row.append(action('Kommentieren',send('comment'),'message'));
    if(item.mayReview)row.append(action('Änderung anfordern',send('changes'),'edit'),action('Freigeben',send('approve'),'check','primary'));
    else if(item.state==='open'&&item.author===space.me)box.append(node('small','','Eine zweite Person muss diese Fassung freigeben.'));
    box.append(comment,row);
  }
  return box;
}

function paint(){
  const me=space.members.find(m=>m.id===space.me);
  identity.replaceChildren(accountBadge(me.name),node('span','',me.name+' · '+roles[me.role]),action('Team · '+space.members.length,manage,'layers'));
  const tabs=node('div','team-tabs');
  tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Freigabestatus');
  for(const [key,name] of Object.entries({all:'Alle',...states})){
    const count=space.items.filter(item=>key==='all'||item.state===key).length;
    if(!count&&key!=='all'&&filter!==key)continue;
    const tab=action(name+' '+count,()=>{filter=key;focus=null;paint()});
    tab.dataset.state=key;
    tab.setAttribute('aria-pressed',String(filter===key));
    tabs.append(tab);
  }
  const head=node('div','team-line');
  head.append(tabs);
  if(editable())head.append(action('Zur Freigabe',()=>write(),'plus','primary'));
  const rows=space.items.filter(item=>filter==='all'||item.state===filter);
  const chosen=rows.find(item=>item.id===focus)||rows[0];focus=chosen?.id;
  content.replaceChildren(head);
  if(!chosen){
    const start=node('section','team-blank');
    start.append(createActionIcon('check-circle'),node('h2','',!space.items.length?'Noch keine Fassungen':'Alles geprüft'),
      node('p','',owner()&&space.members.length===1?'Lade jemanden zur Freigabe ein.':'Weitere Fassungen erscheinen hier.'));
    if(owner()&&space.members.length===1)start.append(action('Team verwalten',manage,'layers'));
    content.append(start);return;
  }
  const grid=node('div','team-grid'),list=node('div','team-entries');
  list.setAttribute('role','group');list.setAttribute('aria-label','Geteilte Beiträge');
  for(const item of rows){
    const button=node('button','team-entry');
    button.type='button';button.setAttribute('aria-pressed',String(chosen===item));
    const row=node('div','team-line');row.append(channelBadge(item.channel),label(item));
    button.append(row,node('strong','',revision(item).title),node('small','',memberName(item.author)+' · Fassung '+revision(item).number));
    button.onclick=()=>{
      if(item.id===focus)return;
      focus=item.id;paint();
      const selected=content.querySelector('.team-entry[aria-pressed=true]');
      selected?.focus({preventScroll:true});selected?.scrollIntoView({block:'nearest',inline:'nearest'});
      keepNotice('');
    };
    list.append(button);
  }
  grid.append(list,details(chosen));content.append(grid);
}
$('refresh').onclick=pending(()=>load(space?.id,focus));
$('create').onclick=create;
$('join').onclick=join;
picker.onchange=pending(()=>open(picker.value));
void pending(()=>load(requested))();
