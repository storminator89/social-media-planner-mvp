# Bluesky in Takt

Ein gehosteter Takt-Arbeitsbereich kann ein Bluesky-Konto für öffentliche Beiträge verwenden. Öffne **Verbindungen → Bluesky**, um einen Text zu schreiben und Bilder aus der Medienbibliothek auszuwählen. Mit **Versand prüfen** in der Queue oder aus der manuellen Übergabe öffnest du die gespeicherte Kanalvariante. Die Vorschau zeigt das Zielkonto, den Text, die Bildreihenfolge und die Alternativtexte. **Öffentlich posten** erteilt die Freigabe. Im Versandverlauf kannst du den Originalbeitrag öffnen oder bei unklarem Ausgang den Status bei Bluesky prüfen.

Ein Beitrag unterstützt bis zu vier gespeicherte JPG-, PNG- oder WebP-Bilder zu je 2 MB. Jedes Bild braucht einen Alternativtext. Der Begleittext ist bei Bildbeiträgen optional und darf bis zu 300 Zeichen und 3.000 UTF-8-Bytes enthalten. HTTP- und HTTPS-URLs im Text werden auf Bluesky anklickbar. [Bluesky-Bildschema](https://github.com/bluesky-social/atproto/blob/ba4721bc410c3c3c9aba906497a3b24ba4f135d6/packages/bsky/lexicons/app/bsky/embed/images.json)

## Server einrichten

Wende `0022_bluesky_publications.sql` und `0023_bluesky_images.sql` an. Für Bilder braucht der Worker den bereits vom Planer verwendeten Medienspeicher `BUCKET`. Übernimm die Benutzer-ID und den Origin aus **API → Workspace-Daten zur Einrichtung**. Trage die DID und den Handle desselben Bluesky-Kontos ein. Im verifizierten DID-Dokument steht der PDS als `serviceEndpoint` des Eintrags `#atproto_pds`. Takt akzeptiert Bluesky-gehostete PDS-Adressen des Formats `https://<server>.<region>.host.bsky.network`.

| Einstellung | Wert |
| --- | --- |
| `TAKT_BLUESKY_ENABLED` | `true` |
| `TAKT_BLUESKY_SITE_ORIGIN` | Exakter HTTPS-Origin des Planers |
| `TAKT_BLUESKY_OWNER_ID` | Benutzer-ID des Takt-Arbeitsbereichs |
| `TAKT_BLUESKY_DID` | DID des Kontos im Format `did:plc:…` |
| `TAKT_BLUESKY_HANDLE` | Aktueller Handle des Kontos ohne `@` |
| `TAKT_BLUESKY_PDS_ORIGIN` | Exakter HTTPS-Origin des Bluesky-Datenservers |
| `TAKT_BLUESKY_APP_PASSWORD` | Ein eigenes App-Passwort als Worker-Secret |

Erstelle das App-Passwort unter **Einstellungen → Datenschutz und Sicherheit → App-Passwörter** in Bluesky. Beim Versand prüft Takt die DID und den Handle der Sitzung sowie die freigegebenen Bilddateien. Es lädt die Bilder hoch und erstellt den Beitrag unter einer einmaligen Kennung. Bei einem Verbindungsfehler nach der Freigabe kann **Status prüfen** einen vorhandenen Beitrag unter dieser Kennung mit der Vorschau abgleichen. [App-Passwörter bei Bluesky](https://bsky.app/settings/app-passwords) · [AT Protocol zu Mediendateien](https://atproto.com/specs/blob)

Der automatisierte Test verwendet simulierte Bluesky-Antworten. Der Live-Versand setzt die Einrichtung eines echten Kontos voraus.
