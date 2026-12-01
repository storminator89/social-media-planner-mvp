# Takt · Social-Media-Planer

Quell-Snapshot des Entwicklungsstands v92. Keine Zugangsdaten, Nutzerdaten oder Hosting-Konfiguration enthalten. Dieser Snapshot aktiviert keine Social-Media-Verbindung und veröffentlicht keine Beiträge.

## Lokal starten

Node.js ab 22.13, ohne Paketinstallation:

```sh
npm run dev
npm run check
npm run build
```

Der lokale Server ist ausschließlich für Entwicklung auf Loopback gedacht. Er verwendet einen gemeinsamen Testarbeitsbereich ohne Anmeldung. Keine echten Kundendaten eingeben oder den Entwicklungsserver öffentlich betreiben.

## Redaktioneller Ablauf

- **Kalender** mit Tag, Woche und Monat, Zeitraster und Kanalauswahl. Ein Klick auf eine freie Wochenzeit übernimmt den Termin und die zugehörige Kanalregel in den Editor. Ein Zug auf eine Uhrzeit im Tagesraster öffnet den Beitrag zur Prüfung. Speichern bestätigt die Änderung.
- **Schnellsuche** mit Strg+K oder ⌘K. Sie findet Ansichten und Beiträge einschließlich eigener Kanaltexte und Labels. Im Kalender springen D, W und M zur Tag-, Wochen- oder Monatsansicht. T springt zu heute, die Pfeiltasten wechseln den Zeitraum.
- **Werkzeuge → Entwurfsordner öffnen** bereitet einen Beitrag aus einem ausgewählten lokalen Ordner vor. `post.md` oder `caption.txt` liefert den Beitragstext. Takt sortiert bis zu zehn JPG-, PNG- oder WebP-Dateien nach Namen. Bei einem MP4- oder WebM-Video übernimmt Takt das Video. `alt_text.txt` enthält bei mehreren Bildern einen Alternativtext pro Zeile in der gleichen Reihenfolge. Prüfe den Inhalt im Editor und speichere ihn als Entwurf.
- **Medienbibliothek** für referenzierte Bilder und Videos mit Vorschau und Suche nach Dateiname, Beschreibung und Ursprungsbeitrag. Gespeicherte Bilder lassen sich direkt in einen neuen Beitrag übernehmen.
- **Planungsstatistik** für die nächsten 7, 30 oder 90 Tage. Sie zählt geplante Termine, belegte Tage und Kanäle. Ein Klick auf einen ausgewerteten Tag öffnet seinen Kalender.
- **Inhaltsübersicht** mit Listen- und Kartenansicht, Statuszählern sowie Suche und Filtern. Öffne Beiträge direkt, wähle einen Termin für einen Entwurf oder kopiere Kanaltext und Mediendateien über die manuelle Übergabe.
- **Queue** mit sichtbaren Statusfiltern und Trefferzahlen. Entwürfe erreichst du direkt aus der Warteschlange.
- **Belegung der Posting-Zeiten** zeigt je Kanal die angebotenen, belegten, freien und durch Mindestabstände blockierten Zeiten. Freie Termine führen zum entsprechenden Kalendertag.
- **Eigene Vorlagen** unter **Textwerkzeuge → Vorlagen**. Im lokalen Prototyp speichert derselbe Browser deine Textbausteine und Hashtag-Sammlungen. Du kannst sie bearbeiten, sortieren und in einen Beitrag einfügen.

## Enthalten

- Kalender, Entwürfe, Ideen, Labels und Posting-Zeiten
- Beitragsvorlagen und direkte Navigation zu fehlerhaften Eingaben
- Kanalvarianten, Vorschauen und bildbasierte Medienbearbeitung
- Lokale Video-Auswahl, Prüfung und Bearbeitung unterstützter Formate
- Arbeitsfassungen, Archiv und Workspace-Import/-Export
- Servermodule für Provider-Verbindungen; Aktivierung und Berechtigungen werden getrennt eingerichtet

OAuth-Vorbereitung ist kein Nachweis einer funktionsfähigen Live-Verbindung. Automatischer Versand, Analytics und Teamfunktionen sind nicht als vollständig verfügbar zugesichert.

## Tests und Snapshot-Grenzen

