export function showModels(select, account, kind, current) {
  const choices = account?.choices?.[kind] || [];
  select.hidden = choices.length === 0;
  select.replaceChildren(...choices.map(id => new Option(id, id)));
  if (choices.length) select.value = choices.includes(current) ? current : account.selected[kind];
}

export function modelHeader(select) {
  return select?.value && !select.hidden ? {'X-Takt-AI-Model': select.value} : {};
}
