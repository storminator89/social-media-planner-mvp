# Takt · Social-Media-Planer

Zugangsdaten, Nutzerdaten und Hosting-Konfiguration werden separat eingerichtet. Provider-Verbindungen und Veröffentlichungen sind standardmäßig deaktiviert.

Der [Funktionsabgleich mit Publit.si](docs/funktionsabgleich-publit.md) dokumentiert vorhandene Abläufe und offene Funktionen.

## Lokal starten

Node.js ab 22.13, ohne Paketinstallation:

```sh
npm run dev
npm run check
npm run build
```

Der lokale Server ist ausschließlich für Entwicklung auf Loopback gedacht. Er verwendet einen gemeinsamen Testarbeitsbereich ohne Anmeldung. Keine echten Kundendaten eingeben oder den Entwicklungsserver öffentlich betreiben.

## Sicherer Betrieb

- Den gehosteten Worker nur hinter Sites Dispatch betreiben. Der vorgeschaltete Dienst authentifiziert den Nutzer und setzt `oai-authenticated-user-id`. Der Worker vertraut dieser Kennung. Ein frei erreichbarer Worker ohne diese Vertrauensgrenze ist unsicher.
- Für `TAKT_SITE_ORIGIN` die exakte HTTPS-Adresse der Site ohne Pfad oder abschließenden Schrägstrich verwenden. Bei einem Domainwechsel auch die Anmelderückleitungen der Anbieter anpassen.
- Zugangsdaten ausschließlich in den vorgesehenen Server-Secrets oder der geschützten Kontoeinrichtung hinterlegen. Die lokale Vorschau auf einem unterstützten, aktuell gepatchten Node.js betreiben. Bei einem bestehenden lokalen Arbeitsverzeichnis auch die Rechte älterer Medien und Backups prüfen.
- Skripte und Stylesheets von derselben Site laden. Inline-Skripte, Inline-Styles und das Einbetten in Frames sind gesperrt. Private Antworten werden mit `no-store` ausgeliefert.
- Der KI-Wissensimport ist für öffentliche HTTPS-Seiten vorgesehen. Der Abruf muss über den öffentlichen Netzwerkzugang des gehosteten Workers erfolgen. Eine URL-Prüfung allein bietet bei einem eigenen Transport keinen Schutz vor Zugriffen auf private Netze.

`npm test` erzeugt den Worker und prüft unter anderem die Zugriffsgrenzen, die Auslieferung privater Medien sowie die Größen- und Zeitlimits beim Einlesen von Anfragen.

## Speicher und Terminversand

Im **Archiv** und unter **Medien** siehst du die Belegung deines Planers. Pro Nutzer stehen bis zu 1.000 aktive Beiträge, 5.000 Kanalvarianten und insgesamt 6 MiB Planungsdaten zur Verfügung. Für Medien gelten insgesamt 1.000 Dateien und 2 GiB. Die Größen- und Formatgrenzen pro Upload und Zielkanal gelten weiterhin. Die Anzeige warnt ab 85 Prozent Auslastung.

Archivieren gibt Platz in der aktiven Planung frei. Das Archiv lädt jeweils zwölf Beiträge und durchsucht auch die Kanaltexte. **Als neuen Entwurf übernehmen** kopiert den Inhalt mit neuen IDs und ohne Versandfreigabe. Die Dateien bleiben erhalten und zählen weiterhin zum Medienspeicher. Der JSON-Export lädt auch die weiteren Archivseiten. Er enthält keine Mediendateien. Archivierte Beiträge lassen sich über die Entwurfskopie wiederverwenden, der JSON-Import unterstützt sie nicht.

Die **Übersicht** prüft bei geplanten Beiträgen die offenen, bereits freigegebenen Takt-Aufträge für Facebook, Instagram, LinkedIn, Threads und Pinterest. Sie meldet deaktivierten Versand, ausbleibende Läufe und überfällige Aufträge. Optionale Browserhinweise funktionieren bei geöffneter, sichtbarer Übersicht. Die Prüfung läuft dort jede Minute und nach Rückkehr in den Tab. Bei Unklarheiten öffne den **Verlauf** und prüfe den Versandbeleg. Für die automatische Ausführung wird weiterhin ein eingerichteter Zeitdienst benötigt. Direkt bei Facebook geplante Beiträge laufen bei Meta.

Nach einem Ausfall bearbeitet Takt abgelaufene Aufträge und fällige Aufträge mit gültiger Freigabe im selben Durchlauf. Die Fristen und der Schutz vor doppeltem Versand bleiben erhalten.

## Redaktioneller Ablauf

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

## Enthalten

- Kalender, Entwürfe, Ideen, Labels und Posting-Zeiten
- Beitragsvorlagen und direkte Navigation zu fehlerhaften Eingaben
- Kanalvarianten, Vorschauen und bildbasierte Medienbearbeitung
- Lokale Video-Auswahl, Prüfung und Bearbeitung unterstützter Formate
- Arbeitsfassungen, Archiv und Workspace-Import/-Export
- Servermodule für Provider-Verbindungen; Aktivierung und Berechtigungen werden getrennt eingerichtet

### Medien je Kanal

Wähle mindestens zwei Kanäle im Editor und öffne den gewünschten Kanalreiter. **Speichern & Medien je Kanal** sichert den Entwurf und öffnet direkt die Medienauswahl für diesen Kanal. Bei einem unveränderten Entwurf reicht **Medien je Kanal**. Die Auswahl ist auch unter **Weitere Optionen** erreichbar. Du kannst zum Beispiel für LinkedIn nur den Text behalten, bei YouTube ein Video und bei Bluesky ein Bild verwenden. Wähle den Kanal, prüfe die Vorschau und klicke auf **Medien speichern**. Über den Kanalwechsel siehst du die jeweilige Fassung.

Zur Auswahl stehen bereits in Beiträgen gespeicherte Dateien mit Beschreibung. Jede Variante kann ein MP4- oder WebM-Video, bis zu zehn Bilder oder keine Anhänge enthalten. Die Hinweise im Editor zeigen, welche Formate der gewählte Dienst direkt unterstützt. Arbeitsfassungen mit unterschiedlichen Videos verwenden Version 5. Aktualisiere Backend und Oberfläche gemeinsam. Dafür ist keine zusätzliche Datenbankmigration nötig.

OAuth-Vorbereitung ist kein Nachweis einer funktionsfähigen Live-Verbindung. Automatischer Versand, Analytics und Teamfunktionen sind nicht als vollständig verfügbar zugesichert.

## KI-Wochenplan

**Übersicht → KI-Plan** zeigt für die ausgewählten Kanäle die freien Termine vor der Erstellung. Takt überspringt Überschneidungen mit geplanten Beiträgen und anderen KI-Terminvorschlägen, pausierte Kanäle, zu kurze Abstände und unklare Uhrzeiten bei der Zeitumstellung. Für eine vollständig belegte Woche entfällt die Textanfrage.

Mit einem persönlichen OpenAI-Zugang auf der gehosteten Takt-Seite kannst du **Jede Woche vorbereiten** aufklappen. Wähle Thema, Wochentage, Uhrzeit, Kanäle, Modell und optional eine Marke. Bestätige **Wöchentlich aktivieren** erst, wenn dafür wöchentlich API-Kosten anfallen dürfen. Die Funktion ist anfangs ausgeschaltet.

- Beim ersten Öffnen der Übersicht pro Woche erstellt Takt bis zu fünf Vorschläge für die folgende Woche ab Montag. Das funktioniert bei sichtbarer Übersicht, auch direkt nach dem Aktivieren dort. Bei geschlossener App läuft keine Generierung.
- Takt reserviert die Woche vor dem Aufruf. Es gibt höchstens eine automatische Textanfrage je Zielwoche. Offene Vorschläge bleiben erhalten und blockieren die nächste Erstellung. Nach einer unklaren Antwort erfolgt für die gleiche Woche keine automatische Wiederholung.
- Takt speichert die Vorgaben und Vorschläge verschlüsselt pro Konto und Site. An das Modell gehen Thema, Kanäle, freie Termine, Titel der vorherigen Vorschläge und gegebenenfalls das ausgewählte Markenwissen. Der Belegungsabgleich benötigt keine Übermittlung fremder Beitragstexte.
- Wähle **Vorschläge prüfen**, bearbeite die Texte und speichere deine Auswahl als Entwürfe. Zusätzliche Bilder und Kanaltexte werden nur auf Wunsch erzeugt. Termine und Versand gibst du separat frei.
- Unter **KI-Plan → Wochenplan aktiv** kannst du Vorgaben laden, aktualisieren oder die Funktion deaktivieren. Bei einem geänderten OpenAI-Zugang ist eine erneute Aktivierung erforderlich. Beim Deaktivieren werden Einstellungen und offene Vorschläge gelöscht. Die zuletzt reservierte Woche bleibt zur Kostenbegrenzung gespeichert. Bereits gestartete Anfragen können Kosten verursachen.

