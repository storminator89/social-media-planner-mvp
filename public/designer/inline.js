import {fontStyle, fontWeight, layoutText, textRuns} from './text.js';
import {designLimits} from '../workflows/design-model.mjs';

// Plaintext editing keeps foreign formatting, URLs and HTML out of the model.
// Only the designer's own, validated marks are projected back into spans.
const decorations = (layer, style = {}) =>
  [(style.underline ?? layer.underline) ? 'underline' : '', (style.strike ?? layer.strike) ? 'line-through' : '']
    .filter(Boolean)
    .join(' ') || 'none';

function offsetIn(node, child, offset) {
  const r = document.createRange();
  r.selectNodeContents(node);
  r.setEnd(child, offset);
  return r.toString().length;
}
function textPoint(node, pos) {
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  let current;
  while ((current = walker.nextNode())) {
    if (pos <= current.length) return [current, pos];
    pos -= current.length;
  }
  return [node, node.childNodes.length];
}
export function inlineEditor({s, anchor, canvas, selectionChange, notify}) {
  let active = null,
    range = null,
    composing = false;
  const node = document.createElement('div');
  node.className = 'gd-inline';
  node.setAttribute('contenteditable', 'plaintext-only');
  node.setAttribute('lang', 'de');
  node.setAttribute('role', 'textbox');
  node.setAttribute('aria-multiline', 'true');
  node.setAttribute('aria-label', 'Text im Motiv');
  node.spellcheck = true;
  const controller = new AbortController();
  const layer = () => s.layers.find(l => l.id === active && l.type === 'text');
  function track() {
    const sel = getSelection(),
      item = layer();
    if (!item || !sel?.rangeCount || !node.contains(sel.anchorNode) || !node.contains(sel.focusNode)) return;
    const a = offsetIn(node, sel.anchorNode, sel.anchorOffset);
    const b = offsetIn(node, sel.focusNode, sel.focusOffset);
    const from = Math.min(a, b),
      to = Math.max(a, b);
    if (range?.from === from && range?.to === to) return;
    range = {from, to};
    selectionChange?.(range);
  }
  function focus() {
    const item = layer();
    if (!item) return;
    node.focus({preventScroll: true});
    const r = document.createRange();
    r.setStart(...textPoint(node, range?.from ?? 0));
    r.setEnd(...textPoint(node, range?.to ?? item.text.length));
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(r);
  }
  function rows() {
    const item = layer();
    if (!item) return;
    const parts = textRuns(item).map(({text, style}) => {
      const span = document.createElement('span');
      Object.assign(span.style, {
        fontWeight: String(fontWeight(item, style)),
        fontStyle: (style.italic ?? item.italic) ? 'italic' : 'normal',
        color: style.color ?? item.color,
        textDecoration: decorations(item, style),
        backgroundColor: style.highlight || ''
      });
      span.textContent = text;
      return span;
    });
    node.replaceChildren(...parts);
  }
  function layout(scale) {
    const item = layer();
    if (!item) return;
    const {size, lh, lines} = layoutText(canvas.getContext('2d'), item);
    const px = n => n + 'px';
    Object.assign(node.style, {
      width: px(item.w + 1),
      height: px(item.h),
      left: px((item.x + item.w / 2) * scale - item.w / 2),
      top: px((item.y + item.h / 2) * scale - item.h / 2),
      padding: px(Math.max(0, (item.h - lh * Math.max(1, lines.length)) / 2)) + ' 0 0',
      transform: 'rotate(' + item.angle + 'deg) scale(' + scale + ')',
      font: fontStyle(item, size),
      whiteSpace: lines.length <= 1 ? 'pre' : 'pre-wrap',
      lineHeight: px(lh),
      letterSpacing: px(item.tracking * size),
      color: item.color,
      caretColor: item.color,
      textAlign: item.align,
      opacity: item.opacity,
      textShadow: item.effect === 'shadow' || item.effect === 'neon' ? '0 0 .1em ' + item.accent : '',
      backgroundColor: item.effect === 'highlight' ? item.accent : ''
    });
  }
  function end() {
    if (!active) return;
    if (composing) sync();
    node.remove();
    active = null;
    range = null;
    composing = false;
    s.history.reset();
  }
  function sync() {
    const item = layer();
    if (!item) return;
    track();
    // In a plaintext-only field the browser represents Enter as a newline.
    // Blink and WebKit may add a final caret-only BR on an empty last line.
    const next = node.textContent.replace(/\u00a0/g, ' ');
    try {
      s.setText(active, next, 'inline');
      if (next.length > designLimits.text) notify('Bis zu ' + designLimits.text + ' Zeichen pro Textfeld.');
      if (next !== layer()?.text) {
        rows();
        focus();
      }
    } catch (error) {
      rows();
      focus();
      notify(error.message);
    }
  }
  function start(item, scale) {
    if (item?.type !== 'text' || item.locked || item.hidden) return false;
    end();
    active = item.id;
    range = {from: 0, to: item.text.length};
    anchor.append(node);
    layout(scale);
    rows();
    focus();
    return true;
  }
  document.addEventListener('selectionchange', track, {signal: controller.signal});
  node.addEventListener('pointerdown', e => e.stopPropagation());
  node.addEventListener('compositionstart', () => {
    composing = true;
  });
  node.addEventListener('compositionend', () => {
    composing = false;
    sync();
  });
  node.addEventListener('input', () => {
    if (!composing) sync();
  });
  // Insert line feeds and clipboard text as plain text in every engine.
  function insert(value) {
    track();
    const item = layer();
    if (!item || !range) return;
    const {from, to} = range;
    const next = item.text.slice(0, from) + value + item.text.slice(to);
    try {
      s.setText(active, next, 'inline');
      if (next.length > designLimits.text) notify('Bis zu ' + designLimits.text + ' Zeichen pro Textfeld.');
      const pos = Math.min(from + value.length, layer().text.length);
      range = {from: pos, to: pos};
      rows();
      focus();
    } catch (error) {
      notify(error.message);
    }
  }
  node.addEventListener('paste', e => {
    e.preventDefault();
    e.stopPropagation();
    insert((e.clipboardData?.getData('text/plain') || '').replace(/\r\n?/g, '\n'));
  });
  node.addEventListener('beforeinput', e => {
    if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') {
      e.preventDefault();
      insert('\n');
    }
    if (e.inputType === 'insertFromDrop') e.preventDefault();
  });
  return {
    start,
    end,
    focus,
    layout,
    track,
    update(scale, refocus = false) {
      if (!active) return;
      const hadFocus = document.activeElement === node;
      layout(scale);
      rows();
      if (hadFocus || refocus) focus();
    },
    close() {
      end();
      controller.abort();
    },
    get active() {
      return active;
    },
    get range() {
      // selectionchange is queued. A keyboard shortcut can arrive before
      // the browser has delivered it, so read the current selection now.
      if (active) track();
      return range;
    }
  };
}
