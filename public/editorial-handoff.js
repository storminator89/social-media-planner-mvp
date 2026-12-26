import {effectiveMediaItems} from './workflows/media-items.mjs';
import {effectiveText} from './variants.js';
import {canSendMetaMedia,metaHandoffReference} from './meta-handoff.js';
import {blueskyHandoffReference,canSendBluesky} from './bluesky-handoff.js';
import {mastodonHandoffURL} from './mastodon-handoff.js';
import {socialPublishPaths,validSocialText} from './social-text.js';
import {redditTitleOnlyAllowed} from './data-client/reddit-rules.mjs';
import {isSavedImage} from './saved-images.js';
import {inspectScheduleBinding} from './workflows/posting-schedules.mjs';
import {CHANNELS,META_TEXT_LIMITS,PINTEREST_MAX_IMAGE_BYTES,pinterestImageType,tiktokCaptionOptionalMedia} from './data-client/planner-targets.mjs';
import {publicationRecordHref} from './publication-journal.js';
import {createManualPublicationClient,manualPublicationURL} from './manual-publication.js';
import {createActionIcon} from './takt-icons.js';
import {YT_MAX_BYTES} from './youtube-upload-data.js';

const manualDestinations = new Map([
  ['facebook', {url:'https://www.facebook.com/', label:'Facebook öffnen'}],
  ['instagram', {url:'https://www.instagram.com/', label:'Instagram öffnen'}],
  ['linkedin', {url:'https://www.linkedin.com/feed/', label:'LinkedIn öffnen'}],
  ['bluesky', {url:'https://bsky.app/', label:'Bluesky öffnen'}],
  ['mastodon', {url:'https://kanoa.de/', label:'Mastodon öffnen'}],
  ['threads', {url:'https://www.threads.com/intent/post', label:'Threads öffnen'}],
  ['tiktok', {url:'https://www.tiktok.com/tiktokstudio/upload', label:'TikTok Studio öffnen'}],
  ['pinterest', {url:'https://help.pinterest.com/de/article/create-a-pin-from-an-image-or-video', label:'Pin erstellen – Anleitung', titleLimit:100}],
  ['reddit', {url:'https://www.reddit.com/submit', label:'Reddit öffnen', titleLimit:300}],
  ['youtube', {url:'https://studio.youtube.com/', label:'YouTube Studio öffnen', titleLimit:100}],
  ['x', {url:'https://x.com/intent/tweet', label:'X öffnen'}],
]);

export function canPrefillX(text) {
  return typeof text === 'string' && !!text.trim() && Array.from(text).length <= CHANNELS.find(item => item.id === 'x').limit &&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]/u.test(text);
}

// Keep drafts out of the page's links, including speculative navigation. Open synchronously
// during the user's click. A new tab is never evidence that a post was published.
export function openXComposer(doc,choice) {
  if (choice?.provider !== 'x') return false;
  const url = new URL(manualDestinations.get('x').url);
  if (choice.xPrefill) {
    if (!canPrefillX(choice.text)) return false;
    url.searchParams.set('text',choice.text);
  }
  try {
    const link = doc.createElement('a');
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.referrerPolicy = 'no-referrer';
    link.href = url.href;
    link.click();
    return true;
  } catch { return false; }
}

export function editorialHandoff(state, postId, options) {
  const post = state.posts.find(item => item.id === postId);
  const choices = postHandoff(post,state.channels,state.revision,options);
  // Do not offer a fresh native send while an approved, uncertain or confirmed send owns the same variant.
  for (const choice of choices) {
    if (options?.accountIssues?.[choice.provider]) {
      delete choice.metaHref;
      delete choice.blueskyHref;
      delete choice.youtubeHref;
      delete choice.socialHref;
    }
    if (choice.provider === 'mastodon') {
      const current = options?.mastodon?.find(row => row.provider === 'mastodon' && row.postId === postId &&
        row.channelId === choice.id && (row.state === 'unconfirmed' || row.state === 'published' && row.sourceMatches === true));
      if (current) {
        delete choice.mastodonHref;
        delete choice.external;
        choice.mastodonReceipt = publicationRecordHref({...current,source:'mastodon'});
      }
      continue;
    }
    if (!choice.socialHref && choice.provider !== 'tiktok') continue;
    const records = options?.social?.filter(row => row.provider === choice.provider && row.postId === postId &&
      row.channelId === choice.id) ?? [];
    const current = records.find(row => ['scheduled','unconfirmed','processing','inbox'].includes(row.state)) ??
      records.find(row => row.state === 'published' && row.sourceMatches !== false);
    if (!current) continue;
    delete choice.socialHref;
    if (choice.provider === 'tiktok') {
      choice.uploadReceipt = publicationRecordHref({...current,source:'social'});
      delete choice.external;
    }
  }
  return choices;
}

