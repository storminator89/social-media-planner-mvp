export {channelImages} from './variant-attach.js';
import {designClipboard} from './clipboard.js';
import {styleLibrary} from './style-catalog.js';
import {defaultSize} from '../workflows/design-formats.mjs';
import {designLibrary} from './library.js';
import {loadDesignFonts, pictureStore} from './render.js';
import {preferences} from './typography.js';
import {gallery, linkedIllustration, linkedPhoto} from './gallery.js';
import {templatePreferences} from './template-search.js';
import {seasonById} from './seasons.js';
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
    size: defaultSize(host.subject || host.photo ? 'instagram' : host.channel),
    category: initialSeason
      ? 'Saison'
      : host.category === 'Atelier'
        ? 'Illustrationen'
        : host.category || 'Alle',
    season: initialSeason?.id || '',
    topic: host.category === 'Atelier' ? 'atelier' : '',
    topicView:
      (host.subject && host.stockFormat === 'motiv') || (host.photo && host.stockFormat === 'bild')
        ? 'art'
        : host.subject && host.stockFormat === 'story-video'
          ? 'clips'
          : 'design',
    weekly: new Set(),
    query: ''
  };
  const shared = {
    board: designClipboard(),
    root,
    host,
    settings,
    pictures,
    prepareEditor,
    editorReady,
    manageBrands,
    fromText,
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
    const block = (e) => e.preventDefault();
    container.addEventListener('cancel', block);
    const cover = document.createElement('div');
    cover.className = 'gd-busy';
    cover.setAttribute('role', 'status');
    const status = document.createElement('span');
    cover.append(status);
    const progress = (text) => (status.textContent = text);
    progress(label);
    const lock = [...container.children].filter((el) => !el.inert && el.tagName !== 'DIALOG');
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
      // Return to the same filtered illustration results when closing a
      // fresh template without changes. Never carry the filter into drafts.
      if (section !== settings.section || section !== 'templates' || settings.category !== 'Illustrationen')
        settings.query = '';
      settings.section = section;
    }
    pictures.trim([]);
    current = gallery(shared);
    root.querySelector('.gd-home-tabs button[aria-pressed=true]')?.focus({preventScroll: true});
  }
  // Templates and saved designs can be browsed without starting the edit,
  // export and video tools. There is only one entry into a live editor.
  let editor, preparing, brands, fromTextDialog;
  function editorReady() {
    if (!preparing) {
      preparing = Promise.all([import('./editor.js'), loadDesignFonts()])
        .then(([api]) => {
          editor = api.editor;
          brands = api.brandLibrary;
          fromTextDialog = api.briefDialog;
          return api;
        })
        .catch((error) => {
          preparing = null;
          throw error;
        });
    }
    return preparing;
  }
  async function fromText() {
    if (!editor) await task('Layouts werden geladen', editorReady);
    if (!closed && fromTextDialog) return fromTextDialog(shared);
  }
  async function manageBrands() {
    if (!editor) await task('Marken werden geladen', editorReady);
    if (!closed && brands) return brands(shared);
  }
  function prepareEditor() {
    if (!closed && !editor && !navigator.connection?.saveData) void editorReady().catch(() => {});
  }
  function open(entry, pageIndex = 0, saveNow = false) {
    function show() {
      if (closed) return;
      current?.close();
      settings.size = {...entry.data.size};
      current = editor(shared, entry, pageIndex, saveNow);
    }
    if (editor) return show();
    async function load() {
      try {
        await editorReady();
      } catch {
        throw Error('Das Bearbeitungswerkzeug konnte nicht geladen werden. Bitte erneut versuchen.');
      }
      show();
    }
    return running ? load() : task('Design wird geöffnet', load);
  }
  async function handoff(media, caption, channel, channelMedia) {
    root.close();
    try {
      await host.attach(media, caption, channel, channelMedia);
      exit();
    } catch (error) {
      if (!closed) root.showModal();
      throw error;
    }
  }
  root.addEventListener('cancel', (e) => {
    if (e.target !== root) return;
    e.preventDefault();
    if (!running) (current?.escape || exit)();
  });
  async function start() {
    root.innerHTML = `<div class="gd-start" role="status">${icon('design')} Designer wird geladen …${btn('exit', 'x', 'Schließen')}</div>`;
    root.querySelector('[data-gd="exit"]').onclick = exit;
    try {
      const library = await designLibrary({remember: host.remember, fetcher: host.fetcher});
      if (closed) return;
      shared.library = library;
      shared.prefs = preferences(library.index.scope);
      shared.templatePrefs = templatePreferences(library.index.scope);
      shared.styleLibrary = styleLibrary(library.index.scope);
      if ((host.subject || host.photo) && !host.replacing) {
        const entry = host.photo
          ? linkedPhoto(shared, host.photo, host.stockFormat)
          : linkedIllustration(shared, host.subject, host.stockFormat);
        if (entry) {
          if (host.stockFormat === 'kulisse') {
            settings.topic = 'atelier';
            settings.topicView = 'scenes';
          }
          await editorReady();
          if (!closed) open(entry);
          return;
        }
      }
      if (host.replacing) {
        const linked = library.index.outputs.find((o) => o.mediaId === host.source.id);
        if (
          linked &&
          library.index.designs.some((d) => d.id === linked.designId && d.version === linked.version)
        ) {
          const entry = await library.get(linked.designId);
          if (closed) return;
          if (entry.version === linked.version) {
            await editorReady();
            if (closed) return;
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
