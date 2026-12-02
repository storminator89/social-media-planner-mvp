# Funktionsabgleich mit Publit.si

Der Vergleich folgt der öffentlichen Publit.si-Dokumentation und den Bedienwegen im Takt-Repository. **Vorhanden** bedeutet, dass es einen nutzbaren Ablauf im Quellcode gibt. **Teilweise** kennzeichnet konkrete Lücken oder einen manuellen Ersatz. Bei nativen Veröffentlichungen setzt die Nutzung eigene Zugangsdaten, Plattformfreigaben und einen eingerichteten Worker voraus. [Dokumentation](https://publit.si/docs) · [Plattformübersicht](https://publit.si/docs/platforms)

## Redaktion und Betrieb

| Funktion | Stand | Takt und offene Möglichkeiten |
| --- | --- | --- |
| Kalender, Queue und Inhaltsübersicht | Vorhanden | Tages-, Wochen- und Monatsansicht, Suche, Filter, Queue, Entwürfe, Archiv, Varianten und Terminwahl. |
| Import und Backlog | Teilweise | Ausgewählte Ordner und Dateien importieren, Ideen weiterverwenden, CSV und JSON verarbeiten. Automatische Ordnerüberwachung, fortlaufende Übernahme und Publit.si-Ordnerstatus fehlen. |
| Medienbibliothek und Vorschau | Teilweise | Bilder und Videos suchen, prüfen, wiederverwenden und je Kanal auswählen. Kanalspezifische Funktionen wie Story- und Karussellvorschauen für die jeweiligen nativen Formate fehlen teilweise. |
| Posting-Zeiten und Ziele | Teilweise | Kanalzeiten, freie Slots, Mindestabstände und Auslastung sind sichtbar. Kampagnenziele und Soll-Ist-Ziele pro Projekt fehlen. |
| Tastenkürzel | Teilweise | Barrierefreie Tastaturnavigation und native Bedienelemente. Eine vollständige globale Kürzelübersicht und eigene Kürzel fehlen. |
| Projekte, Konten und Team | Teilweise | Gehostete Planungsdaten sind je angemeldetem Arbeitsbereich isoliert. Eine Meta-Einrichtung verwaltet eine Seite mit einem zugeordneten Instagram-Konto. Projekte mit jeweils mehreren aktiven Konten desselben Netzwerks und gemeinsamer Rechteverwaltung fehlen im Planer. |
| Vorlagen | Teilweise | Eigene Textbausteine, Hashtags und übertragbare Studio-Rezepte. Projektübergreifend synchronisierte Vorlagen und weitere Aufgabenprofile fehlen. |
| Veröffentlichungsbelege und Fehlerstatus | Vorhanden | Versandverlauf für bestätigte Meta-Veröffentlichungen, fällige Aufträge und manuelle Belege. Unklare Anbieterantworten bleiben zur Prüfung markiert. |
| Benachrichtigungen und Protokolle | Teilweise | Status, Belege und Fehler erscheinen im Planer. Ein Benachrichtigungszentrum und ein kanalübergreifendes Verbindungs- und Laufzeitprotokoll fehlen. |
| Export, Sicherung und Wiederherstellung | Teilweise | Planungsdaten lassen sich exportieren und importieren, Kalendertermine per ICS exportieren. Eine vollständige, wiederherstellbare Sicherung mit Medien, Projektkonfiguration und Belegen fehlt. |

## Studio, Automatisierung und Auswertung

| Funktion | Stand | Takt und offene Möglichkeiten |
| --- | --- | --- |
| KI-Studio und Kurzvideos | Teilweise | Briefing, Szenen, kanalbezogene Captions, optionale KI-Bilder, Browser-Rendering, MP4- oder WebM-Export und Entwurfsübergabe. Spezialwerkzeuge für generierte Videoclips, automatische Sprachspuren und Untertitel sind offen. |
| KI im Beitragseditor | Teilweise | Texte und Hashtags überarbeiten, erste Kommentare und Antworten vorschlagen. Plattformkommentare importieren und Antworten direkt dort bearbeiten ist offen. |
| Wiederkehrende Studio-Rezepte | Teilweise | Lokale FFmpeg- und KI-Rezepte, Wiederaufnahme und Entwurfsübergabe. Ein grafischer Aufgabenplaner mit laufender Überwachung und Benachrichtigungen fehlt. |
| Schnittstelle für Beiträge | Vorhanden | Authentifizierte API mit OpenAPI, Upload, Entwurf, Kalenderplanung, Meta-Terminfreigabe und kanalweisem Ergebnis. |
| MCP für lokale Werkzeuge | Teilweise | Kanalliste, Medien und Text als Shorts-Entwurf übergeben, Beitragsstatus abfragen. Werkzeuge für Recherche, Kommentar-Postfach und weitergehende Auswertungen fehlen. |
| Analyse und Wochenlernen | Teilweise | Planungsstatistik, aktuelle Beitragsleistung für bestätigte Facebook- und Instagram-Beiträge und KI-Übergabe. Reichweite, Aufrufe, Follower-Entwicklung, historische Zeitreihen und automatisches Wochenlernen fehlen. |
| Kommentare | Offen | Gemeinsames Postfach, Thread-Ansicht und veröffentlichte Antworten fehlen. |
| Recherche, Wettbewerber und Reddit | Offen | Beobachtungslisten, Recherche-Feed, Themenfunde und Wettbewerberauswertung fehlen. |

## Kanäle und native Formate

| Kanal | Native Möglichkeiten in Takt | Offene Formate oder Schritte |
| --- | --- | --- |
| Facebook | Seitenbeiträge mit Text und einem JPEG oder PNG. Direkt, per Termin oder per API freigeben. Reaktionen, Kommentare und Teilungszahlen zu bestätigten Beiträgen. | Karussells, Stories, native Videos und Reels, Bearbeitung von Kommentaren. |
| Instagram | Einzelnes JPEG im Feed oder MP4 als Reel. Direkt, per Termin oder per API freigeben. Likes und Kommentare zu bestätigten Beiträgen. | Karussells, Stories, Bearbeitung von Kommentaren und erweiterte Medien-Insights. |
| YouTube | Gehosteter, bestätigter Video-Upload über die YouTube-Verbindungsseite. Studio-Shorts können als Datei dorthin übernommen werden. | Terminierter Upload direkt aus der Queue und Leistungsdaten im Planer. |
| Mastodon | Freigabepflichtiger Textversand in entsprechend konfigurierten Installationen. | Medien veröffentlichen und Terminversand. |
| LinkedIn und X | Kontoverbindung je nach Installation und manuelle Übergabe. | Nativer Versand, Versandplanung und Kennzahlen. |
| Bluesky | Planung und manuelle Übergabe. | Native Kontoverbindung und Veröffentlichung. |
| Threads, TikTok, Reddit und Blog | Offene native Ziele. | Konten, Formate, Versand und Belege je Plattform. |

## Technische Prüfung

Der Reel-Test durchläuft Upload, Freigabe, Scheduler, signierte Medienauslieferung, Instagram-Verarbeitung und den endgültigen Beleg. Die Tests für Beitragsleistung decken Konto- und Arbeitsbereichsgrenzen, Zeitraum, Zahlenwerte und Anbieterausfälle ab. Beide Abläufe verwenden in der Prüfung injizierte Meta-Antworten. Die Veröffentlichung und der Kennzahlenabruf gegen verbundene Live-Konten stehen aus. [Technische Einrichtung](../README.md#facebook-und-instagram-einrichten)