const isPlannerId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
function readyReference(post,channel,revision,channels) {
  return !post.cover && isPlannerId(post.id) && isPlannerId(channel) && Number.isSafeInteger(revision) && revision >= 0 &&
    post.planningStatus?.kind !== 'review' && (!post.scheduleBinding || inspectScheduleBinding(post,channels).state !== 'needs_review');
}

function savedVideo(items,getStoredMediaSize,maxBytes) {
  if (items.length !== 1) return false;
  const [file] = items;
  if (!isPlannerId(file.id) || file.url !== '/api/planner/media/' + file.id ||
      !['video/mp4','video/webm'].includes(file.type) || !file.name.trim() || /[\x00-\x1f\x7f\ud800-\udfff]/u.test(file.name)) return false;
  const bytes = getStoredMediaSize?.(file.id);
  return Number.isSafeInteger(bytes) && bytes > 0 && bytes <= maxBytes;
}

function youtubeHandoff(post,channel,revision,items,channels,getStoredMediaSize) {
  if (!readyReference(post,channel,revision,channels) || !savedVideo(items,getStoredMediaSize,YT_MAX_BYTES)) return null;
  return '#' + new URLSearchParams({'youtube-planner':post.id,channel,revision:String(revision)});
}

function socialHandoff(provider,readyProviders,post,channel,revision,items,text,channels,getStoredMediaSize) {
  if (!Object.hasOwn(socialPublishPaths,provider) || !Array.isArray(readyProviders) || !readyProviders.includes(provider) ||
      !readyReference(post,channel,revision,channels)) return null;
  if (provider === 'pinterest') {
    if (items.length !== 1 || !isSavedImage(items[0]) || !pinterestImageType(items[0].type) ||
        /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]/u.test(text)) return null;
    const bytes = getStoredMediaSize?.(items[0].id);
    if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > PINTEREST_MAX_IMAGE_BYTES) return null;
  } else if (provider === 'reddit') {
    if (items.length || text.length > 20000 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]/u.test(text)) return null;
  } else if (provider === 'tiktok') {
    if (!savedVideo(items,getStoredMediaSize,8*1024*1024) || (!text.trim() && !tiktokCaptionOptionalMedia(items)) ||
        /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]/u.test(text)) return null;
  } else if (provider==='linkedin' && items.length) {
    const size=getStoredMediaSize?.(items[0].id);
    const video=items[0].type==='video/mp4'&&savedVideo(items,getStoredMediaSize,8*1024*1024);
    if(!validSocialText(provider,text)||(!video&&(items.length!==1||!isSavedImage(items[0])||
       !pinterestImageType(items[0].type)||size>10000000)))return null;
  } else if (items.length || !validSocialText(provider,text)) return null;
  const hash = new URLSearchParams({planner:post.id,channel,revision:String(revision)});
  return socialPublishPaths[provider] + '#' + hash;
}

