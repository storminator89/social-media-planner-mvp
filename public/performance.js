import {createTaktStore} from './data-client/takt-adapter.mjs';
import {openResults} from './outcomes.js';
import {fetchReport} from './posting-insights.js';
import {metricLabels,metricIcons,metricOrder,needsAccess,sourceLabel} from './report-channels.js';
import {mountLearning} from './post-learning.js';
import {CHANNELS} from './model.js';
import {readDeliveries} from './performance-history.js';
import {actionIcon,channelIconName,createActionIcon} from './takt-icons.js';
import {reportFilters, reportQuery} from './report-navigation.js';
import {stageStudioAnalysis} from './editorial-dashboard.js';

const nodes = Object.fromEntries([...document.querySelectorAll('[id^="performance-"]')]
  .map(node => [node.id.slice('performance-'.length),node]));
nodes.results.onclick=async()=>{
  nodes.results.disabled=true;
  try{
    const state=await createTaktStore({channels:CHANNELS,timezone:'Europe/Berlin'}).load();
    openResults({posts:state.posts,zone:state.settings?.timezone||'Europe/Berlin'});
  }catch{nodes.status.textContent='Planung konnte nicht geladen werden. Bitte erneut versuchen.'}
  finally{nodes.results.disabled=false}
};
const names = Object.fromEntries(CHANNELS.map(({id,name})=>[id,name]));
for(const channel of CHANNELS) nodes.provider.add(new Option(channel.name,channel.id));
const report = reportFilters(location.search);
const requested=new URLSearchParams(location.search).get('provider');
if(Object.hasOwn(names,requested))nodes.provider.value=requested;
for(const {name,id} of CHANNELS){
  const link=document.createElement('a');
  link.href='?provider='+id;
  link.append(createActionIcon(channelIconName(id)),name);
  nodes.discover.append(link);
}
nodes.period.value = report.days;
nodes.mode.value = report.mode;
let deliveries = [];
let filter = 'all';
function showHistory() {
  const groups = {all:['layers','Vorgänge'],published:['check-circle','Veröffentlicht'],open:['clock','Offen / Übergabe'],failed:['alert','Nicht versendet']};
  nodes.filters.hidden = !deliveries.length;
  nodes.filters.replaceChildren();
  for(const [key,[icon,label]] of Object.entries(groups)){
    const count = key==='all'?deliveries.length:deliveries.filter(row=>row.group===key).length;
    const button=document.createElement('button');
    button.type='button';
    button.dataset.group=key;
    button.setAttribute('aria-pressed',String(filter===key));
    button.disabled=!count;
    button.innerHTML='<span>'+actionIcon(icon)+label+'</span><strong>'+numberFormat.format(count)+'</strong>';
    nodes.filters.append(button);
  }
  const fragment=document.createDocumentFragment();
  for(const row of deliveries){
    if(filter!=='all'&&filter!==row.group)continue;
    const card=nodes.post.content.cloneNode(true);
    card.querySelector('li').classList.add('delivery');
    card.querySelector('.network').dataset.channel=row.channel;
    card.querySelector('.network').innerHTML=actionIcon(channelIconName(row.channel));
    const time=card.querySelector('time');
    time.dateTime=row.date;
    time.textContent=[names[row.channel],row.target,dateFormat.format(new Date(row.date))].filter(Boolean).join(' · ');
    card.querySelector('h2').textContent=row.title;
    const badge=document.createElement('span');
    badge.className='badge '+row.group;
    badge.textContent=row.status;
    card.querySelector('dl').replaceWith(badge);
    if(row.link){
      const link=card.querySelector('a');
      link.hidden=false;
      link.href=row.link;
      link.title=row.link.startsWith('/')?'Beleg öffnen':'Original öffnen';
      link.setAttribute('aria-label',link.title+' · '+time.textContent);
    }
    fragment.append(card);
  }
  nodes.posts.replaceChildren(fragment);
}
nodes.filters.addEventListener('click',event=>{
  const button=event.target.closest('[data-group]');
  if(!button||button.disabled)return;
  filter=button.dataset.group;
  showHistory();
  nodes.filters.querySelector('[aria-pressed=true]').focus({preventScroll:true});
});

const dateFormat = new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Berlin'});
const numberFormat = new Intl.NumberFormat('de-DE');
let currentRequest;
let analysis = '';

let dataset,learning;
let sort = 'date';

