# KI und Kurzvideos

[Zurück zur README](../README.md) · [Morgenbriefing](#morgenbriefing) · [Autopilot](#autopilot-und-content-radar) · [Markt](#markt-und-wettbewerb) · [Strategie](#monatsziel-und-strategie) · [GitHub-Releases](#neue-releases-vorbereiten) · [Wochenplan](#ki-wochenplan) · [Kurzvideos](#video-in-shorts)

Die Beispiele zeigen den geschützten Planer mit Testdaten. Für einen ersten Durchlauf ohne Modellkosten kannst du ein Ziel und eine öffentliche Quelle speichern, das Thema im Radar öffnen und bei einem GitHub-Release **Selbst schreiben** wählen.

## Dein Briefing

Öffne in der Übersicht **Briefing**. Auf dem Handy führt der Pfeil unter den Werkzeugen direkt dorthin. Die Aufgaben entstehen aus deinen Daten.

- Öffne im **Wochenplan** eine einzelne Karte, ergänze bei Bedarf ein Bild und speichere den Entwurf. Mit **Vorschläge prüfen** kannst du mehrere auf einmal bearbeiten. Nur gespeicherte oder ausdrücklich verworfene Vorschläge verschwinden. Der Kalender übernimmt Entwürfe ohne Versand.
- Öffne **Kommentare**, um mögliche Kundenanfragen der gewählten Kanäle im Briefing desselben Tabs zu sehen. Der Link öffnet die offenen Treffer. Die Zahl ist ein Texthinweis, keine bestätigte Anfrage. Im Tab bleiben bis zu 24 Stunden nur Anzahl, Kanalfilter, Zeitpunkt und eine kontogebundene Kennung. Das Briefing ruft keine zusätzlichen Kommentare ab.
- Unter **Kunden & Freigaben** siehst du nur Bereiche, in denen du gerade prüfen, überarbeiten oder eine Freigabe übernehmen kannst.
- Unter **Kampagnen** zeigt Takt fällige Auswertungen und Ziele mit Rückstand. Bei fehlenden Zahlen kannst du Messwerte ergänzen.
- Mit **Wiederverwenden** kannst du Beiträge mit erfassten Verkäufen, Anfragen oder Anmeldungen aus den letzten 30 Kalendertagen (UTC) als Serie weiterentwickeln. Takt übernimmt den aktuellen Kanaltext und die zugeordnete Marke. Alte Takt-Messparameter werden aus der Kopie entfernt.

## Morgenbriefing

Öffne **Übersicht → Dein Briefing → Morgenbriefing** oder hänge `/#morgen` an die Adresse deiner privaten Takt-Site an. Der Link öffnet die Einstellungen. Erst **Aktivieren** speichert deinen Auftrag. Danach kannst du den Browser schließen.

1. Wähle **Bereit bis** und die Wochentage. Die Uhrzeit gilt in der angezeigten Planer-Zeitzone. Bei einem stündlichen Timer und 07:00 Uhr als Ziel beginnt die Vorbereitung frühestens um 05:00 Uhr. Ein verspäteter Timer kann den Lauf bis knapp drei Stunden nach dem Ziel nachholen. Takt arbeitet ältere Tage nicht nach.
2. Aktiviere **Quellen** für die gespeicherten Webseiten, Feeds oder GitHub-Projekte. Dafür brauchst du keinen OpenAI-Zugang. Neue Quellen hinterlegst du unter [Ziel & Quellen](#ziel-und-quellen).
3. Für einen **Tagesbeitrag** brauchst du ein eigenes OpenAI-Textmodell. Gib ein Thema ein oder verwende dein Radar-Ziel. Wähle die Kanäle und eine Wunschzeit. Takt berücksichtigt belegte Termine, offene Vorschläge, pausierte Kanäle und Mindestabstände. Ist der Termin belegt, sucht Takt innerhalb von sieben Tagen nach der nächsten freien Wunschzeit. Erst beim Speichern im Kalender entsteht ein Termin.
4. Übernimm bei Bedarf deinen eingerichteten [Wochenplan](#ki-wochenplan) oder [Release-Auftrag](#neue-releases-vorbereiten). Die jeweiligen Freigaben und Kostenlimits gelten weiter. Ein Release benötigt die Quellenprüfung. Für übernommene Aufgaben entfällt der automatische Start beim Öffnen.
5. Prüfe das angezeigte Kostenlimit und bestätige kostenpflichtige Anfragen ausdrücklich. Unter **Verlauf** siehst du das letzte Timersignal und die letzten sieben Läufe. **Pausieren** stoppt die Vorbereitung und lässt vorhandene Vorschläge stehen. Bereits gestartete Anfragen können Kosten verursachen.

**Morgens prüfen** – Öffne den Vorschlag im Briefing. Wechsle zwischen den Kanaltexten, passe Text und Termin an und füge bei Bedarf ein Bild hinzu. Wähle **Entwurf** oder **Kalender**. Der Versand erfordert eine eigene Freigabe. Bereits freigegebene Versandaufträge laufen unabhängig weiter.

[![Im Morgenbriefing lässt sich der vorbereitete Text für Facebook und LinkedIn vor der Übernahme prüfen.](bilder/morgenbriefing.png)](bilder/morgenbriefing.png)

**Kosten und Daten** – Ein Tagesbeitrag benötigt höchstens eine Textanfrage je ausgewähltem Kalendertag, auch bei mehreren Kanaltexten. Bei fünf offenen Tagesvorschlägen wartet Takt auf deine Prüfung. Der Wochenplan nutzt höchstens eine Anfrage pro Zielwoche und der Release-Auftrag höchstens eine in 24 Stunden. Bilder und Stimme bleiben manuell. Je nach Auftrag erhält das gewählte Modell deinen Prompt, Kanalnamen, Termine, frühere Vorschlagstitel, Ziel und Zielgruppe, passende Radar-Auszüge und den ausgewählten Markenkontext. Bei Änderungen am Zugang oder an den verknüpften Vorgaben prüfst du den Auftrag erneut. Takt wiederholt unklare Modellaufrufe nicht automatisch.

**Voraussetzungen** – Die private Einzelkonto-Site braucht einen [aktiven Cloud-Timer](versand.md#optionaler-cloud-versand), die hinterlegte Site-Adresse, den Betreiber, D1 mit Migration 0044 und den Tresorschlüssel. Lokale Installationen ohne Timer behalten die Vorbereitung beim Öffnen.

## Autopilot und Content Radar

### Direkt zur Einrichtung

Hänge `/#autopilot` an die Adresse deiner Takt-Site an. Eine Vorlage öffnet **Ziel & Quellen** mit Vorschlägen, die du ändern, zurücksetzen oder schließen kannst.

```text
/#autopilot?website=atelier.de&projekt=atelier/kurse&themen=Druck,Buchkunst&zielgruppe=Teams&anfragen=5
```

- Ersetze die Beispieldaten durch eine öffentliche Domain und/oder ein GitHub-Projekt. Bis zu fünf Themen, die Zielgruppe und eine monatliche Kennzahl sind optional. Als Kennzahl ist eine der Angaben `anfragen`, `besuche`, `anmeldungen` oder `verkaeufe` möglich. Verwende nur öffentliche Angaben, da der Link im Verlauf erscheinen kann.
- Takt ergänzt leere Felder und höchstens acht Quellen insgesamt. Sieh dir die neuen Adressen oben an. Ein Klick springt zum Eingabefeld. Vorhandene Angaben und die Markenwahl bleiben erhalten.
- Der Einstieg startet keine KI-Vorbereitung und keine externe Quellenprüfung. Erst **Speichern & prüfen** ruft neue Quellen ab. Die tägliche Prüfung und kostenpflichtige Vorbereitung lassen sich getrennt einschalten.

### Ziel und Quellen

Öffne **Übersicht → Autopilot → Ziel & Quellen**. Beschreibe dein Ziel, deine Zielgruppe und bis zu zwölf Schwerpunkte, durch Kommas getrennt. Wähle bei Bedarf eine Marke. Auf der gehosteten Site nutzt Takt dafür den verschlüsselten Speicher aus [Migration 0044](../drizzle/0044_editorial_records.sql).

- Hinterlege bis zu acht öffentliche HTTPS-Adressen ohne Anmeldedaten oder Abfrageparameter. Für **GitHub-Releases** genügt die Projektadresse. Auch öffentliche Webseiten, RSS und Atom funktionieren. Für Wettbewerber kannst du eine öffentliche Seite oder einen Feed auswählen.
- Takt liest die Quellen nach dem Hinzufügen. Mit **Beim Öffnen der Übersicht täglich prüfen** aktualisiert Takt sie nach 24 Stunden beim nächsten sichtbaren Aufruf. Du kannst sie jederzeit manuell aktualisieren. Für die Prüfung bei geschlossener App wähle **Quellen** im [Morgenbriefing](#morgenbriefing).
- **Content Radar** gewichtet aktuelle Themen, passende Begriffe und eigene Releases. Der Radar speichert bis zu 40 Treffer. Klappe einen Titel auf, um den Auszug zu lesen. Ausgeblendete Themen kannst du im Archiv wiederherstellen. Der Quellenabruf allein ruft kein KI-Modell auf.
- **Beitrag planen** startet mit einem Thema. **Wöchentlich vorbereiten** verknüpft das Ziel und die Quellen mit dem Wochenplan. Bestätige Kanäle, Tage, Modell und die kostenpflichtige Anfrage ausdrücklich. Takt übermittelt Ziel, Zielgruppe, Schwerpunkte und passende Auszüge an OpenAI. Die Originalquelle bleibt am Vorschlag sichtbar. Prüfe Aktualität und Rechte vor der Übernahme.
- Bei einer Änderung der Vorgaben bestätigst du den automatischen Wochenplan erneut. Durch **Ziel und Radar löschen** entfernst du die Quellen und Treffer. Bereits erstellte Wochenvorschläge kannst du getrennt unter **KI-Plan** verwerfen.

| Ziel und öffentliche Quellen | Monatsziel und Wochenvorschau |
| --- | --- |
| [![Ziel und Zielgruppe, Themen und eine öffentliche GitHub-Quelle](bilder/autopilot.png)](bilder/autopilot.png) | [![Drei von zwölf Anfragen und eine Themenempfehlung für Facebook](bilder/strategie.png)](bilder/strategie.png) |

## Markt und Wettbewerb

1. Öffne **Übersicht → Autopilot → Markt** oder hänge `/#markt` an die Adresse deiner Takt-Site an. Wähle **Wettbewerber hinzufügen** und trage die öffentliche HTTPS-Adresse eines Blogs oder Feeds ein. RSS und Atom liefern meist bessere Datumsangaben als eine Startseite.
2. Ergänze unter **Quelle** bei Bedarf einen Branchenfeed als **News & RSS** und deinen Blog als **Eigene Website**. Alle Radar-Funktionen teilen sich bis zu acht Quellen. Gib unter **Schwerpunkte** z. B. „KI, Barrierefreiheit, Open Source“ ein und speichere.
3. Öffne ein Thema, lies den Auszug oder prüfe den Originallink. **Beitrag planen** übernimmt eine Quelle und dein Ziel in den KI-Plan. Den Vorschlag prüfst du vor dem Speichern. Der Marktvergleich selbst benötigt kein Modell.
4. Über **Markt aktualisieren** rufst du alle Radar-Quellen ab. Für regelmäßige Abrufe kannst du die Quellenprüfung im [Morgenbriefing](#morgenbriefing) aktivieren.

Der Markt zählt Fundstellen der letzten sieben Tage je Internetadresse einmal. Die Vorwoche erscheint bei datierten Treffern in beiden Zeiträumen. Bei undatierten Seiten zählt die erste Erfassung der jeweiligen Textversion. Der Vergleich nutzt die bis zu 40 gespeicherten Radar-Treffer. Ausgeblendete Beiträge, Releases und Quellen mit fehlgeschlagenem letztem Abruf bleiben außen vor.

**Entdeckt** markiert bis zu sechs weitere Begriffe, die in Überschriften auf mindestens zwei Domains auftauchen. **Schwerpunkt hinzufügen** übernimmt den Begriff zur Prüfung in die Einstellungen. **Themenlücke** erscheint nur bei erfolgreichen Quellenprüfungen und mindestens einem eigenen Treffer innerhalb von 30 Tagen, wenn keiner der eigenen Texte das Thema wörtlich nennt. Der Vergleich berücksichtigt ausschließlich die hinterlegten öffentlichen Quellen. Private Netzwerkdaten, Reichweite und der vollständige eigene Beitragsverlauf fließen nicht ein.

## Monatsziel und Strategie

1. Wähle **Übersicht → Autopilot → Ziel & Quellen → Monatsziel hinzufügen**. Beschreibe dein redaktionelles Ziel und setze einen Zielwert für Anfragen, Anmeldungen, Websitebesuche oder Verkäufe. Wähle die Marke, für die das Ziel gelten soll.
2. Unter **Strategie** siehst du die nächsten 4, 8 oder 12 Wochen. Die Schwerpunkte wechseln zwischen Orientierung, Praxis, Vertrauen und Einladung. **Woche planen** oder **4 Wochen planen** öffnet die Terminauswahl mit freien Zeiten. Die Vorschau ist kostenlos. Erst nach Bestätigung im KI-Plan entstehen kostenpflichtige Vorschläge. Du entscheidest zwischen Entwürfen und Kalendereinträgen.
3. Über **Website-Erfolg** erfasst du [Tageswerte zu Messlinks](automations-api.md#website-erfolg-messen). Takt zählt die Werte für den Kalendermonat in der gespeicherten Zeitzone des Planers, sonst in UTC. Ein Strich bedeutet, dass noch keine Tageswerte vorliegen. Das Zieltempo ist ein linearer Vergleich mit dem Monatsziel. Er setzt mindestens sieben lückenlose Tage ab Monatsbeginn und einen Stand von höchstens zwei Tagen vor heute voraus. Fehlende Meldungen einzelner Links können die Summe beeinflussen.
4. Mit **Themen und Vorschläge an Website-Ergebnisse anpassen** kann Takt bei Rückstand in der nächsten Woche einen typischen Einwand aufgreifen. Für einen Thementest vergleicht Takt innerhalb eines Kanals die ersten sieben vollständig erfassten Tage pro Beitrag aus den letzten 90 Tagen. Bei mehreren Messlinks je Beitrag und Kanal zählen die Werte nur im Monatsziel. Mindestens drei Beiträge pro Gruppe und ein um mindestens 25 Prozent höherer Median als bei anderen Themen sind nötig. Bei Vergleichswert null muss der Median positiv sein. Das ist eine Idee für einen weiteren Versuch. Ein Zusammenhang belegt keine Ursache.

Takt berücksichtigt Messlinks zur ursprünglichen Fassung der Markenzuordnung. Nach dem Wechsel einer Marke oder dem Löschen des Beitrags werden seine Werte für die Strategie ausgeschlossen. Ältere Links ohne Zuordnungsdaten zählen nur ohne Markenprofile. Für den Themenvergleich verwendet Takt das Label **Thema · …** beim Erstellen des Messlinks. Der KI-Plan setzt es bei Schwerpunkten mit bis zu 52 Zeichen. Fehlt das Label, kannst du als öffentlichen Kampagnennamen den Schwerpunkt angeben. Die Empfehlung gilt nur bei Auswahl des passenden einzelnen Kanals. Das Modell erhält die redaktionelle Aufgabe und das Thema. Messwerte und der numerische Zielwert werden dabei nicht übertragen. Dein selbst eingegebener Zieltext bleibt Teil des Auftrags.

## Release-Kampagne

Hinterlege unter **Autopilot → Ziel & Quellen** ein öffentliches GitHub-Projekt als **GitHub-Releases**. Klicke in der Übersicht auf den Treffer oder öffne **Content Radar → Release-Kampagne**. Prüfe die Notizen und stelle Starttag, Ziel und Marke ein. Wähle **Eigene Veröffentlichung** nur bei deinem eigenen Projekt.

1. **Selbst schreiben** öffnet leere Vorlagen. **Texte erstellen** sendet die eingegebenen Notizen, das Ziel und die Zielgruppe zusammen mit deinem freigegebenen Markenkontext in einer Anfrage an das gewählte Textmodell. Du kannst alle Ergebnisse einzeln bearbeiten oder abwählen.
2. Prüfe den persönlichen LinkedIn-Beitrag, den Beitrag für die Facebook-Seite, den dreiteiligen X-Thread und den LinkedIn-Folgebeitrag. Bei neuen Treffern verlinkt Takt die konkrete GitHub-Version. Für den Folgebeitrag sucht Takt ab einer Woche nach dem ersten Vorschlag. Gespeicherte Posting-Zeiten gehen vor.
3. Für **Bildbeitrag** wählst du ein Bild aus der Mediathek oder erzeugst ein neues Motiv. Das neue Bild bleibt auch nach Abbruch in der Mediathek. Ergänze einen Alternativtext.
4. Bearbeite unter **Short** die fünf Szenen. Das Motiv kann auch als Video-Hintergrund dienen. Eine Stimme ist optional. Bei Auswahl einer Stimme zeigt Takt die Anzahl der einzelnen Sprachanfragen vorab. Unveränderte Tonsegmente bleiben bis zum Schließen im Editor. Bei zu langen Szenen kürzt du selbst den Sprechtext. Das Video entsteht in einem unterstützten Browser im offenen Tab, mit eingeblendeten Untertiteln und einer eigenen VTT-Datei zum Herunterladen.
5. **Entwürfe speichern** speichert bis zu acht einzelne Beiträge. Ohne Bild bzw. Video bleiben Instagram-Text und Short-Skript nach Bestätigung ohne Termin. Die zwei X-Antworten kannst du in der Kampagne kopieren und an den Startbeitrag anhängen. Nur dieser erhält einen Termin.

Bei WebM und unterstützten WebCodecs berechnet Takt die Zeitpunkte für Bild und Stimme aus dem Drehbuch. Für andere Formate prüft der Echtzeitexport den Versatz und bricht bei deutlichen Abweichungen ab. Prüfe das Ergebnis vor dem Speichern. Bei einem Abbruch kannst du im selben Fenster mit den bereits passenden Sprachsegmenten erneut exportieren.

Mit **Einplanen** übernimmst du bis zu sechs Terminvorschläge gemeinsam in den Kalender. Die Zielkonten und den Versand bestätigst du anschließend unter [Woche prüfen](versand.md#woche-freigeben). Erneutes Öffnen desselben Treffers führt zur vorhandenen Kampagne.

### Neue Releases vorbereiten

Aktiviere unter **Autopilot → Ziel & Quellen** die tägliche Prüfung. Öffne anschließend **Releases**. Wähle die erreichbaren Projekte, kennzeichne eigene Projekte und bestätige das Textmodell. Das Einrichten kostet keine Modellanfrage. Bereits bekannte Versionen kannst du weiterhin manuell öffnen.

- Öffentliche Projekte kannst du schon **vor der ersten stabilen Version** hinzufügen. Takt zeigt im Radar „Noch keine stabile Version“ oder „Wartet auf Release-Notizen“. Bis eine stabile Version mit Beschreibung vorliegt, entsteht dafür keine Modellanfrage. Für Inhalte aus der README kannst du dieselbe Projektadresse zusätzlich als **Eigene Website** eintragen.
- Takt prüft die Quellen beim nächsten sichtbaren Aufruf nach 24 Stunden oder an den ausgewählten Tagen im [Morgenbriefing](#morgenbriefing). Bei einer neuen stabilen Version darf Takt für alle ausgewählten Projekte zusammen **höchstens eine Textanfrage in 24 Stunden** stellen. Diese Freigabe ist unabhängig vom Wochenplan. Takt prüft die von GitHub als aktuell markierte stabile Version. Zwischenversionen können entfallen. Private Projekte, Vorabversionen und erneut sichtbare ältere Versionen lösen keine automatische Kampagne aus.
- Takt übermittelt die Release-Notizen samt Projektnamen, Ziel, Zielgruppe und dem freigegebenen Markenkontext an das gewählte OpenAI-Modell. Ein unklarer oder fehlgeschlagener Aufruf wird für diese Version nicht automatisch wiederholt. Bilder, Bildbeschreibungen und Sprachaufnahmen erfordern jeweils eine zusätzliche Aktion.
- Bis zu sechs Pakete warten verschlüsselt auf deine Prüfung. **Kampagne prüfen** öffnet die vorbereiteten Texte, Bildidee und das Drehbuch ohne erneute Textgenerierung. Du kannst einen Vorschlag verwerfen oder als Entwürfe übernehmen.
- **Deaktivieren** beendet die Vorbereitung. Offene Vorschläge bleiben erhalten. Änderst du Ziel, Quellen oder OpenAI-Zugang, ist eine neue Freigabe nötig. Entfernst du eine Quelle, werden ihre offenen Pakete mit entfernt. Ein Markenwechsel oder Löschen des Radars entfernt alle offenen Pakete. Bereits gespeicherte Kampagnen und Entwürfe bleiben bestehen.

[![Eine neue Version wurde erkannt. Kampagne prüfen öffnet den vorbereiteten Vorschlag.](bilder/release.png)](bilder/release.png)

## Content-Recycling und Kampagnen

Unter **Übersicht → Kampagnen → Neue Serie** kannst du eigene Texte, einen vorhandenen Beitrag oder einen öffentlichen Artikel in bis zu zehn Formate übersetzen. Im Content Radar startet **Serie** direkt mit dem gewählten Thema. Wähle eine Marke, ein Ziel und die gewünschten Formate. Du kannst Zeitraum, Kanäle, Modell und Termine vor dem ersten Aufruf prüfen. Takt übermittelt das Ausgangsmaterial mit jeder gewählten Wochenanfrage an dein Textmodell.

Jeder Vorschlag zeigt seine Quelle und seinen Blickwinkel. Passe Plattformtexte, Motive und Alternativtexte an. Du kannst einzelne Ergebnisse abwählen. Die neue Kampagne verknüpft die gespeicherten Entwürfe oder Termine. Der Eintrag **Short** öffnet den Sprechtext im Studio mit 30 Sekunden als Vorgabe. Ein zusätzlicher KI-Aufruf erfolgt erst auf deine Anforderung.

**Kampagne öffnen** zeigt Ziel, Zeitraum und Beiträge. Mit **Einplanen** übernimmst du alle noch offenen Terminvorschläge gemeinsam in den Kalender. Belegte, vergangene oder pausierte Termine blockieren den gesamten Vorgang. Ein Kalendertermin erteilt keine Versandfreigabe. Für vorhandene Beiträge gibt es **Beiträge zuordnen**. Beim Entfernen der Kampagne bleiben die Beiträge erhalten.

Der Fortschritt für geplante Beiträge stammt aus dem Kalender. Anfragen, Websitebesuche, Anmeldungen und Verkäufe kannst du unter **Ziel & Beiträge** erfassen. Der Fortschritt wird gegen deinen Zielwert gerechnet.

## KI-Wochenplan

Für den automatischen Wochenplan benötigt der gehostete Planer [Migration 0040](../drizzle/0040_ai_weekly_plans.sql) und einen [persönlichen OpenAI-Zugang](#persönlicher-openai-zugang).

**Übersicht → KI-Plan** zeigt für die ausgewählten Kanäle die freien Termine vor der Erstellung. Takt überspringt Überschneidungen mit geplanten Beiträgen und anderen KI-Terminvorschlägen, pausierte Kanäle, zu kurze Abstände und unklare Uhrzeiten bei der Zeitumstellung. Für eine vollständig belegte Woche entfällt die Textanfrage.

Sobald mindestens zwei Kanäle ausgewählt sind, bietet **Eigener Text je Kanal** für jeden Termin individuelle Fassungen an. Das gilt auch für den Autopiloten und für Serien. Eine Woche benötigt weiterhin nur eine Textanfrage. Je nach Umfang der Antwort kann sie mehr kosten. Im Briefing wechselst du über die Kanalsymbole zwischen den Fassungen. **Bearbeiten** öffnet die gerade ausgewählte Fassung. Du kannst jede einzeln ändern. Takt speichert einen gemeinsamen Entwurf mit Kanalvarianten und Terminvorschlag. Fehlt im Ergebnis ein Kanal, werden für die betroffene Woche keine unvollständigen Entwürfe gespeichert. Ohne diese Option bleibt der gemeinsame Text, den du später getrennt anpassen kannst.

[![In der ersten Karte ist die LinkedIn-Fassung ausgewählt. Die beiden anderen Karten zeigen die Facebook-Fassung.](bilder/kanaltexte.png)](bilder/kanaltexte.png)

### Termine je Kanal

Im Prüfbereich ist **Entwurf** vorausgewählt. Wenn du für jeden Kanal einen eigenen Zeitpunkt möchtest, aktiviere **Termine je Kanal**. Takt erstellt dann pro gewähltem Beitrag und Netzwerk einen einzelnen Eintrag mit dem passenden Text und gegebenenfalls dem ausgewählten Bild. Für einen einzigen Kanal mit gespeicherten Zeiten heißt die Option **Posting-Zeiten nutzen**. Sie sucht am vorgeschlagenen Tag den ersten freien Termin aus den hinterlegten [Posting-Zeiten](#intelligente-posting-zeiten). Die Anzeige folgt der Zeitzone des Planers. Ohne passenden Slot bleibt die ursprüngliche Uhrzeit sichtbar. Alle Termine sind vor dem Speichern änderbar.

Mit **Kalender → Einplanen** übernimmst du alle ausgewählten Termine in einem Schritt. Bei einer Kollision, einer Pause oder einer ungültigen Uhrzeit wird die gesamte Auswahl angehalten. Das Einplanen gibt keinen Versand frei. Unter [Planung → Woche prüfen](versand.md#woche-freigeben) kannst du die gespeicherten Varianten aller geeigneten Kanäle gemeinsam für den Versand freigeben.

### Wochenplan aktivieren

Mit einem persönlichen OpenAI-Zugang auf der gehosteten Takt-Seite kannst du **Jede Woche vorbereiten** aufklappen. Wähle Thema, Wochentage, Uhrzeit, Kanäle, Modell und optional eine Marke. Bestätige **Wöchentlich aktivieren** erst, wenn dafür wöchentlich API-Kosten anfallen dürfen. Die Funktion ist anfangs ausgeschaltet.

- Beim ersten Öffnen der Übersicht pro Woche erstellt Takt bis zu fünf Vorschläge für die folgende Woche ab Montag. Das funktioniert bei sichtbarer Übersicht, auch direkt nach dem Aktivieren dort. Für die Vorbereitung bei geschlossener App aktiviere **Wochenplan** zusätzlich im [Morgenbriefing](#morgenbriefing).
- Takt reserviert die Woche vor dem Aufruf. Es gibt höchstens eine automatische Textanfrage je Zielwoche. Offene Vorschläge bleiben erhalten und blockieren die nächste Erstellung. Nach einer unklaren Antwort erfolgt für die gleiche Woche keine automatische Wiederholung.
- Takt speichert die Vorgaben und Vorschläge verschlüsselt pro Konto und Site. An das Modell gehen Thema, Kanäle, freie Termine, Titel der vorherigen Vorschläge und gegebenenfalls das ausgewählte Markenwissen. Der Belegungsabgleich benötigt keine Übermittlung fremder Beitragstexte.
- Wähle **Vorschläge prüfen**, bearbeite die Texte und speichere deine Auswahl als Entwürfe oder bestätige die Kalendertermine. Zusätzliche Bilder und Kanaltexte werden nur auf Wunsch erzeugt. Den Versand gibst du separat frei.
- Unter **KI-Plan → Wochenplan aktiv** kannst du Vorgaben laden, aktualisieren oder die Funktion deaktivieren. Bei einem geänderten OpenAI-Zugang ist eine erneute Aktivierung erforderlich. Beim Deaktivieren werden Einstellungen und offene Vorschläge gelöscht. Die zuletzt reservierte Woche bleibt zur Kostenbegrenzung gespeichert. Bereits gestartete Anfragen können Kosten verursachen.

## Video in Shorts

In **Studio → Shorts → Video in Shorts** kannst du ein lokales MP4- oder WebM-Video bis 4K und vier Stunden auswählen. Eine SRT- oder WebVTT-Datei liefert Zeitmarken. Takt schlägt bis zu fünf verschiedene Ausschnitte vor und gewichtet Einstiege, Zahlen und Satzenden. Ohne Untertitel liefert die lokale Tonanalyse Vorschläge anhand von Lautstärke und Dynamik.

Bei Dateien bis 256 MiB und 30 Minuten kann Takt die Tonspur direkt im Browser für die Analyse dekodieren. Für größere Dateien kannst du Untertitel laden oder die Zeit manuell setzen. **Transkribieren** sendet nach Bestätigung nur die Tonspur in Abschnitten von bis zu fünf Minuten an dein OpenAI-Projekt. Die Anfragen sind kostenpflichtig. Mit dem Modell `whisper-1` werden die Zeitstempel der Segmente verwendet, sofern verfügbar. Für andere Modelle werden die Einblendzeiten geschätzt. Prüfe die Untertitel vor dem Export.

Wähle einen Ausschnitt von einer bis 60 Sekunden, die Bildposition und den Untertitelbereich. Kontrolliere die Vorschau. **Clip erstellen** rendert im sichtbaren Browserfenster mit 720 × 1280 Pixeln und optionalem Originalton. Je nach Browser erhältst du MP4 oder WebM. Du kannst Video und WebVTT herunterladen oder den Clip als Entwurf speichern. Nur der fertige Clip wird beim Speichern in Takt hochgeladen. Die Kanalvorgaben gelten weiterhin.

## KI-Studio und Shorts

Im **Studio** kannst du ein Thema und Markenvorgaben eingeben oder eine gespeicherte Idee als Briefing öffnen. Danach bearbeitest du die Szenen und prüfst die Captions je Kanal. Die Vorschau kombiniert Text, eigene Bilder oder Videoclips und eine optionale Tonspur. Das Studio rendert Hochkantvideos mit 720 × 1280 Pixeln und bis zu 60 Sekunden im geöffneten Browser. Es lädt je nach Browser MP4 oder WebM herunter und speichert das Ergebnis auf Wunsch als normalen Entwurf. Die Weiterbearbeitung und Freigabe erfolgen in Takt. Für YouTube Shorts kannst du die heruntergeladene Datei im bestehenden YouTube-Upload verwenden.

Mit **KI** im Beitragseditor erstellst oder überarbeitest du Texte, ergänzt Hashtags und kopierst Vorschläge für erste Kommentare oder Antworten. Unter **Statistik → KI-Analyse** kann das Studio die ausgewählten Planungszahlen übernehmen. Unter **Statistik → Beitragsleistung → KI-Analyse** übergibst du die verfügbaren Kennzahlen des gewählten Kanals. Du kannst auch eigene Kennzahlen einfügen.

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

### Aus erfolgreichen Beiträgen lernen

1. Öffne **Statistik → Beitragsleistung** oder **KI-Wissen → Beiträge**. Wähle einen [Kanal mit Statistikzugriff](versand.md#beitragsleistung) und 7, 30 oder 90 Tage. Bei LinkedIn wählst du bei Bedarf zusätzlich die Unternehmensseite.
2. Unter **Was funktioniert?** wählst du ein Ziel. Je nach Kanal kannst du zum Beispiel Kommentare, Videoaufrufe oder gespeicherte Pins vergleichen. Die Option **Interaktionen** addiert Likes, Favoriten oder Reaktionen und die Kommentare bzw. Antworten.
3. Wähle eine Marke und klicke auf **Für KI verwenden**. Je Marke und Kanal kannst du ein Ziel für ein Konto speichern. Auch frühere Beiträge ohne Markenzuordnung können einfließen. Bei einem gemeinsam genutzten Konto können deshalb mehrere Marken in den Vergleich einfließen.
4. Wähle dieselbe Marke und den passenden Kanal beim Schreiben, Überarbeiten oder Planen. Im Beitragseditor zeigt **KI-Kontext** an, welche Auswertung die KI für den Vorschlag erhalten hat. Unter **KI-Wissen → Beiträge** entfernt **Deaktivieren** die Einstellung und die gespeicherte Auswertung sofort.

**Beispiel** · Wenn Beiträge mit einer Frage im Median 16 Kommentare erhalten und Beiträge ohne Frage 1,5, schlägt Takt eine konkrete Frage als nächsten Test vor. Das Modell darf das Muster aufgreifen. Dein Auftrag hat Vorrang.

Takt berücksichtigt pro Kanal bis zu 20 Beiträge mit Text, die mindestens 24 Stunden alt sind und Messwerte für das Ziel haben. Ab drei Beiträgen kann ein eindeutiger Spitzenwert eine erste Idee liefern. Für ein wiederkehrendes Muster vergleicht Takt je mindestens zwei Texte mit und ohne Frage, Link, Hashtag, Liste, Absatz oder maximal 280 Zeichen. Die Mediane müssen sich um mindestens einen Zähler und bei positivem Ausgangswert um mindestens 25 Prozent unterscheiden. Die stärkere Gruppe muss mindestens zwei Drittel aller paarweisen Vergleiche gewinnen. Takt zeigt bis zu drei Muster. Alter, Werbung und Reichweite können die absoluten Zahlen beeinflussen.

Der gehostete Planer benötigt [Migration 0041](../drizzle/0041_ai_post_learning.sql), den Wissensspeicher und eine aktive Verbindung zum jeweiligen Dienst. Takt speichert die Einstellung und die Zusammenfassung verschlüsselt. Nach 24 Stunden lädt Takt bei der nächsten passenden Anfrage neue Zahlen. Bei einem Kontowechsel oder fehlender Verbindung wird die gespeicherte Auswertung übersprungen. **Neu auswerten** stößt den Abruf sofort an. Bei X können Abrufe Kosten verursachen, auch beim Speichern und bei der automatischen Aktualisierung. Wenn du das vermeiden möchtest, lass die Analyse für X ausgeschaltet.

Das Modell erhält Merkmale und Zahlen als Kontext. Es findet kein Modelltraining statt. Volltexte, Kontonamen und Links aus der Analyse bleiben außen vor. Die separate Freigabe für Stilbeispiele bleibt unabhängig davon. **Ohne Markenwissen** schaltet beides aus.

### Intelligente Posting-Zeiten

Unter **Statistik → Beitragsleistung** wählst du einen Kanal, den Zeitraum und das Ziel. Der Bericht zeigt die stärkste Zeit in **Europe/Berlin**. Über **Posting-Zeiten** öffnest du die Wochenplanung mit denselben Messwerten. Im Editor kannst du auch direkt unter **Posting-Zeiten → Beste Zeiten ermitteln** die letzten 90 Tage prüfen. Der einmalige Abruf bei X erfordert einen eigenen Klick und kann kostenpflichtig sein.

- Im Dialog gilt die eingestellte Kanalzeitzone. Eine Änderung berechnet die Zeitfenster neu. Takt zeigt bis zu drei Vorschläge und den nächsten freien Termin in den kommenden vier Wochen. Belegte Zeiten, Mindestabstand, Pausen und die Regeln für die Zeitumstellung werden berücksichtigt.
- **Übernehmen** ergänzt die Wochenzeit für diesen Kanal. Du kannst sie vor **Zeiten speichern** ändern. Im Editor schlägt **Freie Zeiten suchen** anschließend die nächsten freien Termine vor. Für mehrere Kanäle brauchen die Wochenpläne eine gemeinsame freie Zeit. Bestehende Beiträge behalten ihren Termin. Das Speichern löst keinen Versand aus.
- Takt vergleicht pro Konto bis zu 20 Beiträge je Abruf, auch Medien ohne Text. Mindestens sechs Beiträge müssen 24 Stunden alt sein und einen Messwert für das Ziel haben. Fehlende Zahlen zählen weder als Erfolg noch als Null.
- Takt gruppiert die Veröffentlichungen nach Wochentag und zweistündigen Fenstern ab Mitternacht. Jede Gruppe und die übrigen Beiträge müssen jeweils mindestens drei verschiedene Veröffentlichungstage abdecken. Der Median im Fenster muss um mindestens einen Zähler und bei positivem Vergleichswert um mindestens 25 Prozent höher liegen. Das Fenster muss mindestens zwei Drittel der paarweisen Vergleiche gewinnen.
- Gibt es keinen klaren Wochentag, prüft Takt die Uhrzeiten über mehrere Wochentage hinweg. Der angegebene Tag ist dann ein Testvorschlag. Die Uhrzeit stammt aus einem tatsächlich beobachteten Beitrag nahe der Fenstermitte. Unterschiede in Alter, Inhalt oder Reichweite können das Ergebnis beeinflussen.

Mit **Für KI verwenden** aktiviert die Marke auch den verschlüsselten Verlauf für das gewählte Konto, Ziel und Zeitfenster. **Verlauf** im Dialog wertet bis zu 120 Beiträge aus mehreren Abrufen aus. Gespeichert werden ein Hash der Beitrags-ID, der Veröffentlichungszeitpunkt und der letzte gültige Messwert. Jeder Beitrag zählt einmal. Bei einer Aktualisierung fallen ältere Einträge aus dem gewählten Zeitraum heraus. Ein Wechsel von Konto, Ziel oder Zeitraum beginnt einen neuen Verlauf. **Deaktivieren** entfernt ihn zusammen mit der Auswertung. Für bereits aktivierte Marken startet der Verlauf bei der nächsten Auswertung. **Neu auswerten** lädt die Messwerte sofort.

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

[Anmeldung, Werkzeuge und Beispiele](mcp.md) · Der private Sites-Server bietet unter `/mcp` kanalübergreifende Entwürfe, Kalendertermine, Medien und Sammelimporte. In Takt findest du Adresse und Datei-Upload unter **Einstellungen → MCP & API**. Die Freigabe bleibt im Planer.

### Coding-Agenten und wiederkehrende Shorts

Richte die [Automations-API](automations-api.md) ein und übergib `TAKT_API_URL`, `TAKT_API_TOKEN` und `TAKT_STUDIO_ROOT` an deinen lokalen Prozess. Das Projektverzeichnis begrenzt, welche Dateien übergeben werden können.

- Starte `node scripts/studio-mcp.mjs` als lokalen MCP-Server in deinem Coding-Agenten. `list_channels` zeigt zulässige Ziele, `deliver_short` übergibt gerenderte Videos, Bildreihen oder Text als Entwurf, und `get_post_status` liest den Beleg. Der Agent kann seine eigenen Render-Skripte im Projekt verwenden.
- Mit **Rezept exportieren** übernimmst du Thema, Markenvorgaben, Dauer und Kanäle in eine JSON-Datei. Passe bei Bedarf `days` (`mon` bis `sun`), `time`, `timezone` und `count` (1 bis 10) an. `images` und `audio` können lokale Projektdateien für das Rendering vorgeben.
- Für wiederkehrende Entwürfe führe `node scripts/studio-recipes.mjs rezept.json` regelmäßig über deinen lokalen Aufgabenplaner aus. Der Lauf verwendet FFmpeg mit `drawtext` und `libx264` sowie die KI-Konfiguration für Text. `--now` führt das Tagesrezept sofort aus. Storyboards, MP4s und Belege unter `.takt-studio/` werden beim Wiederholen desselben Tages wiederverwendet.
- Nach einem Prozessabsturz enthält `.run.lock` im betroffenen Tagesordner die Prozess-ID. Sobald dieser Prozess beendet ist, kannst du die Sperrdatei entfernen und den Lauf fortsetzen.

Die Werkzeuge übergeben Entwürfe zur Prüfung. Über MCP kannst du auch Kalendertermine ohne automatischen Versand reservieren. [MCP-Transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)

## Themen in Kommentaren erkennen

**Kommentare** zeigt für die geladenen Gespräche Hinweise auf Kaufinteresse, Kritik und Fragen. Die erste Einschätzung läuft im Browser anhand deutscher und englischer Formulierungen. Mehrere Hinweise können gleichzeitig zutreffen. Prüfe den Originaltext, besonders bei Ironie oder einem fehlenden Gesprächsverlauf. Die Zahlen beziehen sich auf die aktuelle Kanalauswahl, Suche und den Gesprächsstatus.

Wird dasselbe Thema in mehreren Fragen erkannt, kannst du es unter **Häufige Fragen** auswählen. **Serie erstellen** übernimmt die Themenbezeichnung in eine Kampagne. Ergänze dort deine eigenen Antworten und überprüfe die Fakten. Namen und Kommentartexte werden bei diesem Wechsel verworfen.

**Mit KI prüfen** öffnet die ersten zwölf sichtbaren Texte zur Kontrolle. Takt entfernt separate Autorenfelder und blendet gängige Kontaktangaben aus. Entferne persönliche Details, die im Text geblieben sind. Leere Felder werden übersprungen. Erst **Jetzt prüfen** übermittelt die Auswahl an das gewählte Modell. Die Antwort darf nur die drei Hinweise und eine vordefinierte Themenkategorie enthalten. Die Einordnung gilt für die aktuelle Ansicht. Sie löst weder eine Antwort noch eine Änderung des Gesprächsstatus aus.

## A/B-Tests

Unter **Übersicht → Kampagnen → A/B-Tests** oder **Beitragsleistung → A/B-Tests** kannst du zwei verschiedene Texte auf demselben Kanal vergleichen. Wähle **Varianten schreiben** für ein neues Paar oder **Beiträge vergleichen** für zwei vorhandene Beiträge.

1. Wähle ein Merkmal aus Einstieg, Aufbau, Ton oder Abschluss. Prüfe bei der Erstellung, ob sich die beiden Fassungen tatsächlich nur in diesem Merkmal unterscheiden. Die optionale KI-Anfrage erzeugt einen bearbeitbaren Vorschlag. Das Speichern legt beide Fassungen als Entwürfe mit Terminvorschlag an.
2. Wähle ein identisches Zeitfenster von 1, 3, 7, 14 oder 30 Tagen je Variante und als Messbeginn den tatsächlichen Veröffentlichungstag in der Zeitzone des Planers. Über **Beide einplanen** kannst du die Termine in den Kalender übernehmen. Der Versand erfordert eine separate Freigabe.
3. Übertrage die Messwerte für beide Zeiträume. Zähle pro Beobachtung höchstens ein Zielereignis, etwa Besuche mit Anfrage. Bei **Messlinks** verwendet Takt alle Messcodes des jeweiligen Beitrags und Kanals. Hier müssen für jeden Tag und jeden Messcode Werte vorliegen, einschließlich Tagen mit null Besuchen.
4. Takt zeigt die Ereignisraten und 95-%-Wilson-Intervalle an. Nur bei abgeschlossenen Zeitfenstern mit mindestens 100 Beobachtungen je Variante, mindestens zehn Zielereignissen insgesamt und getrennten Intervallen hebt Takt einen Vorsprung hervor. Organische Posts erreichen unterschiedliche Menschen zu unterschiedlichen Zeiten. Auch ein großer Abstand kann an anderen Faktoren liegen.
5. Sind beide Beiträge derselben ausgewählten Marke zugeordnet, übernimmt **Für KI übernehmen** die geprüfte Gestaltungsregel für diese Marke und diesen Kanal. Es werden nur die Merkmalsbezeichnung und die bevorzugte Umsetzung weitergereicht. Die detaillierten Zahlen bleiben in Takt. **Lernhinweis entfernen** widerruft die Präferenz. Geänderte Fassungen oder Werte machen die Übernahme ungültig. Mit **Messbeginn ändern** kannst du die aktuellen Fassungen neu vergleichen.

## Brand DNA

Öffne **KI-Wissen → Brand DNA** und wähle oben eine Marke aus. Ergänze Ton, Ansprache, Satzlänge, Emoji-Einsatz und Bildsprache. Alle Angaben sind freiwillig. Änderungen werden erst mit **Speichern** wirksam.

- **Farben aus Bild** ermittelt Farben und Licht lokal aus JPEG, PNG oder WebP bis 12 MiB. Das Referenzbild bleibt im Dialog. Takt speichert Farbwerte und Textvorgaben. Tippe auf die Farbfelder, um Farben anzupassen. Der Pfeil legt die Akzentfarbe für das Short-Studio fest.
- **Bildstil ableiten** ist eine optionale Vision-Anfrage mit einem persönlichen, bildfähigen Textmodell. Nach deiner Bestätigung erhält das Modell das ausgewählte Motiv mit maximal 720 Pixeln Kantenlänge. Überprüfe den vorgeschlagenen Text vor dem Speichern.
- **Aus Beiträgen lernen** untersucht lokal die verfügbaren bestätigten Stilbeispiele der gewählten Marke und schlägt eine Anrede, Satzlänge und Emoji-Häufigkeit vor. Über **Beiträge → Stil ableiten** kannst du zusätzlich eine ausführliche Stilanleitung erstellen lassen.
- Für Textaufträge nutzt Takt die Schreibpräferenzen. Bildaufträge erhalten die visuelle Richtung samt Palette. Die Sprachausgabe berücksichtigt den Ton, soweit er zur gewählten Sprechweise passt. Für die Transkription gilt das Glossar.
- In **Studio → Shorts** wird die Akzentfarbe beim Markenwechsel übernommen. Eine eigene, abweichende Farbauswahl bleibt erhalten. Unter **Eigene Vorgaben** kannst du eine andere Markenfarbe wählen.
