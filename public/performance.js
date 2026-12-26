import {mountLearning} from './post-learning.js';
import {CHANNELS} from './model.js';
import {readDeliveries} from './performance-history.js';
import {actionIcon,channelIconName} from './takt-icons.js';
import {reportFilters, reportQuery} from './report-navigation.js';
import {stageStudioAnalysis} from './editorial-dashboard.js';

const nodes = Object.fromEntries([...document.querySelectorAll('[id^="performance-"]')]
  .map(node => [node.id.slice('performance-'.length),node]));
const names = Object.fromEntries(CHANNELS.map(({id,name})=>[id,name]));
for(const channel of CHANNELS) nodes.provider.add(new Option(channel.name,channel.id));
const report = reportFilters(location.search);
if (report.provider) nodes.provider.value = report.provider;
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
const metricNames = {comments:'Kommentare',shares:'Geteilt'};
const dateFormat = new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Berlin'});
const numberFormat = new Intl.NumberFormat('de-DE');
let currentRequest;
let analysis = '';

let dataset,learning;
let sort = 'date';

function renderSummary(posts,keys,labels) {
  const icons = {date:'layers',reactions:'heart',comments:'message',shares:'send'};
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
  const instagram = provider === 'instagram';
  const labels = {...metricNames,reactions:instagram ? 'Likes' : 'Reaktionen'};
  const metricKeys = instagram ? ['reactions','comments'] : ['reactions','comments','shares'];
  if (sort !== 'date' && !posts.some(p=>Number.isFinite(p.metrics[sort]))) sort = 'date';
  posts.sort((a,b)=>sort === 'date' ? Date.parse(b.date)-Date.parse(a.date) : (b.metrics[sort] ?? -1)-(a.metrics[sort] ?? -1));
  renderSummary(posts,metricKeys,labels);
  const maxima = Object.fromEntries(metricKeys.map(key=>[key,
    Math.max(0,...posts.map(post=>post.metrics[key]).filter(Number.isFinite))
  ]));
  const fragment = document.createDocumentFragment();
  let hasMetrics = false;
  const context = [`${names[provider]}, bestätigte Veröffentlichungen der letzten ${days} Tage`,
    'Aktueller Zählerstand pro Beitrag. Fehlende Werte sind nicht verfügbar.'];
  for (const [index,post] of posts.entries()) {
    const card = nodes.post.content.cloneNode(true);
    const time = card.querySelector('time');
    card.querySelector('.network').dataset.channel = provider;
    card.querySelector('.network').innerHTML = actionIcon(provider);
    time.dateTime = post.date;
    time.textContent = dateFormat.format(new Date(post.date));
    card.querySelector('h2').textContent = post.title || 'Beitrag ohne Text';
    card.querySelector('[data-reaction-label] span').textContent = labels.reactions;
    card.querySelector('[data-shares]').hidden = instagram;
    const summary = [];
    for (const metric of metricKeys) {
      const value = post.metrics[metric];
      const cell = card.querySelector(`[data-metric="${metric}"]`);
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
  nodes.status.textContent = posts.length === 0 ? 'Keine bestätigten Beiträge im Zeitraum.'
    : !hasMetrics ? 'Meta liefert derzeit keine Kennzahlen.'
    : hasMore ? 'Die neuesten 20 bestätigten Beiträge.' : '';
  if (hasMore) context.push('Auszug mit den neuesten bestätigten Beiträgen.');
  analysis = context.join('\n').slice(0,2000).toWellFormed();
  nodes.analysis.hidden = !hasMetrics;
}

async function load() {
  currentRequest?.abort();
  const controller = new AbortController();
  currentRequest = controller;
  const provider = nodes.provider.value;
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
  nodes.settings.hidden = nodes.connect.hidden = nodes.analysis.hidden = true;
  nodes.refresh.disabled = true;
  analysis = '';
  try {
    nodes.mode.hidden = !['facebook','instagram'].includes(provider);
    if (nodes.mode.hidden || nodes.mode.value === 'history') {
      const result=await readDeliveries(provider,days);
      if(controller.signal.aborted)return;
      deliveries=result.rows;
      nodes.status.textContent=result.partial?'Versandverlauf unvollständig.':deliveries.length?'':'Keine Versandbelege im Zeitraum.';
      showHistory();
      return;
    }
    const response = await fetch(`/api/providers/meta/performance?${new URLSearchParams({provider,days})}`,{
      signal:controller.signal,cache:'no-store',headers:{Accept:'application/json'},
    });
    const data = await response.json();
    if (controller.signal.aborted) return;
    if (response.status === 409 && data.error?.code === 'META_CONNECTION_REQUIRED') {
      nodes.status.textContent = `${names[provider]} verbinden, um Beiträge auszuwerten.`;
      nodes.connect.hidden = false;
    } else if (response.ok && data.provider === provider && data.days === days && Array.isArray(data.posts)) {
      renderPosts(data);
      if(data.learning)learning=mountLearning(nodes.learning,data);
    } else {
      nodes.settings.hidden = false;
      nodes.status.textContent = 'Beitragsleistung ist gerade nicht verfügbar.';
    }
  } catch {
    if (!controller.signal.aborted) {
      nodes.settings.hidden = false;
      nodes.status.textContent = nodes.mode.hidden || nodes.mode.value === 'history' ? 'Versandverlauf ist gerade nicht verfügbar.' : 'Beitragsleistung ist gerade nicht verfügbar.';
    }
  } finally {
    if (currentRequest === controller) nodes.refresh.disabled = false;
  }
}

nodes.provider.addEventListener('change',()=>{sort='date';void load();});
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