export function postHandoff(post, channels, revision, {
  metaEnabled = false, blueskyEnabled = false, mastodonEnabled = false, youtubeEnabled = false,
  readyProviders = [], channelId = 'all', getStoredMediaSize
} = {}) {
  if (!post || !['scheduled', 'draft'].includes(post.status)) return [];
  const targets = new Map(channels.map(item => [item.id, item]));
  return post.channels.filter(id => targets.has(id) && (channelId === 'all' || id === channelId)).map(id => {
    const channel = targets.get(id);
    const provider = channel.platform ?? id;
    const items = effectiveMediaItems(post,id);
    const text = effectiveText(post,id);
    const destination = manualDestinations.get(provider);
    const videoTitle = provider === 'youtube' && items[0]?.type.startsWith('video/') ? items[0].name.replace(/\.[^.]+$/,'') : '';
    const title = destination?.titleLimit ? (post.title?.trim() || text.trim() || videoTitle).split(/\r?\n|\r/,1)[0].trim() : '';
    const length = Array.from(text).length;
    const limit = CHANNELS.find(item => item.id === provider)?.limit;
    const validText = length <= limit && (items.length > 0 || !!text.trim() ||
      provider === 'reddit' && redditTitleOnlyAllowed(items,post.title));
    // The Facebook editor accepts longer manual drafts than Takt's native endpoint.
    const metaText = validText && Object.hasOwn(META_TEXT_LIMITS,provider) && length<=META_TEXT_LIMITS[provider] && text.isWellFormed() &&
      !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text);
    const mastodonHref = mastodonEnabled && id === 'mastodon' && provider === 'mastodon' && mastodonHandoffURL(post,revision);
    const socialHref = channel.enabled !== false && validText && socialHandoff(provider,readyProviders,post,id,revision,items,text,channels,getStoredMediaSize);
    const youtubeHref = youtubeEnabled && provider === 'youtube' && channel.enabled !== false &&
      youtubeHandoff(post,id,revision,items,channels,getStoredMediaSize);
    const xPrefill = provider === 'x' && channel.enabled !== false && canPrefillX(text);
    return {
      id,
      provider,
      name: channel.name,
      ...(destination ? {external:{url:destination.url,label:destination.label}} : {}),
      ...(title ? {title:[...title].slice(0,destination.titleLimit).join('')} : {}),
      ...(metaEnabled && channel.enabled!==false && metaText && !post.cover && canSendMetaMedia(provider,items) ?
        {metaHref:metaHandoffReference(post.id,id,revision)} : {}),
      ...(blueskyEnabled && provider === 'bluesky' && canSendBluesky(post,text,items) ?
        {blueskyHref:blueskyHandoffReference(post.id,id,revision)} : {}),
      ...(mastodonHref ? {mastodonHref} : {}),
      ...(socialHref ? {socialHref} : {}),
      ...(youtubeHref ? {youtubeHref} : {}),
      ...(xPrefill ? {xPrefill:true,xQuick:!items.length && readyReference(post,id,revision,channels)} : {}),
      text,
      files: items.filter(media=>/^[A-Za-z0-9_-]{1,100}$/.test(media.id ?? '') &&
        media.url === '/api/planner/media/' + media.id)
    };
  });
}

export function nativePublicationHandoff(choice) {
  if (choice.mastodonReceipt) return {href:choice.mastodonReceipt,label:'Mastodon-Beleg öffnen'};
  if (choice.uploadReceipt) return {href:choice.uploadReceipt,label:'TikTok-Status prüfen'};
  if (choice.provider === 'tiktok' && choice.socialHref) return {href:choice.socialHref,label:'TikTok-Upload prüfen'};
  if (choice.youtubeHref) return {href:choice.youtubeHref,label:'Upload prüfen'};
  if (choice.metaHref) return {href:choice.metaHref,label:'Versand in Meta prüfen'};
  if (choice.blueskyHref) return {href:choice.blueskyHref,label:'Bluesky-Versand prüfen'};
  if (choice.mastodonHref) return {href:choice.mastodonHref,label:'Mastodon-Versand prüfen'};
  if (choice.socialHref) {
    const name = CHANNELS.find(item => item.id === choice.provider)?.name;
    return {href:choice.socialHref,label:name + '-Versand prüfen'};
  }
  return null;
}

