// Trusted labels only. Filenames, parser errors and media never enter this template.
const modes = {
  'mp4-start': {
    id: 'mp4-start-title', title: 'MP4-Anfang kürzen (ohne Ton)', boundary: 'Anfang',
    scope: 'Nur kompatible MP4 ohne Tonspur · H.264-I/P · konstante Bildrate · ohne Drehung · max. 8 MiB / 10 min',
    note: 'Start nur an geprüften Schlüsselbildern. Tonspuren werden nicht entfernt.'
  },
  'mp4-tail': {
    id: 'mp4-tail-title', title: 'MP4-Ende kürzen', boundary: 'Ende',
    scope: 'Nur kompatible H.264-MP4 · I/P oder geprüfte B-Profile · auch variable Bildrate · kanonische 90°/180°/270° · max. 8 MiB / 10 min · nur Ende',
    note: 'Schnitt vor Schlüsselbildern; letztes Bild ggf. kürzer.'
  },
  'webm-tail': {
    id: 'video-tail-title', title: 'WebM-Ende kürzen', boundary: 'Ende',
    scope: 'Nur kompatible VP8/Opus-WebM · max. 8 MiB / 16 s · nur Ende',
    note: 'Schnitt an Paketgrenzen; letztes Bild ggf. kürzer.'
  }
};

export function createVideoCutDialog(doc, mode) {
  const {id, title, boundary, scope, note} = modes[mode];
  const dialog = doc.createElement('dialog');
  dialog.className = 'video-tail-dialog';
  dialog.setAttribute('aria-labelledby', id);
  dialog.innerHTML = `
    <h2 id="${id}">${title}</h2><details><summary>Dateiformate</summary><p>${scope}</p><p data-tail="policy">${note}</p></details>
    <div class="video-tail-previews">
      <section>
        <h3>Original</h3>
        <video data-tail="source" aria-label="Original" controls playsinline preload="metadata"></video>
        <a data-tail="download">Original herunterladen</a>
      </section>
      <section>
        <h3>Ausschnitt</h3>
        <video data-tail="output" aria-label="Ausschnitt" controls playsinline preload="metadata"></video>
      </section>
    </div>
    <label>${boundary}<select data-tail="cut" disabled></select></label>
    <p data-tail="detail"></p>
    <p data-tail="status" role="status" aria-live="polite"></p>
    <p class="video-tail-replace">Übernehmen ersetzt das Video ohne Rückgängig-Funktion. Danach Beitrag speichern.</p>
    <div class="video-tail-actions">
      <button type="button" data-tail="cancel" class="button subtle" autofocus>Abbrechen</button>
      <button type="button" data-tail="apply" class="button primary" disabled>Ausschnitt übernehmen</button>
    </div>`;
  doc.body.append(dialog);
  return {dialog, boundary, note};
}
