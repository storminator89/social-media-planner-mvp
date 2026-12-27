import assert from 'node:assert/strict';
import test from 'node:test';
import {escapeHTML, escapeText} from '../../public/html.js';

test('HTML text and quoted attributes escape all delimiters, including a literal entity', () => {
  const input = `A "B" & <C> 'D' &lt; ✨`;
  const encoded = 'A &quot;B&quot; &amp; &lt;C&gt; &#39;D&#39; &amp;lt; ✨';
  for (const escape of [escapeHTML, escapeText]) {
    assert.equal(escape(input), encoded);
    assert.equal(escape(0), '0');
    assert.equal(escape(false), 'false');
  }
});

test('missing optional text remains empty and explicit raw values preserve their string form', () => {
  assert.equal(escapeText(null), '');
  assert.equal(escapeText(undefined), '');
  assert.equal(escapeHTML(null), 'null');
  assert.equal(escapeHTML(undefined), 'undefined');
});
