# Funktionen und Grenzen von Takt

[Zurück zur README](../README.md)

**Vorhanden** bedeutet, dass es einen nutzbaren Ablauf in Takt gibt. **Teilweise** kennzeichnet einen eingeschränkten Umfang. **Offen** benennt Funktionen, die bisher fehlen. Für den Versand gelten die Freigaben des jeweiligen Anbieters.

## Redaktion und Betrieb

| Funktion | Stand | Takt und offene Möglichkeiten |
| --- | --- | --- |
| Kalender, Queue und Inhaltsübersicht | Vorhanden | Tages-, Wochen- und Monatsansicht, Suche, Filter, Queue, Entwürfe, Archiv, Varianten und Terminwahl. Aus dem Editor führt die Versandprüfung direkt zum bestätigten Konto für zehn Dienste oder zur gemeinsamen Prüfung eines Termins für bis zu fünf Kanäle. Für offene Freigaben und manuelle Übergaben bleibt der gespeicherte Beitrag in der Queue erreichbar. |
| Gemeinsamer Sofortversand | Vorhanden | [Entwurf für mehrere Kanäle prüfen](manuelle-kanaluebergabe.md#sofortversand-für-mehrere-kanäle). Facebook, Instagram, LinkedIn, Threads und Pinterest mit eigener Zielauswahl und getrennten Belegen. Instagram benötigt nach der Medienverarbeitung einen weiteren Bestätigungsklick. |
| Gemeinsame Terminfreigabe | Vorhanden | [Eine Vorschau für mehrere Kanäle](manuelle-kanaluebergabe.md#mehrere-kanäle-gemeinsam-prüfen) für alle fünf Dienste mit Terminversand. Facebook, Instagram, LinkedIn, Threads und Pinterest lassen sich einzeln auswählen. Fehlende Konten können direkt am Termin verbunden werden. Nach der letzten Anmeldung öffnet sich bei unverändertem Plan die gemeinsame Prüfung mit Pinnwandauswahl. Für jeden Auftrag gibt es einen eigenen Beleg. |
| Wochenfreigabe | Vorhanden | [Eine ganze Kalenderwoche prüfen](versand.md#woche-freigeben), Terminvorschläge übernehmen, LinkedIn-Seite oder Pinnwand wählen und alle geeigneten Varianten mit einem Klick freigeben. Der Kalender zeigt den Stand pro Kanal. |
| Import und Backlog | Teilweise | Ausgewählte Ordner und Dateien importieren, Ideen weiterverwenden, CSV und JSON verarbeiten. Geänderte Ordner werden nicht automatisch neu eingelesen. |
| Medienbibliothek und Vorschau | Teilweise | [Medien je Kanal](redaktion.md#medien-je-kanal) auswählen und prüfen. Ein Entwurf kann gleichzeitig Text, ein Video und eine Bildreihe auf unterschiedlichen Kanälen verwenden. [Auch über die API](automation-media.md). Story- und Karussellvorschauen für die jeweiligen nativen Formate fehlen teilweise. |
| Posting-Zeiten und Ziele | Teilweise | Kanalzeiten, freie Slots, Mindestabstände und Auslastung sind sichtbar. Freie Termine lassen sich aus ausgewählten Entwürfen nach Vorschau füllen. [Zeitvorschläge](ki-studio.md#intelligente-posting-zeiten) nutzen Messwerte aller elf Kanäle je nach Lesefreigabe. Tagesziele fehlen. |
| Tastenkürzel | Teilweise | Die Schnellsuche mit Strg+K oder ⌘K öffnet für alle elf Kanäle Queue, Entwurf oder Kontoeinstellungen. Der Kalender unterstützt die Navigation per Tastatur. Eigene Kürzel fehlen. |
| Projekte, Konten und Team | Teilweise | Gehostete Planungsdaten sind je angemeldetem Arbeitsbereich isoliert. [Anmeldewege für elf Dienste](../README.md#konten-verbinden). Der [Editor](manuelle-kanaluebergabe.md#konto-direkt-im-editor-verbinden) unterstützt direkte Anmeldungen mit Rückkehr zum Beitrag für neun Dienste, zwei getrennte Mastodon-Freigaben und den kostenlosen X-Editor. Bei mehreren Kanälen startet die Anmeldung für den ausgewählten Textreiter und alle Varianten bleiben erhalten. Facebook erkennt die freigegebenen Seiten, Instagram-Profikonten lassen sich auch direkt anmelden. Projekte mit jeweils mehreren aktiven Konten desselben Netzwerks und gemeinsamer Rechteverwaltung fehlen im Planer. |
| Vorlagen | Teilweise | Eigene Textbausteine, Hashtags und übertragbare Studio-Rezepte. Projektübergreifend synchronisierte Vorlagen und weitere Aufgabenprofile fehlen. |
| Veröffentlichungsbelege und Fehlerstatus | Vorhanden | Versandverlauf für bestätigte Veröffentlichungen bei Meta, Mastodon, Bluesky, LinkedIn, Threads, Reddit, TikTok und Pinterest sowie YouTube-Uploads, fällige Aufträge und manuelle Belege. Unklare Anbieterantworten bleiben zur Prüfung markiert. |
| Benachrichtigungen und Protokolle | Teilweise | **Übersicht → Offen** bündelt Versandprobleme, ausstehende Übergaben und abgelaufene Freigaben für verwendete Kanäle. Von dort führen Links zum Beleg, zur Kanalvariante und zur Kontoverwaltung. **Verbindungen → Prüfen** zeigt auch Probleme mit weiteren Konten. Hinweise für Facebook, Instagram und LinkedIn-Seiten benötigen einen geöffneten Planer, ein Postfach oder einen Meta-Beleg. |
| Export, Sicherung und Wiederherstellung | Teilweise | Planungsdaten lassen sich exportieren und importieren, Kalendertermine per ICS exportieren. Eine vollständige, wiederherstellbare Sicherung mit Medien, Projektkonfiguration und Belegen fehlt. |
| Installation und Wartung | Teilweise | Lokale Entwicklung und gehostete Worker sind dokumentiert, das KI-Modell ist austauschbar. Der [lokale Einrichtungscheck](konten-check.md) erzeugt Rückkehradressen und prüft die Anmelde- und Versandeinstellungen aller elf Dienste. Die [Einrichtung im Planer](konten-check.md#einrichtung-im-planer) zeigt die Kontovoraussetzungen, Freigaben, Rückkehradressen und Namen der Servereinstellungen. Bei einer neuen Installation erzeugt eine [private Vorlage](konten-check.md#private-vorlage-für-eine-neue-installation) die benötigten Schlüssel und Anmeldeeinstellungen. Der Betreiber ergänzt die App-Zugangsdaten und hinterlegt die Werte beim Worker. Lokale Hintergrunddienste, Start nach Anmeldung und Aufwecken des Rechners fehlen. |

## Studio, Automatisierung und Auswertung

| Funktion | Stand | Takt und offene Möglichkeiten |
| --- | --- | --- |
| KI-Wissen | Vorhanden | [Markenwissen](ki-studio.md#ki-wissen-nach-marke) mit Markdown, öffentlichen Webseiten, GitHub-Dateien und Release-Notizen. Dokumente einzeln für die KI freigeben. |
| KI-Wochenplan | Vorhanden | Beim Öffnen der Übersicht Vorschläge für freie Termine der Folgewoche erzeugen und als Entwürfe übernehmen. |
| KI-Studio und Kurzvideos | Teilweise | Briefing, Szenen, kanalbezogene Captions, optionale KI-Bilder, Browser-Rendering, MP4- oder WebM-Export und Entwurfsübergabe. Spezialwerkzeuge für generierte Videoclips, automatische Sprachspuren und Untertitel sind offen. |
| KI im Beitragseditor | Teilweise | Texte je Kanal kürzen, mit Markenwissen schreiben, Hashtags und erste Kommentare vorschlagen sowie Bilder generieren. Das Kommentar-Postfach kann eine Antwort auf den ausgewählten Kommentar entwerfen. |
| Wiederkehrende Studio-Rezepte | Teilweise | Lokale FFmpeg- und KI-Rezepte, Wiederaufnahme und Entwurfsübergabe. Ein grafischer Aufgabenplaner mit laufender Überwachung und Benachrichtigungen fehlt. |
| Schnittstelle für Beiträge | Vorhanden | Authentifizierte API mit OpenAPI, Upload, Entwurf, Kalenderplanung, Terminfreigabe für Facebook, Instagram, LinkedIn, Threads und Pinterest sowie kanalweisem Ergebnis. |
| MCP für lokale Werkzeuge | Teilweise | Kanalliste, Medien und Text als Shorts-Entwurf übergeben, Beitragsstatus abfragen. Werkzeuge für Recherche, Kommentar-Postfach und weitergehende Auswertungen fehlen. |
| Analyse und Wochenlernen | Teilweise | Planungsstatistik, aktuelle Beitragsleistung und [Erfolgsmuster je Marke](ki-studio.md#aus-erfolgreichen-beiträgen-lernen) für [elf Kanäle je nach Lesefreigabe](versand.md#beitragsleistung). Auf Wunsch nutzt der Wochenplan den Vergleich. Reichweite, Follower-Entwicklung und historische Zeitreihen fehlen. |
| Kommentare | Teilweise | [Social Inbox](versand.md#kommentar-postfach) mit Suche, offenen und erledigten Gesprächen, KI-Entwürfen und Hinweisen bei geöffnetem Takt. Direkte Antworten mit passenden Rechten auf Facebook, Instagram über Facebook, LinkedIn-Unternehmensseiten, YouTube, Threads, Bluesky, Mastodon, Reddit und X. Optionaler signierter Webhook für Meta. |
| Recherche, Wettbewerber und Reddit | Offen | Beobachtungslisten, YouTube-Wettbewerberanalyse, Reddit-Recherche und die Übernahme der Funde in Ideen fehlen. |

## Kanäle und native Formate

| Kanal | Native Möglichkeiten in Takt | Offene Formate oder Schritte |
| --- | --- | --- |
| Facebook | Automatische Seitenerkennung und Auswahl bei mehreren Zielen. Seitenbeiträge mit Text und einem JPEG oder PNG sowie Reels. Direkt, per Termin oder per API freigeben. Reaktionen, Teilungszahlen und Kommentar-Postfach zu bestätigten Beiträgen. | Karussells, Stories und lange Videos. |
| Instagram | [Direkter Instagram Login](instagram-login.md) für Business und Creator oder Anmeldung über Facebook. Mit **Instagram hinzufügen** lässt sich eine bestehende Seitenfreigabe erweitern. JPEG im Feed oder MP4 als Reel, sofort, per Termin oder per API. Likes zu bestätigten Beiträgen, Kommentar-Postfach über Facebook. | Karussells, Stories und erweiterte Medien-Insights. |
| YouTube | [Kanalauswahl beim ersten Google-Login](youtube-login.md) oder feste Kanalbindung. Bestätigter Video-Upload aus der Queue mit Titel, Beschreibung, Dateiprüfung und direktem Beleg für die jeweilige Fassung im Versandverlauf. | Automatischer Terminversand. |
| Mastodon | [Profil bei kanoa.de verbinden](mastodon-login.md) und Textversand separat freigeben. Nach der Freigabe lädt Takt den gespeicherten Text mit der Sichtbarkeit „Nur Follower“. Die Queue zeigt den Beleg und schützt vor wiederholtem Versand. | Medien veröffentlichen und Terminversand. |
| LinkedIn | Persönliche Profile und separat freigegebene Unternehmensseiten. Text und Bild, zusätzlich MP4-Video und Kommentare für Unternehmensseiten. | Profilstatistiken und Dokumentbeiträge. |
| X | Entwürfe und Kalendertermine. Der offizielle X-Editor übernimmt den Text nach Klick ohne API-Kosten. Profil und direkte Antworten optional nach Freigabe der API-Kosten. | Neue Beiträge direkt senden und automatisch planen. |
| Bluesky | [Anmeldung bei Bluesky](bluesky-login.md) für dort gehostete Konten. Direkter Versand von Text, anklickbaren URLs und bis zu vier Bildern mit Vorschau, Alternativtext und Beleg. | Videos, Terminversand und weitere Konten. |
| Threads | Profil verbinden und Text sofort, zum Termin oder per API veröffentlichen. Kommentare lesen und direkt beantworten. | Medien. |
| TikTok | [Video ins Postfach übertragen](tiktok-login.md), Status prüfen und in TikTok abschließen. TikTok Studio bleibt als manueller Weg verfügbar. | Direkte Veröffentlichung und Fotos. |
| Reddit | [Textbeiträge](reddit-login.md) mit Titel, Community-Regeln, Flair und Vorschau. Beleg mit Link zum Original. | Medien, Recherche und zeitgesteuerter Versand. |
| Pinterest | [Bild-Pins](pinterest-login.md) auf eigene öffentliche Pinnwände, sofort, geplant oder [per API](pinterest-login.md#bild-pins-per-api). Vorschau mit Titel, Beschreibung, Link und Alternativtext. Beleg mit Link zum Pin. | Video-Pins. |
| Blog | Offenes Veröffentlichungsziel. | Markdown-Entwürfe auf eigenen GitHub-Branches übergeben und Google-Search-Console-Zahlen abrufen. |

## Technische Prüfung

Der Reel-Test durchläuft Upload, Freigabe, Scheduler, signierte Medienauslieferung, Instagram-Verarbeitung und den endgültigen Beleg. Die Tests für Beitragsleistung decken Konto- und Arbeitsbereichsgrenzen, Zeitraum, Zahlenwerte und Anbieterausfälle ab. Die Postfach-Tests prüfen die Zuordnung zum eigenen Beitrag, Verlauf und ein einmaliges Senden pro Antwort. Die Prüfungen verwenden Testantworten von Meta. Veröffentlichung, Kommentarzugriff und Kennzahlenabruf gegen verbundene Live-Konten stehen aus. [Technische Einrichtung](versand.md#facebook-und-instagram-einrichten)
