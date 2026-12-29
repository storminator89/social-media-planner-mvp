import {chartIssue, chartLimits, chartTypes} from '../workflows/design-model.mjs';
import {chartCaption} from './chart-captions.js';
import {sheetTemplate} from './excel-template.js';
import {sheetFile} from './sheet-file.js';
import {downloadFile} from './output.js';
import {loadFont, paint} from './render.js';
import {centerBox, createLayer, shorter} from './layers.js';
import {chartDialogBody, chartLook, chartGrid} from './chart-ui.js';
import {editRows, sortCells, pasteCells, chartRows, chartValues, chartPalettes} from './chart-data.js';
import {btn, popup} from './ui.js';

function pasteDialog(root, cells, use) {
  const box = popup(
    root,
    'Tabelle einfügen',
    `<div class="gd-pop-body"><label>Mit Kopfzeile
  <textarea rows="7" autofocus data-chart-paste placeholder="Produkt&#9;Preis&#10;Brot&#9;3,90 €&#10;Brötchen&#9;0,65 €" maxlength="64000"></textarea></label>
  <small role="status">Die Tabelle ersetzt die aktuellen ${cells.length - 1} Datenzeilen.</small></div>
  <footer class="gd-pop-foot">${btn('dismiss', '', 'Abbrechen')}${btn('replace-chart', 'check', 'Ersetzen', 'gd-primary')}</footer>`,
    'gd-chart-paste'
  );
  box.querySelector('[data-gd=replace-chart]').onclick = () => {
    try {
      use(chartRows(box.querySelector('textarea').value));
      box.close();
    } catch (e) {
      box.querySelector('[role=status]').textContent = e.message;
    }
  };
  box.querySelector('textarea').focus();
}

