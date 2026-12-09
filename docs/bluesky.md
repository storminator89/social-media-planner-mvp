# Bluesky in Takt

Ein gehosteter Takt-Arbeitsbereich kann ein Bluesky-Konto für öffentliche Textbeiträge verwenden. Öffne **Verbindungen → Bluesky**, schreibe einen Text und prüfe die Vorschau. Ein gespeicherter Bluesky-Kanaltext lässt sich auch über die Übergabe aus dem Planer öffnen. **Öffentlich posten** erteilt die Versandfreigabe. Der Versandverlauf öffnet den veröffentlichten Beitrag oder prüft einen unklaren Versand direkt bei Bluesky.

In diesem Ablauf stehen Textbeiträge bis 300 Zeichen und 3.000 UTF-8-Bytes zur Verfügung. Veröffentlichungen mit Bildern, Videos, eingebetteten Links, Antworten und Terminversand bleiben offen. Takt nimmt für eine Planer-Übergabe nur die gespeicherte Textvariante ohne Medien an.

## Server einrichten

Wende `0022_bluesky_publications.sql` an und hinterlege die Einstellungen im gehosteten Planer. Übernimm die Benutzer-ID und den Origin aus **API → Workspace-Daten zur Einrichtung**. Trage die DID und den Handle desselben Bluesky-Kontos ein. Im verifizierten DID-Dokument steht der PDS als `serviceEndpoint` des Eintrags `#atproto_pds`. Takt akzeptiert Bluesky-gehostete PDS-Adressen des Formats `https://<server>.<region>.host.bsky.network`.

| Einstellung | Wert |
| --- | --- |
| `TAKT_BLUESKY_ENABLED` | `true` |
| `TAKT_BLUESKY_SITE_ORIGIN` | Exakter HTTPS-Origin des Planers |
| `TAKT_BLUESKY_OWNER_ID` | Benutzer-ID des Takt-Arbeitsbereichs |
| `TAKT_BLUESKY_DID` | DID des Kontos im Format `did:plc:…` |
| `TAKT_BLUESKY_HANDLE` | Aktueller Handle des Kontos ohne `@` |
| `TAKT_BLUESKY_PDS_ORIGIN` | Exakter HTTPS-Origin des Bluesky-Datenservers |
| `TAKT_BLUESKY_APP_PASSWORD` | Ein eigenes App-Passwort als Worker-Secret |

Erstelle das App-Passwort unter **Einstellungen → Datenschutz und Sicherheit → App-Passwörter** in Bluesky. Beim Versand prüft Takt die DID und den Handle der Bluesky-Sitzung und veröffentlicht dann mit einer einmaligen Kennung. Steht der Ausgang nach einem Verbindungsfehler offen, liest **Status prüfen** den vorhandenen Beitrag unter dieser Kennung. [App-Passwörter bei Bluesky](https://bsky.app/settings/app-passwords) · [AT Protocol und Beitragskennungen](https://atproto.com/specs/tid)

Der automatisierte Test verwendet simulierte Bluesky-Antworten. Der Live-Versand setzt die Einrichtung eines echten Kontos voraus.
