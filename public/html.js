// For text and quoted attributes in HTML. Validate URLs and enum-like values
// at their own boundaries before interpolation. Never use this for CSS or JS.
const entities = Object.freeze({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
});
const entity = character => entities[character];

export function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, entity);
}

export function escapeText(value) {
  return escapeHTML(value ?? '');
}
