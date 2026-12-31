import {
  designFormats,
  formatFor,
  canvasAllowed,
  designBounds,
  designSize
} from '../workflows/design-formats.mjs';
import {btn, esc, icon, formatTitle, pixels, network, channelName, popup} from './ui.js';

const platforms = [...new Set(designFormats.map(s => s.platform))];
const usage = {story: 'Story', banner: 'Banner', avatar: 'Profilbild', cover: 'Titelbild', manual: 'Manuell'};
export function formatButton(size) {
  const current = formatFor(size);
  const title = formatTitle(size);
  return `<button type="button" class="gd-btn gd-format" data-gd="format" aria-haspopup="dialog" aria-label="Format ändern, ${esc(title)}, ${pixels(size)}">
    ${network(current.platform)}<span><b>${esc(title)}</b><small>${pixels(size)}</small></span>${icon('chevron-down')}</button>`;
}
export function pickFormat(parent, current, editing = false) {
  return new Promise(resolve => {
    let platform = formatFor(current)?.platform || 'custom',
      choice;
    const modal = popup(
      parent,
      editing ? 'Größe ändern' : 'Format wählen',
      `<div class="gd-formats">
      <nav aria-label="Plattform">${[...platforms, 'custom'].map(id => `<button type="button" data-channel="${id}" class="gd-btn">${network(id === 'custom' ? '' : id)}${esc(channelName(id) || 'Eigene Größe')}</button>`).join('')}</nav>
      <section><label class="gd-search">${icon('search')}<input type="search" placeholder="Format oder Maße suchen" aria-label="Format oder Maße suchen"></label>
      <div class="gd-size-list"></div>
      <form hidden class="gd-custom">
        <div class="gd-row">${['Breite', 'Höhe'].map((name, i) => `<label>${name} in Pixel<input type="number" required min="${designBounds.min}" max="${designBounds.max}" name="${i ? 'height' : 'width'}" value="${i ? current.height : current.width}"></label>`).join('')}</div>
        <p>160 bis 4.096 Pixel je Seite · bis 12 Megapixel · maximal 6∶1 oder 1∶6</p>
        <p role="status"></p><button class="gd-btn gd-primary" type="submit">Größe übernehmen</button>
      </form>
      </section></div>${editing ? `<footer class="gd-pop-foot gd-format-actions">${btn('variant-sets', 'pages', 'Mehrere Formate', 'gd-soft')}<label class="gd-check"><input type="checkbox" name="copy" checked> Als neue Version kopieren</label></footer>` : ''}`,
      'gd-format-modal'
    );
    const list = modal.querySelector('.gd-size-list'),
      search = modal.querySelector('input[type=search]'),
      form = modal.querySelector('form');
    function show() {
      const query = search.value.trim().toLowerCase().replaceAll('×', 'x').replace(/\s/g, '');
      for (const item of modal.querySelectorAll('[data-channel]'))
        item.setAttribute('aria-pressed', String(!query && item.dataset.channel === platform));
      const custom = platform === 'custom' && !query;
      form.hidden = !custom;
      list.hidden = custom;
      if (custom) return;
      const filtered = designFormats.filter(s => {
        if (!query) return s.platform === platform;
        const key = `${channelName(s.platform)} ${s.name} ${s.width}x${s.height} ${usage[s.usage] || ''}`
          .replace(/\s/g, '')
          .toLowerCase();
        return key.includes(query);
      });
      list.innerHTML =
        filtered
          .map(
            s => `<button type="button" class="gd-size-option" data-format="${s.id}" aria-pressed="${current.id === s.id}">
        <i>${query ? network(s.platform) : '<span></span>'}</i><span><b>${esc((query ? channelName(s.platform) + ' · ' : '') + s.name)}</b>
        <small>${pixels(s)}${s.usage === 'manual' ? ' · Manuell' : ''}</small></span>${s.id === current.id ? icon('check') : ''}</button>`
          )
          .join('') || '<p class="gd-empty">Kein passendes Format.</p>';
      if (!query)
        [...list.querySelectorAll('i span')].forEach((shape, i) => {
          const {width: w, height: h} = filtered[i];
          shape.style.width = (28 * w) / Math.max(w, h) + 'px';
          shape.style.height = (28 * h) / Math.max(w, h) + 'px';
        });
      list.scrollTop = 0;
    }
    function finish(size) {
      choice = {size: designSize(size), copy: modal.querySelector('[name=copy]')?.checked === true};
      modal.close();
    }
    modal.addEventListener('click', e => {
      const target = e.target.closest('button');
      if (target?.dataset.gd === 'variant-sets') {
        choice = {multiple: true};
        modal.close();
        return;
      }
      if (target?.dataset.channel) {
        platform = target.dataset.channel;
        search.value = '';
        show();
      }
      if (target?.dataset.format) finish(designFormats.find(f => f.id === target.dataset.format));
    });
    search.oninput = show;
    form.onsubmit = e => {
      e.preventDefault();
      const width = form.elements.width.valueAsNumber,
        height = form.elements.height.valueAsNumber;
      if (!canvasAllowed(width, height)) {
        form.querySelector('[role=status]').textContent = 'Bitte Größe oder Seitenverhältnis anpassen.';
        return;
      }
      finish({id: 'custom', width, height});
    };
    modal.onclose = () => resolve(choice);
    show();
    modal.querySelector('[aria-pressed=true]')?.scrollIntoView({block: 'nearest', inline: 'center'});
  });
}
