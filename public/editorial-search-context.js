export function foldSearchText(value) {
  return String(value ?? '').toLocaleLowerCase('de-DE').normalize('NFD').replace(/\p{M}/gu, '');
}

export function editorialSearchWords(query) {
  return foldSearchText(query).trim().split(/\s+/).filter(Boolean);
}

/** Explain matches in content that the row would otherwise hide. */
export function editorialMatchContext(words, visible, candidates) {
  if (!words.length) return null;
  const shown = foldSearchText(visible.join(' '));
  const hiddenWords = words.filter(word => !shown.includes(word));
  if (!hiddenWords.length) return null;

  let best = null;
  for (const {label, text} of candidates) {
    if (typeof text !== 'string') continue;
    const compact = text.trim().replace(/\s+/g, ' ');
    const folded = foldSearchText(compact);
    let score = 0;
    let first = folded.length;
    for (const word of hiddenWords) {
      const position = folded.indexOf(word);
      if (position < 0) continue;
      score++;
      first = Math.min(first, position);
    }
    if (score > (best?.score ?? 0)) best = {label, compact, folded, first, score};
  }
  if (!best) return null;

  let offset = best.first;
  // Folding can remove or expand a character. Keep offsets aligned with display text.
  if (best.compact.length !== best.folded.length) {
    offset = 0;
    let length = 0;
    for (const character of best.compact) {
      const next = length + foldSearchText(character).length;
      if (next > best.first) break;
      offset += character.length;
      length = next;
    }
  }
  const start = best.compact.length <= 110 ? 0 : Math.max(0, offset - 24);
  const end = Math.min(best.compact.length, start + 110);
  return {
    label: best.label,
    text: `${start ? '…' : ''}${best.compact.slice(start, end).trim().toWellFormed()}${end < best.compact.length ? '…' : ''}`,
  };
}
