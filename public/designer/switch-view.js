import {editableScene} from './switch-scene.js';
import {designArtwork, photoFrames} from '../workflows/design-model.mjs';
import {printParts} from './vector-palette.js';
import {tintable} from './vector-inks.js';
import {btn, esc, icon, small} from './ui.js';
import {originalPhoto} from './print-link.js';
import {printVariant} from './illustration-templates.js';
import {canSwitchLayout} from './switch-layout.js';

function sceneButton(page) {
  const scene = editableScene(page);
  if (!scene) return '';
  const name = designArtwork[scene.source.slice(4)]?.split(' · ')[0] || 'Eigenes Foto';
  return `<button type="button" class="gd-change-scene" data-gd="change-scene" aria-label="Kulisse wechseln" title="${esc(name)}">
  <canvas data-art="${esc(scene.source)}" aria-hidden="true"></canvas>
  <span><b>Kulisse</b><small>${esc(name)}</small></span>${icon('chevron-right')}
 </button>`;
}
export function switchEntry(page) {
  const layouts = canSwitchLayout(page);
  if (printVariant(page?.template))
    return `<div class="gd-print-tools">
    ${btn('switch-subject', 'image', 'Motiv', 'gd-soft', '', 'aria-label="Motiv wechseln" title="Motiv wechseln"')}
    ${layouts ? btn('switch-layout', 'design', 'Layout', 'gd-soft', '', 'aria-label="Layout wechseln" title="Layout wechseln"') : ''}
    ${tintable(printParts(page)) ? small('print-inks', 'palette', 'Motivfarben') : ''}
    ${small('print-link', 'link', 'Link zur Originalvorlage kopieren')}
  </div>${sceneButton(page)}`;
  const change = layouts ? btn('switch-layout', 'design', 'Layout wechseln', 'gd-soft gd-switch-trigger') : '';
  if (originalPhoto(page))
    return `<div class="gd-print-tools">${change}${small('print-link', 'link', 'Link zur Originalvorlage kopieren')}</div>`;
  return change;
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
export function switchView({choices, subject, scene}, fallback) {
  const groups = [...new Set(choices.filter(c => !c.photo).map(c => c.group))];
  return `<div class="gd-switch-body">
 <div class="gd-switch-side">
   ${
     choices.length > 7
       ? `<div class="gd-switch-filter">
     <label class="gd-search">${icon('search')}<input type="search" aria-label="${scene ? 'Kulisse suchen' : subject ? 'Motiv suchen' : 'Layout suchen'}" placeholder="Suchen" maxlength="80"></label>
     <select name="layout-type" aria-label="${scene || subject ? 'Thema' : 'Art des Layouts'}"><option value="">${scene ? 'Alle ' + choices.length : subject ? 'Alle Themen' : 'Alle'}</option>${scene ? '<option value="recommended" selected>Vorschläge</option>' : ''}${groups.map(g => `<option>${esc(g)}</option>`).join('')}</select>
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
    ${
      scene
        ? ''
        : subject
          ? `<select name="switch-frame" aria-label="Fotorahmen" hidden>
    <option value="contain">Ganzes Foto</option>${Object.entries(photoFrames)
      .map(
        ([id, label]) => `<option value="${esc(id)}">${id === 'rect' ? 'Fläche füllen' : esc(label)}</option>`
      )
      .join('')}</select>`
          : `
    <button type="button" data-gd="switch-opt" data-value="colors" title="Eigene Farben übernehmen" aria-pressed="false">${icon('palette')}Farben<span class="gd-switch-keep">behalten</span></button>
    <button type="button" data-gd="switch-opt" data-value="fonts" title="Eigene Schriften übernehmen" aria-pressed="false">${icon('type')}Schriften<span class="gd-switch-keep">behalten</span></button>
    `
    }
    <label class="gd-check"><input name="switch-all" type="checkbox"><span>Alle Seiten</span></label>
   </div>
 </div>
 </div>
 <footer class="gd-pop-foot gd-switch-foot">
   ${fallback ? btn('switch-example', '', 'Beispiel verwenden', 'gd-textual') : ''}
   ${subject || scene ? btn('switch-copy', 'copy', 'Kopie öffnen', 'gd-outline') + btn('switch-use', 'check', 'Übernehmen', 'gd-primary') : btn('switch-use', 'check', 'Übernehmen', 'gd-outline') + btn('switch-copy', 'copy', 'Kopie öffnen', 'gd-primary')}
 </footer>`;
}