function renderSummary(posts,keys,labels) {
  const icons=metricIcons;
  nodes.summary.hidden = !posts.length;
  nodes.summary.replaceChildren();
  for (const key of ['date',...keys]) {
    const name = key === 'date' ? 'Beiträge' : labels[key];
    const values = posts.map(post => post.metrics[key]).filter(Number.isFinite);
    const total = key === 'date' ? posts.length : values.length ? values.reduce((a,b)=>a+b,0) : null;
    const partial = key !== 'date' && values.length && values.length < posts.length;
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.sort = key;
    button.disabled = total === null;
    button.setAttribute('aria-pressed',String(sort === key));
    button.title = key === 'date' ? 'Neueste zuerst' : total === null ? 'Nicht verfügbar' : 'Nach '+name+' sortieren';
    button.innerHTML = '<span>'+actionIcon(icons[key])+name+'</span><strong>'+(total === null ? '—' : numberFormat.format(total))+'</strong>'
      + (partial ? '<small>'+values.length+' von '+posts.length+' Beiträgen</small>' : '')
      + (sort === key ? actionIcon('chevron-down') : '');
    nodes.summary.append(button);
  }
}

function renderPosts(data) {
  dataset = data;
  const {provider,days,hasMore} = data;
  const posts = [...data.posts];
  const labels=metricLabels(provider);
  const metricKeys=metricOrder(provider);
  if (sort !== 'date' && !posts.some(p=>Number.isFinite(p.metrics[sort]))) sort = 'date';
  posts.sort((a,b)=>sort === 'date' ? Date.parse(b.date)-Date.parse(a.date) : (b.metrics[sort] ?? -1)-(a.metrics[sort] ?? -1));
  renderSummary(posts,metricKeys,labels);
  const maxima = Object.fromEntries(metricKeys.map(key=>[key,
    Math.max(0,...posts.map(post=>post.metrics[key]).filter(Number.isFinite))
  ]));
  const fragment = document.createDocumentFragment();
  let hasMetrics = false;
  const context = [`${names[provider]}, ${sourceLabel(provider)}, letzte ${days} Tage`,
    'Aktueller Zählerstand pro Beitrag. Fehlende Werte sind nicht verfügbar.'];
  for (const [index,post] of posts.entries()) {
    const card = nodes.post.content.cloneNode(true);
    const time = card.querySelector('time');
    card.querySelector('.network').dataset.channel = provider;
    card.querySelector('.network').innerHTML = actionIcon(channelIconName(provider));
    time.dateTime = post.date;
    time.textContent = dateFormat.format(new Date(post.date));
    card.querySelector('h2').textContent = post.title || 'Beitrag ohne Text';
    const summary = [];
    const metrics=card.querySelector('dl');
    for (const metric of metricKeys) {
      const value = post.metrics[metric]??null;
      const pair=document.createElement('div'), label=document.createElement('dt'),cell=document.createElement('dd');
      label.append(createActionIcon(metricIcons[metric]),labels[metric]);
      cell.dataset.metric=metric;
      pair.append(label,cell);
      metrics.append(pair);
      if (value === null) {
        cell.dataset.unavailable = '';
        cell.setAttribute('aria-label','Nicht verfügbar');
        cell.title = 'Nicht verfügbar';
        cell.textContent = '—';
      } else {
        hasMetrics = true;
        cell.textContent = numberFormat.format(value);
        // Give each metric its own scale. Unreported values have no mark.
        if (maxima[metric] && posts.length > 1) {
          const meter = document.createElement('meter');
          meter.setAttribute('aria-hidden','true');
          meter.max = maxima[metric];
          meter.value = value;
          cell.title = labels[metric] + ' · Höchstwert in der Auswahl: ' + numberFormat.format(meter.max);
          cell.append(meter);
        }
      }
      summary.push(`${labels[metric]} ${value ?? 'nicht verfügbar'}`);
    }
    const link = card.querySelector('a');
    if (post.link) {
      link.setAttribute('aria-label',names[provider]+' öffnen · '+time.textContent);
      link.href = post.link;
      link.hidden = false;
    }
    context.push(`Beitrag ${index+1} (${time.textContent}): ${summary.join(', ')}`);
    fragment.append(card);
  }
  nodes.posts.replaceChildren(fragment);
  nodes.status.textContent = posts.length === 0 ? 'Keine passenden Beiträge im Zeitraum.'
    : !hasMetrics ? names[provider]+' liefert derzeit keine Kennzahlen.'
    : data.partial ? 'Einige Beiträge konnten nicht ausgewertet werden.'
    : hasMore ? 'Die neuesten 20 passenden Beiträge.' : '';
  if (hasMore) context.push('Auszug mit den neuesten Beiträgen.');
  analysis = context.join('\n').slice(0,2000).toWellFormed();
  nodes.analysis.hidden = !hasMetrics;
}

