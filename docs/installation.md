# Takt gehostet betreiben

[Zurück zur README](../README.md)

Für die lokale Vorschau genügt der [Schnellstart](../README.md#lokal-starten). Wähle für den gehosteten Betrieb den Zugang passend zur Installation.

| Zugang | Anleitung | Worker |
| --- | --- | --- |
| Google mit Registrierung, optional eigene Kundensubdomains | [Eigene Domain und Google einrichten](eigene-domain.md) | `dist/domain/index.js` |
| Private Site mit bestehender ChatGPT-Anmeldung | [Sites Dispatch einrichten](#planer-bereitstellen) | `dist/server/index.js` |

Der folgende Abschnitt gilt für Sites Dispatch. Nur der Worker für die eigene Domain prüft selbst Google-Anmeldungen. Der Sites-Worker vertraut den von Dispatch gesetzten Identitätsheadern und darf niemals frei im Internet erreichbar sein.

## Planer bereitstellen

1. Verwende eine aktuelle, gepatchte Version von Node.js ab 22.13. Baue den ausgecheckten Stand mit `npm run build`. Der Befehl lädt nichts hoch.
2. Richte eine private Site mit authentifiziertem Dispatch ein. Binde die D1-Datenbank als `DB` und für Bilder und Videos einen privaten R2-Bucket als `BUCKET` ein.
3. Sichere bei einem Update zuerst die Datenbank, Medien und Schlüssel. Wende auf der gehosteten Datenbank nur ausstehende SQL-Migrationen in der Reihenfolge des [Drizzle-Journals](../drizzle/meta/_journal.json) an. Der aktuelle Stand endet bei [0045_delivery_alerts](../drizzle/0045_delivery_alerts.sql). Die lokale SQLite-Datenbank hat eine eigene Migrationshistorie.
4. Setze `TAKT_SITE_ID` und `TAKT_SITE_ORIGIN` für die Site. Registriere die Rückkehradressen für die benötigten Dienste und hinterlege die passenden Secrets auf dem Server. Die folgenden Befehle helfen bei der Vorbereitung.
5. Stelle den Planer mit dem geprüften Build bereit. Melde dich über die Site an und speichere einen Testentwurf. Prüfe nach dem Neuladen Text und Medien. Öffne **Verbindungen → Einrichtung**, bevor du die Freigabe für einen Dienst anforderst.

| Einstiegspunkt | Einsatz |
| --- | --- |
| `dist/server/index.js` | Planer mit eingebetteter Oberfläche und authentifizierten APIs |
| `dist/scheduler/index.js` | Optionaler [Terminversand](versand.md#meta-versand-zum-kalendertermin) über Cron |
| `dist/automation/index.js` | Separate [Automations-API](automations-api.md) mit Token und optionaler Medienauslieferung |
| `dist/tiktok-media/index.js` | Separater [Medienabruf für TikTok](tiktok-login.md) |

Für das [Morgenbriefing](ki-studio.md#morgenbriefing) auf einer privaten Einzelkonto-Site nutzt der Hauptworker den [vorhandenen Cloud-Timer](versand.md#optionaler-cloud-versand). Die Installation braucht `TAKT_SITE_ORIGIN`, `TAKT_SITE_ID`, `TAKT_LINKEDIN_SETUP_OWNER` als Betreiberkennung, `TAKT_CLOUD_QUEUE_MINUTES`, `TAKT_AI_VAULT_KEY` und die Migrationen bis einschließlich 0044. Für die Textaufträge hinterlegt der Betreiber seinen OpenAI-Zugang in Takt. Eine reine Quellenprüfung benötigt keinen Modellzugang. Die Funktion ist standardmäßig ausgeschaltet.

Plane den Scheduler und die zusätzlichen Worker nur für die benötigten Funktionen ein. Verwende für die beteiligten Worker dieselbe Arbeitsbereichszuordnung und konsistente Schlüssel. [KI und Markenwissen](ki-studio.md#persönlicher-openai-zugang) haben eigene Voraussetzungen.

## Web Push einrichten

Für [Versandwarnungen bei geschlossenem Tab](versand.md#versandwarnungen) benötigen der Planer und der ausführende Zeitdienst dieselbe private HTTPS-Site, D1 mit Migration `0045_delivery_alerts` und das gemeinsame Server-Secret `TAKT_DELIVERY_PUSH_KEY`. Die Glocke kann bei gehosteten Installationen auch ohne Push Hinweise anzeigen.

1. Erzeuge pro Site einmalig ein Schlüsselpaar und einen separaten Speicherschlüssel mit [create-delivery-keys.mjs](../scripts/create-delivery-keys.mjs). Leite die Ausgabe von `node scripts/create-delivery-keys.mjs` direkt über die Standardeingabe deines Secret-Managers in das geschützte Secret. Das Skript verweigert die Ausgabe ins Terminal. Schalte die Protokollierung von Befehlsausgaben aus.
2. Behalte das Secret bei Updates bei. Eine Änderung kann die Entschlüsselung gespeicherter Geräte verhindern und erfordert eine erneute Aktivierung. Browser erhalten nur den öffentlichen Anwendungsschlüssel.
3. Aktiviere den vorhandenen [Scheduler](versand.md#meta-versand-zum-kalendertermin) oder [privaten Cloud-Timer](versand.md#optionaler-cloud-versand). Die Prüfung läuft nach jedem Versandlauf, auch bei einer leeren Queue. Die Hintergrundprüfung benötigt HTTPS-Zugriff auf den Push-Dienst des Browsers. Takt unterstützt die freigegebenen Adressen von Google, Mozilla, Apple und Microsoft.
4. Öffne den Planer direkt und aktiviere auf einem Testgerät die Glocke. Prüfe mit **Test senden** den tatsächlichen Empfang. Nach dem nächsten Zeitlauf zeigt die Glocke unter **Letzter Lauf** den Prüfzeitpunkt an. Ein erfolgreicher Push-Test allein belegt keinen laufenden Zeitdienst.

## Bestehende Installation aktualisieren

Für eine lokale Installation mit unverändertem `main` beendest du zuerst den Server. Sichere den vollständigen Ordner `.local/` einschließlich Medien an einem privaten Ort. Prüfe mit `git status`, ob du eigene Änderungen hast. Bei einem sauberen Arbeitsverzeichnis aktualisierst du mit `git pull --ff-only origin main` und startest mit `npm run dev` neu. Der lokale Server führt seine eigenen Migrationen beim Start aus.

Bei einer gehosteten Installation behältst du die Site-ID, die Speicherbindungen und alle vorhandenen Schlüssel. Prüfe ausstehende Migrationen und baue alle verwendeten Worker aus demselben Commit. Kontrolliere nach dem Update einen gespeicherten Beitrag, dessen Medien, die Kontofreigaben und den letzten Scheduler-Lauf. Die folgenden Vorlagen sind nur für neue Installationen gedacht.

## Sicherer Betrieb

- Den Sites-Worker nur hinter Sites Dispatch betreiben. Der vorgeschaltete Dienst authentifiziert den Nutzer und setzt `oai-authenticated-user-id`. Der separate Domain-Worker entfernt eingehende Identitätsheader und stellt die Kennung selbst aus der geprüften Sitzung bereit.
- Für `TAKT_SITE_ORIGIN` die exakte HTTPS-Adresse der Site ohne Pfad oder abschließenden Schrägstrich verwenden. Bei einem Domainwechsel auch die Anmelderückleitungen der Anbieter anpassen.
- Zugangsdaten ausschließlich in den vorgesehenen Server-Secrets oder der geschützten Kontoeinrichtung hinterlegen. Die lokale Vorschau auf einem unterstützten, aktuell gepatchten Node.js betreiben. Bei einem bestehenden lokalen Arbeitsverzeichnis auch die Rechte älterer Medien und Backups prüfen.
- Skripte und Stylesheets von derselben Site laden. Inline-Skripte, Inline-Styles und das Einbetten in Frames sind gesperrt. Private Antworten werden mit `no-store` ausgeliefert.
- Der KI-Wissensimport ist für öffentliche HTTPS-Seiten vorgesehen. Der Abruf muss über den öffentlichen Netzwerkzugang des gehosteten Workers erfolgen. Eine URL-Prüfung allein bietet bei einem eigenen Transport keinen Schutz vor Zugriffen auf private Netze.

`npm test` erzeugt den Worker und prüft unter anderem die Zugriffsgrenzen, die Auslieferung privater Medien sowie die Größen- und Zeitlimits beim Einlesen von Anfragen.

## Neue Installation vorbereiten

Mit `npm run setup:accounts -- --origin https://planner.example --site meine-site --out .dev.vars.neu instagram facebook` erstellst du eine [private Vorlage für die gewählten Anbieter](konten-check.md#private-vorlage-für-eine-neue-installation). Sie enthält bereits die passenden Rückkehradressen und zufällige Schlüssel. Ersetze die Beispieldomain und Site-ID vor dem Aufruf. Ergänze danach die Zugangsdaten und prüfe die Vorlage mit `npm run check:setup -- --file .dev.vars.neu instagram facebook`. Bei einer **bestehenden Installation** behältst du die bisherigen Schlüssel und verwendest den folgenden Check.

## Einrichtung lokal prüfen

Für die Registrierung der Anbieter-Apps kannst du die Rückkehradressen vorab erzeugen. Ersetze die Beispieldomain durch den HTTPS-Ursprung deines Planers. Für die strengere Versandprüfung im zweiten Beispiel benötigst du eine ausgefüllte `.dev.vars` mit aktiven Versandfreigaben.

```sh
npm run check:setup -- --callbacks https://planner.example facebook instagram
npm run check:setup -- --file .dev.vars --require-delivery facebook instagram
```

Der zweite Befehl prüft die Worker-Einstellungen mit leerem lokalem Speicher. Ohne Kanalauswahl prüft er alle elf Dienste. Er gibt die Namen fehlender Einstellungen aus und unterscheidet Anmeldung, Upload und Versand. Eine tatsächliche Kontoverbindung und Freigabe beim Anbieter stehen separat an. [Einrichtungscheck und Ergebnisse](konten-check.md)

## Browser-Tests

`npm run test:channels:browser` prüft die Oberfläche in mehreren Fensterbreiten mit simulierten Anbietern. Dafür brauchst du Playwright, Chromium mit MP4- und WebM-Wiedergabe und FFmpeg mit libx264 und libvpx-vp9. Wenn FFmpeg bereits installiert ist, kannst du Playwright und Chromium so ergänzen.

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
npm run test:channels:browser
```

Bei abweichenden Installationspfaden kannst du `SOCIAL_QA_PLAYWRIGHT`, `SOCIAL_QA_CHROMIUM` und `SOCIAL_QA_FFMPEG` setzen. Diese Werkzeuge sind für den lokalen Start des Planers nicht erforderlich.
