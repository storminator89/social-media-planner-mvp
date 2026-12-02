import {effectiveMediaItems} from './workflows/media-items.mjs';
import {effectiveText} from './variants.js';
import {canSendMetaMedia,metaHandoffReference} from './meta-handoff.js';
import {createManualPublicationClient,manualPublicationURL} from './manual-publication.js';
import {createActionIcon} from './takt-icons.js';

export function editorialHandoff(state, postId, {metaEnabled = false} = {}) {
  const post = state.posts.find(item => item.id === postId);
  if (!post || !['scheduled', 'draft'].includes(post.status)) return [];
  const channels = new Map(state.channels.map(item => [item.id, item]));
  return post.channels.filter(id => channels.has(id)).map(id => {
    const items = effectiveMediaItems(post,id);
    return {
      id,
      name: channels.get(id).name,
      ...(metaEnabled && canSendMetaMedia(channels.get(id).platform ?? id,items) ?
        {metaHref:metaHandoffReference(postId,id,state.revision)} : {}),
      text: effectiveText(post,id),
      files: items.filter(media=>/^[A-Za-z0-9_-]{1,100}$/.test(media.id ?? '') &&
        media.url === '/api/planner/media/' + media.id)
    };
  });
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
  const metaLink = control('a', 'Im Meta-Versand prüfen', 'send');
  const mainActions = element('div');
  mainActions.className = 'handoff-confirmation-actions';
  mainActions.append(copy,metaLink);
  const files = element('ul');
  files.setAttribute('aria-label','Dateien');
  const hint = element('p');

  channelLabel.htmlFor = select.id = 'handoff-channel';
  select.className = 'settings-zone';
  textLabel.htmlFor = text.id = 'handoff-text';
  text.className = 'handoff-text';
  text.readOnly = true;
  text.rows = 7;
  copy.type = 'button';
  copy.className = 'button subtle';
  metaLink.className = 'button primary';
  files.className = 'handoff-files';
  hint.setAttribute('role', 'status');
  select.append(...choices.map((choice, index) => {
    const option = element('option', choice.name);
    option.value = String(index);
    return option;
  }));
  const selectedIndex = choices.findIndex(choice => choice.id === initialChannelId);
  if (selectedIndex >= 0) select.value = String(selectedIndex);
  function render() {
    const current = choices[Number(select.value)];
    text.value = current.text;
    copy.disabled = !current.text;
    metaLink.hidden = !current.metaHref;
    if (current.metaHref) metaLink.href = current.metaHref;
    else metaLink.removeAttribute('href');
    files.replaceChildren(...current.files.map(file => {
      const row = element('li');
      const link = control('a', file.name || 'Datei herunterladen', 'download');
      link.className = 'button quiet';
      link.href = file.url;
      link.download = file.name;
      row.append(link);
      if (file.alt) row.append(element('p', file.alt));
      return row;
    }));
    files.hidden = !current.files.length;
    hint.textContent = '';
  }
  select.addEventListener('change', render);
  copy.addEventListener('click', async () => {
    const index = select.value, value = text.value;
    try {
      if (!clipboard) throw Error();
      await clipboard.writeText(value);
      if (text.isConnected && select.value === index) hint.textContent = 'Beitragstext kopiert.';
    } catch {
      if (text.isConnected && select.value === index) {
        text.select();
        hint.textContent = 'Text markiert. Du kannst ihn jetzt über das Kontextmenü kopieren.';
      }
    }
  });
  const manual = manualReference && mountManualConfirmation({container,element,control,select,choices,manualReference,
    manualClient:manualClient ?? createManualPublicationClient(),onManualChanged,timeZone});
  container.replaceChildren(channelLabel, select, textLabel, text, mainActions, hint, files, ...(manual ? [manual.section] : []));
  render();
  if (manual) void manual.load();
}

function mountManualConfirmation({container,element,control,select,choices,manualReference,manualClient,onManualChanged,timeZone}) {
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
        `Manuell bestätigt am ${formatDate.format(new Date(receipt.confirmedAt))}.` : 'Für diesen Kanal liegt noch keine manuelle Bestätigung vor.';
    original.hidden = !hasConfirmedState || !receipt?.url || showForm;
    if (original.hidden) original.removeAttribute('href');
    else original.href = receipt.url;
    controls.hidden = showForm || phase === 'loading';
    mark.hidden = !hasConfirmedState || !!receipt || stale;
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
    intent = action;
    setError();
    render();
    (action === 'remove' ? cancel : url).focus();
  }
  async function commit(event) {
    event.preventDefault();
    if (pending || !intent || phase !== 'ready') return;
    const removing = intent === 'remove';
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
        setError(failure.code === 'MANUAL_RECEIPT_CONFLICT' ? 'Die Bestätigung wurde inzwischen geändert. Lade den Status neu.' :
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
  return {section,load};
}
