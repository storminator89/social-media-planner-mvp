import {showModels, modelHeader} from './ai-model.js';
import {boundedMastodonRequest as boundedRequest} from './mastodon-request.js';
import {createActionIcon} from './takt-icons.js';

const root = '/api/providers/meta/comments';
const nodes = Object.fromEntries([...document.querySelectorAll('[id^="inbox-"]')]
  .map(node => [node.id.slice('inbox-'.length),node]));
const dateFormat = new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeStyle:'short'});
const names = {facebook:'Facebook',instagram:'Instagram'};
const defaultPost = 'Beitrag ohne Text';
let generation = 0;
let activeComment;
let pending = false;
let finished = false;
let aiEnabled = false;

async function request(path,data,timeoutMs = 18000) {
  const {response,value} = await boundedRequest(path,{
    method:data ? 'POST' : 'GET',headers:{Accept:'application/json',
      ...(path==='/api/ai/generate'?modelHeader(nodes.model):{}),
      ...(data ? {'Content-Type':'application/json','X-Planner-Request':'1'} : {})},
    body:data ? JSON.stringify(data) : undefined,redirect:'error',cache:'no-store',credentials:'same-origin',
  },{timeoutMs});
  if (!response.ok) throw new Error(value?.error?.code || 'UNAVAILABLE');
  return value;
}

function displayComment(card,comment) {
  card.querySelector('strong').textContent = comment.author || 'Kommentar';
  card.querySelector('.inbox-message').textContent = comment.text || 'Kein Text';
  const time = card.querySelector('time');
  if (comment.time) {
    time.dateTime = comment.time;
    time.textContent = dateFormat.format(new Date(comment.time));
  } else time.hidden = true;
}

function updateReply() {
  nodes.draft.disabled = pending || finished;
  nodes.close.disabled = pending;
  nodes.ai.hidden = !aiEnabled;
  nodes.ai.disabled = pending || finished;
  nodes.send.disabled = pending || finished || !nodes.draft.value.trim();
}

function writeReply(post,comment,provider,refreshThread) {
  activeComment = {post,comment,provider,refreshThread};
  finished = false;
  nodes.source.textContent = comment.text || 'Kommentar ohne Text';
  nodes.draft.value = '';
  nodes.response.textContent = '';
  updateReply();
  nodes.dialog.showModal();
}

function renderComment(post,comment,provider,canPublish) {
  const card = nodes.comment.content.cloneNode(true);
  displayComment(card,comment);
  const initials = card.querySelector('.inbox-initials');
  const words = comment.author?.trim().split(/\s+/u) || [];
  const letters = words.length > 1 ? [words[0],words.at(-1)] : words;
  initials.textContent = letters.map(word=>Array.from(word)[0]).join('').toLocaleUpperCase('de-DE') || '?';
  initials.dataset.tone = String(initials.textContent.codePointAt(0) % 4);
  const thread = card.querySelector('details');
  const status = thread.querySelector('[role="status"]');
  const list = thread.querySelector('ul');
  let version = 0;
  let loaded = false;
  async function loadThread() {
    const requestVersion = ++version;
    status.textContent = 'Antworten werden geladen …';
    const parameters = new URLSearchParams({provider,postId:post.id,commentId:comment.id});
    try {
      const {comments,hasMore} = await request(`${root}/thread?${parameters}`);
      if (requestVersion !== version) return;
      const replies = comments.map(item => {
        const reply = nodes['thread-item'].content.cloneNode(true);
        displayComment(reply,item);
        return reply;
      });
      list.replaceChildren(...replies);
      status.textContent = hasMore ? 'Weitere Antworten auf der Plattform' : replies.length ? '' : 'Keine Antworten.';
      loaded = true;
    } catch { if (requestVersion === version) status.textContent = 'Antworten nicht verfügbar.'; }
  }
  thread.addEventListener('toggle',() => { if (thread.open && !loaded) void loadThread(); });
  const reply = card.querySelector('[data-reply]');
  if (canPublish && comment.canReply) {
    reply.hidden = false;
    reply.addEventListener('click',() => writeReply(post,comment,provider,() => {
      loaded = false;
      if (thread.open) void loadThread();
    }));
  }
  return card;
}

// Match the loaded top-level comments. Toggling visibility keeps open threads
// and their existing reply handlers intact, without extra provider requests.
function filterInbox() {
  const clean = value => value.normalize('NFC').toLocaleLowerCase('de-DE');
  const query = clean(nodes.query.value.trim());
  let matches = 0;
  for (const post of nodes.posts.children) {
    const all = !query || clean(post.querySelector('h2').textContent).includes(query);
    let count = 0;
    for (const comment of post.querySelectorAll('.inbox-comment')) {
      comment.hidden = !all && !['.inbox-byline strong','.inbox-message'].some(selector=>
        clean(comment.querySelector(selector).textContent).includes(query));
      if (!comment.hidden) count++;
    }
    const total = post.querySelector('.inbox-total');
    total.textContent = String(count);
    total.setAttribute('aria-label',count === 1 ? '1 Kommentar' : count + ' Kommentare');
    post.hidden = count === 0;
    matches += count;
  }
  nodes.count.hidden = !query || nodes.search.hidden;
  nodes.count.textContent = !query ? '' : !matches ? 'Keine passenden Kommentare.' : matches + ' Treffer';
}
nodes.query.addEventListener('input', filterInbox);

