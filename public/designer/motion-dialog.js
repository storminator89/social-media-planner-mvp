import {keyDialog} from './key-dialog.js';
import {timingPanel} from './timing-panel.js';
import {actionTiming} from './motion-campaigns.js';
import {checkCodes} from './qr-paint.js';
import {formatFor} from '../workflows/design-formats.mjs';
import {travelDialog} from './travel-dialog.js';
import {suggestedCaption} from './market.js';
import {popup} from './ui.js';
import {downloadFile} from './output.js';
import {motionLayout, pageForm, layerForm, outputForm, seconds, targets} from './motion-ui.js';
import {motionPlayer} from './motion-player.js';
import {canMoveDrawing} from './motion-drawings.js';
import {pageMotion, spreadMotion, itemMotion, timed, timeline, rangeFor, sceneHit} from './motion.js';
import {encodeMotion, supportedMotionFormats, postLimit} from './motion-encode.js';

export function commitMotion(s, pages, indices) {
  function sync(a, b) {
    if (b.motion) a.motion = structuredClone(b.motion);
    else delete a.motion;
  }
  s.change(doc => {
    pages.forEach((source, i) => {
      const target = doc.pages[indices[i]];
      if (!target || target.layers.length !== source.layers.length) throw Error('Das Design wurde geändert.');
      sync(target, source);
      source.layers.forEach((l, j) => {
        const item = target.layers[j];
        if (l.id !== item.id) throw Error('Das Design wurde geändert.');
        if (!item.locked) sync(item, l);
      });
    });
  });
}

