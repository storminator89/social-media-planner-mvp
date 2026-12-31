export {drawClip} from './motion-card.js';
export {briefDialog} from './brief-dialog.js';
import {brandHub} from './brand-dialog.js';
import {uid} from './layers.js';
import {editorState} from './state.js';
import {autosave} from './library.js';
import {surface, surfaceHTML} from './surface.js';
import {sidePanels} from './panels.js';
import {drawToolbar, darkSample, updateMarks, toolNavigation, watchToolbar} from './toolbar.js';
import {productPage, weeklyPage, suggestedCaption} from './market.js';
import {formatButton} from './formats.js';
import {btn, esc, icon, small, divider, decide} from './ui.js';
import {uploadControl} from './photos.js';
import {eventBindings, keyboardHelp} from './editor-events.js';
import {paint} from './render.js';
import {quickHighlight} from './quick-edit.js';
import {textSizing} from './text.js';

const bar = name => `<header class="gd-bar gd-editor-bar">
  ${small('back', 'arrow-left', 'Zur Vorlagenauswahl')}
  <div class="gd-change-format"></div>
  <div class="gd-undo">${small('undo', 'undo', 'Rückgängig (Strg + Z)')}${small('redo', 'redo', 'Wiederholen (Strg + Umschalt + Z)')}</div>
  ${small('command', 'search', 'Im Designer suchen (Strg + K)')}
  <input data-filename aria-label="Designname" placeholder="Mein Design" autocomplete="off" maxlength="90" value="${esc(name)}">
  <button type="button" class="gd-btn gd-status" data-gd="save" aria-live="polite"></button>
  ${small('versions', 'clock', 'Versionsverlauf')}
  ${small('post-preview', 'eye', 'Beitragsvorschau (P)')}
  ${btn('export', 'upload', 'Verwenden', 'gd-cta')}
  ${small('exit', 'x', 'Designer schließen')}
</header>`;
const footer = `<footer class="gd-footer">
   <div class="gd-page-controls">
     ${small('page-left', 'chevron-left', 'Seite nach links verschieben')}
     <button type="button" class="gd-btn gd-page-launch" data-gd="page-grid" title="Seitenübersicht (G)" aria-label="Seitenübersicht (G)">${icon('pages')}<span data-page-count></span></button>
     ${small('page-right', 'chevron-right', 'Seite nach rechts verschieben')}
   </div>
   <div class="gd-timeline" aria-label="Seiten"></div>
   <div class="gd-zoom-controls">
     ${small('zoom', 'minus', 'Verkleinern', 'out')}
     <input type="range" min="4" max="400" data-zoom aria-label="Zoom">
     ${small('zoom', 'plus', 'Vergrößern', 'in')}
     ${btn('fit', '', '100 %', '', '', 'title="Einpassen" aria-label="Ansicht einpassen"')}
     ${divider}${small('help', 'help', 'Tastenkürzel')}
   </div>
</footer>`;
function editorHTML(name) {
  return `<div class="gd-editor">${bar(name)}
    <div class="gd-workspace">
      <nav class="gd-rail" aria-label="Designwerkzeuge"></nav>
      <aside class="gd-panel" hidden>
        <div class="gd-row gd-panel-title"><h2></h2>${small('close-panel', 'x', 'Werkzeug schließen')}</div>
        <div class="gd-panel-body"></div>
      </aside>
      <div class="gd-design-area">
        <div class="gd-tool-wrap">${toolNavigation('left')}<div class="gd-toolbar" role="group" aria-label="Auswahl bearbeiten"></div>${toolNavigation('right')}</div>
        ${surfaceHTML}${footer}
      </div>
    </div>${uploadControl}
  </div>`;
}
const conflict = err => err?.code === 'DESIGN_CHANGED';
export function brandLibrary(shared) {
  return brandHub(shared);
}
export function editor(shared, entry, index = 0, saveNow = false) {
  const {root, settings, library, pictures, open, back, exit, task, notify} = shared;
  const q = selector => root.querySelector(selector);
  root.innerHTML = editorHTML(entry.data.name);
  const name = q('[data-filename]'),
    toolbar = q('.gd-toolbar'),
    timeline = q('.gd-timeline'),
    statusButton = q('.gd-status');
  const controller = new AbortController();
  const syncTools = watchToolbar(toolbar, controller.signal);
  const narrow = () => window.matchMedia('(max-width: 860px)').matches;
  const ctx = {
    ...shared,
    docId: entry.id || uid(),
    narrow,
    panel: '',
    ink: 'color',
    pictureTopic: ['Themen', 'Illustrationen'].includes(settings.category) ? settings.topic : '',
    filter:
      settings.category === 'Illustrationen'
        ? 'Illustrationen'
        : settings.category === 'Themen' && settings.topic
          ? 'topic:' + settings.topic
          : settings.category === 'Saison' && settings.season
            ? 'season:' + settings.season
            : 'Alle',
    retail: {
      slot: null,
      brand: false,
      colors: !!library.index.market?.profile?.colors.length,
      fonts: !!library.index.market?.profile?.fonts
    }
  };
  if (
    ctx.host.replacing &&
    library.index.outputs.some(
      o => o.mediaId === ctx.host.source.id && o.designId === entry.id && o.version === entry.version
    )
  ) {
    ctx.initialCaption = suggestedCaption(entry.data);
  }
  let panels,
    bindings,
    active = true,
    pageToken = 0,
    miniTimer;
  function showStatus(state, error) {
    if (!active) return;
    const label = {
      saved: 'Gespeichert',
      new: 'Speichern',
      saving: 'Speichert …',
      dirty: 'Geändert',
      error: conflict(error) ? 'Kopie sichern' : 'Erneut sichern'
    }[state];
    statusButton.innerHTML =
      icon(state === 'error' ? 'alert' : state === 'saving' ? 'refresh' : 'save') +
      '<span>' +
      label +
      '</span>';
    statusButton.dataset.save = state;
    statusButton.title = error?.message || label;
    statusButton.setAttribute('aria-label', state === 'error' ? label : 'Design speichern');
    if (error) notify(error.message, true);
    if (state === 'saved') {
      if (entry.data.pages.some(weeklyPage)) settings.weekly.add(entry.id);
      else settings.weekly.delete(entry.id);
    }
  }
  const saver = autosave(library, entry, {status: showStatus});
  ctx.saver = saver;
  const s = editorState(entry, index, {
    onChange: saver.schedule,
    refresh: update,
    typeset: textSizing(document.createElement('canvas').getContext('2d'))
  });
  ctx.s = s;
  function setFormat() {
    q('.gd-change-format').innerHTML = formatButton(s.size);
    settings.size = {...s.size};
  }
  setFormat();
  const stage = surface({
    s,
    root,
    pictures,
    notify,
    update,
    dispatch: (...args) => ctx.dispatch(...args),
    selectionChange: range => updateMarks(toolbar, s.item, range)
  });
  ctx.stage = stage;
  function paintPages(all) {
    clearTimeout(miniTimer);
    const token = ++pageToken;
    const {pages, size} = s.data;
    const rebuild = all || timeline.querySelectorAll('canvas').length !== pages.length;
    if (rebuild) {
      const disabled = pages.length >= 10 ? 'disabled' : '';
      timeline.innerHTML =
        pages
          .map(
            (p, i) => `<button type="button" draggable="true" class="gd-page" data-gd="page" data-value="${i}"
         aria-label="Seite ${i + 1}" aria-pressed="${s.index === i}"><canvas aria-hidden="true"></canvas><span>${i + 1}</span></button>`
          )
          .join('') + small('add-page', 'plus', 'Seite hinzufügen', '', disabled);
      q('[data-page-count]').textContent = s.index + 1 + ' / ' + pages.length;
      q('[data-gd="page-left"]').disabled = s.index === 0;
      q('[data-gd="page-right"]').disabled = s.index === pages.length - 1;
      const active = timeline.children[s.index];
      timeline.scrollLeft = active.offsetLeft + active.offsetWidth / 2 - timeline.clientWidth / 2;
    }
    const canvases = timeline.querySelectorAll('canvas');
    const pageData = rebuild ? pages : [s.page];
    for (const [key, value] of pageData.entries()) {
      const canvas = canvases[rebuild ? key : s.index];
      const draw = () => paint(canvas, value, size, pictures, {maxSide: 140});
      draw();
      pictures.page(value).then(
        () => {
          if (token === pageToken && canvas.isConnected) draw();
        },
        () => {}
      );
    }
  }
  function update(event) {
    if (!active) return;
    const full = ['page', 'restore', 'format', 'start'].includes(event);
    const typing = event === 'inline' || event === 'input';
    const changing = !['select', 'tools', 'crop', 'field'].includes(event);
    if (event === 'restore' || full) {
      stage.stopText();
      name.value = s.data.name;
      setFormat();
      if (event === 'format') stage.zoom(null);
      else stage.fit();
      pictures.trim(s.data.pages);
    }
    if (full || ['change', 'add', 'all-styles'].includes(event)) stage.load();
    if (full || event === 'all-styles') paintPages(true);
    else if (changing) {
      clearTimeout(miniTimer);
      miniTimer = setTimeout(() => paintPages(false), 130);
    }
    q('[data-gd="undo"]').disabled = !s.history.canUndo;
    q('[data-gd="redo"]').disabled = !s.history.canRedo;
    stage.visualize();
    if (event === 'stroke') return;
    if (typing) {
      if (event === 'inline' && (ctx.panel === 'quick' || ctx.panel === 'offers')) {
        const field = q('[data-quick="' + s.item.id + '"]');
        if (field) field.value = s.item.text;
      }
      if (event === 'input') {
        stage.edit.update(stage.scale);
        if (ctx.panel === 'gradient')
          darkSample(toolbar, s.item?.color ?? s.page.background, (s.item || s.page).gradient);
      }
      if (event === 'inline' && ctx.panel === 'text' && q('[data-edit-text]'))
        q('[data-edit-text]').value = s.item?.text || '';
      return;
    }
    if (event === 'select') toolbar.scrollLeft = 0;
    drawToolbar(toolbar, s, stage);
    syncTools();
    if (event === 'field') quickHighlight(root, s.item?.id);
    else if (event !== 'tools' && panels) panels.refresh(event);
    if (stage.edit.active) stage.edit.update(stage.scale);
  }
  async function save() {
    if (!active) return;
    if (saver.error) {
      if (conflict(saver.error)) {
        if (
          !(await decide(
            root,
            'Neuere Version vorhanden',
            'Deine Änderungen als eigene Kopie sichern? Die andere Version bleibt erhalten.',
            'Kopie speichern'
          ))
        )
          return;
        await saver.retry(true);
        name.value = s.data.name;
      } else await saver.retry();
    } else {
      if (!entry.version && !saver.unsaved) saver.schedule();
      await saver.flush();
    }
  }
  async function leave(toHome) {
    if (!active || ctx.busy()) return;
    stage.stopText();
    if (saver.unsaved) {
      try {
        await task('Speichern', async () => {
          await saver.flush();
        });
        if (saver.error) throw saver.error;
        if (saver.unsaved) return;
      } catch (error) {
        if (
          !(await decide(
            root,
            'Änderungen nicht gespeichert',
            error.message + ' Ohne Speichern schließen?',
            'Verwerfen',
            {danger: true, cancel: 'Weiter bearbeiten'}
          ))
        )
          return;
      }
    }
    if (toHome) back(entry.version ? 'owned' : 'templates');
    else exit();
  }
  function escape() {
    if (ctx.busy()) return;
    if (stage.cancel()) return;
    if (stage.stopText()) {
      stage.focus();
      panels.refresh('change');
      return;
    }
    if (stage.crop) {
      ctx.dispatch('cancel-crop');
      return;
    }
    if (ctx.panel) {
      panels.show('');
      stage.focus();
      return;
    }
    if (s.ids.length) {
      s.select();
      return;
    }
    void leave(true);
  }
  Object.assign(ctx, {
    update,
    save,
    leave,
    escape,
    shortcuts: () => keyboardHelp(root),
    selectPanel: next => panels.show(next),
    choosePhoto(target) {
      ctx.photoTarget = target;
      panels.show('photos');
    },
    copy(data, index = s.index, {saveOriginal = true} = {}) {
      return task('Kopie wird gespeichert', async () => {
        if (saveOriginal || saver.unsaved) await save();
        if (saver.unsaved) return;
        const copy = {id: uid(), version: null, data};
        copy.version = await library.saveNew(copy.id, copy.data);
        open(copy, index);
      });
    }
  });
  panels = sidePanels(ctx);
  bindings = eventBindings(ctx);
  showStatus(entry.version ? 'saved' : 'new');
  update('start');
  if (entry.selectDrawing) s.select(s.layers.map(l => l.id));
  const firstPanel = entry.selectDrawing
    ? 'adjust'
    : productPage(s.page)
      ? 'offers'
      : !s.layers.length
        ? 'templates'
        : 'quick';
  panels.show(narrow() ? '' : firstPanel);
  if (saveNow) saver.schedule();
  stage.focus();
  window.addEventListener(
    'beforeunload',
    event => {
      if (saver.unsaved) {
        event.preventDefault();
        event.returnValue = '';
      }
    },
    {signal: controller.signal}
  );
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.visibilityState === 'hidden' && saver.unsaved) void saver.flush().catch(() => {});
    },
    {signal: controller.signal}
  );
  return {
    escape,
    close() {
      active = false;
      pageToken++;
      clearTimeout(miniTimer);
      controller.abort();
      bindings.close();
      panels.close();
      stage.close();
      saver.dispose();
    }
  };
}