## KI-Studio und Shorts

Im **Studio** kannst du ein Thema und Markenvorgaben eingeben oder eine gespeicherte Idee als Briefing öffnen. Danach bearbeitest du die Szenen und prüfst die Captions je Kanal. Die Vorschau kombiniert Text, eigene Bilder oder Videoclips und eine optionale Tonspur. Das Studio rendert Hochkantvideos mit 720 × 1280 Pixeln und bis zu 60 Sekunden im geöffneten Browser. Es lädt je nach Browser MP4 oder WebM herunter und speichert das Ergebnis auf Wunsch als normalen Entwurf. Die Weiterbearbeitung und Freigabe erfolgen in Takt. Für YouTube Shorts kannst du die heruntergeladene Datei im bestehenden YouTube-Upload verwenden.

Mit **KI** im Beitragseditor erstellst oder überarbeitest du Texte, ergänzt Hashtags und kopierst Vorschläge für erste Kommentare oder Antworten. Unter **Statistik → KI-Analyse** kann das Studio die ausgewählten Planungszahlen übernehmen. Unter **Statistik → Beitragsleistung → KI-Analyse** übergibst du die von Meta gelieferten Kennzahlen. Du kannst auch eigene Kennzahlen einfügen.

### Persönlicher OpenAI-Zugang