export function mountEditorialHandoff(container, choices, {
  clipboard = globalThis.navigator?.clipboard, initialChannelId, manualReference, manualClient, onManualChanged = () => {}, timeZone
} = {}) {
  const element = (tag, text) => {
    const node = container.ownerDocument.createElement(tag);
    if (text) node.textContent = text;
    return node;
  };
  const control = (tag, label, icon) => {
    const node = element(tag);
    node.append(createActionIcon(icon,container.ownerDocument),element('span',label));
    return node;
  };
  if (!choices.length) return;
  const channelLabel = element('label', 'Kanal');
  const select = element('select');
  const textLabel = element('label', 'Beitragstext');
  const text = element('textarea');
  const copy = control('button', 'Text kopieren', 'copy');
  const titleField = element('div');
  const titleLabel = element('label','Titelvorschlag');
  const title = element('input');
  const copyTitle = control('button','Titel kopieren','copy');
  const externalLink = control('a','Plattform öffnen','link');
  const externalLabel = externalLink.querySelector('span');
  const xComposer = control('button','X öffnen','x-brand');
  xComposer.type = 'button';
  xComposer.className = 'button primary';
  xComposer.setAttribute('data-handoff-x','');
  const xLabel = xComposer.querySelector('span');
  const nativeLink = control('a','Versand prüfen','send');
  const nativeLabel = nativeLink.querySelector('span');
  const mainActions = element('div');
  mainActions.className = 'handoff-confirmation-actions';
  mainActions.append(copy,copyTitle,externalLink,xComposer,nativeLink);
  const files = element('ul');
  files.setAttribute('aria-label','Dateien');
  const hint = element('p');

  channelLabel.htmlFor = select.id = 'handoff-channel';
  select.className = 'settings-zone';
  textLabel.htmlFor = text.id = 'handoff-text';
  text.className = 'handoff-text';
  text.readOnly = true;
  text.rows = 4;
  titleLabel.htmlFor = title.id = 'handoff-title';
  title.className = 'handoff-text';
  title.type = 'text';
  title.readOnly = true;
  titleField.append(titleLabel,title);
  for (const button of [copy,copyTitle]) {
    button.type = 'button';
    button.className = 'button subtle';
  }
  externalLink.className = 'button subtle';
  externalLink.target = '_blank';
  externalLink.rel = 'noopener noreferrer';
  externalLink.referrerPolicy = 'no-referrer';
  nativeLink.className = 'button primary';
  files.className = 'handoff-files';
  hint.setAttribute('role', 'status');
  select.append(...choices.map((choice, index) => {
    const option = element('option', choice.name);
    option.value = String(index);
    return option;
  }));
  const selectedIndex = choices.findIndex(choice => choice.id === initialChannelId);
  if (selectedIndex >= 0) select.value = String(selectedIndex);
  function renderNative() {
    const current = choices[Number(select.value)];
    const available = !manual || manual.canReview();
    const native = available || current.uploadReceipt || current.mastodonReceipt ? nativePublicationHandoff(current) : null;
    externalLink.hidden = !current.external || current.provider === 'x';
    if (!externalLink.hidden) {
      externalLink.href = current.external.url;
      externalLabel.textContent = current.external.label;
    } else externalLink.removeAttribute('href');
    xComposer.hidden = current.provider !== 'x' || !available;
    xLabel.textContent = current.xPrefill ? 'Text in X öffnen' : 'X öffnen';
    nativeLink.hidden = !native;
    if (native && current.youtubeHref) nativeLink.setAttribute('data-youtube-planner','');
    else nativeLink.removeAttribute('data-youtube-planner');
    if (native) {
      nativeLink.href = native.href;
      nativeLabel.textContent = native.label;
    } else nativeLink.removeAttribute('href');
  }
  function render() {
    const current = choices[Number(select.value)];
    text.value = current.text;
    copy.disabled = !current.text;
    title.value = current.title ?? '';
    titleField.hidden = copyTitle.hidden = !title.value;
    renderNative();
    files.replaceChildren(...current.files.map(file => {
      const row = element('li');
      const body = element('div');
      body.className = 'handoff-file-body';
      if (file.type.startsWith('image/')) {
        const image = element('img');
        image.src = file.url;
        image.alt = '';
        image.loading = 'lazy';
        image.decoding = 'async';
        row.append(image);
      }
      const link = control('a', file.name || 'Datei herunterladen', 'download');
      link.className = 'button quiet';
      link.href = file.url;
      link.download = file.name;
      body.append(link);
      if (file.alt) {
        const alt = element('textarea');
        alt.className = 'handoff-file-alt';
        alt.readOnly = true;
        alt.rows = 2;
        alt.value = file.alt;
        alt.setAttribute('aria-label',`Alternativtext für ${file.name}`);
        const copyAlt = control('button','Alt-Text kopieren','copy');
        copyAlt.type = 'button';
        copyAlt.className = 'button quiet';
        copyAlt.setAttribute('aria-label',`Alternativtext für ${file.name} kopieren`);
        copyAlt.addEventListener('click',() => void copyField(alt,'Alternativtext kopiert.'));
        body.append(alt,copyAlt);
      }
      row.append(body);
      return row;
    }));
    files.hidden = !current.files.length;
    hint.textContent = '';
  }
  select.addEventListener('change', render);
  xComposer.addEventListener('click',() => {
    if (xComposer.hidden) return;
    const current = choices[Number(select.value)];
    if (!openXComposer(container.ownerDocument,current)) hint.textContent = 'Kopiere den Beitrag und öffne X direkt.';
  });
  async function copyField(field, confirmed) {
    const index = select.value, value = field.value;
    try {
      if (!clipboard) throw Error();
      await clipboard.writeText(value);
      if (field.isConnected && select.value === index) hint.textContent = confirmed;
    } catch {
      if (field.isConnected && select.value === index) {
        field.focus();
        field.select();
        hint.textContent = 'Text markiert. Du kannst ihn jetzt über das Kontextmenü kopieren.';
      }
    }
  }
  copy.addEventListener('click', () => void copyField(text,'Beitragstext kopiert.'));
  copyTitle.addEventListener('click', () => void copyField(title,'Titel kopiert.'));
  const manual = manualReference && mountManualConfirmation({container,element,control,select,choices,manualReference,
    manualClient:manualClient ?? createManualPublicationClient(),onManualChanged,timeZone,renderNative});
  container.replaceChildren(channelLabel, select, titleField, textLabel, text, mainActions, hint, files, ...(manual ? [manual.section] : []));
  render();
  if (manual) void manual.load();
  return function updateNative(next) {
    if (!select.isConnected || choices.length !== next.length ||
        choices.some((item,index) => item.id !== next[index].id)) return;
    // Both the native action and the manual controls share this array. Late
    // receipt reads must also update a dialog opened from the content library.
    choices.splice(0,choices.length,...next);
    if (manual) manual.refresh();
    else renderNative();
  };
}

