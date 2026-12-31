import {designClipboard} from './clipboard.js';
import {styleLibrary} from './style-catalog.js';
import {defaultSize} from '../workflows/design-formats.mjs';
import {designLibrary} from './library.js';
import {loadDesignFonts, pictureStore} from './render.js';
import {preferences} from './typography.js';
import {gallery} from './gallery.js';
import {templatePreferences} from './template-search.js';
import {seasonById} from './seasons.js';
import {editor} from './editor.js';
import {icon, btn, esc} from './ui.js';

function styleSheet() {
  let link = document.querySelector('link[data-designer-style]');
  if (link?.sheet) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (!link) {
      link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = new URL('./designer.css', import.meta.url).href;
      link.dataset.designerStyle = '';
    }
    link.addEventListener('load', resolve, {once: true});
    link.addEventListener(
      'error',
      () => {
        link.remove();
        reject(Error('Designoberfläche konnte nicht geladen werden.'));
      },
      {once: true}
    );
    if (!link.isConnected) document.head.append(link);
  });
}

export async function openDesigner(host) {
  if (document.querySelector('#takt-designer')) return;
  const root = document.createElement('dialog');
  root.id = 'takt-designer';
  root.className = 'gd-root';
  root.setAttribute('aria-label', 'Takt Designer');
  document.body.append(root);
  let current = null,
    closed = false,
    running = false,
    messageId;
  const pictures = pictureStore();
  const initialSeason = seasonById(host.season);
  const settings = {
    section: host.section || 'templates',
    size: defaultSize(host.channel),
    category: initialSeason ? 'Saison' : host.category || 'Alle',
    season: initialSeason?.id || '',
    weekly: new Set(),
    query: ''
  };
  const shared = {
    board: designClipboard(),
    root,
    host,
    settings,
    pictures,
    open,
    back,
    exit,
    task,
    notify,
    handoff,
    busy: () => running
  };
  function notify(message, error = false) {
    if (closed) return;
    const container = [...root.querySelectorAll('dialog[open]')].at(-1) || root;
    root.querySelector('.gd-toast')?.remove();
    const toast = document.createElement('div');
    toast.className = 'gd-toast';
    toast.setAttribute('role', error ? 'alert' : 'status');
    toast.textContent = message;
    container.append(toast);
    clearTimeout(messageId);
    messageId = setTimeout(() => toast.remove(), error ? 8000 : 3700);
  }
  async function task(label, work) {
    if (closed || running) return;
    running = true;
    const container = [...root.querySelectorAll('dialog[open]')].at(-1) || root;
    const block = e => e.preventDefault();
    container.addEventListener('cancel', block);
    const cover = document.createElement('div');
    cover.className = 'gd-busy';
    cover.setAttribute('role', 'status');
    const status = document.createElement('span');
    cover.append(status);
    const progress = text => (status.textContent = text);
    progress(label);
    const lock = [...container.children].filter(el => !el.inert && el.tagName !== 'DIALOG');
    for (const element of lock) element.inert = true;
    const focus = document.activeElement;
    container.append(cover);
    try {
      return await work(progress);
    } catch (error) {
      notify(error.message || 'Aktion fehlgeschlagen. Bitte erneut versuchen.', true);
    } finally {
      running = false;
      container.removeEventListener('cancel', block);
      for (const element of lock) element.inert = false;
      cover.remove();
      if (focus?.isConnected && !closed && document.activeElement === document.body)
        focus.focus({preventScroll: true});
    }
  }
  function exit() {
    if (closed) return;
    closed = true;
    current?.close();
    clearTimeout(messageId);
    shared.board.clear();
    pictures.close();
    if (root.open) root.close();
    root.remove();
    host.closed?.();
  }
  function back(section) {
    current?.close();
    if (section) {
      settings.section = section;
      settings.query = '';
    }
    pictures.trim([]);
    current = gallery(shared);
    root.querySelector('.gd-home-tabs button[aria-pressed=true]')?.focus({preventScroll: true});
  }
  function open(entry, pageIndex = 0, saveNow = false) {
    current?.close();
    settings.size = {...entry.data.size};
    current = editor(shared, entry, pageIndex, saveNow);
  }
  async function handoff(media, caption, channel) {
    root.close();
    try {
      await host.attach(media, caption, channel);
      exit();
    } catch (error) {
      if (!closed) root.showModal();
      throw error;
    }
  }
  root.addEventListener('cancel', e => {
    if (e.target !== root) return;
    e.preventDefault();
    if (!running) (current?.escape || exit)();
  });
  async function start() {
    root.innerHTML = `<div class="gd-start" role="status">${icon('design')} Designer wird geladen …${btn('exit', 'x', 'Schließen')}</div>`;
    root.querySelector('[data-gd="exit"]').onclick = exit;
    try {
      const [library] = await Promise.all([
        designLibrary({remember: host.remember, fetcher: host.fetcher}),
        loadDesignFonts()
      ]);
      if (closed) return;
      shared.library = library;
      shared.prefs = preferences(library.index.scope);
      shared.templatePrefs = templatePreferences(library.index.scope);
      shared.styleLibrary = styleLibrary(library.index.scope);
      if (host.replacing) {
        const linked = library.index.outputs.find(o => o.mediaId === host.source.id);
        if (
          linked &&
          library.index.designs.some(d => d.id === linked.designId && d.version === linked.version)
        ) {
          const entry = await library.get(linked.designId);
          if (closed) return;
          if (entry.version === linked.version) {
            open(entry, linked.page);
            return;
          }
        }
      }
      back();
    } catch (error) {
      if (closed) return;
      root.innerHTML = `<div class="gd-start"><p role="alert">${esc(error.message || 'Designer nicht verfügbar.')}</p>
        <div class="gd-row">${btn('exit', 'x', 'Schließen', 'gd-outline')}${btn('retry', 'refresh', 'Erneut versuchen', 'gd-primary')}</div></div>`;
      root.querySelector('[data-gd="exit"]').onclick = exit;
      root.querySelector('[data-gd="retry"]').onclick = start;
    }
  }
  try {
    await styleSheet();
    root.showModal();
    await start();
  } catch (error) {
    exit();
    throw error;
  }
}