Im gehosteten Takt öffnest du **Einstellungen → OpenAI** oder das Zahnrad in **KI**. Trage dort deinen [Projekt-Schlüssel](https://platform.openai.com/api-keys) ein. **Prüfen & verbinden** fragt die Modellliste ab. Das Projekt braucht Leserechte für die Modellliste und Zugriff auf die genutzten APIs. Die Modellliste garantiert weder Guthaben noch die Freigabe für jeden Auftrag. OpenAI rechnet die Nutzung über dein API-Projekt ab.

- Im Beitragseditor übernimmt **KI-Bild** den Text als bearbeitbare Bildidee. Wähle Format und Qualität, prüfe das Motiv und ergänze den Alternativtext. **Bild hinzufügen** hängt es an die vorhandenen Bilder an. Speichere den Entwurf, damit die Medien dauerhaft verfügbar bleiben.
- **KI** in der Navigation oder **Strg/⌘ + Umschalt + K** öffnet Text, Bild, Stimme und Transkript. Beim Erstellen gehen der sichtbare Auftrag, das ausgewählte Material und gegebenenfalls der Markenstil an OpenAI. Die Bildbeschreibung übermittelt das Bild erst auf Anfrage. Transkripte unterstützen Audiodateien bis 20 MiB.
- Für Shorts erzeugt das Studio ein Storyboard und auf Wunsch Szenenbilder. Über **Marke und Medien → KI-Stimme** kannst du den Sprechtext bearbeiten, anhören und als Tonspur übernehmen. Kennzeichne die synthetische Stimme bei Veröffentlichung. Das Video entsteht im Browser.
- Du kannst den Schlüssel ersetzen, unterstützte Modelle auswählen, deinen Markenstil unter **KI-Wissen** speichern oder das Profil in Takt löschen. Einen Schlüssel kannst du bei OpenAI widerrufen. Kein KI-Auftrag löst eine Veröffentlichung aus.

Für den Betrieb braucht der HTTPS-Worker eine vertrauenswürdige Kontokennung, die Datenbankmigration `0037_openai_profiles` und das Server-Secret `TAKT_AI_VAULT_KEY` mit 32 zufälligen Bytes in Base64. Erzeuge es einmalig in einer geschützten Umgebung und sichere es getrennt von der Datenbank. Ein Austausch ohne Migration macht vorhandene Profile unlesbar. Die Anwendung verschlüsselt je Konto und Version per AES-GCM. Sie liefert keine gespeicherten API-Schlüssel an den Browser zurück. Ein persönliches Profil hat Vorrang vor der folgenden Serverkonfiguration.

### KI-Wissen nach Marke

Unter **KI-Wissen → Dokumente → Web & GitHub** kannst du bis zu zwölf öffentliche HTTPS-Adressen gleichzeitig prüfen. Setze jede Adresse in eine eigene Zeile. Für GitHub genügt die Projektadresse, um die README zu laden. **Release ergänzen** fügt einen Link zur neuesten stabilen Veröffentlichung hinzu. Einzelne Markdown- und Textdateien lassen sich über GitHub-Links im Format `/blob/main/docs/start.md` laden. Private Repositories und Adressen mit Anmeldedaten oder Abfrageparametern werden nicht unterstützt.

Öffne in der Vorschau die gewünschte Quelle, bearbeite bei Bedarf Titel und Text und übernimm die Auswahl. Bestehende Dokumente werden beim Mehrfachimport nur nach Auswahl und Bestätigung ersetzt. Takt lädt pro Dokument bis zu 12.000 Zeichen und speichert insgesamt bis zu 48.000 Dokumentzeichen je Marke. Wähle **Für KI verwenden** pro Dokument und dann **Speichern**. Mit **Quellen prüfen** kannst du später Änderungen vergleichen. Ersetzte Dokumente benötigen eine neue KI-Freigabe.

Unter **KI-Wissen → + Marke** legst du Notizen, Dokumente, Stil und Glossar an. Älteres Wissen bleibt **Nicht zugeordnet**, bis du es beim Anlegen bewusst übernimmst. Den bisherigen kontoweiten Stil kannst du in den OpenAI-Einstellungen kopieren.

Wähle die Marke neben **Kanäle** oder direkt im KI-Werkzeug. Für Text und Bild nutzt Takt die aktiven Quellen dieser Marke. Auf Wunsch fließen bis zu fünf nach der Zuordnung bestätigte Beiträge als Stilbeispiele ein. Für Stimme und Transkript nutzt Takt das Glossar, für Bildbeschreibungen kein gespeichertes Wissen. **Ohne Markenwissen** schaltet die Wissensquellen aus.

Der Betrieb benötigt die Migration `0038_ai_knowledge`. Takt prüft die gespeicherte Zuordnung beim Öffnen eines Beitrags und verschlüsselt Notizen und Zuordnungen je Konto und Site.

### Eigenes KI-Modell

Hinterlege die Konfiguration auf dem gehosteten Planer-Worker oder in der Umgebung von `npm run dev`. Bei deaktivierter KI kannst du Szenen und Captions manuell erstellen und rendern.

| Variable | Wert |
| --- | --- |
| `TAKT_AI_BASE_URL` | Serveradresse einer OpenAI-kompatiblen API, etwa `https://api.openai.com/v1` |
| `TAKT_AI_MODEL` | Modell für Chat Completions und strukturierte Entwürfe |
| `TAKT_AI_API_KEY` | API-Schlüssel des Modellanbieters als Server-Secret |
| `TAKT_AI_IMAGE_MODEL` | Optionales Bildmodell mit `/images/generations` für PNG-Szenenbilder |

Der lokale Entwicklungsserver unterstützt auch `http://127.0.0.1:11434/v1` für Ollama mit dem dort installierten Modell. Bei einem schlüssellosen lokalen Modell kann `TAKT_AI_API_KEY` leer bleiben. Das Studio sendet Briefings und Texte erst beim Auslösen einer KI-Anfrage. Eigene Bild-, Video- und Audiodateien rendert der Browser lokal.

### MCP für Beiträge und Shorts

[Anmeldung, Werkzeuge und Beispiele](docs/mcp.md) · Der private Sites-Server bietet unter `/mcp` kanalübergreifende Entwürfe, Kalendertermine, Medien und Sammelimporte. In Takt findest du Adresse und Datei-Upload unter **Einstellungen → MCP & API**. Die Freigabe bleibt im Planer.

### Coding-Agenten und wiederkehrende Shorts

Richte die [Automations-API](#automations-api) ein und übergib `TAKT_API_URL`, `TAKT_API_TOKEN` und `TAKT_STUDIO_ROOT` an deinen lokalen Prozess. Das Projektverzeichnis begrenzt, welche Dateien übergeben werden können.

- Starte `node scripts/studio-mcp.mjs` als lokalen MCP-Server in deinem Coding-Agenten. `list_channels` zeigt zulässige Ziele, `deliver_short` übergibt gerenderte Videos, Bildreihen oder Text als Entwurf, und `get_post_status` liest den Beleg. Der Agent kann seine eigenen Render-Skripte im Projekt verwenden.
- Mit **Rezept exportieren** übernimmst du Thema, Markenvorgaben, Dauer und Kanäle in eine JSON-Datei. Passe bei Bedarf `days` (`mon` bis `sun`), `time`, `timezone` und `count` (1 bis 10) an. `images` und `audio` können lokale Projektdateien für das Rendering vorgeben.
- Für wiederkehrende Entwürfe führe `node scripts/studio-recipes.mjs rezept.json` regelmäßig über deinen lokalen Aufgabenplaner aus. Der Lauf verwendet FFmpeg mit `drawtext` und `libx264` sowie die KI-Konfiguration für Text. `--now` führt das Tagesrezept sofort aus. Storyboards, MP4s und Belege unter `.takt-studio/` werden beim Wiederholen desselben Tages wiederverwendet.
- Nach einem Prozessabsturz enthält `.run.lock` im betroffenen Tagesordner die Prozess-ID. Sobald dieser Prozess beendet ist, kannst du die Sperrdatei entfernen und den Lauf fortsetzen.

Die Werkzeuge übergeben Entwürfe zur Prüfung. Über MCP kannst du auch Kalendertermine ohne automatischen Versand reservieren. [Publit.si Studio-Referenz](https://publit.si/docs/guide/studio) · [MCP-Transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)

## Konten verbinden

Öffne **Verbindungen → Anmelden** und wähle den gewünschten Dienst. Bestätige den Zugriff beim Anbieter. Takt prüft das zurückgegebene Konto und speichert die Freigabe verschlüsselt auf dem Server. Die Anmeldung veröffentlicht nichts.

- **Verbunden** zeigt bestätigte Konten. Bei einem reinen Profilzugriff ist für Beiträge noch eine separate Freigabe nötig.
- **Prüfen** zeigt abgelaufene Zugriffe, eine offene Seitenauswahl, fehlenden Medienspeicher und nicht erreichbare Dienste. Du kannst direkt in der Zeile die Verbindung erneuern oder den Status prüfen.
- **Alle** enthält auch die manuelle Übergabe und die Einrichtung. Eine gemeinsame Facebook- und Instagram-Anmeldung zählt als eine Verbindung.

Unter **Verbindungen → Einrichtung** (Zahnrad) siehst du für jeden der elf Dienste, ob du dich anmelden kannst, ob Rechte fehlen oder ob der Versand bereits freigegeben ist. **Zum Konto** führt zur passenden Aktion. Für die einmalige Registrierung findest du dort auch die [Rückkehradressen und Servereinstellungen](docs/konten-check.md#einrichtung-im-planer).

Im gehosteten **Editor** siehst du die Freigabe und, sofern verfügbar, den Kontonamen direkt am Kanal. Mit **Verbundene hinzufügen** ergänzt du alle weiteren Kanäle mit aktiver Versand- oder Uploadfreigabe. Deine bisherige Auswahl und deine Textvarianten bleiben erhalten.

**Direkt beim Schreiben verbinden** geht bei Facebook, Instagram, LinkedIn, YouTube, Threads, TikTok, Pinterest, Reddit und Bluesky. Wähle die Kanäle und füge bei Bedarf das passende Bild oder Video hinzu. Bei mehreren Kanälen öffne den Textreiter des Kontos, das du verbinden möchtest. Bei eingerichtetem Versand erscheint etwa **Speichern & mit Instagram verbinden**. Mit Termin beginnt die Schaltfläche mit **Planen**. Takt speichert zuerst den ganzen Beitrag mit allen Varianten. Nur für den gewählten Kanal startet die Anmeldung. Nach der Zustimmung beim Anbieter kannst du genau diese Fassung prüfen. Die Anmeldung allein löst keinen Versand aus.

Zeigt die Queue **Konto einrichten**, **Nur Profil** oder **Speicher fehlt**, öffnet die Schaltfläche das betroffene Konto. Über das Kopiersymbol bleibt die manuelle Übergabe möglich. Bei **Speicher fehlt** kannst du weiter planen. Lass den [Medienspeicher prüfen](docs/konten-check.md#medienspeicher) und aktualisiere danach den Status. Die Kontoverbindung bleibt erhalten.

Wähle im **Editor** die Kanäle und schreibe deinen Beitrag. **Zum Versand** speichert einen Entwurf. Mit Datum und Uhrzeit speichert **Planen & prüfen** den Termin.

- Für ein verbundenes Konto öffnet Takt nach dem Speichern direkt die passende Versand- oder Uploadprüfung, sofern die Freigabe und das Beitragsformat passen.
- Für einen Entwurf mit zwei bis fünf verbundenen Konten öffnet **Zum Versand** die gemeinsame Vorschau für Facebook, Instagram, LinkedIn, Threads und Pinterest. Wähle die Ziele und bestätige mit **Jetzt veröffentlichen**. Instagram benötigt nach der Verarbeitung eine weitere Bestätigung im Beleg. [Sofortversand und Belege](docs/manuelle-kanaluebergabe.md#sofortversand-für-mehrere-kanäle)
- Bei einem Termin für zwei bis fünf geeignete Kanäle öffnet **Planen & prüfen** direkt die gemeinsame Vorschau. Fehlen noch Anmeldungen, zeigt Takt vorher die passenden Konten.
- Fehlt eine Freigabe oder ändert sich der gespeicherte Stand, findest du den Beitrag in der **Queue**. Dort kannst du auch einzelne Ziele prüfen.
- Bei **Mastodon** kannst du das Profil und anschließend den Schreibzugriff direkt aus dem Editor einrichten. Für ein bereits bestätigtes Profil öffnet Takt gleich die Prüfung des Schreibzugriffs.
- Ist **X** das einzige Ziel eines reinen Textentwurfs, wählst du **Speichern & Text in X öffnen**. X erhält den Text über die URL. Erst auf X entscheidest du, ob du ihn veröffentlichst. [X ohne API-Kosten](docs/x-login.md)

Erst deine Bestätigung in der jeweiligen Vorschau startet den Versand, den Upload oder den Terminauftrag.

Bei Facebook, Instagram, LinkedIn, Threads und Pinterest kannst du einen Termin in der Versandvorschau freigeben. Dafür braucht Takt mindestens eine Minute Vorlauf, einen Termin innerhalb der nächsten 30 Tage, einen aktiven Zeitdienst und eine bis nach dem Termin gültige Kontofreigabe. Bei einem Hindernis zeigt die Vorschau den Grund und führt zurück zum betroffenen Beitrag. Die Queue kennzeichnet Kanäle ohne automatischen Versand mit **Kein Terminversand**.

Fehlen für einen gemeinsamen Termin noch Anmeldungen, zeigt **Queue → Alle Kanäle** zum Beispiel **2 Konten verbinden**. Wähle selbst, mit welchem Dienst du beginnst. Nach jeder Anmeldung siehst du die übrigen Konten. Sind alle bereit, öffnet Takt die gemeinsame Vorschau. Die Rückkehr funktioniert pro Anmeldung fünf Minuten lang im selben Tab, solange der Termin unverändert ist.

Ab zwei passenden Varianten für Facebook, Instagram, LinkedIn, Threads oder Pinterest kannst du die **Kanäle gemeinsam prüfen**. Wähle die öffentliche Pinnwand für Pinterest direkt in der Vorschau. Gibt es genau eine passende Pinnwand, wählt Takt sie vor. Prüfe die Zielkonten, Texte und Medien. Wähle bei Bedarf einzelne Kanäle ab und bestätige mit **Termin freigeben**. Jeder ausgewählte Kanal erhält einen eigenen Auftrag und Beleg. [Ablauf und offene Bestätigungen](docs/manuelle-kanaluebergabe.md#mehrere-kanäle-gemeinsam-prüfen)

Für ein bereits verbundenes Konto kannst du unter **Verbindungen** mit dem Stift oder **Beitrag erstellen** beginnen. Bei einer gemeinsamen Facebook- und Instagram-Verbindung wählst du das jeweilige Netzwerksymbol. Der Kanal ist im Editor bereits ausgewählt.

**Für einen gespeicherten Beitrag** wählst du in der Queue **Verbinden & prüfen**. Melde dich beim Anbieter an und erlaube den Zugriff. Takt öffnet anschließend dieselbe gespeicherte Kanalvariante zur Prüfung. Bei Instagram zeigt die Schaltfläche, ob du dich direkt oder über Facebook anmeldest. Das funktioniert bei eingerichteter Versandfreigabe für Facebook, Instagram, LinkedIn, YouTube, Bluesky, Threads, Pinterest, Reddit und TikTok. [Anmeldung und Rückkehr zum Beitrag](docs/manuelle-kanaluebergabe.md)

Nach einem Anmeldeabbruch kannst du über **Zurück zum Beitrag** in die Queue wechseln. Bei den neun genannten Diensten kannst du die Anmeldung auch direkt wiederholen. [Mastodon](docs/mastodon-login.md) bietet einen zweiten Versuch an, wenn kanoa.de den Abbruch eindeutig bestätigt hat. Schließt du sie im selben Tab innerhalb der ursprünglichen fünf Minuten ab, öffnet Takt die unveränderte Kanalvariante zur Prüfung. Die Anmeldung allein gibt keinen Versand frei.

Bei Mastodon kannst du nach dem Profil-Login direkt **Schreibzugriff einrichten** wählen. Aus der Queue führt **Versand prüfen** durch die getrennten Freigaben für Profil und Beiträge auf kanoa.de. Nach der Schreibfreigabe lädt Takt den unveränderten Kanaltext mit der Sichtbarkeit **Nur Follower**. Bei X öffnet **Text in X öffnen** direkt den kostenlosen Editor des Anbieters.

| Dienst | Anmeldung und Kontotyp | Versand nach Freischaltung |
| --- | --- | --- |
| [Facebook](#facebook-und-instagram-einrichten) | Facebook Login, automatische Auswahl bei einer passenden Seite | Text, Bild oder Reel, sofort oder geplant |
| [Instagram](docs/instagram-login.md) | Business oder Creator direkt bei Instagram oder über eine verknüpfte Facebook-Seite | Bild und Reel, sofort oder geplant |
| [Bluesky](docs/bluesky-login.md) | Von Bluesky gehostetes Konto | Text und bis zu vier Bilder |
| [YouTube](docs/youtube-login.md) | Kanal beim ersten Google-Login wählen oder einen fest vorgegebenen Kanal verwenden | Video, Titel und Beschreibung aus der Queue übernehmen, Upload separat freigeben |
| [Mastodon](docs/mastodon-login.md) | Profil bei kanoa.de | Text nach zusätzlicher Schreibfreigabe |
| [LinkedIn](docs/linkedin-login.md) | Profil oder getrennt freigegebene Unternehmensseite | Text und Bild, MP4-Video für Seiten |
| [Threads](docs/social-providers.md#threads-direkt-veröffentlichen) | Profil mit optionaler Schreibfreigabe | Text, sofort oder geplant |
| [X](docs/x-login.md) | Im X-Editor anmelden. Optionale Profilprüfung per API nach Kostenfreigabe | Text vorausfüllen und bei X bestätigen |
| [Pinterest](docs/pinterest-login.md) | Profil mit optionaler Freigabe für Pinnwände und Pins | Bild auf eigener öffentlicher Pinnwand, sofort oder geplant |
| [Reddit](docs/reddit-login.md) | Profil oder zusätzlich Schreibzugriff | Titel und optionaler Text mit Regeln und Flair, nach Bestätigung |
| [TikTok](docs/tiktok-login.md) | TikTok Login mit optionaler Upload-Freigabe | Video ins Postfach, Abschluss in TikTok |

**Einmalig für den Betreiber** müssen die gehosteten Datenbankmigrationen bis einschließlich `0033_mastodon_planner_receipts` in Reihenfolge angewendet werden. Für jeden gewünschten Dienst müssen die verlinkten Einstellungen, Schlüssel und Anbieterfreigaben vorliegen. Kontoverbindungen laufen über den authentifizierten Planer-Worker. Richte auf dem Scheduler und dem API-Worker nur die für ihre Aufgaben benötigten Zugriffe ein. Der lokale Entwicklungsserver unterstützt diese Anmeldungen nicht.

### Neue Installation vorbereiten

Mit `npm run setup:accounts -- --origin https://planner.example --site meine-site --out .dev.vars.neu instagram facebook` erstellst du eine [private Vorlage für die gewählten Anbieter](docs/konten-check.md#private-vorlage-für-eine-neue-installation). Sie enthält bereits die passenden Rückkehradressen und zufällige Schlüssel. Ersetze die Beispieldomain und Site-ID vor dem Aufruf. Ergänze danach die Zugangsdaten und prüfe die Vorlage mit `npm run check:setup -- --file .dev.vars.neu instagram facebook`. Bei einer **bestehenden Installation** behältst du die bisherigen Schlüssel und verwendest den folgenden Check.

### Einrichtung lokal prüfen

Für die Registrierung der Anbieter-Apps kannst du die Rückkehradressen vorab erzeugen. Ersetze die Beispieldomain durch den HTTPS-Ursprung deines Planers. Für die strengere Versandprüfung im zweiten Beispiel benötigst du eine ausgefüllte `.dev.vars` mit aktiven Versandfreigaben.

```sh
npm run check:setup -- --callbacks https://planner.example facebook instagram
npm run check:setup -- --file .dev.vars --require-delivery facebook instagram
```

Der zweite Befehl prüft die Worker-Einstellungen mit leerem lokalem Speicher. Ohne Kanalauswahl prüft er alle elf Dienste. Er gibt die Namen fehlender Einstellungen aus und unterscheidet Anmeldung, Upload und Versand. Eine tatsächliche Kontoverbindung und Freigabe beim Anbieter stehen separat an. [Einrichtungscheck und Ergebnisse](docs/konten-check.md)

## Facebook und Instagram einrichten

Wähle im gehosteten Planer **Verbindungen → Mit Facebook verbinden** und erteile die Berechtigungen bei Facebook. Takt übernimmt eine einzelne passende Seite automatisch. Bei mehreren Seiten wählst du die gewünschte Seite und siehst das verknüpfte Instagram-Profikonto direkt daneben. Ab acht Seiten kannst du nach Namen oder Instagram-Konto suchen. Die Auswahl ist bis fünf Minuten nach Beginn der Anmeldung gültig und lässt sich im selben Browser wieder öffnen. Du brauchst weder Seiten-IDs noch Zugangstoken einzugeben.

Wenn Meta die Gültigkeit bestätigt und keine feste Tokenlaufzeit angibt, begrenzt Takt diese Verbindung lokal auf 30 Tage. Frühere Fristen für den Datenzugriff oder die Seite gelten weiterhin. Meta kann die Freigabe jederzeit widerrufen.

**Instagram hinzufügen** erscheint bei einer bereits verbundenen Facebook-Seite, wenn die automatische Seitenerkennung und der Instagram-Versand aktiv sind. Du findest die Aktion unter **Verbindungen** und bei passenden Instagram-Entwürfen direkt in der **Queue**. Melde dich mit demselben Facebook-Konto an und erlaube den Zugriff auf das verknüpfte Instagram-Profikonto. Bei mehreren Seiten prüft Takt nur die bisherige Seite. Bei Abbruch oder einer abweichenden Freigabe behält Takt die gespeicherte Facebook-Verbindung. Bereits freigegebene Facebook-Aufträge haben Vorrang. Nach dem Versand oder dem Stornieren eines offenen Termins kannst du den Kontostatus aktualisieren und Instagram hinzufügen.

Über Facebook kannst du ein verknüpftes Instagram-Profikonto mitverwenden. Bei aktiviertem [Instagram Login](docs/instagram-login.md) verbindest du dein Profikonto unabhängig von Facebook. Das Instagram-Kommentarpostfach benötigt die Verbindung über Facebook. Bei einer reinen Facebook-Freigabe bleibt die Seite auch ohne Instagram nutzbar. Ein zuvor geöffneter Beitrag wird nach der Rückkehr im selben Tab erneut aus dem Planer geladen, sofern die Version noch stimmt und der Browser Sitzungsspeicher erlaubt. Die Kontoverbindung veröffentlicht nichts.

Die **Manuelle Übergabe** in der Inhaltsübersicht übernimmt auf Wunsch eine gespeicherte Kanalvariante in die Versandansicht. Die Vorschau und beide Versandfreigaben erfolgen dort. Takt versendet Facebook-Seitenbeiträge mit bis zu 5.000 Zeichen und optional einem JPG oder PNG. Längere Texte lassen sich manuell übergeben. Instagram unterstützt einen Feed-Beitrag mit einem JPG oder ein Reel mit einem MP4. Takt erlaubt ein Bild bis 8 MiB oder ein Reel bis 8 MiB aus der eigenen Medienbibliothek. Verwende für ein Reel vorzugsweise ein vertikales MP4 mit H.264. Meta prüft bei der Medienverarbeitung seine Bild- und Videovorgaben. Beiträge im Kalender haben weiterhin einen eigenen Planungsstatus.

1. Wende die gehosteten Datenbankmigrationen an, einschließlich `0013_meta_oauth`, `0014_meta_publications`, `0020_meta_reels` und `0024_meta_oauth_targets`. Der Worker braucht seine bestehende `DB`-Bindung und für Medien die `BUCKET`-Bindung.
2. Erstelle in Meta eine **Facebook Login for Business**-Konfiguration für User Access Tokens. Hinterlege die genaue HTTPS-Rückrufadresse `https://<planer-domain>/api/providers/meta/oauth/callback`. Das verbindende Konto braucht das Recht `CREATE_CONTENT` für die gewünschte Facebook-Seite. Für Instagram braucht diese Seite ein verknüpftes Profikonto.
3. Lege serverseitig `TAKT_META_ENABLED=true` und `TAKT_META_CONFIGURATION` als JSON-Objekt mit `siteId`, `siteOrigin`, `appId`, `loginConfigId`, `appConfigVersion`, `apiVersion` und `redirectUri` an. `siteOrigin` ist der genaue HTTPS-Origin ohne abschließenden Schrägstrich. Graph API v25.0, v26.0 und v27.0 werden unterstützt. Lass für die automatische Auswahl `pageId` und `instagramAccountId` beide weg. Bestehende Installationen mit fester Zuordnung behalten beide Felder bei, für Facebook allein mit `instagramAccountId: null`. Beim Wechsel auf automatische Auswahl müssen die beteiligten Worker dieselbe Konfiguration nutzen. Verbinde die Konten erneut und prüfe ausstehende Terminfreigaben, da die alte Verbindung fest an ihre Ziel-IDs gebunden ist.
4. Hinterlege `TAKT_META_APP_SECRET` und `TAKT_META_KEYRING_JSON` als Worker-Secrets. Für den Schlüsselbund erfordert Takt `{"activeKeyId":"current","keys":{"current":"<Base64-kodierter AES-256-Schlüssel>"}}`. Die App benötigt `pages_show_list`, `pages_read_engagement` und `pages_manage_posts`. Für Instagram kommen `instagram_basic` und `instagram_content_publish` hinzu. In Meta gelten App Review und Advanced Access entsprechend den Konten, die Takt verbinden sollen.
5. Aktiviere den manuellen Versand mit `TAKT_META_PUBLISHING_ENABLED=true`. Instagram bezieht JPGs und MP4s über einen befristeten HTTPS-Link unter `/api/providers/meta/media/`. Jede Freigabe gilt 30 Minuten lang für genau eine geprüfte Datei. Bei privaten Sites liefert der öffentliche Medienpfad des API-Workers Bilder und Reels aus. Setze `TAKT_AUTOMATION_API_ORIGIN` auf Planer, Scheduler und API-Worker. Hinterlege auf dem API-Worker die zum Auftrag passende `TAKT_AUTOMATION_OWNER_ID` und `TAKT_AUTOMATION_SITE_ORIGIN`. Bei mehreren Arbeitsbereichen kannst du den Relay auf Planer und Scheduler mit derselben `TAKT_AUTOMATION_OWNER_ID` auf den passenden Arbeitsbereich begrenzen. Prüfe, dass Meta das Medium ohne Anmeldung abrufen kann, und setze anschließend `TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED=true` für die beteiligten Worker.

[Facebook Login for Business](https://developers.facebook.com/documentation/facebook-login/facebook-login-for-business/) · [Pages API](https://developers.facebook.com/documentation/pages-api/posts) · [Instagram Content Publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing)

### Optionaler Cloud-Versand

Der private Cloud-Timer ist für einen einzelnen Eigentümer hinter einem authentifizierenden Sites Dispatch vorgesehen. `TAKT_CLOUD_QUEUE_MINUTES` muss zum tatsächlich eingerichteten Intervall passen. Ein gesetzter Wert startet keinen Zeitgeber. Nur bereits freigegebene Aufträge für die hinterlegte Site und den Betreiber kommen infrage. Für LinkedIn sind das ausschließlich Unternehmensseiten. Den Dienstaufruf `/api/cloud/tick` nur hinter der vorgelagerten Dienstauthentifizierung betreiben und bei einem frei erreichbaren Worker den Cloud-Timer deaktiviert lassen.

Bei aktivierter nativer Terminplanung übergibt Takt neue Facebook-Reels mit dem gewählten UTC-Zeitpunkt direkt an Meta. Nach der Übergabe verwaltet Meta den Termin. Prüfe bei einer Änderung oder Stornierung den Status bei Facebook.

## Beitragsleistung

Unter **Statistik → Beitragsleistung** zeigt Takt die aktuellen Reaktionen und Kommentare von Facebook und Instagram sowie die von Facebook gelieferten Teilungszahlen. Wähle die Plattform und einen Zeitraum von 7, 30 oder 90 Tagen. Der Zeitraum grenzt nach dem Bestätigungsdatum ein und zeigt bis zu 20 Beiträge des verbundenen Kontos. Ein Gedankenstrich steht für einen von Meta nicht gelieferten Wert. **KI-Analyse** übernimmt die Zahlen zur Prüfung ins Studio.

Die Auswertung verwendet die bestehende Meta-Verbindung und serverseitig bestätigte Veröffentlichungsbelege ab `0016_meta_publication_history`. Dafür werden keine neuen Veröffentlichungen ausgelöst. [Meta Graph API für Seitenbeiträge](https://developers.facebook.com/docs/graph-api/reference/page-post/) · [Instagram Media](https://developers.facebook.com/docs/instagram-platform/reference/instagram-media/)

## Kommentar-Postfach

Unter **Statistik → Kommentare** liest du Facebook- und Instagram-Kommentare zu den bis zu zwölf neuesten bestätigten Beiträgen der letzten 90 Tage. Öffne **Verlauf**, um Antworten auf einen Kommentar zu lesen. **KI-Entwurf** übernimmt den Kommentartext und den Beitragsauszug erst beim Klick an das eingerichtete KI-Modell. Prüfe den Vorschlag im Textfeld und sende ihn mit **Antwort senden** öffentlich an Meta. Bei unklarem Versand zeigt das Postfach einen Prüfhinweis. Die Antwort mit demselben Text an denselben Kommentar erhält denselben Versandbeleg.

Mit `TAKT_META_PAGE_INBOX_ENABLED=true` erhält die Facebook-Seite ein Postfach und direkte Antworten am Versandbeleg. Takt prüft die bestehende Verbindung, die bestätigte Veröffentlichung und die Antwortmöglichkeit bei Meta vor dem Senden. Antworten benötigen `TAKT_META_PUBLISHING_ENABLED=true`, Migration 0021 und die passende Seitenfreigabe bei Meta (`pages_manage_engagement`, gegebenenfalls `pages_read_user_content` und die Seitenaufgabe MODERATE). Das Aktivieren des Postfachs ändert die bestehende Anmeldung nicht.

Wähle im Postfach Facebook, Instagram oder LinkedIn (Unternehmensseiten) und aktiviere **Benachrichtigen** für den gewünschten Kanal. Jeder Kanal benötigt eine bestehende Verbindung mit Kommentarzugriff. Bei geöffnetem Planer, Postfach oder Meta-Beleg prüft Takt ungefähr jede Minute die sichtbaren Hauptkommentare der jüngsten bestätigten Beiträge. Der Browser kann Hintergrundtabs pausieren. Hinweise erscheinen in Takt und mit Freigabe zusätzlich als Browserbenachrichtigung ohne Kommentartext. Bei geschlossenem Takt gibt es keinen Hintergrundversand.

**Nur neue** filtert die seit Aktivierung erkannten Kommentare. **Als gelesen markieren** gilt für die sichtbaren Treffer im gewählten Kanal, auch bei einer Suche. Der Browser speichert lokal pro Kanal Zeitstempel und Lesestatus mit bis zu 512 gehashten Kennungen. Namen und Texte werden dafür nicht gespeichert. Ausschalten entfernt diesen lokalen Stand. Die bisherige Facebook-Einstellung bleibt gültig.

Facebook-Belege mit Link und ohne hochgeladenes Bild fragen das Vorschaubild bei Meta ab. Für eine eigene Startseite kann der Betreiber zusätzlich `TAKT_LINK_PREVIEW_ORIGIN` auf deren HTTPS-Ursprung ohne abschließenden Schrägstrich setzen. Takt liest bei Bedarf das aktuelle Open-Graph-Bild der Startseite vom selben Ursprung. Dies ist eine Linkvorschau, kein nachträglicher Foto-Upload.

Für den reinen Lesezugriff im Facebook-Versandbeleg genügt auf Takt-Seite `TAKT_META_RECEIPT_COMMENTS_ENABLED=true`. Der Abruf setzt den aktiven Seitenzugriff und einen bestätigten Versand voraus. Bei fehlenden Leserechten ergänze `pages_read_user_content` in Facebook Login for Business und autorisiere die Seite erneut. Unter **Versandverlauf → Beitrag ansehen** zeigt Takt den gespeicherten Versandstand mit Text und Medium. Bei einer verbundenen Facebook-Seite lädt Takt zusätzlich den aktuellen Text von Facebook. Über **Text bearbeiten → Auf Facebook aktualisieren** kannst du den Text eines von Takt veröffentlichten Facebook-Seitenbeitrags ändern, sofern Meta das erlaubt. Takt prüft vorab die Version, sendet ausschließlich das Feld `message` an die bestehende Beitrags-ID und liest den Text zur Bestätigung erneut. Falls Facebook noch den alten Text liefert, wiederholt Takt nur das Lesen. Bei einer Abweichung bleibt der Entwurf im Dialog erhalten. „Live-Text prüfen“ liest erneut, ohne etwas zu veröffentlichen. Der ursprüngliche Versandbeleg und die Planung bleiben unverändert. Ohne Live-Zugriff zeigt Takt den gespeicherten Stand. Instagram und der Austausch von Medien sind von der Bearbeitung ausgenommen. Kommentare werden beim Öffnen und bei „Status abrufen“ neu geladen. „Mehr Kommentare“ lädt jeweils bis zu zwölf weitere Einträge, sofern Meta einen Cursor liefert.

Wende `0021_meta_comment_replies` an und aktiviere `TAKT_META_COMMENTS_ENABLED=true` auf allen Workern, die dieselbe Meta-Verbindung verwenden. Ergänze in Facebook Login for Business `pages_read_user_content` und `pages_manage_engagement`, für Instagram zusätzlich `instagram_manage_comments`. Das Facebook-Konto benötigt die Seitenaufgabe `MODERATE`. Metas Plattformvorgaben sehen je nach Art der Instagram-Seitenzuweisung zusätzliche Berechtigungen vor. Autorisiere das Konto mit diesen Rechten erneut. Vorherige Terminfreigaben verweisen auf die bisherige Verbindung. Prüfe nach der erneuten Autorisierung die noch fälligen Aufträge im Versandverlauf. Der Antwortversand verwendet `TAKT_META_PUBLISHING_ENABLED=true`. [Facebook-Kommentare](https://developers.facebook.com/docs/graph-api/reference/object/comments/) · [Instagram-Kommentare](https://developers.facebook.com/documentation/instagram-platform/comment-moderation)

## Bluesky und weitere Kanäle

Im Bluesky-Versand kannst du dich direkt mit deinem Konto anmelden und einen Beitrag mit bis zu vier Bildern vorbereiten. Aus der Queue führt **Versand prüfen** direkt zur Vorschau der gespeicherten Bluesky-Variante. Bilder erscheinen mit ihren Alternativtexten. URLs im Begleittext werden anklickbar. Der Versandverlauf verlinkt auf den bestätigten Beitrag. [Mit Bluesky verbinden](docs/bluesky-login.md) · [Bestehende Konfiguration mit App-Passwort](docs/bluesky.md)

Für **[Pinterest](docs/pinterest-login.md)** öffnest du den Versand über **Verbindungen** oder über **Versand prüfen** in der Queue. Wähle eine eigene öffentliche Pinnwand, prüfe das Bild und ergänze bei Bedarf Titel, Alternativtext und Link. Ein geplanter Pin lässt sich bis zum Versand im Verlauf stoppen. Der Beleg verlinkt auf den veröffentlichten Pin.

Bei **[X](docs/x-login.md)** öffnet **Text in X öffnen** die gespeicherte Textvariante im offiziellen Editor. Das geht ohne API-Schlüssel. Bei **[YouTube](docs/youtube-login.md)** führt **Upload prüfen** direkt zum Video, einschließlich Titel und Beschreibung. Die Queue zeigt die vom Planer gespeicherten Termine an. Der Upload startet erst nach deiner Freigabe.

Für **[Reddit](docs/reddit-login.md)** öffnet **Versand prüfen** den gespeicherten Titel und den Kanaltext. Wähle die Community, beachte ihre Regeln und prüfe den Beitrag vor dem Senden. Für Reddit, Pinterest und TikTok erneuert **Erneuern & prüfen** eine abgelaufene Schreibfreigabe und öffnet direkt die gespeicherte Variante, solange das Erneuerungstoken gültig ist.

Für **[TikTok](docs/tiktok-login.md)** öffnet **Upload prüfen** die Videovorschau. Nach deiner Freigabe erhältst du das Video im TikTok-Postfach. Dort veröffentlichst du es. Die Queue zeigt die Zustellung und die spätere Veröffentlichung getrennt an.

Bei manueller Übergabe kannst du den Kanaltext kopieren, die Dateien herunterladen und nach dem Posten den Link zum Original erfassen. [Manuelle Kanalübergabe](docs/manuelle-kanaluebergabe.md)

Ohne eingerichtete Anbieter-App startet **Verbindungen → Beitrag planen** bei X, TikTok und Reddit den Editor mit diesem Kanal. Nach dem Speichern zeigt die Queue die passende Übergabe. Für YouTube, Pinterest und Reddit erscheint im Editor ein gemeinsames Titelfeld.

## LinkedIn und Threads direkt veröffentlichen

In **Verbindungen → Versand öffnen** erstellst du einen Textbeitrag. Bei einem vorhandenen Entwurf oder Termin wählst du in der Queue **Versand prüfen**. Prüfe den Profilnamen und die Kanalvariante. **Jetzt veröffentlichen** sendet den Beitrag öffentlich. Für gespeicherte Termine steht zusätzlich **Zum Termin veröffentlichen** bereit, wenn die Freigabe über den Termin hinaus gültig ist. LinkedIn unterstützt Bilder und für freigegebene Unternehmensseiten auch MP4-Videos. Prüfe bei Seitenbeiträgen vor der Freigabe den Absender.

- Aktiviere für die gewünschten Dienste [LinkedIn](docs/linkedin-login.md#versand-freischalten) oder [Threads](docs/social-providers.md#threads-direkt-veröffentlichen). Die Kontoanmeldung allein startet keinen Versand.
- Für Termine aktiviere `TAKT_SOCIAL_SCHEDULING_ENABLED=true` auf dem Planer und dem [Scheduler](#meta-versand-zum-kalendertermin). Beide brauchen dieselbe Datenbank und die jeweilige Anbieter-Konfiguration mit übereinstimmender Site-ID, Planer-Adresse und Schlüsselbund. Der gemeinsame Cron-Handler unterstützt den Betrieb ohne Facebook und Instagram. Richte einen Lauf pro Minute ein.
- Takt akzeptiert Termine von einer Minute bis 30 Tage im Voraus, solange der letzte Scheduler-Lauf für den Anbieter höchstens fünf Minuten zurückliegt. Bis zum Versandbeginn kannst du die Freigabe im Versandverlauf stoppen. Bei einem geänderten Ziel, Beitragstext, Medium oder Termin, entzogener Berechtigung oder manueller Bestätigung wird der Auftrag blockiert. Nach zwei Stunden Verspätung verfällt er.
- Öffne bei **Ausgang offen** den Beleg und prüfe das Profil beim Anbieter. Takt wiederholt den öffentlichen Schreibversuch in diesem Fall nicht. Ein bestätigter LinkedIn-Beitrag enthält einen Link zum Original. Die numerische Threads-ID allein ergibt keinen verlässlichen öffentlichen Link.

## Übergaben und Versandbelege

Bei [Mastodon](docs/mastodon-login.md#versandbeleg) führt die Queue nach dem Versand des gespeicherten Textes zum Beleg. Du siehst Konto, Sichtbarkeit und Uhrzeit. Mit **Original öffnen** wechselst du zum veröffentlichten Beitrag. Bei **Ausgang offen** prüfe zuerst das Konto bei kanoa.de. Takt sperrt einen weiteren Versand dieses Planerbeitrags und seine manuelle Bestätigung.

Für neue [YouTube-Uploads aus dem Planer](docs/youtube-login.md#upload-wiederfinden) führt die Queue direkt zum gespeicherten Vorgang. **Versandverlauf → Hochgeladen** zeigt von YouTube angenommene Videos separat. Bei einer geänderten Variante bleibt der frühere Beleg erhalten. Die Sichtbarkeit prüfst du über **Videozustand prüfen**.

Öffne den Kanal in der **Queue** oder in der **Übergabe** der Inhaltsübersicht. Dort kannst du Beitragstext und Alternativtexte kopieren, Bilder prüfen und Mediendateien herunterladen. Nach dem Posten auf der Plattform kannst du die Veröffentlichung für diesen Kanal bestätigen und den Originalbeitrag verlinken. Eine versehentliche Bestätigung kannst du in Takt entfernen.

Der Versandverlauf übernimmt die von Meta gespeicherten Zustände. Wenn Text und Medien beim Versand mit einer gespeicherten Kanalvariante übereinstimmen, erscheint der Beleg beim entsprechenden Planungsbeitrag. Änderungen an einer Variante können den Beleg als frühere Fassung ausweisen. Bei älteren Meta-Belegen kann das Bestätigungsdatum fehlen. Im gehosteten Betrieb braucht der Verlauf die Datenbankmigrationen `0015_manual_publications` und `0016_meta_publication_history`.

[Publit.si-Referenz zur Queue](https://publit.si/de/docs/guide/calendar#queue-title) · [Publit.si-Referenz zu Veröffentlichungsbelegen](https://publit.si/de/docs/guide/backlog#publication-json-title)

## Meta-Versand zum Kalendertermin

Wähle in der Queue **Facebook** oder **Instagram** mit der Aktion **Terminversand prüfen**. **Zum Termin veröffentlichen** gibt die gespeicherte Kanalvariante und Uhrzeit frei. Der Termin muss 1 Minute bis 30 Tage in der Zukunft liegen. In der Queue und im **Versandverlauf** siehst du die Freigabe und das spätere Ergebnis. Bis zum Start der Veröffentlichung kannst du den Auftrag stoppen, bei Instagram auch während der Medienverarbeitung. Änderungen an Termin, wirksamem Kanaltext, Medien oder Kontofreigabe blockieren den Auftrag. Ein Start mit mehr als zwei Stunden Verspätung verfällt.

1. Wende im gehosteten Betrieb `0017_meta_scheduled_publications` an. Aktiviere `TAKT_META_SCHEDULING_ENABLED=true` für den geschützten Planer und für den Scheduler zusätzlich zu den bisherigen Meta-Flags.
2. `npm run build` erzeugt `dist/scheduler/index.js` für einen separaten Cloudflare Worker. Richte dessen Cron Trigger auf `* * * * *` ein. Der Scheduler exportiert ausschließlich das native `scheduled`-Ereignis. Binde dieselbe D1-Datenbank (`DB`), bei Medienbeiträgen denselben R2-Bucket (`BUCKET`) sowie dieselbe Meta-Konfiguration und dieselben Worker-Secrets wie im geschützten Planer.
3. Sobald der Scheduler einen aktuellen Datenbank-Heartbeat geschrieben hat, erscheint die Terminfreigabe. Cloudflare-Previews erhalten keine Cron-Ereignisse. Installationen ohne native Cron-Ereignisse benötigen den separaten Scheduler mit Zugriff auf die genannten Bindungen. Für Instagram gelten weiterhin der öffentliche Medienpfad und `TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED=true` auf beiden Workern.

Facebook sendet der Scheduler zur fälligen UTC-Zeit direkt an die Pages API. Für Instagram erstellt er zunächst den Mediencontainer und prüft beim nächsten Lauf, ob Meta ihn zur Veröffentlichung freigegeben hat. Der Versandverlauf zeigt unklare Provider-Antworten zur Prüfung. [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/) · [Instagram Content Publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing)

## Automations-API

Die Automations-API verwendet denselben Arbeitsbereich wie Takt. API-Beiträge erscheinen im Editor, im Kalender oder bei den Entwürfen. Facebook, Instagram, LinkedIn, Threads und Pinterest nutzen den gemeinsamen Scheduler und Versandverlauf.

Unter **Einstellungen → API → Weitere Kanäle** kannst du Entwürfe und Kalendertermine für alle elf Kanäle zusammenstellen. Das Beispiel zeigt die nötigen Uploads und ordnet Fotos und Videos den passenden Kanälen zu. Beim Wechsel zu **Zum Termin** oder **Sofort** bleibt deine Auswahl erhalten. Takt zeigt dir, welche Ziele du für den automatischen Versand abwählen musst.

| Modus | Wirkung |
| --- | --- |
| `draft` | Als Entwurf speichern |
| `plan` | Zum angegebenen Termin in den Kalender übernehmen |
| `schedule` | Zu einem festgelegten Termin auf den freigeschalteten Kanälen veröffentlichen |
| `publish` | Auf den freigeschalteten Kanälen beim nächsten Scheduler-Lauf veröffentlichen |

### Einrichtung

1. Wende die Datenbankmigrationen in Reihenfolge bis einschließlich `0033_mastodon_planner_receipts` an. `npm run build` erzeugt `dist/automation/index.js`. Veröffentliche dieses Artefakt als eigenen Worker auf einer HTTPS-Domain und binde dieselbe Datenbank `DB` sowie für Medien denselben Bucket `BUCKET`. Der Planer-Worker verwendet Sites Dispatch.
2. Öffne in Takt **Einstellungen → API**. Übernimm die angezeigte Arbeitsbereichs-ID als `TAKT_AUTOMATION_OWNER_ID` und den Planer-Origin als `TAKT_AUTOMATION_SITE_ORIGIN`.
3. Erzeuge einen Schlüssel und hinterlege den ausgegebenen SHA-256-Wert als `TAKT_AUTOMATION_TOKEN_SHA256`. Verwende den ursprünglichen Schlüssel im `Authorization`-Header deiner Automation.

   ```sh
   TAKT_API_TOKEN=$(openssl rand -hex 32)
   printf '%s' "$TAKT_API_TOKEN" | openssl dgst -sha256 -r | cut -d ' ' -f 1
   ```

4. Für `publish` und `schedule` setze `TAKT_AUTOMATION_PUBLISH_ENABLED=true`. Für Facebook oder Instagram braucht der API-Worker dieselbe Konfiguration und dieselben Secrets für die jeweiligen Dienste wie der Planer. Richte den [Scheduler](#meta-versand-zum-kalendertermin) ein und prüfe seine Verbindung.
5. Für Instagram muss Meta das JPEG oder MP4 über einen befristeten HTTPS-Link abrufen können. Bei privaten Planern setze `TAKT_AUTOMATION_API_ORIGIN` auf die exakte HTTPS-Adresse des API-Workers ohne abschließenden Schrägstrich. Hinterlege denselben Wert auf dem API-Worker und dem Scheduler. Der API-Worker liefert die befristeten Medienlinks seiner API-Aufträge aus. Aktiviere nach Prüfung des Abrufs `TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED=true` auf beiden Workern.
6. Für [LinkedIn und Threads](#linkedin-und-threads-direkt-veröffentlichen) oder [Pinterest](docs/pinterest-login.md#bild-pins-per-api) aktiviere auf dem API-Worker zusätzlich `TAKT_SOCIAL_AUTOMATION_ENABLED=true` und `TAKT_SOCIAL_SCHEDULING_ENABLED=true`. Hinterlege für jeden verwendeten Dienst dieselbe App-Konfiguration, den Schlüsselbund und die Anbieterfreigabe wie auf dem Planer und dem Scheduler. `TAKT_AUTOMATION_SITE_ORIGIN` muss mit der Planer-Adresse der jeweiligen Verbindung übereinstimmen. Prüfe `canPublish` je Kanal über `GET /api/v1/channels`. Die Aktivierung erteilt dem Inhaber des API-Schlüssels das Recht, ohne weitere Rückfrage auf den freigegebenen Konten zu veröffentlichen.
7. Für Pinterest schalte den API-Zugriff auf eigene öffentliche Pinnwände und den Versand von Bild-Pins ausdrücklich mit `TAKT_PINTEREST_AUTOMATION_ENABLED=true` auf dem API-Worker frei. Planer, API-Worker und Scheduler benötigen `TAKT_PINTEREST_PUBLISHING_ENABLED=true`, denselben privaten Medienspeicher und die [Pinterest-Konfiguration](docs/pinterest-login.md#einmalige-einrichtung-für-betreiber).

Lokal kannst du `draft`, `plan` und den Upload unter `http://127.0.0.1:3000` testen. Starte dazu `npm run dev` mit `TAKT_AUTOMATION_TOKEN_SHA256` aus Schritt 3.

### Beitragsabruf und Versand

Verwende die Kanal-ID aus `GET /api/v1/channels`. Optional überschreibt `text` in einem Kanaleintrag den gemeinsamen Text. `mediaIds` verweist auf Dateien aus diesem Arbeitsbereich. [Beispiel für einen gemeinsamen Beitrag mit Text, Video und Bild auf drei Kanälen](docs/automation-media.md)

```sh
TAKT_API_URL=https://api.example.com
curl -fsS "$TAKT_API_URL/api/v1/channels" \
  -H "Authorization: Bearer $TAKT_API_TOKEN"

curl -fsS "$TAKT_API_URL/api/v1/posts" \
  -H "Authorization: Bearer $TAKT_API_TOKEN" \
  -H 'Idempotency-Key: kampagne-001-entwurf' \
  --json '{"mode":"draft","text":"Ein Blick ins Studio","channels":[{"id":"facebook"}]}'
```

So erstellst du einen Versandauftrag für Facebook und liest dessen Status. Setze `TAKT_POST_ID` auf das Feld `id` aus der Antwort.

```sh
curl -fsS "$TAKT_API_URL/api/v1/posts" \
  -H "Authorization: Bearer $TAKT_API_TOKEN" \
  -H 'Idempotency-Key: kampagne-001-facebook' \
  --json '{"mode":"publish","text":"Ein Blick ins Studio","channels":[{"id":"facebook"}]}'

curl -fsS "$TAKT_API_URL/api/v1/posts/$TAKT_POST_ID" \
  -H "Authorization: Bearer $TAKT_API_TOKEN"
```

So erhält LinkedIn den gemeinsamen Text und Threads eine kürzere Fassung. Beide Ziele akzeptieren hier ausschließlich Text. Die Freigabe muss bis zum geplanten Versand gelten.

```sh
curl -fsS "$TAKT_API_URL/api/v1/posts" \
  -H "Authorization: Bearer $TAKT_API_TOKEN" \
  -H 'Idempotency-Key: kampagne-002-text' \
  --json '{"mode":"publish","text":"Unser Studio öffnet am Samstag um 10 Uhr.","channels":[{"id":"linkedin"},{"id":"threads","text":"Samstag ab 10 Uhr im Studio!"}]}'
```

Der API-Worker legt Aufträge für LinkedIn, Threads und Pinterest gemeinsam mit dem Planerbeitrag und dem Idempotenzschlüssel in einer Datenbanktransaktion an. Erst der Scheduler sendet. Auch bei gemischten Anfragen mit Facebook oder Instagram liefert `publications` den Stand je Kanal. Einzelne Kanäle können unterschiedliche Ergebnisse haben. Bei `partial` prüfe jedes Ergebnis einzeln.

`plan` und `schedule` erfordern `scheduledAt` als RFC-3339-Zeit mit UTC oder Offset auf die volle Minute, zum Beispiel `2027-01-15T10:00:00+01:00`. Optional legt `timezone` die Anzeigezeitzone fest, etwa `Europe/Berlin`. Der Scheduler nimmt Termine von 1 Minute bis 30 Tage im Voraus an.

```sh
curl -fsS "$TAKT_API_URL/api/v1/media" \
  -H "Authorization: Bearer $TAKT_API_TOKEN" \
  -H 'Content-Type: image/jpeg' \
  -H 'X-Planner-File-Name: studio.jpg' \
  -H 'X-Planner-Alt-Text: Sonnenlicht%20im%20Studio' \
  --data-binary @studio.jpg
```

Die Upload-Antwort liefert die Medien-ID für `mediaIds`. Gib beim Upload einen URL-kodierten Dateinamen und Alt-Text an. Facebook erlaubt Text, ein JPEG oder PNG bis 8 MiB oder beides. Instagram akzeptiert ein JPEG bis 8 MiB für den Feed oder ein `video/mp4` bis 8 MiB als Reel. Hänge die Medien-ID im jeweiligen Instagram-Kanaleintrag an. Die Caption ist optional.

Für einen [Bild-Pin per API](docs/pinterest-login.md#bild-pins-per-api) brauchst du genau ein JPEG oder PNG bis 2 MiB mit Alt-Text. `GET /api/v1/pinterest/boards` liefert die möglichen Pinnwände. Übergib die gewählte ID als Zeichenfolge in `channels[].boardId`. Bei `draft` und `plan` entfällt das Feld.

Ein angenommener Auftrag liefert die Beitrags-ID `id`, seinen Status je Kanal und den Abrufpfad im Header `Location`. Frage das Ergebnis dort ab und beachte dabei `Retry-After`, falls gesetzt. Bei `unavailable` ist der Versandstatus vorübergehend nicht abrufbar. Wenn ein Kanal `not_armed` meldet und `planner.sourceMatches` wahr ist, kannst du den ursprünglichen POST mit demselben `Idempotency-Key` und denselben Eingaben wiederholen. Abweichende Eingaben mit demselben Schlüssel führen zu HTTP 409. Bei `unconfirmed` prüfe den Versandverlauf, bevor du einen neuen Auftrag erstellst.

Die OpenAPI 3.1-Beschreibung liegt unter `/api/v1/openapi.json`.

## Tests und Snapshot-Grenzen

Mit Node.js ab 22.13 kannst du die Kanäle lokal prüfen. Beide Befehle bauen die Worker neu und verwenden künstliche Testdaten mit simulierten Anbietern. Sie benötigen keine Social-Media-Konten oder Zugangsdaten.

- `npm run test:channels` prüft die Anmeldewege, Kontoberechtigungen, Planung, verfügbare Versandwege und Fehlerfälle aller elf Dienste.
- `npm run test:channels:browser` prüft die Oberfläche in Chromium bei mehreren Fensterbreiten. Der TikTok-Test erstellt Videos mit FFmpeg und rendert zusätzlich einen Short im Browser. Erforderlich sind Playwright, Chromium mit MP4- und WebM-Wiedergabe sowie FFmpeg mit libx264 und libvpx-vp9. Verwende bei Bedarf `npm install --no-save --package-lock=false playwright` und `npx playwright install chromium`. Abweichende Installationspfade kannst du mit `SOCIAL_QA_PLAYWRIGHT`, `SOCIAL_QA_CHROMIUM` und `SOCIAL_QA_FFMPEG` angeben.

Die beiden Kanalläufe funktionieren unabhängig von den ausgelassenen Medien des öffentlichen Snapshots. Die vollständige Testsuite `npm test` benötigt zusätzliche Testdateien, darunter 60 Binärdateien und das historische Archiv `docs/workspace-recovery/rollback-v46-public.tar.gz`. Zwei freigegebene synthetische Videodateien liegen im Repository. Für echte Verbindungen sind die jeweiligen Anbieter-Apps, serverseitige Secrets und freigegebene Berechtigungen erforderlich.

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