export function motionDialog(ctx, options = {}) {
  const {root, s, pictures, host, saver, notify} = ctx,
    {size, name} = s.data;
  const indices = options.indices ?? s.data.pages.map((_, i) => i);
  const pages = structuredClone(indices.map(i => s.data.pages[i]));
  const selected = s.selected;
  const initial = Math.max(0, indices.indexOf(s.index));
  const previous = options.previous;
  const modal = popup(previous || root, 'Animieren', motionLayout(pages, indices), 'gd-motion');
  const q = selector => modal.querySelector(selector);
  const button = key => q('[data-gd="motion-' + key + '"]');
  const form = q('.gd-motion-form'),
    status = q('[role=status]'),
    progress = q('progress');
  const canAttach = !!host.canAttachVideo;
  const readyText = () => (pages.length === 1 ? 'Seite ' + (indices[0] + 1) : pages.length + ' Seiten');
  const report = (text = '', error = false) => {
    status.textContent = text;
    status.classList.toggle('gd-batch-error', error);
  };
  let index = initial,
    id = !previous && selected.length ? (s.grouped ? 'g:' + selected[0].group : 'l:' + selected[0].id) : '';
  let tab = previous ? 'output' : id && !canMoveDrawing(selected) ? 'layer' : 'page';
  let formats,
    format = 0,
    loaded = false,
    job,
    dirty = false;
  let caption = host.hasText ? null : (options.caption ?? suggestedCaption({...s.data, pages}));
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scene = i => {
    if (index === i) return;
    index = i;
    id = '';
    if (tab !== 'output') build();
  };
  let timing;
  const player = motionPlayer({
    modal,
    pages,
    size,
    pictures,
    onScene: scene,
    report,
    onFrame: state => timing?.tick(state),
    onReset: () =>
      timing?.changed(
        modal.querySelector('[data-frames]:focus,[data-time-key]:focus')
          ? 'trim-' + index + id + (modal.ownerDocument.activeElement?.dataset?.timeKey || '')
          : ''
      )
  });
  const page = () => pages[index];
  const track = () => player.line.tracks[index];
  const current = () => {
    const all = targets(page());
    return all.find(t => t.id === id) || all[0];
  };
  function showTrim() {
    const bar = q('.gd-motion-trim');
    if (!bar) return;
    const control = itemMotion(current().layers[0]);
    const length = pageMotion(page()).frames;
    const {first, last} = rangeFor(length, control);
    for (const input of bar.querySelectorAll('input')) {
      const value = control[input.dataset.timeKey];
      input.value = String(value);
      input.setAttribute('aria-valuetext', seconds(input.dataset.timeKey === 'start' ? first : last + 1));
    }
    bar.style.setProperty('--from', control.start / 10 + '%');
    bar.style.setProperty('--to', control.end / 10 + '%');
    q('[data-window]').textContent = seconds(first) + ' – ' + seconds(last + 1);
  }
  function controls() {
    const output = tab === 'output';
    button('apply').hidden = button('to-video').hidden = output || !!job;
    button('download').hidden = !output || !!job;
    button('post').hidden = !canAttach || !output || !!job;
    button('post').querySelector('span').textContent = host.inEditor ? 'Übernehmen' : 'Beitrag planen';
    button('download').disabled = button('post').disabled = !loaded || !formats?.length;
    button('cancel').hidden = !job;
    progress.hidden = !job;
  }
  function build() {
    for (const b of modal.querySelectorAll('[data-gd=motion-tab]'))
      b.setAttribute('aria-pressed', String(tab === b.dataset.value));
    const target = current();
    if (tab === 'layer') id = target?.id || '';
    form.innerHTML =
      tab === 'page'
        ? pageForm(page(), pages.length > 1, index)
        : tab === 'layer'
          ? layerForm(page(), target, targets(page()))
          : outputForm(formats, format, player.line.frames, caption, canAttach);
    showTrim();
    controls();
    if (tab === 'output') timing?.setOpen(false);
    else timing?.sync();
  }
  function rest(i) {
    const t = timeline(pages).tracks[i];
    return t.start + Math.floor(t.frames * 0.78);
  }
  function selectScene(i) {
    if (!loaded) return;
    player.show(rest(i));
  }
  function replay() {
    if (!loaded) return;
    if (reduced()) player.show(rest(index));
    else player.start(track().start, track().end);
  }
  function pageUpdate(props) {
    page().motion = {...pageMotion(page()), ...props};
    dirty = true;
    player.reset(rest(index));
  }
  function applyCampaign(key, fromPick) {
    const settings = actionTiming(key);
    if (!settings) return;
    pageUpdate(settings);
    build();
    q(fromPick ? '[data-theme-select]' : '[data-gd=motion-theme]')?.focus({preventScroll: true});
    replay();
  }
  function changeTarget(patch) {
    const target = current();
    if (!target) return;
    for (const layer of target.layers) {
      if (!patch) delete layer.motion;
      else {
        layer.motion = {...itemMotion(layer), ...structuredClone(patch)};
        if (patch.path === null) delete layer.motion.path;
        if (patch.keys === null) delete layer.motion.keys;
      }
    }
    const preset = form.querySelector('[data-gd="motion-look"][data-value=illustration]');
    if (preset && tab === 'layer') preset.hidden = !canMoveDrawing(target.layers);
    dirty = true;
    player.reset(player.frame);
  }
  function save() {
    if (!dirty) return;
    commitMotion(s, pages, indices);
    dirty = false;
  }
  function busy(value) {
    controls();
    q('.gd-motion-workspace').inert = value;
    q('.gd-pop-title').inert = value;
    if (value) button('cancel').focus({preventScroll: true});
  }
  async function exportClip(post) {
    if (!loaded || !formats?.[format] || job || (post && !canAttach)) return;
    const controller = new AbortController();
    job = controller;
    const {signal} = controller;
    player.pause();
    progress.value = 0;
    busy(true);
    try {
      pages.forEach((page, i) => checkCodes(page, indices[i]));
      if (post) {
        report('Design wird gespeichert …');
        save();
        if (!s.entry.version && !saver.unsaved) saver.schedule();
        await saver.flush();
      }
      signal.throwIfAborted();
      async function encode(compact) {
        return encodeMotion({
          size,
          name,
          pages,
          pictures,
          format: formats[format],
          signal,
          compact,
          onProgress(value) {
            progress.value = value;
            report((compact ? 'Kompakter Export · ' : 'Video · ') + Math.round(value * 100) + ' %');
          }
        });
      }
      let file = await encode(false);
      if (post && file.size > postLimit) file = await encode(true);
      signal.throwIfAborted();
      if (!modal.open) return;
      if (!post) {
        save();
        downloadFile(file, file.name);
        report(
          'Download gestartet · ' +
            (file.size / 1048576).toLocaleString('de-DE', {maximumFractionDigits: 2}) +
            ' MiB'
        );
        return;
      }
      if (file.size > postLimit)
        throw Error('Mehr als 8 MiB. Bitte das Video kürzen oder eine kleinere Auflösung wählen.');
      modal.close();
      previous?.close();
      await ctx.handoff(file, caption?.trim() || '', formatFor(size).platform);
    } catch (error) {
      const message = error.message || 'Die Videoausgabe ist fehlgeschlagen.';
      if (!modal.open) notify(message, true);
      else if (signal.aborted) report('Export abgebrochen.');
      else report(message, true);
    } finally {
      job = null;
      if (modal.open) busy(false);
    }
  }
  function update(e) {
    const el = e.target;
    if (el.matches('[data-motion-caption]')) {
      caption = el.value;
      return;
    }
    if (el.matches('[data-frames]')) {
      const frames = el.valueAsNumber;
      pageUpdate({frames});
      el.setAttribute('aria-valuetext', seconds(frames));
      q('.gd-motion-speed output').textContent = seconds(frames);
    }
    if (el.matches('[data-time-key]')) {
      const key = el.dataset.timeKey;
      const next = timed(itemMotion(current().layers[0]), key, el.valueAsNumber);
      changeTarget({start: next.start, end: next.end});
      const {first, last} = rangeFor(track().frames, next);
      player.show(track().start + (key === 'start' ? first : last));
      showTrim();
    }
  }
  function change(e) {
    const el = e.target;
    if (el.matches('[data-theme-select]')) return applyCampaign(el.value, true);
    if (el.matches('[data-video-format]')) {
      format = Number(el.value);
      return;
    }
    if (el.matches('[data-target]')) {
      player.pause();
      id = el.value;
      build();
      q('[data-target]')?.focus();
      return;
    }
    if (el.matches('[data-overlay]')) pageUpdate({overlay: el.value});
    else if (el.matches('[data-transition]')) {
      if (index === 0) {
        for (const p of pages) p.motion = {...pageMotion(p), transition: el.value};
        dirty = true;
        player.reset(rest(0));
        if (!reduced())
          player.start(
            player.line.tracks[0].end - 6,
            Math.min(player.line.tracks[1].end, player.line.tracks[1].start + 28),
            rest(0)
          );
        return;
      }
      pageUpdate({transition: el.value});
      if (!reduced()) player.start(track().start, track().end);
      return;
    } else if (el.matches('[data-effect]')) changeTarget({effect: el.value});
    else if (el.matches('[data-exit]')) {
      changeTarget({exit: el.value});
      if (!reduced()) {
        const range = rangeFor(track().frames, itemMotion(current().layers[0]));
        player.start(track().start + Math.max(0, range.last - 19), track().end);
      }
      return;
    } else if (!el.matches('[data-frames],[data-time-key]')) return;
    replay();
  }
  function click(e) {
    const action = e.target.closest('button');
    if (!action) return;
    const {gd: key, value} = action.dataset;
    switch (key) {
      case 'motion-timing':
        if (tab === 'output') {
          tab = id ? 'layer' : 'page';
          build();
        }
        timing?.setOpen(!timing.visible());
        return;
      case 'motion-tab':
      case 'motion-to-video':
        player.pause();
        tab = value || 'output';
        if (loaded && tab !== 'output' && q('[data-movie]').dataset.scene !== String(index))
          player.show(rest(index));
        build();
        form.parentElement.scrollTop = 0;
        return;
      case 'motion-page':
        selectScene(Number(value));
        return;
      case 'motion-theme':
        return applyCampaign(value, false);
      case 'motion-look': {
        const wasDrawing = pageMotion(page()).look === 'illustration';
        const previous = actionTiming(pageMotion(page()).look);
        const patch = {look: value};
        if (previous && previous.overlay === pageMotion(page()).overlay) patch.overlay = 'none';
        pageUpdate(patch);
        if (previous || wasDrawing || value === 'illustration') {
          if (value === 'illustration') tab = 'page';
          build();
          form
            .querySelector('[data-gd=motion-look][data-value="' + value + '"]')
            ?.focus({preventScroll: true});
        } else
          for (const b of form.querySelectorAll('[data-gd=motion-look]'))
            b.setAttribute('aria-pressed', String(b === action));
        replay();
        return;
      }
      case 'motion-all': {
        const count = spreadMotion(pages, page());
        dirty = true;
        player.reset(rest(index));
        report('Auf ' + count + (count === 1 ? ' Seite' : ' Seiten') + ' angewendet.');
        if (!reduced()) player.start(0, player.line.frames, rest(index));
        return;
      }
      case 'time-keys':
      case 'motion-keys': {
        player.pause();
        const target = current();
        if (!loaded || !target) return;
        keyDialog(
          modal,
          {page: page(), target, size, pictures, local: player.frame - track().start},
          keys => {
            changeTarget({keys});
            build();
            replay();
          }
        );
        return;
      }
      case 'motion-path': {
        player.pause();
        const target = current();
        if (!loaded || !target) return;
        travelDialog(modal, {page: page(), target, size, pictures}, path => {
          const {start, end} = itemMotion(target.layers[0]);
          changeTarget(path && target.layers.length > 1 ? {path, start, end} : {path});
          build();
          replay();
        });
        return;
      }
      case 'motion-reset':
        changeTarget(null);
        build();
        replay();
        return;
      case 'motion-apply':
        player.pause();
        save();
        modal.close();
        return;
      case 'motion-download':
      case 'motion-post':
        void exportClip(key === 'motion-post');
        return;
      case 'motion-cancel':
        job?.abort();
        return;
    }
  }
  function handle(callback) {
    return e => {
      try {
        callback(e);
      } catch (error) {
        report(error.message, true);
      }
    };
  }
  form.addEventListener('input', handle(update));
  form.addEventListener('change', handle(change));
  modal.addEventListener('click', handle(click));
  modal.addEventListener('cancel', e => {
    if (job) {
      e.preventDefault();
      job.abort();
    }
  });
  modal.addEventListener(
    'close',
    () => {
      job?.abort();
      timing?.destroy();
      player.close();
    },
    {once: true}
  );
  q('[data-movie]').onclick = handle(e => {
    if (!loaded) return;
    player.show(player.frame);
    const box = e.target.getBoundingClientRect();
    const item = sceneHit(page(), size, player.frame - track().start, {
      x: ((e.clientX - box.left) * size.width) / box.width,
      y: ((e.clientY - box.top) * size.height) / box.height
    });
    if (!item) return;
    player.pause();
    id = item.group ? 'g:' + item.group : 'l:' + item.id;
    if (!targets(page()).some(t => t.id === id)) id = 'l:' + item.id;
    tab = 'layer';
    build();
  });
  build();
  q('.gd-motion-workspace').inert = true;
  void Promise.all([Promise.all(pages.map(p => pictures.page(p))), supportedMotionFormats(size)])
    .then(([, options]) => {
      if (!modal.open) return;
      loaded = true;
      formats = options;
      player.load(initial);
      timing = timingPanel({
        modal,
        player,
        pages,
        indices,
        index: () => index,
        selection: () => (tab === 'layer' ? id : ''),
        select: target => {
          id = target;
          tab = 'layer';
          build();
        },
        build,
        mark: () => {
          dirty = true;
        },
        report,
        reduced
      });
      if (options.timing) timing.setOpen(true);
      build();
      report(readyText());
      q('.gd-motion-workspace').inert = false;
      if (tab === 'output' && !reduced() && pages.some(p => p.motion || p.layers.some(l => l.motion)))
        player.start(0);
    })
    .catch(error => {
      loaded = false;
      report(error.message, true);
      controls();
    });
}