function renderInbox({posts,hasMore,provider,canPublish}) {
  const cards = posts.filter(post => post.comments?.length).map(post => {
    const card = nodes.post.content.cloneNode(true);
    const network = card.querySelector('.network');
    network.dataset.channel = provider;
    network.append(createActionIcon(provider));
    card.querySelector('h2').textContent = post.title || defaultPost;
    card.querySelector('ul').replaceChildren(...post.comments.map(comment => renderComment(post,comment,provider,canPublish)));
    card.querySelector('.inbox-post > .inbox-status').hidden = !post.hasMore;
    return card;
  });
  nodes.posts.replaceChildren(...cards);
  nodes.search.hidden = !cards.length;
  filterInbox();
  const unavailable = posts.filter(post => post.comments === null).length;
  nodes.status.textContent = unavailable
    ? `Kommentare für ${unavailable} ${unavailable===1?'Beitrag':'Beiträge'} nicht verfügbar.`
    : !cards.length ? 'Keine Kommentare zu den letzten bestätigten Beiträgen.'
    : hasMore ? 'Kommentare zu den letzten 12 bestätigten Beiträgen.' : '';
}

async function load() {
  const version = ++generation;
  const provider = nodes.provider.value;
  nodes.refresh.disabled = true;
  nodes.connect.hidden = true;
  if (nodes.search.dataset.channel !== provider) nodes.query.value = '';
  nodes.search.dataset.channel = provider;
  nodes.count.hidden = nodes.search.hidden = true;
  nodes.posts.replaceChildren();
  nodes.status.textContent = 'Kommentare werden geladen …';
  try {
    const data = await request(`${root}?${new URLSearchParams({provider})}`);
    if (version === generation) renderInbox(data);
  } catch (error) {
    if (version !== generation) return;
    const connect = error.message === 'META_CONNECTION_REQUIRED';
    nodes.connect.hidden = !connect;
    nodes.status.textContent = connect ? `${names[provider]} verbinden, um Kommentare zu lesen.`
      : error.message === 'META_COMMENTS_DISABLED' ? 'Kommentarzugriff ist noch nicht eingerichtet.' : 'Kommentare sind gerade nicht verfügbar.';
  } finally { if (version === generation) nodes.refresh.disabled = false; }
}

nodes.form.addEventListener('submit',async event => {
  event.preventDefault();
  const text = nodes.draft.value.trim();
  if (!activeComment || !text || pending || finished) return;
  const {post,comment,provider,refreshThread} = activeComment;
  pending = true;
  updateReply();
  nodes.response.textContent = 'Antwort wird gesendet …';
  try {
    const receipt = await request(`${root}/reply`,{provider,postId:post.id,commentId:comment.id,text});
    finished = true;
    nodes.response.textContent = receipt.state === 'published' ? 'Antwort veröffentlicht.'
      : 'Versand unklar. Prüfe den Verlauf auf der Plattform.';
    if (receipt.state === 'published') refreshThread();
  } catch (error) {
    nodes.response.textContent = error.message === 'META_REPLY_PERMISSION' ? 'Facebook benötigt pages_manage_engagement. Gib das Recht in der Meta-App frei und verbinde die Seite erneut.'
      : error.message === 'META_COMMENT_CHANGED' ? 'Kommentar hat sich geändert. Aktualisiere das Postfach.'
      : 'Die Antwort konnte nicht bestätigt werden. Prüfe den Verlauf.';
  } finally { pending = false; updateReply(); }
});
nodes.ai.addEventListener('click',async () => {
  if (!aiEnabled || !activeComment || pending || finished) return;
  const {post,comment,provider} = activeComment;
  pending = true;
  updateReply();
  nodes.response.textContent = 'Entwurf wird erstellt …';
  try {
    const {result} = await request('/api/ai/generate',{kind:'reply',channels:[provider],
      prompt:'Schreibe eine kurze Antwort auf den Kommentar.',source:`Beitrag: ${post.title}\nKommentar: ${comment.text}`},35000);
    if (typeof result?.text !== 'string') throw new Error('Invalid draft');
    nodes.draft.value = result.text.slice(0,2000).toWellFormed();
    nodes.response.textContent = '';
  } catch { nodes.response.textContent = 'KI-Entwurf nicht verfügbar.'; }
  finally { pending = false; updateReply(); nodes.draft.focus(); }
});
nodes.dialog.addEventListener('cancel',event => { if (pending) event.preventDefault(); });
nodes.close.addEventListener('click',() => nodes.dialog.close());
nodes.draft.addEventListener('input',updateReply);
if (new URLSearchParams(location.search).get('provider')==='facebook') nodes.provider.value='facebook';
function syncAlerts(){document.querySelector('[data-comment-alerts]').hidden=nodes.provider.value!=='facebook';}
syncAlerts();
nodes.provider.addEventListener('change',()=>{syncAlerts();void load();});
window.addEventListener('takt-comments',()=>{if(!nodes.dialog.open && nodes.provider.value==='facebook')void load();});
nodes.refresh.addEventListener('click',load);
function refreshAI(){void request('/api/ai/status').then(data => { aiEnabled = data.enabled === true; showModels(nodes.model,data,'text'); updateReply(); }).catch(() => {});}
document.addEventListener('takt-ai-changed',refreshAI);
refreshAI();
void load();
