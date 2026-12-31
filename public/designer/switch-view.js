import {btn, esc, icon, small} from './ui.js';
import {canSwitchLayout} from './switch-layout.js';

export function switchEntry(page) {
  return canSwitchLayout(page)
    ? btn('switch-layout', 'design', 'Layout wechseln', 'gd-soft gd-switch-trigger')
    : '';
}
export function layoutTitle(item) {
  if (item.style) return item.name + ' · Prospekt';
  return item.label === item.name ? item.name : item.label + ' · ' + item.name;
}
export function layoutTile(item) {
  const name = layoutTitle(item);
  return `<button type="button" class="gd-switch-choice" title="${esc(name)}" data-gd="switch-to" data-value="${esc(item.id)}" aria-label="${esc(name)}">
   <span><canvas aria-hidden="true"></canvas><i>${icon('check')}</i></span>
   <b>${esc(item.group === 'Saison' && item.template ? item.name : item.label)}</b>
 </button>`;
}
export function switchView({choices}, fallback) {
  const groups = [...new Set(choices.map(c => c.group))];
  return `<div class="gd-switch-body">
 <div class="gd-switch-side">
   ${
     choices.length > 7
       ? `<div class="gd-switch-filter">
     <label class="gd-search">${icon('search')}<input type="search" aria-label="Layout suchen" placeholder="Suchen" maxlength="80"></label>
     <select name="layout-type" aria-label="Art des Layouts"><option value="">Alle</option>${groups.map(g => `<option>${esc(g)}</option>`).join('')}</select>
    </div>`
       : ''
   }
   <div class="gd-switch-list"></div>
 </div>
 <div class="gd-switch-view">
   <header>
    <div class="gd-mode-row">
     ${btn('switch-view', '', 'Original', 'gd-tab', 'before')}
     ${btn('switch-view', '', 'Vorschau', 'gd-tab', 'after')}
    </div>
    <div class="gd-switch-pager">${small('switch-prev', 'chevron-left', 'Vorige Seite')}<b></b>${small('switch-next', 'chevron-right', 'Nächste Seite')}</div>
   </header>
   <div class="gd-switch-sheet"><canvas role="img"></canvas><p role="alert" hidden></p></div>
   <div class="gd-switch-context">
    <strong></strong><small role="status"></small>
   </div>
   <div class="gd-switch-options">
    <button type="button" data-gd="switch-opt" data-value="colors" title="Eigene Farben übernehmen" aria-pressed="false">${icon('palette')}Farben<span class="gd-switch-keep">behalten</span></button>
    <button type="button" data-gd="switch-opt" data-value="fonts" title="Eigene Schriften übernehmen" aria-pressed="false">${icon('type')}Schriften<span class="gd-switch-keep">behalten</span></button>
    <label class="gd-check"><input name="switch-all" type="checkbox"><span>Alle Seiten</span></label>
   </div>
 </div>
 </div>
 <footer class="gd-pop-foot gd-switch-foot">
   ${fallback ? btn('switch-example', '', 'Beispiel verwenden', 'gd-textual') : ''}
   ${btn('switch-use', 'check', 'Übernehmen', 'gd-outline')}
   ${btn('switch-copy', 'copy', 'Kopie öffnen', 'gd-primary')}
 </footer>`;
}
