import {linkBackToPost} from './queue-return.js';
import {boundedMastodonRequest as boundedRequest} from './mastodon-request.js';
import {createActionIcon} from './takt-icons.js';
import {redditName,redditPostError,validRedditCommunity} from './data-client/reddit-rules.mjs';
import {validSocialURL} from './social-text.js';

const messages = {
  SOCIAL_DISABLED:'Verbinde Reddit mit Versandfreigabe.',
  SOCIAL_SOURCE_CHANGED:'Der Beitrag oder das Konto hat sich geändert. Öffne den Beitrag erneut in Takt.',
  SOCIAL_TEXT_INVALID:'Prüfe den Text im Planer.',
  SOCIAL_REVIEW_EXPIRED:'Die Vorschau ist abgelaufen. Prüfe den Beitrag erneut.',
  SOCIAL_DUPLICATE:'Bereits freigegeben. Prüfe den Versandverlauf in der Queue.',
  SOCIAL_REVIEW_MISSING:'Der Beleg ist nicht verfügbar.',
  SOCIAL_REVIEW_LIMIT:'Zu viele offene Vorschauen. Versuche es in fünf Minuten erneut.',
  SOCIAL_UNAVAILABLE:'Reddit ist gerade nicht erreichbar.',
  REDDIT_COMMUNITY_UNAVAILABLE:'Hier ist kein direkter Textbeitrag möglich. Wähle eine andere Community oder nutze den Reddit-Editor.',
  REDDIT_POLICY_CHANGED:'Die Community-Regeln haben sich geändert. Prüfe die Community erneut.',
  REDDIT_RATE_LIMIT:'Reddit begrenzt gerade Anfragen. Versuche es später erneut.',
  REDDIT_FLAIR_INVALID:'Wähle einen gültigen Flair.',
  REDDIT_TITLE_INVALID:'Prüfe den Titel anhand der Community-Regeln.',
  REDDIT_TEXT_INVALID:'Prüfe den Text anhand der Community-Regeln.',
  REDDIT_NSFW_REQUIRED:'Diese Community verlangt eine NSFW-Kennzeichnung.'
};
const outcomes = {
  published:['Veröffentlicht','circle-check','success'],
  rejected:['Versand abgelehnt','alert','error'],
  unconfirmed:['Ausgang offen','clock','pending']
};
const matches = (value,pattern) => typeof value === 'string' && pattern.test(value);
const idPattern = /^[A-Za-z0-9_-]{1,100}$/;
const receiptPattern = /^[A-Za-z0-9_-]{43}$/;
const validName = name => !!name && redditName(name) === name;
const label = name => matches(name,/^u\/[A-Za-z0-9_-]{1,32}$/);
const instant = value => matches(value,/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const invalid = () => Error('SOCIAL_UNAVAILABLE');

export function readRedditRoute(search,hash) {
  if (search || typeof hash !== 'string') return null;
  if (!hash) return {};
  const receipt = /^#receipt=([A-Za-z0-9_-]{43})$/.exec(hash)?.[1];
  if (receipt) return {receipt};
  const fields = new URLSearchParams(hash.slice(1));
  const postId = fields.get('planner'), channelId = fields.get('channel'), version = fields.get('revision');
  if (hash[0] !== '#' || fields.size !== 3 || !matches(postId,idPattern) || !matches(channelId,idPattern) ||
      !matches(version,/^(?:0|[1-9]\d*)$/) || !Number.isSafeInteger(Number(version))) return null;
  return {source:{postId,channelId,revision:Number(version)}};
}

export function readRedditCommunity(data,requestedName) {
  const {community,policyId} = data ?? {};
  if (!validRedditCommunity(community) || !matches(policyId,/^[a-f0-9]{64}$/) || !validName(requestedName) ||
      community.name.toLowerCase() !== requestedName.toLowerCase()) throw invalid();
  return {community,policyId};
}

export function readRedditResult(data,{id:expectedId,policy,now = Date.now()} = {}) {
  const {id,provider,state,targetLabel} = data ?? {};
  if (provider !== 'reddit' || !matches(id,receiptPattern) || expectedId !== undefined && expectedId !== id ||
      !label(targetLabel)) throw invalid();
  const base = {id,provider,state,targetLabel};
  if (state === 'review') {
    const {policyId,expiresAtMs,post} = data;
    if (!matches(policyId,/^[a-f0-9]{64}$/) || !Number.isSafeInteger(expiresAtMs)) throw invalid();
    if (expiresAtMs <= now) throw Error('SOCIAL_REVIEW_EXPIRED');
    if (policyId !== policy?.policyId) throw Error('REDDIT_POLICY_CHANGED');
    if (redditPostError(post,policy.community)) throw invalid();
    const {community,title,text,flairId,flairText,nsfw,spoiler} = post;
    const flair = policy.community.flairs.find(item => item.id === flairId);
    if (community !== policy.community.name || flairText !== (flair?.text ?? null)) throw invalid();
    return {...base,policyId,expiresAtMs,post:{community,title,text,flairId,flairText,nsfw,spoiler}};
  }
  const {postId,channelId,recordedAt,remoteUrl,community,scheduledAt,timezone} = data;
  if (typeof state !== 'string' || !Object.hasOwn(outcomes,state) || !instant(recordedAt) || !validName(community) ||
      (postId === null ? channelId !== null : !matches(postId,idPattern) || !matches(channelId,idPattern)) ||
      scheduledAt !== null || timezone !== null ||
      remoteUrl !== null && (state !== 'published' || !validSocialURL(provider,remoteUrl))) throw invalid();
  return {...base,postId,channelId,recordedAt,remoteUrl,community,scheduledAt,timezone};
}

export async function redditRequest(action,input = null) {
  const post = ['source','community','preview','publish'].includes(action);
  let query = '';
  if (action === 'status' && matches(input,receiptPattern)) query = '?id='+input;
  else if (!post && (input !== null || action !== 'readiness')) throw invalid();
  if (action === 'community' && (!validName(input?.community) || Object.keys(input).length !== 1)) throw invalid();
  if (action === 'publish' && (!matches(input?.id,receiptPattern) || input.confirm !== true ||
      Object.keys(input).length !== 2)) throw invalid();
  const headers = {Accept:'application/json','X-Planner-Request':'1'};
  if (post) headers['Content-Type'] = 'application/json';
  const {response,value} = await boundedRequest('/api/providers/reddit/publishing/'+action+query,{
    method:post?'POST':'GET',headers,body:post?JSON.stringify(input):undefined,
    credentials:'same-origin',cache:'no-store',redirect:'error'
  },{timeoutMs:post?35000:10000});
  if (response.redirected || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')) throw invalid();
  if (!response.ok) {
    const code = value?.error?.code;
    if (typeof code === 'string' && Object.hasOwn(messages,code)) throw Error(code);
    throw invalid();
  }
  return value;
}

const get = id => document.getElementById(id);
function element(tag,text) {
  const node = document.createElement(tag);
  node.textContent = text;
  node.dir = 'auto';
  return node;
}

function renderRules({requirements:rule,rules,nsfw}) {
  const requirements = [];
  if (rule.flairRequired) requirements.push('Flair erforderlich');
  if (nsfw) requirements.push('NSFW automatisch aktiviert');
  if (rule.titleMin > 1 || rule.titleMax < 300) requirements.push('Titel mit '+rule.titleMin+'–'+rule.titleMax+' Zeichen');
  if (rule.body === 'required') requirements.push('Text erforderlich');
  if (rule.body === 'forbidden') requirements.push('Nur Titel, kein Text');
  const list = items => items.map(s => '„'+s+'“').join(', ');
  if (rule.titleRequired.length) requirements.push('Der Titel muss '+rule.titleRequired.map(item => '„'+item+'“').join(' oder ')+' enthalten');
  if (rule.titleForbidden.length) requirements.push('Im Titel unzulässig sind '+list(rule.titleForbidden));
  if (rule.textForbidden.length) requirements.push('Im Text unzulässig sind '+list(rule.textForbidden));
  get('requirements').hidden = !requirements.length;
  get('requirements').replaceChildren(...requirements.map(text => element('li',text)));
  get('no-rules').hidden = !!rules.length;
  get('rules').replaceChildren(...rules.map(({title,description}) => {
    if (!description) return element('li',title);
    const item = document.createElement('li');
    const details = document.createElement('details');
    details.append(element('summary',title),element('p',description));
    item.append(details);
    return item;
  }));
  get('policy').open = !matchMedia('(max-width: 44rem)').matches;
}

function mount() {
  window.addEventListener('hashchange',() => location.reload());
  const route = readRedditRoute(location.search,location.hash);
  if (route?.source) linkBackToPost(route.source.postId);
  for (const item of document.querySelectorAll('[data-icon]')) item.prepend(createActionIcon(item.dataset.icon));
  if (!route || location.protocol !== 'https:' && !['localhost','127.0.0.1','[::1]'].includes(location.hostname)) {
    get('progress').textContent = 'Dieser Link ist ungültig. Öffne den Beitrag erneut in Takt.';
    return;
  }
  const {source} = route;
  const originalHash = location.hash;
  let receipt = route.receipt;
  let current,target,saved,policy,expiryTimer;
  let busy = false,manualNsfw = false;

  function display(section) {
    for (const id of ['editor','review','outcome']) get(id).hidden = id !== section;
    get('policy').hidden = !policy || !['editor','review'].includes(section);
  }
  function account(name,community) {
    get('account').hidden = false;
    get('target').textContent = name;
    get('avatar').textContent = name.replace(/^u\//,'')[0].toUpperCase();
    get('destination').textContent = community ? 'Öffentlich · r/'+community : 'Öffentlich';
  }
  function draft() {
    return {community:policy?.community.name,title:get('title').value.trim(),text:saved?.text ?? get('text').value,
      flairId:get('flair').value || null,nsfw:get('nsfw').checked,spoiler:get('spoiler').checked};
  }
  function validate() {
    const post = draft();
    const rule = policy?.community.requirements;
    const error = redditPostError(post,policy?.community);
    const name = redditName(get('community').value);
    const badName = !!get('community').value && !name;
    get('community-hint').hidden = !badName;
    get('community').setAttribute('aria-invalid',String(badName));
    get('lookup').disabled = busy || !name;
    get('lookup').classList.toggle('primary',!!name);
    get('manual').href = name ? 'https://www.reddit.com/r/'+name+'/submit' : 'https://www.reddit.com/submit';
    get('nsfw').disabled = busy || !!policy?.community.nsfw;
    const allowed = rule?.body !== 'forbidden';
    get('text-optional').hidden = !!saved || !allowed || rule?.body === 'required';
    get('text').readOnly = !!saved || !allowed && !post.text;
    get('text').required = rule?.body === 'required';
    for (const [field,max] of [['title',rule?.titleMax ?? 300],['text',20000]]) {
      const value = post[field];
      const needsBody = field === 'text' && !!saved && rule?.body === 'required' && !value.trim();
      const invalid = needsBody || value.length > max || !!value && error === 'REDDIT_'+field.toUpperCase()+'_INVALID' ||
        field === 'text' && !allowed && !!value;
      const count = get(field+'-count');
      count.textContent = value.length+' / '+max;
      count.dataset.invalid = String(invalid);
      get(field).setAttribute('aria-invalid',String(invalid));
      const hint = get(field+'-hint');
      hint.hidden = !(invalid || field === 'text' && !allowed);
      hint.textContent = needsBody ? 'Ergänze im Planer einen Text für diese Community.' :
        field === 'text' && !allowed ? 'Hier ist nur ein Titel erlaubt.' :
        value.length > max ? 'Kürze '+(field === 'title' ? 'den Titel.' : 'den Text.') :
        field === 'title' && rule && Array.from(value).length < rule.titleMin ? 'Mindestens '+rule.titleMin+' Zeichen.' :
        messages['REDDIT_'+field.toUpperCase()+'_INVALID'];
    }
    get('preview').disabled = busy || !!error;
    get('publish').disabled = busy || current?.state !== 'review';
    return !error;
  }
  function setBusy(progress) {
    busy = !!progress;
    get('progress').textContent = progress;
    for (const item of document.querySelectorAll('article button,article input,article textarea,article select')) item.disabled = busy;
    validate();
  }
  function showError(code,canRetry = false) {
    get('error').textContent = Object.hasOwn(messages,code) ? messages[code] : messages.SOCIAL_UNAVAILABLE;
    get('error').hidden = false;
    get('connect').hidden = code !== 'SOCIAL_DISABLED';
    get('retry').hidden = !canRetry;
    get('recovery').hidden = get('connect').hidden && get('retry').hidden;
    get('error').scrollIntoView({block:'nearest'});
  }
  function reset() {
    clearTimeout(expiryTimer);
    get('error').hidden = get('recovery').hidden = true;
  }
  function selectPolicy(next) {
    policy = next;
    get('community').readOnly = !!policy;
    get('lookup').hidden = !!policy;
    get('change').hidden = get('policy').hidden = !policy;
    get('flair-field').hidden = !policy?.community.flairs.length;
    get('flair').replaceChildren();
    get('nsfw').checked = manualNsfw || !!policy?.community.nsfw;
    get('automatic').hidden = !policy?.community.nsfw;
    if (!policy) return;
    const {community} = policy;
    get('community').value = 'r/'+community.name;
    const required = community.requirements.flairRequired;
    get('flair').required = required;
    get('flair-optional').hidden = required;
    get('flair').append(new Option(required ? 'Flair wählen' : 'Ohne Flair',''),
      ...community.flairs.map(({id,text}) => new Option(text,id)));
    renderRules(community);
  }
  async function fetchPolicy(community) {
    return readRedditCommunity(await redditRequest('community',{community}),community);
  }
  async function lookup() {
    const name = redditName(get('community').value);
    if (busy || !name || policy || get('editor').hidden) return;
    reset();
    setBusy('Community wird geprüft …');
    try { selectPolicy(await fetchPolicy(name)); }
    catch (error) { showError(error.message); }
    finally { setBusy(''); }
    get(!policy ? 'community' : policy.community.requirements.flairRequired ? 'flair' : 'title').focus();
  }
  function backToEditor() {
    if (receipt && !route.receipt) {
      receipt = null;
      history.replaceState(null,'',location.pathname+originalHash);
    }
    current = null;
    display('editor');
    account(target);
    validate();
  }
  function expire() {
    if (busy || current?.state !== 'review' || current.expiresAtMs > Date.now()) return false;
    current = null;
    if (route.receipt) display(null);
    else backToEditor();
    showError('SOCIAL_REVIEW_EXPIRED');
    return true;
  }
  function review(data) {
    current = data;
    const {post} = data;
    account(data.targetLabel,post.community);
    get('post-title').textContent = post.title;
    get('post-text').textContent = post.text;
    get('post-text').hidden = !post.text;
    get('post-flair').hidden = !post.flairText;
    get('post-flair').textContent = post.flairText ?? '';
    get('post-nsfw').hidden = !post.nsfw;
    get('post-spoiler').hidden = !post.spoiler;
    get('edit').hidden = !!route.receipt;
    display('review');
    expiryTimer = setTimeout(expire,Math.max(1,data.expiresAtMs-Date.now()));
    get('post-title').focus();
    get('account').scrollIntoView({block:'nearest'});
  }
  function outcome(data) {
    current = data;
    display('outcome');
    const {state,targetLabel,remoteUrl,community} = data;
    const [name,icon,tone] = outcomes[state];
    account(targetLabel,community);
    get('result').replaceChildren(createActionIcon(icon),name);
    get('result').dataset.tone = tone;
    get('when').hidden = !data.recordedAt;
    if (data.recordedAt) {
      const time = get('when').querySelector('time');
      time.dateTime = data.recordedAt;
      time.textContent = new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeStyle:'short'}).format(new Date(data.recordedAt));
    }
    get('check').hidden = get('warning').hidden = state !== 'unconfirmed';
    get('new').hidden = state === 'unconfirmed';
    get('remote').hidden = !remoteUrl;
    if (remoteUrl) get('remote').href = remoteUrl;
    else get('remote').removeAttribute('href');
    get('result').focus();
  }
  function readReceipt(data,expected) {
    if (data?.state === 'review') throw invalid();
    const result = readRedditResult(data,{id:receipt});
    if (expected && (result.targetLabel !== expected.targetLabel || result.community !== expected.community) ||
        !route.receipt && (result.postId !== (source?.postId ?? null) || result.channelId !== (source?.channelId ?? null))) throw invalid();
    return result;
  }
  async function checkReceipt() {
    if (!receipt || busy) return;
    current = null;
    reset();
    setBusy('Status wird geprüft …');
    try {
      const data = await redditRequest('status',receipt);
      if (data?.state === 'review') {
        // A reloaded review carries no trusted rules. Verify their version before enabling publication.
        const name = data.post?.community;
        if (receipt !== data.id || !validName(name)) throw invalid();
        const refreshed = await fetchPolicy(name);
        const result = readRedditResult(data,{id:receipt,policy:refreshed});
        if (!route.receipt && (result.targetLabel !== target || result.policyId !== policy?.policyId ||
            Object.entries(draft()).some(([key,value]) => result.post[key] !== value))) throw Error('SOCIAL_SOURCE_CHANGED');
        policy = refreshed;
        renderRules(policy.community);
        review(result);
      } else outcome(readReceipt(data,route.receipt ? null : {targetLabel:target,community:policy.community.name}));
    } catch (error) {
      display(null);
      showError(error.message,!['SOCIAL_REVIEW_EXPIRED','REDDIT_POLICY_CHANGED','SOCIAL_DISABLED'].includes(error.message));
    } finally { setBusy(''); }
  }
  async function start() {
    if (busy) return;
    if (receipt) return checkReceipt();
    reset();
    setBusy('Konto wird geprüft …');
    try {
      const info = await redditRequest('readiness');
      if (info?.ready === false) throw Error('SOCIAL_DISABLED');
      if (info?.ready !== true || !label(info.targetLabel)) throw invalid();
      target = info.targetLabel;
      account(target);
      if (source) {
        const data = await redditRequest('source',{source});
        if (typeof data?.title !== 'string' || typeof data?.text !== 'string' || data.text.length > 20000 ||
            !data.text.isWellFormed() || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(data.text)) throw Error('SOCIAL_TEXT_INVALID');
        saved = data;
        get('title').value = saved.title;
        get('text').value = saved.text;
        get('saved').hidden = false;
      }
      display('editor');
    } catch (error) {
      showError(error.message,!['SOCIAL_DISABLED','SOCIAL_SOURCE_CHANGED','SOCIAL_TEXT_INVALID'].includes(error.message));
    } finally { setBusy(''); }
  }
  async function preview() {
    const {text,...fields} = draft();
    const input = {...fields,policyId:policy.policyId,...(source ? {source} : {text})};
    const data = readRedditResult(await redditRequest('preview',input),{policy});
    if (data.state !== 'review' || data.targetLabel !== target || data.post.text !== text ||
        Object.entries(fields).some(([key,value]) => data.post[key] !== value)) throw Error('SOCIAL_SOURCE_CHANGED');
    review(data);
  }
  async function publish() {
    if (busy || current?.state !== 'review' || expire()) return;
    reset();
    setBusy('Wird veröffentlicht …');
    const {id,targetLabel,post} = current;
    receipt = id;
    try {
      history.replaceState(null,'','#receipt='+id);
      const data = await redditRequest('publish',{id,confirm:true});
      outcome(readReceipt(data,{targetLabel,community:post.community}));
    } catch (error) {
      if (Object.hasOwn(messages,error.message) && error.message !== 'SOCIAL_UNAVAILABLE') {
        current = null;
        display(null);
        if (!route.receipt && ['SOCIAL_REVIEW_EXPIRED','REDDIT_POLICY_CHANGED','REDDIT_COMMUNITY_UNAVAILABLE','REDDIT_RATE_LIMIT'].includes(error.message)) {
          if (['REDDIT_POLICY_CHANGED','REDDIT_COMMUNITY_UNAVAILABLE'].includes(error.message)) selectPolicy(null);
          backToEditor();
        }
        showError(error.message);
      } else {
        // A lost write response is never permission to send again.
        outcome({state:'unconfirmed',targetLabel,community:post.community});
      }
    } finally { setBusy(''); }
  }

  get('lookup').addEventListener('click',lookup);
  get('community').addEventListener('keydown',event => {
    if (event.key !== 'Enter' || event.isComposing || policy) return;
    event.preventDefault();
    void lookup();
  });
  get('change').addEventListener('click',() => {
    if (busy) return;
    reset();
    selectPolicy(null);
    validate();
    get('community').focus();
    get('community').select();
  });
  get('nsfw').addEventListener('change',() => { manualNsfw = get('nsfw').checked; });
  get('editor').addEventListener('input',validate);
  get('editor').addEventListener('submit',async event => {
    event.preventDefault();
    if (busy || get('editor').hidden || !validate()) return;
    reset();
    setBusy('Vorschau wird geladen …');
    try { await preview(); }
    catch (error) {
      if (['REDDIT_POLICY_CHANGED','REDDIT_COMMUNITY_UNAVAILABLE'].includes(error.message)) selectPolicy(null);
      showError(error.message);
    } finally { setBusy(''); }
  });
  get('edit').addEventListener('click',() => {
    if (busy || current?.state !== 'review' || get('edit').hidden) return;
    reset();
    backToEditor();
    get('title').focus();
  });
  get('publish').addEventListener('click',publish);
  get('check').addEventListener('click',checkReceipt);
  get('retry').addEventListener('click',start);
  window.addEventListener('focus',expire);
  void start();
}

if (typeof document !== 'undefined') mount();
