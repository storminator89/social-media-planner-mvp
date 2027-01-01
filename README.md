# Takt

Schreibe einen Beitrag, passe Text und Medien für jeden Kanal an und plane die Veröffentlichung im Kalender. Für ein kurzes Video kannst du im selben Arbeitsbereich ein Storyboard erstellen, Szenen vertonen und den fertigen Short als Entwurf übernehmen.

[Lokal starten](#lokal-starten) · [Screenshots](#einblicke) · [Designer](docs/grafikdesigner.md) · [Google & eigene Domain](docs/eigene-domain.md) · [11 Kanäle](#konten-verbinden) · [Installation](docs/installation.md) · [API](docs/automations-api.md) · [MCP](docs/mcp.md)

[![Takt mit einem Beitrag für Instagram und Facebook, der Terminuhr und der Wochenübersicht](docs/bilder/uebersicht.jpg)](docs/bilder/uebersicht.jpg)

## Lokal starten

Du brauchst Git und [Node.js](https://nodejs.org/de/download) mit npm. Empfohlen ist eine aktuelle Version von Node.js 24 LTS. Das [Projekt](package.json) setzt mindestens 22.13 voraus. Für den lokalen Start brauchst du weder eine Paketinstallation noch API-Schlüssel.

```sh
git clone https://github.com/storminator89/social-media-planner-mvp.git
cd social-media-planner-mvp
npm run dev
```

Öffne **[127.0.0.1:3000](http://127.0.0.1:3000)**. Lass das Terminal geöffnet. Mit `Strg+C` beendest du den Server. Ist Port 3000 belegt, starte mit `npm run dev -- --port 3100` und öffne [Port 3100](http://127.0.0.1:3100).

### Dein erster Beitrag

Wähle in der Übersicht zwei Kanäle und schreibe den Basistext. Öffne einen Kanalreiter, um nur dessen Fassung zu ändern. Speichere den Beitrag als **Entwurf** oder wähle Uhrzeit und **Planen**. Öffne danach **Entwürfe** oder **Planung**, um das Ergebnis zu prüfen.

> [!IMPORTANT]
> Die lokale Vorschau nutzt einen gemeinsamen Testarbeitsbereich ohne Anmeldung. SQLite und Medien liegen in `.local/`. Verwende Beispieldaten und betreibe den Entwicklungsserver ausschließlich auf deinem Rechner. Echte Kontoverbindungen und Versand erfordern den [geschützten Betrieb](docs/installation.md).

## Einblicke

Die Screenshots zeigen die aktuelle Oberfläche mit Beispieldaten aus der fiktiven Druckwerkstatt „Atelier Nord“. Klicke auf ein Bild für die volle Größe.

| [Wochenkalender](docs/redaktion.md) | [Studio für Shorts](docs/ki-studio.md#ki-studio-und-shorts) |
| --- | --- |
| [![Eine Woche mit zwölf Terminen, Uhrzeiten und Kanalzuordnungen](docs/bilder/planung.jpg)](docs/bilder/planung.jpg) | [![Ein 30-Sekunden-Short mit zwei Szenen und Hochkantvorschau](docs/bilder/studio.jpg)](docs/bilder/studio.jpg) |
| Termine verschieben, freie Zeiten finden und bestätigte Veröffentlichungen nachsehen. | Szenen schreiben, Bilder oder Clips ergänzen und das Video im Browser rendern. |

<details>
<summary><strong>KI-Wochenplan und mobile Entwürfe ansehen</strong></summary>

| [Redaktionsplan](docs/ki-studio.md#ki-wochenplan) | [Entwürfe](docs/redaktion.md#redaktioneller-ablauf) |
| --- | --- |
| [![KI-Plan mit Thema, drei Kanälen und freien oder belegten Terminen](docs/bilder/wochenplan.jpg)](docs/bilder/wochenplan.jpg) | [![Mobile Entwürfe mit Suche, Kanalfiltern und Serienplanung](docs/bilder/entwuerfe.jpg)](docs/bilder/entwuerfe.jpg) |

</details>

### Vom Wochenangebot zum Beitrag

Öffne **Mehr → Designer** oder starte im Beitragseditor. Wähle aus 576 Vorlagen und 77 Formaten. Mit **Strg + K** oder **⌘ + K** [findest du Vorlagen, Ebenen und Werkzeuge](docs/grafikdesigner.md#im-designer-suchen).

- Unter **[KI-Redaktion](docs/grafikdesigner.md#ki-redaktion)** findest du 100 Vorlagen für Modell-Releases, KI-Labs, Vergleiche, Forschung und Praxis mit 31 Firmenlogos. Außerdem gibt es sechs KI-Karussells mit je fünf Seiten und 30 eigens dafür generierten Sunburst-Motiven.
- Unter **[Fotografie](docs/grafikdesigner.md#fotografie)** vergleichst du dein Foto und deine Texte in neun Layouts. Setze einen Fokuspunkt für den Zuschnitt oder starte mit einem der zwölf KI-generierten Fotomotive. Zeige vier Angebote [als Einzelbild oder Karussell](docs/grafikdesigner.md#wochenkorb).
- Unter **[Illustrationen](docs/grafikdesigner.md#illustrationen)** findest du 200 fertige Vorlagen zu 24 Themen. Öffne [Einzelmotive](docs/grafikdesigner.md#einzelmotive) auf transparenter Fläche, [wechsle das Motiv](docs/grafikdesigner.md#motiv-wechseln) mit Vorschau oder gestalte eine [ganze Serie](docs/grafikdesigner.md#motivserien). Die [erste Sammlung](docs/vorlagen/Takt-100-Motivideen.xlsx) und das [Atelier](docs/vorlagen/Takt-Atelier.xlsx) enthalten je 100 Motive für Excel.
- Unter **[Illustrationen → Atelier](docs/grafikdesigner.md#atelier)** wechselst du die Kulisse unabhängig vom Motiv. Vergleiche sechs Fassungen mit deinem Text und öffne bei Bedarf weitere Hintergründe. Für ein Wochenangebot kannst du mit „Erdbeeren“ beginnen und über **Angebotsserie** neun Seiten mit eigenen Preisfeldern anlegen.
- In **[Illustrationen → Clips](docs/grafikdesigner.md#motive-animieren)** kannst du jede der 200 Zeichnungen abspielen. Beim Segelboot bewegen sich Boot, Möwen und Wasser unabhängig voneinander. Du kannst Texte und Farben ändern, die Bewegung anpassen und den Clip als Video für einen Beitrag übernehmen.
- **[Themen](docs/grafikdesigner.md#themen)** bündelt alle Vorlagen in zwölf Bildwelten. Wähle zum Beispiel Markt, Reisen oder Musik. Unter **Motive** startest du mit einem einzelnen Foto oder freigestellten Produkt.
- **[Freistil](docs/grafikdesigner.md#freistil)** bringt Collagen, Plakate und zwei Karussells direkt in die Vorlagenauswahl. Unter **Elemente → Freistil** ziehst du einzelne Aufkleber in jedes Design und änderst die Schrift.
- **[Edition](docs/grafikdesigner.md#edition)** enthält zwölf Einzelmotive und vier Karussells. Passe Datum und Treffpunkt für den nächsten Lauf an oder ersetze im Wochenangebot Produktfoto, Preis und Logo.
- Mit **P** öffnest du die [Beitragsvorschau](docs/grafikdesigner.md#beitragsvorschau). Wische durch das Karussell, prüfe Text und Preise in einer Story und übernimm das passende Format als Kopie.
- Mit **[SVG & Logos](docs/grafikdesigner.md#svg-und-logos)** färbst du eigene Vektorgrafiken oder sechs mitgelieferte Signets um und platzierst sie im Motiv. Speichere die Gruppe als eigenes Element für die nächste Aktion.
- Mit dem [Zeichenstift](docs/grafikdesigner.md#pfad-zeichnen) erstellst du eigene Formen und passt die Kurven von SVG-Logos direkt im Motiv an.
- Unter [Formen kombinieren](docs/grafikdesigner.md#formen-kombinieren) kannst du eigene Konturen aus mehreren Formen bauen oder mit einem der zwölf [Gutscheine](docs/grafikdesigner.md#gutscheine) beginnen.
- [Aus einer PNG-Datei wird ein Logo mit editierbaren Farben](docs/grafikdesigner.md#bilder-in-pfade-umwandeln). Wähle Farben, Stempel oder Silhouette und speichere die Formen als Ebenen oder SVG.
- In **[Marken](docs/grafikdesigner.md#marken-und-filialen)** speicherst du für jede Filiale Namen, Adresse, Logos, Farben und Schriften. Prüfe den Wechsel auf einem Angebot oder einem ganzen Karussell, bevor du ihn übernimmst.
- Per [Rechtsklick oder **…**](docs/grafikdesigner.md#aktionen-direkt-am-motiv) wählst du auch das Foto unter einem Aufkleber aus. Zeige auf eine Miniatur und der Rahmen im Motiv verrät, welche Ebene du triffst.
- Mit der **[Zwischenablage](docs/grafikdesigner.md#zwischenablage)** übernimmst du Logos, Texte und ganze Ebenengruppen aus anderen Designs. Ziehe sie ins Motiv oder ersetze nur den Inhalt.
- **[Panorama-Karussell](docs/grafikdesigner.md#panorama-karussell)** verteilt ein Foto nahtlos auf zwei bis zehn Seiten. Bearbeite die Preise einzeln und wische vor dem Export durch die Vorschau.
- **[Aus Text](docs/grafikdesigner.md#aus-text)** zeigt sechs Layouts mit deinem Beitrag, den Fotos und deiner Marke. Ein Absatz kann zur eigenen Karussellseite werden. Überschrift, Text und Bilder lassen sich einzeln bearbeiten.
- Mit **[Layout wechseln](docs/grafikdesigner.md#layout-wechseln)** vergleichst du Vorlagen mit deinen eigenen Inhalten. Ein frisches Design für die nächste Aktion behält Fotos, Preise und Mengenangaben.
- Im **[Versionsverlauf](docs/grafikdesigner.md#versionsverlauf)** kannst du Freigaben benennen, Änderungen an Preisen oder Texten vergleichen und einen früheren Stand als Kopie öffnen oder wiederherstellen.
- **[Seitenübersicht](docs/grafikdesigner.md#seiten-kombinieren)** öffnest du mit **G**. Kombiniere Seiten aus verschiedenen Designs und Vorlagen zu einem Karussell oder Prospekt. Mit **[Auf Seiten](docs/grafikdesigner.md#ebenen-auf-mehrere-seiten-übertragen)** änderst du zum Beispiel den Filialnamen oder den Stil aller Preisschilder auf einmal.
- Unter **[Saison](docs/grafikdesigner.md#saisonaktionen)** findest du Angebote, Wochenprospekte, Plakate, Storys und Karussells für 15 Anlässe, darunter Black Friday, Silvester und Schulanfang.
- **[Schriftkunst](docs/grafikdesigner.md#text-auf-pfad)** setzt frei änderbaren Text auf Kreise, Bögen und eigene Linien. Nutze eine der neun Vorlagen oder zeichne den Schriftzug selbst.
- **[Diagramme & Tabellen](docs/grafikdesigner.md#diagramme-und-tabellen)** zeigen Preise, Öffnungszeiten und Umfragen. Du kannst Zellen direkt bearbeiten, Daten aus Excel übernehmen und das Ergebnis sofort im Motiv sehen.
- **[QR-Codes](docs/grafikdesigner.md#qr-codes)** verbinden den Wochenprospekt, die Speisekarte oder das Ticketmotiv mit deiner Website. Für mehrere Filialen kannst du die Ziele aus einer Tabellenspalte übernehmen.
- **[Mehrere Formate](docs/grafikdesigner.md#mehrere-formate)** macht aus einem Motiv bis zu acht bearbeitbare Varianten. Prüfe jede Seite, verschiebe die Preisschilder für den Story-Ausschnitt und speichere die Kopien gemeinsam. Mit **[Beitrag planen](docs/grafikdesigner.md#kanalbilder)** kommst du direkt zu einem Beitrag mit dem passenden Bild für jeden Kanal.
- **[Mockups](docs/grafikdesigner.md#mockups)** zeigen den Wochenprospekt auf einem Aufsteller, einen Entwurf auf dem Handy oder dein Logo auf einer Tasche. Mit [eigenen Szenen](docs/grafikdesigner.md#eigene-szenen) richtest du ein Foto deines Ladens einmal ein und tauschst jede Woche das Motiv aus.
- Mit **[Perspektive](docs/grafikdesigner.md#perspektive)** legst du ein Logo um einen Becher oder passt ein Plakat an die vier Ecken eines Schildes an.
- **[Farbtausch](docs/grafikdesigner.md#farben-im-foto-tauschen)** passt bis zu fünf Farbtöne im Foto an und speichert auf Wunsch eine zweite Variante als eigene Seite.
- **[Retusche](docs/grafikdesigner.md#fotos-retuschieren)** entfernt kleine Flecken, kopiert Details und färbt gezielt Teile eines Fotos. Speichere das Ergebnis als Kopie in der Mediathek.
- **[Fotokunst](docs/grafikdesigner.md#fotofüllungen-und-mischmodi)** bringt Fotos in Buchstaben und Formen. Tausche das Motiv und den Text einzeln aus oder befülle beide aus einer Tabelle.
- **[Eigene Vorlagen](docs/grafikdesigner.md#eigene-vorlagen)** bewahren das Layout deiner Aktion. Wähle beim Speichern Schnellfelder für Foto, Preis oder Zeitraum und erstelle aus dem Muster die nächste Ausgabe.
- **[Serie aus Tabelle](docs/grafikdesigner.md#serie-aus-tabelle)** macht aus einem Motiv bis zu zehn bearbeitbare Seiten. Probiere es mit der [Excel-Preisliste für acht Aktionen](docs/vorlagen/Takt-Aktionspreise.xlsx) oder fülle deine eigenen Texte und Bilder aus einer Tabelle.
- Unter **Inhalte** tauschst du Fotos und Texte aus. **[Elemente](docs/grafikdesigner.md#eigene-elemente)** bietet 60 editierbare Preisetiketten, Sticker, Gutscheine, Verzierungen und Fotomontagen. Eigene Ebenen speicherst du für das nächste Motiv.
- Unter **[Verwenden → PDF](docs/grafikdesigner.md#pdf-und-druckbögen)** wird eine Serie zum digitalen Katalog, zum Plakat mit Beschnitt oder zum Druckbogen mit bis zu zwölf Angeboten oder Gutscheinen.
- Unter **[Animieren](docs/grafikdesigner.md#animieren-und-als-video-verwenden)** machst du aus einer Grafik oder einer Angebotsserie einen Clip. Stelle in der **[Zeitleiste](docs/grafikdesigner.md#zeitleiste-und-preisfolge)** ein, wann Texte und Fotos erscheinen. Mit **Preisfolge** streichst du den alten Preis im Video durch und blendest das Angebot ein. Ein **[Aktionsstil](docs/grafikdesigner.md#aktionsstile)** animiert die ganze Angebotsserie passend zum Anlass. Mit **[Keyframes](docs/grafikdesigner.md#keyframes)** bewegst, drehst und skalierst du einzelne Ebenen oder eine ganze Gruppe direkt im Video. Zeichne einen **[Bewegungspfad](docs/grafikdesigner.md#bewegungspfade)** für ein Produkt oder eine ganze Gruppe. Lade den Clip als MP4 oder WebM herunter oder übernimm ihn in einen Beitrag.
- Mit **[Anordnen und Hilfslinien](docs/grafikdesigner.md#anordnen-und-hilfslinien)** bringst du Fotos und Preisgruppen ins Raster. Das Design speichert deine Hilfslinien je Seite.
- Mit **[Stile](docs/grafikdesigner.md#stile)** testest du Farben und Schriften am eigenen Motiv und überträgst sie bei Bedarf auf alle Seiten. [Farbverläufe](docs/grafikdesigner.md#farbverläufe) geben Text, Formen und Hintergründen bis zu fünf Farben.

Über **Verwenden → Beitrag planen** landen deine Motive samt Alternativtext im Editor.

| [Gestalten](docs/grafikdesigner.md) | [Angebote vorbereiten](docs/grafikdesigner.md#wochenangebote) |
| --- | --- |
| [![Galerie mit editierbaren Produktmotiven, Plakaten, Veranstaltungen und Angeboten](docs/bilder/designer-vorlagen.jpg)](docs/bilder/designer-vorlagen.jpg) | [![Wochenangebot mit vier Produkten, altem und neuem Preis sowie Grundpreis](docs/bilder/designer-wochenangebote.jpg)](docs/bilder/designer-wochenangebote.jpg) |
| Einzelne Wörter gestalten, Fotos freistellen und [auf dem Motiv zeichnen](docs/grafikdesigner.md#zeichnen). | Liste aus Excel einfügen, Produktfotos zuordnen und für die nächste Woche kopieren. |

### Eine Woche freigeben

Im gehosteten Takt öffnest du **Planung → Woche prüfen**. Du siehst pro Termin den genauen Kanaltext, das Medium und das Zielkonto. Für LinkedIn und Pinterest wählst du bei Bedarf einmal die Unternehmensseite oder Pinnwand für die Woche aus. Über **Woche freigeben** bestätigst du alle versandbereiten Varianten. Einzelne kannst du vorher abwählen.

[![Wochenfreigabe mit fünf Kanalvarianten, einer LinkedIn-Unternehmensseite und den Versandzeiten für ein Beispielatelier](docs/bilder/wochenfreigabe.png)](docs/bilder/wochenfreigabe.png)

Nach der Bestätigung läuft der Versand bei geschlossenem Browser weiter. Der Kalender unterscheidet **Freigegeben** und **Veröffentlicht**. [Kanäle, Zeitfenster und offene Freigaben](docs/versand.md#woche-freigeben)

### Versandwarnungen

Über die **Glocke** im Planer siehst du, bei welchen Terminen eine Freigabe fehlt, ein Zugang vor dem Versand abläuft oder ein Anbieter die Veröffentlichung nicht bestätigt hat. Ein Klick öffnet den passenden Beleg, das Konto oder den Beitrag in der Queue.

Mit **Aktivieren → Erlauben → Test senden** richtest du Web Push für diesen Browser ein. Bei geschlossenem Takt-Tab prüft der eingerichtete Zeitdienst weiter und meldet neue Probleme gesammelt. [Warnungen und Hintergrundbetrieb einrichten](docs/versand.md#versandwarnungen)

<details>
<summary><strong>Warnungen und fehlende Freigaben ansehen</strong></summary>

[![Versandwarnungen mit einem offenen Facebook-Beleg, einer abgelaufenen LinkedIn-Verbindung und einer fehlenden Freigabe](docs/bilder/versandwarnungen.png)](docs/bilder/versandwarnungen.png)

</details>

### Medien je Kanal

Im Editor kannst du denselben Beitrag mit unterschiedlichen Anhängen vorbereiten, etwa einem Foto für Facebook und einem Hochkantvideo für Instagram. Öffne dazu den jeweiligen Kanalreiter und wähle **Medien je Kanal**. [Varianten und Medien verwalten](docs/redaktion.md#medien-je-kanal)

### KI mit Markenwissen

Unter **KI-Wissen → Dokumente** pflegst du Markdown-Notizen. Über **Web & GitHub** prüfst du öffentliche Quellen und gibst einzelne Dokumente für die KI frei. Optional dienen frühere Veröffentlichungen als Stilbeispiele. In der [Beitragsleistung](docs/ki-studio.md#aus-erfolgreichen-beiträgen-lernen) kannst du der KI zeigen, welche Textmerkmale auf einem Kanal mit deinem Ziel zusammenhängen, etwa mehr Antworten, gespeicherten Pins oder Videoaufrufen. Der **KI-Plan** schlägt Texte für freie Termine vor. Du entscheidest, welche Entwürfe du übernimmst.

[OpenAI verbinden und Modelle wählen](docs/ki-studio.md#persönlicher-openai-zugang) · [Markenwissen pflegen](docs/ki-studio.md#ki-wissen-nach-marke) · [Eigenes Modell verwenden](docs/ki-studio.md#eigenes-ki-modell)

### Vom Thema zum Ergebnis

Auf der geschützten Takt-Seite bündelt **Dein Briefing** die vorbereiteten Texte, Rückfragen und Freigaben. Der Screenshot zeigt Beispieldaten. [Autopilot einrichten](docs/ki-studio.md#autopilot-und-content-radar) · [Kanaltexte vergleichen](docs/ki-studio.md#ki-wochenplan) · [Kundenbereiche einrichten](docs/agentur.md)

[![Briefing mit drei vorbereiteten Beiträgen, einer Anfrage, einer Teamaufgabe und zwei Kampagnenaktionen](docs/bilder/briefing.png)](docs/ki-studio.md#dein-briefing)

| Aufgabe | Einstieg |
| --- | --- |
| Quellen und Beiträge bei geschlossenem Takt vorbereiten | [Briefing → Morgenbriefing](docs/ki-studio.md#morgenbriefing) |
| Vorschläge prüfen, wichtige Kommentare öffnen und Erfolge wiederverwenden | [Übersicht → Briefing](docs/ki-studio.md#dein-briefing) |
| Texte und Termine je Kanal prüfen und gemeinsam einplanen | [KI-Plan → Termine je Kanal](docs/ki-studio.md#termine-je-kanal) |
| Ein Monatsziel setzen und bis zu zwölf Wochen vorausplanen | [Autopilot → Strategie](docs/ki-studio.md#monatsziel-und-strategie) |
| Wettbewerb beobachten und Themenlücken finden | [Autopilot → Markt](docs/ki-studio.md#markt-und-wettbewerb) |
| Eigene Quellen, RSS und GitHub-Releases verfolgen | [Übersicht → Autopilot](docs/ki-studio.md#autopilot-und-content-radar) |
| Neue Releases erkennen und Beiträge, X-Thread und Short vorbereiten | [Autopilot → Releases](docs/ki-studio.md#neue-releases-vorbereiten) · [Kampagne prüfen](docs/ki-studio.md#release-kampagne) |
| Aus einem Artikel eine Serie mit bis zu zehn Formaten erstellen | [Übersicht → Kampagnen](docs/ki-studio.md#content-recycling-und-kampagnen) |
| Aus einem längeren Video einen Hochkantclip mit Untertiteln schneiden | [Studio → Shorts](docs/ki-studio.md#video-in-shorts) |
| Besuche und Anfragen aus der Webanalyse je Beitrag zuordnen | [Beitragsleistung → Website-Erfolg](docs/automations-api.md#website-erfolg-messen) |
| Kaufinteresse, Kritik und wiederkehrende Fragen erkennen | [Kommentare](docs/ki-studio.md#themen-in-kommentaren-erkennen) |
| Varianten im selben Kanal vergleichen und Lernhinweise freigeben | [Kampagnen → A/B-Tests](docs/ki-studio.md#ab-tests) |
| Farbpalette, Ton und Bildsprache je Marke speichern | [KI-Wissen → Brand DNA](docs/ki-studio.md#brand-dna) |
| Kundenbereiche einrichten und Beiträge gemeinsam prüfen | [Mehr → Kunden & Freigaben](docs/agentur.md) |

## Google-Anmeldung und Kundenbereiche

Auf deiner eigenen Domain genügt **Mit Google fortfahren** für Anmeldung und Registrierung. Du entscheidest, ob sich Personen selbst registrieren dürfen oder eine Einladung benötigen. Unter **Einstellungen → Mein Konto** verwaltest du Sitzungen. Als Betreiber kannst du dort auch einladen und Zugänge sperren.

[![Takt-Anmeldung für einen Beispielkunden mit Google](docs/bilder/google-anmeldung.jpg)](docs/eigene-domain.md)

Für getrennte Kundenbereiche erhält jede Subdomain einen eigenen Worker, eine eigene Datenbank, private Medien und eigene Schlüssel. Auch innerhalb einer Domain bleiben die Planer der einzelnen Konten privat. [Eigene Domain einrichten](docs/eigene-domain.md) · [Zugänge verwalten](docs/eigene-domain.md#zugänge-verwalten)

## Konten verbinden

Öffne im gehosteten Planer **Verbindungen → Einrichtung**. Dort siehst du, ob du dich anmelden kannst und welche Freigaben fehlen. Ein Kalendereintrag allein löst keinen Versand aus. Für den automatischen Versand brauchst du einen eingerichteten Scheduler und einen freigegebenen Auftrag.

| Kanal | Was du nach der Einrichtung tun kannst | Terminversand |
| --- | --- | :---: |
| [Facebook](docs/versand.md#facebook-und-instagram-einrichten) | Text, Bild oder Reel auf einer Seite veröffentlichen | Ja |
| [Instagram](docs/instagram-login.md) | Bild oder Reel über ein Business- oder Creator-Konto veröffentlichen | Ja |
| [LinkedIn](docs/linkedin-login.md) | Text und Bild auf dem Profil oder einer separat freigegebenen Unternehmensseite veröffentlichen, MP4 auf Seiten | Ja |
| [Threads](docs/social-providers.md#threads-direkt-veröffentlichen) | Text veröffentlichen | Ja |
| [Pinterest](docs/pinterest-login.md) | Bild-Pin auf einer eigenen öffentlichen Pinnwand speichern | Ja |
| [Bluesky](docs/bluesky-login.md) | Text mit bis zu vier Bildern senden | – |
| [Mastodon](docs/mastodon-login.md) | Text über ein Profil bei kanoa.de senden | – |
| [Reddit](docs/reddit-login.md) | Textbeitrag mit Titel, Community und Flair bestätigen | – |
| [YouTube](docs/youtube-login.md) | Video, Titel und Beschreibung prüfen und den Upload freigeben | – |
| [TikTok](docs/tiktok-login.md) | Video ins TikTok-Postfach übertragen und dort veröffentlichen | – |
| [X](docs/x-login.md) | Text im X-Editor öffnen und dort bestätigen | – |

Für alle elf Kanäle kannst du Termine vormerken und Inhalte [manuell übergeben](docs/manuelle-kanaluebergabe.md). Die [Funktionsübersicht](docs/funktionen.md) beschreibt die unterstützten Formate und Grenzen je Dienst.

Die [Social Inbox](docs/versand.md#kommentar-postfach) unterstützt direkte Antworten auf neun Kanälen. Suche nach Namen, Beiträgen oder Text, aktiviere Hinweise pro Kanal und markiere Gespräche als erledigt. Mit Schreibfreigabe sendest du geprüfte Antworten direkt an Facebook, Instagram über Facebook, LinkedIn-Unternehmensseiten, YouTube, Threads, Bluesky, Mastodon, Reddit oder X. Bei reinem Lesezugriff kannst du den Entwurf kopieren. Auf Wunsch entwirft die KI eine Antwort in deinem Ton.

Die [Beitragsleistung](docs/versand.md#beitragsleistung) vergleicht Beiträge auf allen elf Kanälen, sofern Konto und API die passenden Leserechte haben. Du wählst das Ziel pro Marke und Kanal. Die [intelligenten Posting-Zeiten](docs/ki-studio.md#intelligente-posting-zeiten) zeigen dir, wann bisherige Beiträge besonders gut ankamen. Übernimm passende Zeiten direkt in deinen Wochenplan.

<details>
<summary><strong>Facebook und Instagram einrichten</strong></summary>

Für den Weg über Facebook hinterlegst du `TAKT_META_CONFIGURATION` und aktivierst `TAKT_META_ENABLED`. Speichere `TAKT_META_APP_SECRET` und `TAKT_META_KEYRING_JSON` als Server-Secrets. Für Beiträge brauchst du `TAKT_META_PUBLISHING_ENABLED`, für den befristeten Medienabruf durch Instagram zusätzlich `TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED`.

[Meta einrichten](docs/versand.md#facebook-und-instagram-einrichten) · [Direkter Instagram-Login](docs/instagram-login.md) · [Einrichtung prüfen](docs/konten-check.md)

</details>

## Automations-API

Mit [MCP](docs/mcp.md) kannst du aus ChatGPT oder einem Coding-Agenten Beiträge und Shorts als Entwürfe übergeben. Die [HTTP-API](docs/automations-api.md) unterstützt Uploads, kanalweise Texte, Planung und Statusabfragen.

### Beitragsabruf und Versand

| Modus | Wirkung |
| --- | --- |
| `draft` | Entwurf speichern |
| `plan` | Kalendertermin ohne Versandauftrag anlegen |
| `schedule` | Versand zum angegebenen Zeitpunkt beauftragen |
| `publish` | Versand beim nächsten Scheduler-Lauf beauftragen |

Starte mit einem [Beispiel für einen Entwurf](docs/automations-api.md#beitragsabruf-und-versand). Lokal sind Upload, `draft` und `plan` mit einem eingerichteten API-Token verfügbar. Der [Terminversand](docs/versand.md#meta-versand-zum-kalendertermin) braucht eigene Freigaben.

## Entwicklung

Führe die Befehle im Projektverzeichnis aus. Für die automatisierten Tests brauchst du keine echten Social-Media-Konten.

| Befehl | Zweck |
| --- | --- |
| `npm run check` | JavaScript-Syntax prüfen |
| `npm test` | Worker bauen und die Testsuite ausführen |
| `npm run test:channels` | Anmeldung, Planung und Versand mit simulierten Anbietern testen |
| `npm run build` | Planer für Sites und eigene Domains, Scheduler, Automations-API und TikTok-Medien-Worker in `dist/` erzeugen |
| `npm run setup:domain -- --origin https://takt.example.org` | Google-Rückkehradresse und getrennte Speicher für eine eigene Domain vorbereiten |
| `npm run check:setup -- --callbacks https://planner.example facebook instagram` | Rückkehradressen für die eigene HTTPS-Domain ermitteln |

[Installation und Updates](docs/installation.md) · [Browser-Tests](docs/installation.md#browser-tests) · [Medienspeicher prüfen](docs/konten-check.md#medienspeicher) · [Letzte Änderungen](https://github.com/storminator89/social-media-planner-mvp/commits/main/)
