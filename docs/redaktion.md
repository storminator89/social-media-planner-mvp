# Planung und Redaktion

[Zurück zur README](../README.md)

## Speicher und Terminversand

Im **Archiv** und unter **Medien** siehst du die Belegung deines Planers. Pro Nutzer stehen bis zu 1.000 aktive Beiträge, 5.000 Kanalvarianten und insgesamt 6 MiB Planungsdaten zur Verfügung. Für Medien gelten insgesamt 1.000 Dateien und 2 GiB. Die Größen- und Formatgrenzen pro Upload und Zielkanal gelten weiterhin. Die Anzeige warnt ab 85 Prozent Auslastung.

Archivieren gibt Platz in der aktiven Planung frei. Das Archiv lädt jeweils zwölf Beiträge und durchsucht auch die Kanaltexte. **Als neuen Entwurf übernehmen** kopiert den Inhalt mit neuen IDs und ohne Versandfreigabe. Die Dateien bleiben erhalten und zählen weiterhin zum Medienspeicher. Der JSON-Export lädt auch die weiteren Archivseiten. Er enthält keine Mediendateien. Archivierte Beiträge lassen sich über die Entwurfskopie wiederverwenden, der JSON-Import unterstützt sie nicht.

Die **Übersicht** prüft bei geplanter Veröffentlichung die freigegebenen Takt-Aufträge für Facebook, Instagram, LinkedIn, Threads und Pinterest. Sie meldet deaktivierten Versand, ausbleibende Läufe und überfällige Aufträge. Die Prüfung läuft bei sichtbarer Übersicht jede Minute und nach Rückkehr in den Tab. Über die **Glocke** aktivierst du [Versandwarnungen bei geschlossenem Tab](versand.md#versandwarnungen). Dafür braucht Takt einen eingerichteten Zeitdienst. Direkt bei Facebook geplante Beiträge laufen bei Meta.

Nach einem Ausfall bearbeitet Takt abgelaufene Aufträge und fällige Aufträge mit gültiger Freigabe im selben Durchlauf. Die Fristen und der Schutz vor doppeltem Versand bleiben erhalten.

## Redaktioneller Ablauf

In der **Übersicht** findest du bis zu vier Schnellzugriffe aus deinen zuletzt bearbeiteten Beiträgen. **Weitere** öffnet die vollständige Kanalliste. Ausgewählte Ziele bleiben sichtbar. Die Schnellzugriffe ändern deine Auswahl und gespeicherte Kanalsets nicht.

In **Planung** öffnet das Datum die Datumsauswahl und zeigt deine Zeitzone. Das Menü **Tag**, **Woche** oder **Monat** wechselt den Zeitraum sowie die Kalender- und Listenansicht. Über **Filter** wählst du den Kanal, das Label und den Status aus. Mit den Pfeiltasten wechselst du im Kanalraster zwischen den Diensten. Ein zweiter Klick auf denselben Kanal hebt die Auswahl auf.

[![Kompakte Wochenansicht mit Uhrzeit, Kanälen, Beitragsvorschau und Freigabe je Termin](bilder/planung-tablet.jpg)](bilder/planung-tablet.jpg)

- **Übersicht → Veröffentlicht** zeigt bestätigte Veröffentlichungen der letzten sieben Kalendertage in deiner Planungszeitzone. Wähle einen Tag zum Filtern. Ein zweiter Klick zeigt wieder die ganze Woche. Takt nutzt dafür die bereits geladenen Belege der aktiven Dienste. Bei Lücken erscheint der Hinweis „Versandverlauf unvollständig“.
- **Als Entwurf öffnen** übernimmt den Text und die Medien des ausgewählten Kanals zusammen mit Titel und Labels. Du kannst im Editor die Kanäle ändern, einen neuen Termin wählen oder als Entwurf speichern. Freigaben gehören immer zum Original. Bei manuellen Bestätigungen, fehlenden Medien oder abweichender Quellfassung bleibt der Beleg zugänglich, die Kopierfunktion entfällt.
- **KI kürzen** öffnet den Auftrag für den Kanal, dessen Text zu lang ist. Ein Klick auf den Hinweis markiert den Überhang zum manuellen Kürzen. Erst mit **Vorschlag erstellen** schickst du den Auftrag ab. Im Editor bleibt der Basistext für die anderen Kanäle erhalten.
- **Kalender** zeigt eine bestätigte Veröffentlichung zum tatsächlichen Zeitpunkt. Bei einem teilweise veröffentlichten Beitrag enthält die Terminkarte die verbleibenden Kanäle. Bearbeiten oder Verschieben bezieht sich weiterhin auf den gespeicherten Beitrag.

- **Übersicht → Offen** zeigt, was bei deinen Entwürfen und Terminen ansteht. Öffne das betroffene Konto, den Beleg oder genau den fälligen Kanal in der Queue. **Verlauf** öffnet alle Versandbelege. Der Server prüft nur Kanäle aus der aktuellen Planung. Bei einem unvollständigen Verlauf bleiben ungesicherte Fälligkeiten ausgeblendet. Die Aktualisierung sendet keine Beiträge.
- **Kalender** mit Tag, Woche und Monat, Zeitraster und Kanalauswahl. Ein Klick auf eine freie Wochenzeit übernimmt den Termin und die zugehörige Kanalregel in den Editor. Ein Zug auf eine Uhrzeit im Tagesraster öffnet den Beitrag zur Prüfung. Speichern bestätigt die Änderung.
- **Schnellsuche** mit `Strg+K` oder `⌘K` findet Ansichten, Inhalte und Werkzeuge. Für alle elf Kanäle führt der Name zur Queue, etwa `Instagram`. Mit `Instagram planen` öffnest du einen neuen Entwurf nur für Instagram. Auf der gehosteten Seite führt `Instagram verbinden` zur passenden Kontofreigabe. Die Suche selbst startet keine Anmeldung.
- **Kalender** mit Tastenkürzeln für Tag, Woche und Monat (`D`, `W`, `M`). `T` springt zu heute, die Pfeiltasten wechseln den Zeitraum.
- **Werkzeuge → Entwurfsordner öffnen** bereitet einen Beitrag aus einem ausgewählten lokalen Ordner vor. `post.md` oder `caption.txt` liefert den Beitragstext. Takt sortiert bis zu zehn JPG-, PNG- oder WebP-Dateien nach Namen. Bei einem MP4- oder WebM-Video übernimmt Takt das Video. `alt_text.txt` enthält bei mehreren Bildern einen Alternativtext pro Zeile in der gleichen Reihenfolge. Prüfe den Inhalt im Editor und speichere ihn als Entwurf.
- **Medienbibliothek** für referenzierte Bilder und Videos mit Vorschau und Suche nach Dateiname, Beschreibung und Ursprungsbeitrag. Bilder und Videos mit Beschreibung lassen sich direkt aus der Bibliothek oder der Vorschau in neue Beiträge übernehmen. Die Datei bleibt dabei einmal gespeichert.
- **Planungsstatistik** für die nächsten 7, 30 oder 90 Tage. Sie zählt geplante Termine, belegte Tage und Kanäle. Ein Klick auf einen ausgewerteten Tag öffnet seinen Kalender.
- **Inhaltsübersicht** mit Listen- und Kartenansicht, Statuszählern sowie Suche und Filtern. Öffne Beiträge direkt, wähle einen Termin für einen Entwurf oder kopiere Kanaltext und Mediendateien über die manuelle Übergabe.
- **Queue** mit Statusfiltern und Aktionen je Kanal. Öffne aus einem Termin oder Entwurf die Versandansicht, die manuelle Übergabe oder einen vorhandenen Beleg. Der **Versandverlauf** zeigt fällige Übergaben, manuelle Bestätigungen sowie Belege von Meta, Bluesky, LinkedIn, Threads, Pinterest, Reddit, TikTok und YouTube.
- **Freie Termine füllen** öffnet die Sammelplanung aus Queue oder Kalender. Wähle die sichtbaren Entwürfe aus, bestimme ihre Reihenfolge und prüfe die vorgeschlagenen Zeiten. Takt speichert die ausgewählten, zuweisbaren Termine in einem Schritt. Entwürfe ohne passenden Termin bleiben zur Bearbeitung verfügbar.
- **Belegung der Posting-Zeiten** zeigt je Kanal die angebotenen, belegten, freien und durch Mindestabstände blockierten Zeiten. Freie Termine führen zum entsprechenden Kalendertag.
- **Eigene Vorlagen** unter **Textwerkzeuge → Vorlagen**. Im lokalen Prototyp speichert derselbe Browser deine Textbausteine und Hashtag-Sammlungen. Du kannst sie bearbeiten, sortieren und in einen Beitrag einfügen.

## Medien je Kanal

Wähle mindestens zwei Kanäle im Editor und öffne den gewünschten Kanalreiter. **Speichern & Medien je Kanal** sichert den Entwurf und öffnet direkt die Medienauswahl für diesen Kanal. Bei einem unveränderten Entwurf reicht **Medien je Kanal**. Die Auswahl ist auch unter **Weitere Optionen** erreichbar. Du kannst zum Beispiel für LinkedIn nur den Text behalten, bei YouTube ein Video und bei Bluesky ein Bild verwenden. Wähle den Kanal, prüfe die Vorschau und klicke auf **Medien speichern**. Über den Kanalwechsel siehst du die jeweilige Fassung.

Zur Auswahl stehen bereits in Beiträgen gespeicherte Dateien mit Beschreibung. Jede Variante kann ein MP4- oder WebM-Video, bis zu zehn Bilder oder keine Anhänge enthalten. Die Hinweise im Editor zeigen, welche Formate der gewählte Dienst direkt unterstützt. Arbeitsfassungen mit unterschiedlichen Videos verwenden Version 5. Aktualisiere Backend und Oberfläche gemeinsam. Dafür ist keine zusätzliche Datenbankmigration nötig.
