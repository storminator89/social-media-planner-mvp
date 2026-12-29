import {fontStyle, glyphSize, glyphOffset, layoutText, textRuns, textTop} from './text.js';
import {designLimits} from '../workflows/design-model.mjs';
import {continueList} from './text-tools.js';

// Plaintext editing keeps foreign formatting, URLs and HTML out of the model.
// Only the designer's own, validated marks are projected back into spans.
const decorations = (layer, style = {}) =>
  [
    (style.underline ?? layer.underline) ? 'underline' : '',
    (style.strike ?? layer.strike) ? 'line-through' : ''
  ]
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
  let softBreak = false,
    active = null,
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
  let currentSize = 1;
  const styles = new WeakMap();
  function rows() {
    const item = layer();
    if (!item) return;
    const parts = textRuns(item).map(({text, style}) => {
      const span = document.createElement('span');
      Object.assign(span.style, {
        font: fontStyle(item, currentSize, style),
        lineHeight: 'inherit',
        verticalAlign: -glyphOffset(currentSize, style) + 'px',
        color: style.color ?? item.color,
        textDecoration: decorations(item, style),
        backgroundColor: style.highlight || ''
      });
      styles.set(span, style);
      span.textContent = text;
      return span;
    });
    node.replaceChildren(...parts);
  }
  function layout(scale) {
    const item = layer();
    if (!item) return;
    const {size, lh, lines, height} = layoutText(canvas.getContext('2d'), item);
    currentSize = size;
    const px = n => n + 'px';
    Object.assign(node.style, {
      width: px(item.w + 1),
      height: px(item.h),
      left: px((item.x + item.w / 2) * scale - item.w / 2),
      top: px((item.y + item.h / 2) * scale - item.h / 2),
      padding:
        px(
          Math.max(0, textTop(item, height || size) + ((height || size) - lh * Math.max(1, lines.length)) / 2)
        ) + ' 0 0',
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
    // Scale existing spans while typing without replacing the active DOM
    // selection or interrupting an input method composition.
    for (const span of node.children) {
      if (span.tagName !== 'SPAN') continue;
      const style = styles.get(span) || {};
      span.style.fontSize = px(glyphSize(size, style));
      span.style.verticalAlign = px(-glyphOffset(size, style));
    }
  }
  function end() {
    if (!active) return;
    if (composing) sync();
    node.remove();
    node.classList.remove('gd-previewing');
    active = null;
    range = null;
    selectionChange?.(null);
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
  node.addEventListener('keydown', e => {
    softBreak = e.key === 'Enter' && e.shiftKey;
  });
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
  function insert(value, nextLine = false) {
    track();
    const item = layer();
    if (!item || !range) return;
    const edit = nextLine && continueList(item, range);
    const {from, to} = edit || range;
    if (edit) value = edit.value;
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
    if (e.isComposing || composing || !e.cancelable) return;
    if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') {
      e.preventDefault();
      insert('\n', !softBreak);
      softBreak = false;
    }
    // Keep multi-font spans under our control. Browser-native replacement
    // of them can paste formatting back as inline styles and lose newlines.
    if (e.inputType === 'insertText' && typeof e.data === 'string') {
      e.preventDefault();
      insert(e.data);
    }
    if (e.inputType === 'insertFromDrop') e.preventDefault();
  });
  return {
    start,
    end,
    focus,
    layout,
    track,
    preview(show) {
      node.classList.toggle('gd-previewing', !!show);
    },
    setRange(next) {
      range = next;
      if (active) {
        rows();
        focus();
        selectionChange?.(range);
      }
    },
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