export function chartDialog(ctx, target = null, chart = 'bars') {
  const {s, root, pictures} = ctx;
  const page = s.page,
    blank = target?.type === 'blank',
    edit = target?.type === 'chart';
  if (target && (target.locked || target.hidden || (!edit && !blank))) return;
  const y = shorter(s.size),
    w = Math.min(s.size.width * 0.85, y * 1.35),
    h = Math.min(s.size.height * 0.66, w * 0.77);
  const area = blank
    ? {x: target.x, y: target.y, w: target.w, h: target.h, angle: target.angle}
    : centerBox(s.size, w, h);
  const layer = edit ? structuredClone(target) : createLayer('chart', area, {chart});
  const modal = popup(root, 'Diagramme & Tabellen', chartDialogBody(layer, edit), 'gd-chart-modal');
  const q = sel => modal.querySelector(sel);
  const note = q('[data-chart-status]'),
    canvas = q('.gd-chart-preview canvas'),
    editor = q('[data-chart-editor]'),
    commit = q('[data-gd=use-chart]');
  const history = [],
    future = [];
  let tab = 'data',
    view = edit ? 'page' : 'focus',
    active = 1,
    sortBy = -1,
    ascending = false,
    group = '',
    ticket = 0,
    busy = false;
  const visible = () => modal.open && s.page === page;
  function message(value, isError = true) {
    note.textContent = value;
    note.dataset.error = String(isError && !!value);
  }
  function selectRow(index) {
    active = Math.max(1, Math.min(layer.cells.length - 1, index));
    for (const tr of editor.querySelectorAll('tr[data-row]'))
      tr.dataset.active = String(Number(tr.dataset.row) === active);
    const number = q('[data-row-number]');
    if (!number) return;
    number.textContent = 'Zeile ' + active;
    for (const button of editor.querySelectorAll('.gd-chart-row button')) {
      const cmd = button.dataset.value;
      button.disabled =
        (cmd === 'up' && active === 1) ||
        (cmd === 'down' && active === layer.cells.length - 1) ||
        (cmd === 'remove' && layer.cells.length <= 2) ||
        (cmd === 'duplicate' && layer.cells.length >= chartLimits.rows);
      if (cmd === 'emphasis') button.setAttribute('aria-pressed', String(active === layer.emphasis));
    }
  }
  function paintPairs() {
    for (const el of editor.querySelectorAll('[data-chart-palette]')) {
      const c = el.querySelector('canvas'),
        g = c.getContext('2d'),
        colors = chartPalettes[el.dataset.chartPalette];
      colors.forEach((value, i) => {
        g.fillStyle = value;
        g.fillRect((i * c.width) / colors.length, 0, c.width / colors.length, c.height);
      });
      el.setAttribute('aria-pressed', String(colors.every((v, i) => v === layer.swatches[i])));
    }
  }
  function draw() {
    // Keep an invalid edit local until the user can correct its source cell.
    const rev = ++ticket;
    const issue = chartIssue(layer);
    const ready = !issue && !busy;
    commit.disabled = !ready;
    const invalid = issue.match(/Zahl in ([A-F])(\d+)/);
    for (const input of editor.querySelectorAll('[aria-invalid]')) input.removeAttribute('aria-invalid');
    if (invalid)
      q(
        '[data-row-cell="' +
          (Number(invalid[2]) - 1) +
          '"][data-col-cell="' +
          (invalid[1].charCodeAt(0) - 65) +
          '"]'
      )?.setAttribute('aria-invalid', 'true');
    message(issue || (busy ? 'Tabelle wird geladen …' : ''), !!issue);
    if (!ready) {
      canvas.hidden = !!issue;
      return;
    }
    canvas.hidden = false;
    const focus = view === 'focus',
      size = focus ? {width: layer.w, height: layer.h} : s.size;
    canvas.dataset.view = focus && layer.paper === 'transparent' ? 'focus' : 'page';
    const caption = !focus && chartCaption(page, target, layer);
    const output = focus
      ? {
          background: layer.paper === 'transparent' ? page.background : 'transparent',
          layers: [{...layer, x: 0, y: 0, angle: 0, opacity: 1}]
        }
      : {
          ...page,
          layers: target
            ? page.layers.map(l => (l === target ? layer : caption && l.id === caption.id ? caption : l))
            : [...page.layers, layer]
        };
    const preview = () => {
      if (!visible() || rev !== ticket) return;
      paint(canvas, output, size, pictures, {maxSide: 1000});
    };
    preview();
    loadFont(layer.font)
      .then(preview)
      .catch(error => {
        if (visible() && rev === ticket) message(error.message);
      });
  }
  function sync() {
    for (const [key, value] of [
      ['chart-type', layer.chart],
      ['chart-tab', tab],
      ['chart-view', view]
    ]) {
      for (const el of modal.querySelectorAll('[data-gd="' + key + '"]'))
        el.setAttribute('aria-pressed', String(el.dataset.value === value));
    }
    q('[data-gd=chart-undo]').disabled = !history.length;
    q('[data-gd=chart-redo]').disabled = !future.length;
  }
  function rebuild(cell) {
    editor.innerHTML = tab === 'data' ? chartGrid(layer, active) : chartLook(layer);
    selectRow(active);
    paintPairs();
    sync();
    draw();
    if (tab === 'data' && cell) {
      const targetCell = editor.querySelector(
        '[data-row-cell="' + cell[0] + '"][data-col-cell="' + cell[1] + '"]'
      );
      targetCell?.focus({preventScroll: true});
      targetCell?.scrollIntoView({block: 'nearest', inline: 'nearest'});
    }
  }
  function mutate(fn, key = '', cell) {
    const before = chartValues(layer);
    try {
      fn();
      if (!key || group !== key) {
        history.push(before);
        if (history.length > 60) history.shift();
      }
      group = key;
      future.length = 0;
      if (key) {
        sync();
        draw();
      } else rebuild(cell);
    } catch (error) {
      Object.assign(layer, before);
      message(error.message);
    }
  }
  function move(from, to) {
    if (!from.length) return;
    group = '';
    to.push(chartValues(layer));
    Object.assign(layer, from.pop());
    rebuild();
  }
  function replace(cells) {
    if (!visible()) return;
    mutate(() => {
      active = 1;
      layer.cells = cells;
      layer.emphasis = 0;
      tab = 'data';
      if (chartIssue(layer)) layer.chart = 'table';
    });
  }
  function changeField(input) {
    const {rowCell, colCell, chartField: key, chartColor: paint} = input.dataset;
    if (rowCell !== undefined) {
      const value = input.value;
      mutate(
        () => {
          layer.cells[rowCell][colCell] = value;
        },
        rowCell + ':' + colCell
      );
    } else if (paint !== undefined) {
      mutate(() => {
        if (paint === 'ink' || paint === 'paper') layer[paint] = input.value;
        else layer.swatches[paint] = input.value;
      }, 'color' + paint);
      if (paint === 'paper') q('[data-chart-field=plain]').checked = false;
      paintPairs();
    } else if (input.hasAttribute('data-chart-scale')) {
      mutate(() => {
        layer.labelScale = Number(input.value) / 100;
      }, 'scale');
      q('[data-chart-pct]').textContent = input.value + ' %';
    } else if (key) {
      mutate(() => {
        if (key === 'plain')
          layer.paper = input.checked ? 'transparent' : q('[data-chart-color=paper]').value;
        else if (['legend', 'numbers', 'tableStyle', 'font'].includes(key))
          layer[key] = input.type === 'checkbox' ? input.checked : input.value;
      });
    }
  }
  editor.oninput = e => {
    if (e.target.type !== 'file' && !busy) changeField(e.target);
  };
  editor.addEventListener('focusin', e => {
    if (Number(e.target.dataset.rowCell)) selectRow(Number(e.target.dataset.rowCell));
  });
  editor.addEventListener('focusout', () => {
    group = '';
  });
  editor.onkeydown = e => {
    const {rowCell, colCell} = e.target.dataset;
    if (rowCell === undefined || e.isComposing) return;
    const dx =
      e.key === 'ArrowRight' && e.target.selectionStart === e.target.value.length
        ? 1
        : e.key === 'ArrowLeft' && e.target.selectionEnd === 0
          ? -1
          : 0;
    const dy =
      e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : e.key === 'Enter' ? (e.shiftKey ? -1 : 1) : 0;
    if (!dx && !dy) return;
    const next = editor.querySelector(
      '[data-row-cell="' + (Number(rowCell) + dy) + '"][data-col-cell="' + (Number(colCell) + dx) + '"]'
    );
    if (next) {
      e.preventDefault();
      next.focus();
      next.select();
    }
  };
  editor.onpaste = e => {
    const {rowCell, colCell} = e.target.dataset;
    const text = e.clipboardData?.getData('text/plain') || '';
    if (rowCell === undefined || !/[\t\r\n]/.test(text)) return;
    e.preventDefault();
    mutate(
      () => {
        layer.cells = pasteCells(layer.cells, Number(rowCell), Number(colCell), text);
      },
      '',
      [rowCell, colCell]
    );
  };
  async function importFile(file) {
    if (!file || busy) return;
    const before = chartValues(layer);
    busy = true;
    editor.inert = true;
    draw();
    try {
      const text = await sheetFile(modal, file);
      if (text !== null && visible()) {
        if (JSON.stringify(chartValues(layer)) !== JSON.stringify(before))
          throw Error('Die Tabelle hat sich geändert. Bitte erneut öffnen.');
        const cells = chartRows(text);
        busy = false;
        replace(cells);
      }
    } catch (e) {
      busy = false;
      draw();
      message(e.message);
    } finally {
      if (busy) {
        busy = false;
        draw();
      }
      editor.inert = false;
    }
  }
  editor.onchange = e => {
    if (e.target.matches('[data-chart-file]')) {
      const file = e.target.files[0];
      e.target.value = '';
      void importFile(file);
    }
  };
  editor.ondragover = e => {
    if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
  };
  editor.ondrop = e => {
    if (!e.dataTransfer?.files.length) return;
    e.preventDefault();
    void importFile(e.dataTransfer.files[0]);
  };
  function submit() {
    if (!visible() || chartIssue(layer) || busy) return;
    if (edit) {
      if (!s.layers.includes(target) || target.hidden || target.locked)
        throw Error('Diese Ebene kann nicht verändert werden.');
      const caption = chartCaption(page, target, layer);
      s.change(
        () => {
          Object.assign(target, chartValues(layer));
          if (caption)
            Object.assign(
              page.layers.find(l => l.id === caption.id),
              caption
            );
        },
        {select: [target.id]}
      );
    } else if (blank) s.fill(target, layer);
    else s.add([layer]);
    modal.close();
    if (ctx.narrow()) ctx.selectPanel('');
    ctx.stage.focus();
  }
  modal.addEventListener('click', async e => {
    if (busy) return;
    const button = e.target.closest('button');
    if (!button || button.disabled || button.closest('dialog') !== modal) return;
    const {gd: key, value, chartPalette: pair} = button.dataset;
    if (key === 'chart-type') button.scrollIntoView({block: 'nearest', inline: 'nearest'});
    try {
      if (pair)
        return mutate(() => {
          layer.swatches = [...chartPalettes[pair]];
        });
      switch (key) {
        case 'chart-undo':
          return move(history, future);
        case 'chart-redo':
          return move(future, history);
        case 'chart-tab':
          tab = value;
          rebuild();
          return;
        case 'chart-type':
          if (layer.chart !== value && Object.hasOwn(chartTypes, value))
            mutate(() => {
              layer.chart = value;
            });
          return;
        case 'chart-view':
          view = value;
          sync();
          draw();
          return;
        case 'chart-focus':
          selectRow(Number(value));
          return;
        case 'chart-sort':
          mutate(() => {
            ascending = sortBy === Number(value) ? !ascending : true;
            sortBy = Number(value);
            sortCells(layer, sortBy, ascending);
            active = 1;
          });
          return;
        case 'chart-column':
          mutate(() => editRows(layer, 'remove-col', Number(value)));
          return;
        case 'chart-row': {
          const index = active,
            col = layer.cells[0].length;
          const next =
            value === 'row'
              ? layer.cells.length
              : value === 'down' || value === 'duplicate'
                ? active + 1
                : value === 'up'
                  ? active - 1
                  : value === 'remove'
                    ? Math.min(active, layer.cells.length - 2)
                    : active;
          mutate(
            () => {
              editRows(layer, value, index);
              active = next;
            },
            '',
            value === 'column' ? [0, col] : [next, 0]
          );
          return;
        }
        case 'chart-import':
          return pasteDialog(modal, layer.cells, replace);
        case 'chart-choose':
          return q('[data-chart-file]').click();
        case 'chart-file':
          return downloadFile(await sheetTemplate(layer.cells), 'Takt-Daten.xlsx');
        case 'use-chart':
          return submit();
      }
    } catch (error) {
      message(error.message);
    }
  });
  rebuild();
}
