// Resolve the exact page and layer before opening an existing editor.
// IDs can repeat across pages (e.g. item0-price), so keep both parts.
export function chooseCommand(ctx, row, target = null) {
  const {s, stage} = ctx;
  const layer = target || (row.item && row);
  if (layer) {
    if (s.data.pages[layer.index]?.layers.find(l => l.id === layer.item.id) !== layer.item) {
      ctx.notify('Die Seite wurde geändert. Bitte suche erneut.');
      return;
    }
    if (s.index !== layer.index) s.navigate(layer.index);
    s.select([layer.item.id]);
    if (!target) {
      ctx.selectPanel(ctx.narrow() && !layer.item.hidden && !layer.item.locked ? '' : 'layers');
      const node = Array.from(ctx.root.querySelectorAll('[data-layer-id]')).find(
        r => r.dataset.layerId === layer.item.id
      );
      node?.scrollIntoView({block: 'nearest'});
      stage.focus();
      return;
    }
  }
  if (row.group === 'tool') {
    const recent = row.action + '/' + row.value;
    ctx.commandHistory = [recent, ...(ctx.commandHistory || []).filter(k => k !== recent)].slice(0, 5);
  }
  const {action, value} = row;
  // An open replace picker must not redirect a global insert.
  if (ctx.panel === 'draw' || ['shape', 'use-image', 'upload', 'assist', 'font'].includes(action))
    ctx.selectPanel('');
  if (['use-image', 'upload', 'assist'].includes(action)) ctx.photoTarget = null;
  if (action === 'panel' && ctx.panel === value) {
    stage.focus();
    return;
  }
  ctx.dispatch(action, value);
}