async function load(confirmX=false) {
  currentRequest?.abort();
  const controller = new AbortController();
  currentRequest = controller;
  const provider = nodes.provider.value;
  const meta=['facebook','instagram'].includes(provider);
  nodes.comments.hidden=!meta&&!['linkedin','all','threads','youtube','bluesky','mastodon','reddit','x'].includes(provider);
  nodes.page.hidden=true;
  nodes.read.hidden=nodes.history.hidden=true;
  nodes.filters.hidden = true;
  filter='all';
  dataset = null;
  learning = null;
  nodes.learning.hidden = true;
  nodes.learning.replaceChildren();
  nodes.discover.hidden = provider !== 'all';
  for (const link of nodes.discover.querySelectorAll('a')) {
    const url = new URL(link.href);
    url.searchParams.set('days',nodes.period.value);
    link.href = url.href;
  }
  nodes.summary.hidden = true;
  const days = Number(nodes.period.value);
  nodes.status.textContent = 'Beiträge werden geladen …';
  nodes.posts.replaceChildren();
  nodes.comments.href = '/comments.html' + reportQuery({
    provider, days: nodes.period.value, mode: nodes.mode.value
  });
  if(!meta&&provider!=='all')nodes.comments.href='/comments.html?provider='+provider+'&days='+days;
  nodes.settings.hidden = nodes.connect.hidden = nodes.analysis.hidden = true;
  nodes.refresh.disabled = true;
  analysis = '';
  try {
    nodes.mode.hidden = provider==='all';
    if (nodes.mode.hidden || nodes.mode.value === 'history') {
      const result=await readDeliveries(provider,days);
      if(controller.signal.aborted)return;
      deliveries=result.rows;
      nodes.status.textContent=result.partial?'Versandverlauf unvollständig.':deliveries.length?'':'Keine Versandbelege im Zeitraum.';
      showHistory();
      return;
    }
    if(provider==='x'&&confirmX!==true){
      nodes.status.textContent='X kann für API-Abrufe Kosten berechnen. Jetzt einmalig laden?';
      nodes.read.hidden=nodes.history.hidden=false;
      return;
    }
    const response=await fetchReport(provider,days,nodes.page.value,controller.signal);
    const data = await response.json();
    if (controller.signal.aborted) return;
    if (response.status === 409 && data.error?.code === 'META_CONNECTION_REQUIRED') {
      nodes.status.textContent = `${names[provider]} verbinden, um Beiträge auszuwerten.`;
      nodes.connect.hidden = false;
      nodes.history.hidden=false;
    } else if(response.status===409&&data.error?.code==='CHANNEL_CONNECTION_REQUIRED'){
      nodes.status.textContent=needsAccess[provider]||names[provider]+' verbinden, um Beiträge auszuwerten.';
      nodes.settings.hidden=nodes.history.hidden=false;
      nodes.page.replaceChildren();
    } else if (response.ok && data.provider === provider && data.days === days && Array.isArray(data.posts)) {
      if(provider==='linkedin'&&data.choices?.length){
        nodes.page.replaceChildren(...data.choices.map(p=>new Option(p.name,p.id)));
        nodes.page.value=data.targetId;
        nodes.page.hidden=data.choices.length<2;
      }
      renderPosts(data);
      if(data.learning)learning=mountLearning(nodes.learning,data);
    } else {
      nodes.settings.hidden = nodes.history.hidden = false;
      nodes.status.textContent = 'Beitragsleistung ist gerade nicht verfügbar.';
    }
  } catch {
    if (!controller.signal.aborted) {
      nodes.settings.hidden = nodes.history.hidden = false;
      nodes.status.textContent = nodes.mode.hidden || nodes.mode.value === 'history' ? 'Versandverlauf ist gerade nicht verfügbar.' : 'Beitragsleistung ist gerade nicht verfügbar.';
    }
  } finally {
    if (currentRequest === controller) nodes.refresh.disabled = false;
  }
}

nodes.provider.addEventListener('change',()=>{sort='date';nodes.page.replaceChildren();void load();});
nodes.page.addEventListener('change',()=>void load());
nodes.history.addEventListener('click',()=>{nodes.mode.value='history';void load()});
nodes.read.addEventListener('click',()=>void load(true));
nodes.summary.addEventListener('click',event=>{
  const button = event.target.closest('[data-sort]');
  if (!button || !dataset || button.disabled) return;
  sort = button.dataset.sort;
  renderPosts(dataset);
  nodes.summary.querySelector('[aria-pressed=true]').focus({preventScroll:true});
});
nodes.mode.addEventListener('change',load);
nodes.period.addEventListener('change',load);
nodes.refresh.addEventListener('click',load);
nodes.analysis.addEventListener('click',() => stageStudioAnalysis(((learning?.brief()||'')+analysis).slice(0,2000).toWellFormed()));
void load();
