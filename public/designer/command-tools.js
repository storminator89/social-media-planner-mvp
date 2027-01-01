import {originalPhoto} from './print-link.js';
import {printVariant} from './illustration-templates.js';
import {canSwitchLayout} from './switch-layout.js';
import {canCombine} from './combine-shapes.js';
import {canTrace} from './pen-geometry.js';
import {canTransfer} from './page-layers.js';
import {designLimits} from '../workflows/design-model.mjs';
// The palette can open editors or add a new item. Publishing, removal,
// and destructive replacement stay in the normal confirmation flows.
export function commandTools(tool, {s, assist, market, week}) {
  const drawing = printVariant(s.page?.template);
  if (drawing)
    tool('Motiv wechseln', 'image', 'switch-subject', '', 'Illustration ersetzen Bild austauschen Vorlage');
  if (drawing || originalPhoto(s.page))
    tool('Link zur Originalvorlage kopieren', 'link', 'print-link', '', 'Vorlage teilen Illustration Foto');
  if (canSwitchLayout(s.page))
    tool(
      'Layout wechseln',
      'design',
      'switch-layout',
      '',
      'Vorlage wechseln Variante eigene Inhalte Angebote Texte übernehmen Design'
    );
  const panel = (name, key, icon, tags = '', target = '') => tool(name, icon, 'panel', key, tags, target);
  tool(
    'Beitragsvorschau',
    'eye',
    'post-preview',
    '',
    'Vollbild Kanal Feed Instagram Story ansehen prüfen Vorschau Sicherheitsbereich Karussell Swipe',
    '',
    'P'
  );
  tool(
    'Vektorgrafik einfügen',
    'route',
    'new-vector',
    '',
    'SVG PNG JPG WebP JPEG Logo Marke Symbol Zeichen Icon Vektorisieren Bilddatei importieren'
  );
  tool(
    'Pfad zeichnen',
    'nib',
    'new-pen',
    '',
    'Zeichenstift Pfad Bézier Bezier Kurven Vektor Anker Figur freihand',
    '',
    'B'
  );
  if (canCombine(s.selected))
    tool(
      'Formen kombinieren',
      'combine',
      'combine-shapes',
      '',
      'Vereinen Verbinden Ausstanzen Abziehen Subtrahieren Schneiden Schnittmenge Ausschließen Kurven Pfade Logo'
    );
  if (canTrace(s.item) && !s.locked)
    tool('Pfad bearbeiten', 'nib', 'edit-pen', '', 'Punkte Kurve Bezier Anker Knoten');
  tool('Text hinzufügen', 'text', 'add-type', 'body', 'Schreiben Textfeld Beschriftung einfügen', '', 'T');
  tool('Überschrift hinzufügen', 'type', 'add-type', 'title', 'Titel Headline Text');
  if (market)
    panel('Angebote bearbeiten', 'offers', 'shop', 'Preise Markt Produkt Artikel Rabatt Flyer Prospekt');
  else if (s.layers.length) panel('Inhalte ändern', 'quick', 'adjustments', 'Text Foto schnell austauschen');
  tool(
    'Mockups',
    'mockup',
    'mockup',
    '',
    'Produktvorschau Aufsteller Prospekt Becher Logo Tasche Display Smartphone Verpackung Dose Aufdruck'
  );
  tool(
    'Panorama-Karussell',
    'panorama',
    'panorama',
    '',
    'Bild auf mehrere Seiten verteilen Foto teilen nahtlos Wischen Slider Bildband'
  );
  tool(
    'Zwischenablage',
    'clipboard',
    'clipboard',
    '',
    'Verlauf Auswahl kopieren einfügen ausschneiden ablage',
    '',
    'Strg + ⇧ + V'
  );
  tool('Foto hochladen', 'upload', 'upload', '', 'Eigenes Bild importieren Logo Datei Upload');
  tool('Zeichnen', 'draw', 'start-draw', '', 'Stift Pinsel Freihand malen Linie', '', 'D');
  tool(
    'Zeitleiste',
    'timeline',
    'animate-timeline',
    '',
    'Dauer Timing Zeitspur Videoschnitt Preisfolge Start Ende Keyframes Schlüsselbilder'
  );
  tool('Animieren', 'motion', 'animate', '', 'Animation Bewegungspfad Übergang Aktionsstil');
  tool(
    'Text auf Pfad',
    'route',
    'text-path',
    '',
    'Rund gebogen Welle Kreis Schrift Biegung Textpfad Kurve',
    'text'
  );
  tool(
    'In Pfade umwandeln',
    'trace',
    'trace-photo',
    '',
    'Foto vektorisieren Bitmap Vektor SVG Kontur Schablone Silhouette Logo Bild Stempel',
    'photo'
  );
  tool(
    'Perspektive',
    'perspective',
    'perspective',
    '',
    'Foto Kanten Verzerren Winkel Rundung Bogen Oberflächen Warp Mockup',
    'photo'
  );
  tool('Foto freistellen', 'cutout', 'cutout', '', 'Hintergrund entfernen ausschneiden transparent', 'photo');
  tool('Foto zuschneiden', 'crop', 'crop', '', 'Motiv Bildausschnitt Crop Zoom drehen', 'photo');
  tool(
    'Farbe im Foto tauschen',
    'palette',
    'recolor',
    '',
    'Farbtausch Ersetzen umfärben Farbe ändern',
    'photo'
  );
  tool(
    'Foto retuschieren',
    'heal',
    'retouch',
    '',
    'Retusche Stempel Weichzeichnen Pixeln Reparieren Unkenntlich',
    'photo'
  );
  tool('Foto ersetzen', 'image-plus', 'replace', '', 'Austauschen Bild tauschen wechseln', 'photo');
  panel(
    'Bild bearbeiten',
    'photo',
    'adjustments',
    'Filter Helligkeit Kontrast Belichtung Rahmen Schatten',
    'photo'
  );
  panel('Texteffekte', 'effects', 'sparkles', 'Neon Schatten Kontur Biegung Hintergrund Schrift', 'text');
  panel('Schriftart', 'fonts', 'type', 'Typografie Font Schrift wechseln', 'text');
  panel(
    'Zeilen- und Buchstabenabstand',
    'spacing',
    'spacing',
    'Schriftstärke Laufweite Textabstände',
    'text'
  );
  panel('Aufzählung', 'lists', 'bullets', 'Punkte Listen Nummerierung Checkliste', 'text');
  tool('Text bearbeiten', 'edit', 'edit', '', 'Wort ändern schreiben', 'text', '↵');
  tool('Fotofüllung', 'image', 'photo-fill', '', 'Foto Bild in Form oder Schrift Maske', 'fill');
  tool('Farbverlauf', 'palette', 'open-gradient', '', 'Verlauf Gradient Schrift Form', 'fill');
  tool('Strich bearbeiten', 'draw', 'edit-stroke', '', 'Zeichnung Knoten Punkte', 'ink');
  tool('QR-Code bearbeiten', 'qr', 'edit-qr', '', 'Link Ziel Website URL', 'qr');
  tool('Daten bearbeiten', 'chart', 'edit-chart', '', 'Diagramm Tabelle Werte ändern', 'chart');
  tool('Neuer QR-Code', 'qr', 'new-qr', '', 'QR Code Link Webseite Scanner digitale Speisekarte');
  tool(
    'Diagramm hinzufügen',
    'chart',
    'new-chart',
    'bars',
    'Grafik Daten Infografik Balken Kuchen Linie Säulen Kreis Tabelle'
  );
  tool(
    'Tabelle hinzufügen',
    'table',
    'new-chart',
    'table',
    'Daten Zellen Excel Preisliste Öffnungszeiten Wochenkarte'
  );
  tool('Fotocollage', 'design', 'collage', '', 'Bilder Raster Collage Rahmen Layout');
  tool(
    'Serie aus Tabelle',
    'layers',
    'series',
    '',
    'Excel Serienerstellung mehrere Designs CSV XLSX Platzhalter'
  );
  tool(
    'Marken',
    'brand-kit',
    'brands',
    '',
    'Brand Kit Marke Markenlogo Markt Filiale Farben Typografie Schrift Profile Kunde Corporate Design'
  );
  panel('Stile', 'styles', 'styles', 'Farben Paletten Schriftpaare Marke Design ändern');
  panel('Ebenen', 'layers', 'layers', 'Reihenfolge Auswahl sperren ausblenden anordnen');
  tool('Neue Ebene', 'plus', 'new-layer', '', 'Leere Ebene einfügen');
  panel('Fotos', 'photos', 'image', 'Bilder Mediathek Logo Galerie Produktfotos');
  panel('Elemente', 'shapes', 'shape', 'Aufkleber Sticker Formen Preisschilder eigene Elemente Symbole');
  panel('Vorlagen', 'templates', 'design', 'Saison Themen Aktionen Templates');
  panel('Farben', 'colors', 'palette', 'Hintergrund Farbtöne');
  tool('Hintergrundverlauf', 'palette', 'open-gradient', 'background', 'Hintergrund Farbverlauf Gradient');
  if (assist) tool('KI-Bild erstellen', 'sparkles', 'assist', 'image', 'Takt KI OpenAI Bild generieren');
  tool('Suchen und ersetzen', 'search', 'find', '', 'Texte alle Seiten ändern', '', 'Strg F');
  panel('Hilfslinien', 'guides', 'gridlines', 'Raster Lineale Abstände Ränder');
  tool('Sicherer Bereich', 'target', 'safe', '', 'Schutzbereich anzeigen ausblenden');
  tool('Ansicht einpassen', 'full', 'fit', '', 'Zoom Größe zurücksetzen', '', 'Strg 0');
  tool(
    'Format ändern',
    'size',
    'format',
    '',
    'Formatgröße Abmessungen Größenänderung Story Kanal Instagram Facebook'
  );
  tool(
    'Mehrere Formate',
    'pages',
    'variant-sets',
    '',
    'Größen ändern Schutzbereich Story Feed Kopien speichern Varianten ZIP exportieren'
  );
  tool(
    'Design verwenden',
    'upload',
    'export',
    '',
    'Speichern unter Bild Beitrag planen PNG JPG JPEG Download Export Mediathek'
  );
  tool(
    'PDF und Druckbogen',
    'file',
    'print-pdf',
    '',
    'Beschnitt Schnittmarken A4 A5 Prospekt Katalog Drucken Gutschein'
  );
  tool(
    'Versionsverlauf',
    'clock',
    'versions',
    '',
    'Zwischenstand sichern benennen wiederherstellen früher Fassung Änderungen vergleichen'
  );
  tool('Video erstellen', 'film', 'export-video', '', 'MP4 WebM Film Clip Bewegung Download Animation');
  tool(
    'Als eigene Vorlage speichern',
    'folder',
    'save-master',
    '',
    'Schnellfelder Markenlayout wiederverwenden'
  );
  tool('Tastenkürzel', 'help', 'help', '', 'Shortcuts Tastatur Hilfe', '', '?');
  tool(
    'Seitenübersicht',
    'pages',
    'page-grid',
    '',
    'Seiten sortieren verschieben importieren aus anderem Design oder Vorlage übernehmen Karussell ordnen einfügen Übersicht Raster',
    '',
    'G'
  );
  if (s.data.pages.length < designLimits.pages) {
    tool('Seite hinzufügen', 'plus', 'add-page', '', 'Leere Seite einfügen Karussell');
    tool('Seite duplizieren', 'copy', 'duplicate-page', '', 'Kopie Kopieren');
  }
  if (week) tool('Nächste Woche', 'calendar', 'week-copy', '', 'Wochenangebot Prospekt kopieren neue Woche');
  if (s.data.pages.length > 1 && canTransfer(s.selected))
    tool(
      'Auf Seiten übertragen',
      'pages',
      'pass-layers',
      '',
      'Alle Seiten synchronisieren Inhalt Datum Logo Marke Stil Position überall kopieren aktualisieren'
    );
  if (s.ids.length && !s.locked) {
    panel('Position', 'move', 'position', 'Ausrichten Anordnen Vorne Hinten Ebene Mitte');
    panel('Deckkraft', 'opacity', 'opacity', 'Transparenz Mischmodus Überblenden');
    if (s.ids.length > 1 && !s.grouped)
      tool('Anordnen', 'gridlines', 'arrange', '', 'Raster Kacheln Spalten aufräumen Abstand');
    if (s.item)
      tool('Ebene umbenennen', 'edit', 'rename-layer', '', 'Bezeichnung Titel Name ändern', '', 'F2');
    tool('Auswahl duplizieren', 'copy', 'duplicate', '', 'Kopie Kopieren', '', 'Strg D');
  }
}