Dieser bereinigte Quell-Snapshot enthält zwei zuvor freigegebene synthetische Video-Fixtures. 60 weitere Binärfixtures und interne Dokumentation wurden bis zur gesonderten Prüfung ausgeschlossen. Deshalb ist die vollständige Testsuite aus diesem Quell-Snapshot noch nicht reproduzierbar. Nicht als vollständiges Backup bezeichnen.

Die vollständige private v92-Quelle wurde getrennt geprüft. Dieser bereinigte öffentliche Snapshot lässt ungeklärte Testmedien und interne Dokumentation bewusst weg; dadurch sind Teile der Tests nicht reproduzierbar.

Die eingebauten Provider-Endpunkte und Test-Domains sind keine Zugangsdaten. Eigene Provider-Apps, sichere serverseitige Secrets und passende Berechtigungen sind für echte Verbindungen erforderlich.

## Änderungen bis v92

- Mehrkanal-Beiträge gemeinsam einplanen und verlustfrei in Entwürfe zurücknehmen.
- Rein lesende Kanalstatusansicht mit getrennten Inhalten, Status und Terminen.
- Kanalweise Suche und Statusfilter, ohne Änderungen an den Beiträgen.

- Wochenzeiten zwischen Kanälen kopieren, mit Vorschau und explizitem Speichern; Zielzeitzone und bestehende Termine bleiben erhalten.

- CSV-Import mit Auswahl vorhandener Bilder je Zeile und Bild-only-Entwürfen; keine externen Bild-URLs. Bild-only-Planung ist für Mastodon einzeln und im CSV-Import möglich, ausschließlich als lokale Planung; Medien-Publishing bleibt gesperrt.

## Prüfung und Grenzen

Dieser Quellcheckpoint entspricht dem bereinigten App-Code des privaten v92-Stands. Generierte Build-Dateien sind nicht enthalten. Die beiden synthetischen Testmedien sind hashgleich zu den zuvor öffentlichen Dateien. Keine Datenbank, Medienbibliothek, Zugangsdaten, lokalen QA-Daten oder Hosting-Konfiguration enthalten. Kein vollständiges Backup und keine automatische Veröffentlichung von Beiträgen.

Exportprüfung: Bedingter Hinweis bei Dateien, die der aktuelle Planungsimport ablehnen würde; vollständige Exportdaten bleiben unverändert.

CSV-Zeichencodierung: Striktes UTF-8 sowie UTF-16LE/BE mit BOM; JSON bleibt UTF-8. Keine Erkennung unbekannter Codierungen oder TSV-Zusage.

CSV-Fehler: Alle semantisch fehlerhaften Einträge werden vorab gemeinsam angezeigt. Strukturelle Fehler blockieren die ganze Datei; weiterhin kein Teilimport.

Medienbedienung: Gespeicherte Bilder direkt erreichbar, Suche nach Dateiname, Alttext und Ursprungsbeitrag; Auswahlfilter und stabile Auswahlreihenfolge. Veralteter YouTube-Hinweis entfernt, Bestätigungs- und Sichtbarkeitsschutz unverändert.

## Neu in v91/v92

- Kompaktere Oberflächen: zusätzliche Editor-, Video- und Verbindungsoptionen erscheinen erst bei Bedarf.
- Gespeicherte Bilder direkt im Beitrag umsortieren; Bildreihenfolge und Alternativtexte bleiben zugeordnet.
- Verbesserte Bildauswahl, kurze Dialogtexte und größere mobile Bedienelemente.

Öffentlicher Quellstand v92, aus dem privaten Release übernommen. Die bekannten ausgeschlossenen Testartefakte bleiben ausgeschlossen. Die letzte vollständige Prüfung des öffentlichen v90-Snapshots ergab 4020/4230 bestandene Tests und 210 Fehler durch ausgeschlossene Artefakte. Das ist kein aktuelles v92-Gesamttestergebnis und keine Zusage grüner CI. Keine Datenbank, Medienbibliothek oder Zugangsdaten enthalten.

Lokale Prüfung dieses öffentlichen v92-Kandidaten: Syntax und Build bestanden; generierter Worker byteidentisch zum privaten v92-Build. Alle 258 Tests der 14 geänderten UI-Testdateien bestanden. Der breitere UI-Lauf ergab 2155/2319 bestandene Tests und 164 Fehler; ausgeschlossene Medienfixtures fehlen weiterhin. Kein vollständig grüner Gesamttestlauf.
