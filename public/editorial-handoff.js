import {effectiveMediaItems} from './workflows/media-items.mjs';
import {effectiveText} from './variants.js';
import {metaHandoffReference} from './meta-handoff.js';

export function editorialHandoff(state, postId, {metaEnabled = false} = {}) {
  const post = state.posts.find(item => item.id === postId);
  if (!post || !['scheduled', 'draft'].includes(post.status)) return [];
  const channels = new Map(state.channels.map(item => [item.id, item]));
  return post.channels.filter(id => channels.has(id)).map(id => ({
    id,
    name: channels.get(id).name,
    ...(metaEnabled && ['facebook','instagram'].includes(channels.get(id).platform ?? id) ?
      {metaHref:metaHandoffReference(postId,id,state.revision)} : {}),
    text: effectiveText(post, id),
    files: effectiveMediaItems(post, id).filter(media =>
      /^[A-Za-z0-9_-]{1,100}$/.test(media.id ?? '') && media.url === '/api/planner/media/' + media.id)
  }));
}

export function mountEditorialHandoff(container, choices, {clipboard = globalThis.navigator?.clipboard} = {}) {
  const element = (tag, text) => {
    const node = container.ownerDocument.createElement(tag);
    if (text) node.textContent = text;
    return node;
  };
  if (!choices.length) return;
  const channelLabel = element('label', 'Kanal');
  const select = element('select');
  const textLabel = element('label', 'Beitragstext');
  const text = element('textarea');
  const copy = element('button', 'Text kopieren');
  const metaLink = element('a', 'Im Meta-Versand prüfen');
  const filesHeading = element('h3', 'Dateien');
  const files = element('ul');
  const hint = element('p');

  channelLabel.htmlFor = select.id = 'handoff-channel';
  select.className = 'settings-zone';
  textLabel.htmlFor = text.id = 'handoff-text';
  text.className = 'handoff-text';
  text.readOnly = true;
  text.rows = 7;
  copy.type = 'button';
  copy.className = 'button subtle';
  metaLink.className = 'button subtle';
  files.className = 'handoff-files';
  hint.setAttribute('role', 'status');
  select.append(...choices.map((choice, index) => {
    const option = element('option', choice.name);
    option.value = String(index);
    return option;
  }));
  function render() {
    const current = choices[Number(select.value)];
    text.value = current.text;
    copy.disabled = !current.text;
    metaLink.hidden = !current.metaHref;
    if (current.metaHref) metaLink.href = current.metaHref;
    else metaLink.removeAttribute('href');
    files.replaceChildren(...current.files.map(file => {
      const row = element('li');
      const link = element('a', file.name || 'Datei herunterladen');
      link.href = file.url;
      link.download = file.name;
      row.append(link);
      if (file.alt) row.append(element('p', file.alt));
      return row;
    }));
    filesHeading.hidden = files.hidden = !current.files.length;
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
  const instructions = element('p', 'Text und Dateien für den gewählten Kanal.');
  container.replaceChildren(instructions, channelLabel, select, textLabel, text, copy, metaLink, hint, filesHeading, files);
  render();
}
