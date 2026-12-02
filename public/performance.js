import {stageStudioAnalysis} from './editorial-dashboard.js';

const nodes = Object.fromEntries([...document.querySelectorAll('[id^="performance-"]')]
  .map(node => [node.id.slice('performance-'.length),node]));
const names = {facebook:'Facebook',instagram:'Instagram'};
const metricNames = {comments:'Kommentare',shares:'Geteilt'};
const dateFormat = new Intl.DateTimeFormat('de-DE',{dateStyle:'medium'});
const numberFormat = new Intl.NumberFormat('de-DE');
let currentRequest;
let analysis = '';

function renderPosts({provider,days,posts,hasMore}) {
  const instagram = provider === 'instagram';
  const labels = {...metricNames,reactions:instagram ? 'Likes' : 'Reaktionen'};
  const metricKeys = instagram ? ['reactions','comments'] : ['reactions','comments','shares'];
  const fragment = document.createDocumentFragment();
  let hasMetrics = false;
  const context = [`${names[provider]}, bestätigte Veröffentlichungen der letzten ${days} Tage`,
    'Aktueller Zählerstand pro Beitrag. Fehlende Werte sind nicht verfügbar.'];
  for (const [index,post] of posts.entries()) {
    const card = nodes.post.content.cloneNode(true);
    const time = card.querySelector('time');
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
      }
      summary.push(`${labels[metric]} ${value ?? 'nicht verfügbar'}`);
    }
    const link = card.querySelector('a');
    if (post.link) {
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
  const days = Number(nodes.period.value);
  nodes.status.textContent = 'Beiträge werden geladen …';
  nodes.posts.replaceChildren();
  nodes.connect.hidden = nodes.analysis.hidden = true;
  nodes.refresh.disabled = true;
  analysis = '';
  try {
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
    } else {
      nodes.status.textContent = 'Beitragsleistung ist gerade nicht verfügbar.';
    }
  } catch {
    if (!controller.signal.aborted) nodes.status.textContent = 'Beitragsleistung ist gerade nicht verfügbar.';
  } finally {
    if (currentRequest === controller) nodes.refresh.disabled = false;
  }
}

nodes.provider.addEventListener('change',load);
nodes.period.addEventListener('change',load);
nodes.refresh.addEventListener('click',load);
nodes.analysis.addEventListener('click',() => stageStudioAnalysis(analysis));
void load();
