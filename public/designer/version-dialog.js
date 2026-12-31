import {popup, btn, decide, pixels} from './ui.js';
import {paint} from './render.js';
import {previewSwipe} from './preview-swipe.js';
import {designChanges} from './version-diff.js';
import {versionsView, versionButton, nameVersion, changesView} from './version-view.js';

const current = 'current';
export async function versionDialog(ctx) {
  const {s, saver, root, library, task, notify, pictures} = ctx;
  const {versions} = library;
  const {entry} = s;
  const readIndex = async () => {
    if (saver.unsaved) await ctx.save();
    if (saver.unsaved) return;
    return entry.version ? versions.index(entry) : {versions: []};
  };
  const initial = await task('Versionsverlauf wird geladen', readIndex);
  if (!initial || !root.isConnected) return;
  const live = structuredClone(s.data);
  const dlg = popup(root, 'Versionsverlauf', versionsView(), 'gd-versions');
  const q = selector => dlg.querySelector(selector);
  const list = q('.gd-ver-list'),
    stage = q('.gd-ver-stage'),
    status = q('[role=status]'),
    error = q('[role=alert]');
  const plates = Array.from(stage.querySelectorAll('figure'));
  const button = key => q('[data-gd="ver-' + key + '"]');
  const top = q('.gd-pop-title');
  top
    .querySelector('button')
    .insertAdjacentHTML('beforebegin', btn('ver-keep', 'bookmark', 'Stand merken', 'gd-soft'));
  let rows = [],
    picked,
    all,
    earlier,
    diff,
    head = entry.version,
    token = 0,
    both = false,
    index = s.index,
    ready = false;

  function consistent() {
    if (
      !dlg.open ||
      head !== entry.version ||
      saver.unsaved ||
      JSON.stringify(live) !== JSON.stringify(s.data)
    )
      throw Error('Das Design wurde geändert. Bitte den Verlauf erneut öffnen.');
  }
  function showError(err) {
    error.textContent = err.message || 'Diese Version konnte nicht geladen werden.';
    error.hidden = false;
  }
  function showList(state, selection) {
    all = state;
    const record = library.index.designs.find(d => d.id === entry.id);
    const pin = state.versions.find(v => v.version === entry.version);
    const latest = {
      ...record,
      label: pin?.label || null,
      key: current,
      current: true,
      version: entry.version,
      count: live.pages.length
    };
    rows = [latest, ...state.versions.filter(v => v !== pin).map(v => ({...v, key: v.version}))];
    button('keep').querySelector('span').textContent = pin ? 'Stand umbenennen' : 'Stand merken';
    q('.gd-ver-empty').hidden = rows.length !== 1;
    const choice = rows.find(v => v.key === selection) || rows[1] || latest;
    list.innerHTML = rows.map(v => versionButton(v, choice === v)).join('');
    return select(choice);
  }
  function enable() {
    const same = picked.current;
    button('restore').hidden = button('copy').hidden = same;
    q('[data-value=done]').hidden = !same;
    button('restore').disabled = !ready || !diff?.count;
    button('copy').disabled = !ready;
    button('changes').hidden = !diff?.count;
    button('changes').querySelector('span').textContent =
      diff?.count === 1 ? '1 Änderung' : (diff?.count || 0) + ' Änderungen';
    button('remove').hidden = same;
    button('unpin').hidden = !same || !picked.label;
    button('name').hidden = same;
    button('name').querySelector('span').textContent = picked.label ? 'Umbenennen' : 'Benennen';
    q('.gd-mode-row').hidden = same;
    q('.gd-ver-actions').hidden = same && !picked.label;
  }
  async function select(record) {
    if (!record) return;
    picked = record;
    const revision = ++token;
    ready = false;
    earlier = diff = null;
    delete dlg.dataset.ready;
    stage.style.visibility = 'hidden';
    error.hidden = true;
    q('.gd-ver-pages').hidden = true;
    for (const choice of list.children)
      choice.setAttribute('aria-pressed', String(record.key === choice.dataset.value));
    list.querySelector('[aria-pressed=true]')?.scrollIntoView({block: 'nearest', inline: 'nearest'});
    enable();
    status.textContent = 'Wird geladen …';
    try {
      const data = record.current ? live : await versions.read(entry.id, record.version);
      if (!dlg.open || revision !== token) return;
      earlier = data;
      diff = designChanges(earlier, live);
      return render(index);
    } catch (e) {
      if (!dlg.open || revision !== token) return;
      status.textContent = '';
      showError(e);
    }
  }
  async function render(to) {
    if (!earlier) return;
    const compare = both && !picked.current;
    const count = Math.max(earlier.pages.length, compare ? live.pages.length : 0);
    index = Math.max(0, Math.min(count - 1, to));
    const revision = ++token;
    ready = false;
    delete dlg.dataset.ready;
    stage.dataset.compare = String(compare);
    stage.dataset.wide = String(
      earlier.size.width > earlier.size.height && live.size.width > live.size.height
    );
    plates[1].hidden = !compare;
    for (const b of dlg.querySelectorAll('[data-gd=ver-show]'))
      b.setAttribute('aria-pressed', String(b.dataset.value === (compare ? 'both' : 'one')));
    q('.gd-ver-pages').hidden = count < 2;
    q('.gd-ver-pages b').textContent = index + 1 + ' / ' + count;
    button('prev').disabled = index === 0;
    button('next').disabled = index === count - 1;
    enable();
    error.hidden = true;
    try {
      const drawings = [earlier, ...(compare ? [live] : [])];
      await Promise.all(drawings.map(doc => (doc.pages[index] ? pictures.page(doc.pages[index]) : null)));
      if (!dlg.open || revision !== token) return;
      drawings.forEach(({pages, size}, i) => {
        const page = pages[index];
        const node = plates[i];
        const canvas = node.querySelector('canvas');
        const label = i || picked.current ? 'Aktuell' : picked.label || 'Version';
        node.querySelector('figcaption').textContent = label + (page ? ' · ' + pixels(size) : '');
        canvas.hidden = !page;
        node.querySelector('span').hidden = !!page;
        if (page && paint(canvas, page, size, pictures, {maxSide: 1340}).size)
          throw Error('Mindestens ein Foto fehlt in der Mediathek.');
      });
      stage.style.visibility = 'visible';
      status.textContent =
        !picked.current && !diff.count ? 'Identisch mit dem aktuellen Design' : earlier.name;
      ready = true;
      dlg.dataset.ready = 'true';
      enable();
    } catch (e) {
      if (!dlg.open || revision !== token) return;
      status.textContent = '';
      stage.style.visibility = 'hidden';
      showError(e);
    }
  }
  async function mark(record, remove = false) {
    if (!record) return;
    if (remove) {
      const approved = await decide(
        dlg,
        record.current ? 'Markierung entfernen?' : 'Version löschen?',
        record.current
          ? 'Die aktuelle Fassung bleibt erhalten.'
          : 'Diese Version wird endgültig gelöscht. Das aktuelle Design bleibt erhalten.',
        record.current ? 'Entfernen' : 'Version löschen',
        {danger: true, icon: 'trash'}
      );
      if (!approved) return;
    } else if (
      !record.label &&
      all.limits &&
      (all.namedOverall >= all.limits.namedOverall ||
        all.versions.filter(v => v.label).length >= all.limits.named)
    ) {
      return showError(Error('Bitte zuerst eine benannte Version löschen.'));
    }
    const label = remove ? null : await nameVersion(dlg, record);
    if (!remove && !label) return;
    await task(remove ? 'Verlauf wird aktualisiert' : 'Version wird gespeichert', async () => {
      try {
        consistent();
        if (!entry.version) {
          await ctx.save();
          if (!entry.version || saver.unsaved) return;
          head = entry.version;
        }
        await versions.name(entry, record.current ? head : record.version, record.label, label);
        const next = await versions.index(entry);
        await showList(next, remove ? current : record.key);
      } catch (e) {
        showError(e);
      }
    });
  }
  async function restore() {
    if (!ready || picked.current || !diff?.count) return;
    const approved = await decide(
      dlg,
      'Version wiederherstellen?',
      'Alle Seiten werden durch diese Fassung ersetzt. Dein aktueller Stand bleibt im Verlauf erhalten.',
      'Wiederherstellen',
      {icon: 'undo'}
    );
    if (!approved) return;
    await task('Version wird wiederhergestellt', async () => {
      try {
        consistent();
        const version = await versions.restore(entry, picked.version, earlier);
        consistent();
        saver.adopt(version, () => s.restoreVersion(earlier, index));
        dlg.close();
        ctx.stage.focus();
        notify('Version wiederhergestellt');
      } catch (e) {
        showError(e);
      }
    });
  }
  function copy() {
    if (!ready || picked.current) return;
    try {
      consistent();
    } catch (e) {
      return showError(e);
    }
    const data = structuredClone(earlier);
    data.name = data.name.slice(0, 79).trim().toWellFormed() + ' · Kopie';
    dlg.close();
    return ctx.copy(data, Math.min(index, data.pages.length - 1));
  }
  function move(delta) {
    if (!ctx.busy()) void render(index + delta);
  }
  previewSwipe(stage, move);
  dlg.addEventListener(
    'click',
    event => {
      if (ctx.busy() && event.target === dlg) event.stopImmediatePropagation();
    },
    true
  );
  dlg.addEventListener('keydown', e => {
    if (ctx.busy() || e.altKey || e.ctrlKey || e.metaKey || !e.target.closest('.gd-ver-body')) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      move(e.key === 'ArrowRight' ? 1 : -1);
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = list.children[rows.indexOf(picked) + (e.key === 'ArrowDown' ? 1 : -1)];
      if (next) {
        next.focus();
        next.click();
      }
    }
  });
  dlg.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.disabled || ctx.busy()) return;
    const {gd, value} = b.dataset;
    switch (gd) {
      case 'ver-select':
        return void select(rows.find(v => v.key === value));
      case 'ver-prev':
        return move(-1);
      case 'ver-next':
        return move(1);
      case 'ver-show':
        both = value === 'both';
        return void render(index);
      case 'ver-changes':
        if (diff)
          changesView(dlg, diff, i => {
            both = true;
            void render(i);
          });
        return;
      case 'ver-keep':
        return void mark(rows[0]);
      case 'ver-name':
        return void mark(picked);
      case 'ver-unpin':
      case 'ver-remove':
        return void mark(picked, true);
      case 'ver-restore':
        return void restore();
      case 'ver-copy':
        return void copy();
    }
  });
  const observer = new ResizeObserver(() =>
    list.querySelector('[aria-pressed=true]')?.scrollIntoView({block: 'nearest', inline: 'nearest'})
  );
  observer.observe(list);
  dlg.addEventListener(
    'close',
    () => {
      token++;
      observer.disconnect();
      pictures.trim(s.data.pages);
    },
    {once: true}
  );
  await showList(initial);
}