function mountManualConfirmation({container,element,control,select,choices,manualReference,manualClient,onManualChanged,timeZone,renderNative}) {
  const {postId,revision} = manualReference;
  if (typeof postId !== 'string' || !Number.isSafeInteger(revision) || revision < 0) return null;
  const section = element('section');
  section.className = 'handoff-confirmation';
  section.setAttribute('aria-label','Veröffentlichungsbestätigung');
  const status = element('p');
  status.setAttribute('role','status');
  const original = control('a','Originalbeitrag öffnen','link');
  original.className = 'button quiet';
  original.target = '_blank';
  original.rel = 'noopener noreferrer';
  original.referrerPolicy = 'no-referrer';
  const controls = element('div');
  controls.className = 'handoff-confirmation-actions';
  const mark = button('Veröffentlichung erfassen','check');
  const unmark = button('Bestätigung entfernen','trash');
  const reload = button('Status neu laden','refresh');
  controls.append(mark,unmark,reload);
  const form = element('form');
  form.className = 'handoff-confirmation-form';
  form.noValidate = true;
  const instructions = element('p');
  instructions.id = 'handoff-confirmation-help';
  const label = element('label','Link zum veröffentlichten Beitrag (optional)');
  const url = element('input');
  label.htmlFor = url.id = 'handoff-publication-url';
  url.type = 'url';
  url.autocomplete = 'off';
  url.maxLength = 2048;
  url.placeholder = 'https://';
  url.setAttribute('aria-describedby',instructions.id);
  const error = element('p');
  error.className = 'handoff-confirmation-error';
  error.setAttribute('role','alert');
  error.hidden = true;
  const actions = element('div');
  actions.className = 'handoff-confirmation-actions';
  const cancel = button('Abbrechen','x');
  const save = button('Manuell veröffentlicht bestätigen','check','submit');
  const saveLabel = save.querySelector('span');
  const saveGlyph = save.querySelector('use');
  actions.append(cancel,save);
  form.append(instructions,label,url,actions);
  section.append(status,original,controls,error,form);
  const formatDate = new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeStyle:'short',timeZone});
  const receipts = new Map();
  let phase = 'loading', intent = null, pending = false, stale = false;

  function button(text,glyph,type='button') {
    const node = control('button',text,glyph);
    node.type = type;
    node.className = type === 'submit' ? 'button primary' : 'button subtle';
    return node;
  }
  function isActive() {
    return section.isConnected && container.contains(section) && (container.closest('dialog')?.open ?? true);
  }
  function current() { return choices[Number(select.value)]; }
  function setError(message = '') {
    error.textContent = message;
    error.hidden = !message;
  }
  function render() {
    if (!isActive()) return;
    const channel = current();
    const receipt = receipts.get(channel.id);
    const hasConfirmedState = phase === 'ready';
    const showForm = !!intent && hasConfirmedState;
    status.textContent = phase === 'loading' ? 'Bestätigung wird geprüft …' : phase === 'error' ?
      'Die Bestätigung konnte nicht geprüft werden.' : receipt ?
        `Manuell bestätigt am ${formatDate.format(new Date(receipt.confirmedAt))}.` : '';
    original.hidden = !hasConfirmedState || !receipt?.url || showForm;
    if (original.hidden) original.removeAttribute('href');
    else original.href = receipt.url;
    controls.hidden = showForm || phase === 'loading';
    mark.hidden = !hasConfirmedState || !!receipt || stale || !!channel.mastodonReceipt;
    unmark.hidden = !hasConfirmedState || !receipt;
    reload.hidden = phase !== 'error';
    form.hidden = !showForm;
    const removing = intent === 'remove';
    label.hidden = url.hidden = removing;
    instructions.textContent = removing ? 'Die manuelle Bestätigung für ' + channel.name + ' wird aus deinem Planer entfernt.' :
      'Bestätige diesen Schritt, wenn du den Beitrag bereits auf ' + channel.name + ' veröffentlicht hast.';
    saveLabel.textContent = removing ? 'Bestätigung jetzt entfernen' : 'Manuell veröffentlicht bestätigen';
    saveGlyph.setAttribute('href',`./takt-icons.svg#${removing?'trash':'check'}`);
    save.className = removing ? 'button danger' : 'button primary';
    for (const control of [mark,unmark,reload,cancel,save,url]) control.disabled = pending;
    select.disabled = pending;
    form.setAttribute('aria-busy',String(pending));
    renderNative();
  }
  function clearIntent() {
    intent = null;
    url.value = '';
    setError(stale ? 'Die Planung wurde inzwischen geändert. Lade die Planung neu, bevor du diese Veröffentlichung erfasst.' : '');
  }
  async function load() {
    if (pending) return;
    phase = 'loading';
    clearIntent();
    render();
    try {
      const existing = (await manualClient.list()).filter(receipt => receipt.postId === postId);
      if (!isActive()) return;
      receipts.clear();
      for (const row of existing) receipts.set(row.channelId,row);
      phase = 'ready';
    } catch { phase = 'error'; }
    render();
  }
  function choose(action) {
    if (pending || phase !== 'ready') return;
    if (action === 'confirm' && current().mastodonReceipt) return;
    intent = action;
    setError();
    render();
    (action === 'remove' ? cancel : url).focus();
  }
  async function commit(event) {
    event.preventDefault();
    if (pending || !intent || phase !== 'ready') return;
    const removing = intent === 'remove';
    if (!removing && current().mastodonReceipt) return;
    const channelId = current().id;
    const receipt = receipts.get(channelId);
    if (removing ? !receipt : !!receipt || stale) return;
    let targetUrl = null;
    if (!removing && url.value.trim()) {
      try { targetUrl = manualPublicationURL(url.value.trim()); }
      catch (message) {
        setError(message.message);
        url.focus();
        return;
      }
    }
    pending = true;
    setError();
    render();
    let changed = false;
    try {
      if (removing) {
        await manualClient.remove({postId,channelId,receiptId:receipt.id});
        receipts.delete(channelId);
      } else {
        receipts.set(channelId,await manualClient.confirm({postId,channelId,expectedPlannerRevision:revision,url:targetUrl}));
      }
      clearIntent();
      changed = true;
    } catch (failure) {
      if (failure.code === 'REVISION_CONFLICT' || failure.code === 'MANUAL_VARIANT_NOT_FOUND') {
        stale = true;
        clearIntent();
      } else {
        phase = 'error';
        clearIntent();
        setError(failure.code === 'MASTODON_RECEIPT_CONFLICT' ? 'Für diesen Beitrag gibt es bereits einen Mastodon-Beleg. Öffne den Versandverlauf.' :
          failure.code === 'MANUAL_RECEIPT_CONFLICT' ? 'Die Bestätigung wurde inzwischen geändert. Lade den Status neu.' :
          'Die Änderung konnte nicht bestätigt werden. Lade den Status neu, bevor du erneut speicherst.');
      }
    } finally {
      pending = false;
      render();
    }
    if (changed) onManualChanged();
    if (isActive()) (phase === 'error' ? reload : stale ? select : removing ? mark : unmark).focus();
  }
  mark.addEventListener('click',() => choose('confirm'));
  unmark.addEventListener('click',() => choose('remove'));
  reload.addEventListener('click',() => { void load().then(() => { if (isActive()) select.focus(); }); });
  cancel.addEventListener('click',() => {
    const removing = intent === 'remove';
    clearIntent();
    render();
    (removing ? unmark : mark).focus();
  });
  form.addEventListener('submit',commit);
  select.addEventListener('change',() => { clearIntent(); render(); });
  function refresh() {
    if (!pending && intent === 'confirm' && current().mastodonReceipt) clearIntent();
    render();
  }
  return {section,load,refresh,canReview:()=>phase === 'ready' && !intent && !pending && !stale && !receipts.has(current().id)};
}
