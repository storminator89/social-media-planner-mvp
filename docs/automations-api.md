# Automations-API

[Zurück zur README](../README.md)

Die Automations-API verwendet denselben Arbeitsbereich wie Takt. API-Beiträge erscheinen im Editor, im Kalender oder bei den Entwürfen. Facebook, Instagram, LinkedIn, Threads und Pinterest nutzen den gemeinsamen Scheduler und Versandverlauf.

Unter **Einstellungen → API → Weitere Kanäle** kannst du Entwürfe und Kalendertermine für alle elf Kanäle zusammenstellen. Das Beispiel zeigt die nötigen Uploads und ordnet Fotos und Videos den passenden Kanälen zu. Beim Wechsel zu **Zum Termin** oder **Sofort** bleibt deine Auswahl erhalten. Takt zeigt dir, welche Ziele du für den automatischen Versand abwählen musst.

| Modus | Wirkung |
| --- | --- |
| `draft` | Als Entwurf speichern |
| `plan` | Zum angegebenen Termin in den Kalender übernehmen |
| `schedule` | Zu einem festgelegten Termin auf den freigeschalteten Kanälen veröffentlichen |
| `publish` | Auf den freigeschalteten Kanälen beim nächsten Scheduler-Lauf veröffentlichen |

## Einrichtung

1. Wende die Datenbankmigrationen gemäß dem [Migrationsjournal](../drizzle/meta/_journal.json) an. `npm run build` erzeugt `dist/automation/index.js`. Veröffentliche dieses Artefakt als eigenen Worker auf einer HTTPS-Domain und binde dieselbe Datenbank `DB` sowie für Medien denselben Bucket `BUCKET`. Der Planer-Worker verwendet Sites Dispatch.
2. Öffne in Takt **Einstellungen → API**. Übernimm die angezeigte Arbeitsbereichs-ID als `TAKT_AUTOMATION_OWNER_ID` und den Planer-Origin als `TAKT_AUTOMATION_SITE_ORIGIN`.
3. Erzeuge einen Schlüssel und hinterlege den ausgegebenen SHA-256-Wert als `TAKT_AUTOMATION_TOKEN_SHA256`. Verwende den ursprünglichen Schlüssel im `Authorization`-Header deiner Automation.

   ```sh
   TAKT_API_TOKEN=$(openssl rand -hex 32)
   printf '%s' "$TAKT_API_TOKEN" | openssl dgst -sha256 -r | cut -d ' ' -f 1
   ```

4. Für `publish` und `schedule` setze `TAKT_AUTOMATION_PUBLISH_ENABLED=true`. Für Facebook oder Instagram braucht der API-Worker dieselbe Konfiguration und dieselben Secrets für die jeweiligen Dienste wie der Planer. Richte den [Scheduler](versand.md#meta-versand-zum-kalendertermin) ein und prüfe seine Verbindung.
5. Für Instagram muss Meta das JPEG oder MP4 über einen befristeten HTTPS-Link abrufen können. Bei privaten Planern setze `TAKT_AUTOMATION_API_ORIGIN` auf die exakte HTTPS-Adresse des API-Workers ohne abschließenden Schrägstrich. Hinterlege denselben Wert auf dem API-Worker und dem Scheduler. Der API-Worker liefert die befristeten Medienlinks seiner API-Aufträge aus. Aktiviere nach Prüfung des Abrufs `TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED=true` auf beiden Workern.
6. Für [LinkedIn und Threads](versand.md#linkedin-und-threads-direkt-veröffentlichen) oder [Pinterest](pinterest-login.md#bild-pins-per-api) aktiviere auf dem API-Worker zusätzlich `TAKT_SOCIAL_AUTOMATION_ENABLED=true` und `TAKT_SOCIAL_SCHEDULING_ENABLED=true`. Hinterlege für jeden verwendeten Dienst dieselbe App-Konfiguration, den Schlüsselbund und die Anbieterfreigabe wie auf dem Planer und dem Scheduler. `TAKT_AUTOMATION_SITE_ORIGIN` muss mit der Planer-Adresse der jeweiligen Verbindung übereinstimmen. Prüfe `canPublish` je Kanal über `GET /api/v1/channels`. Die Aktivierung erteilt dem Inhaber des API-Schlüssels das Recht, ohne weitere Rückfrage auf den freigegebenen Konten zu veröffentlichen.
7. Für Pinterest schalte den API-Zugriff auf eigene öffentliche Pinnwände und den Versand von Bild-Pins ausdrücklich mit `TAKT_PINTEREST_AUTOMATION_ENABLED=true` auf dem API-Worker frei. Planer, API-Worker und Scheduler benötigen `TAKT_PINTEREST_PUBLISHING_ENABLED=true`, denselben privaten Medienspeicher und die [Pinterest-Konfiguration](pinterest-login.md#einmalige-einrichtung-für-betreiber).

Lokal kannst du `draft`, `plan` und den Upload unter `http://127.0.0.1:3000` testen. Starte dazu `npm run dev` mit `TAKT_AUTOMATION_TOKEN_SHA256` aus Schritt 3.

## Beitragsabruf und Versand

Verwende die Kanal-ID aus `GET /api/v1/channels`. Optional überschreibt `text` in einem Kanaleintrag den gemeinsamen Text. `mediaIds` verweist auf Dateien aus diesem Arbeitsbereich. [Beispiel für einen gemeinsamen Beitrag mit Text, Video und Bild auf drei Kanälen](automation-media.md)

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

Für einen [Bild-Pin per API](pinterest-login.md#bild-pins-per-api) brauchst du genau ein JPEG oder PNG bis 2 MiB mit Alt-Text. `GET /api/v1/pinterest/boards` liefert die möglichen Pinnwände. Übergib die gewählte ID als Zeichenfolge in `channels[].boardId`. Bei `draft` und `plan` entfällt das Feld.

Ein angenommener Auftrag liefert die Beitrags-ID `id`, seinen Status je Kanal und den Abrufpfad im Header `Location`. Frage das Ergebnis dort ab und beachte dabei `Retry-After`, falls gesetzt. Bei `unavailable` ist der Versandstatus vorübergehend nicht abrufbar. Wenn ein Kanal `not_armed` meldet und `planner.sourceMatches` wahr ist, kannst du den ursprünglichen POST mit demselben `Idempotency-Key` und denselben Eingaben wiederholen. Abweichende Eingaben mit demselben Schlüssel führen zu HTTP 409. Bei `unconfirmed` prüfe den Versandverlauf, bevor du einen neuen Auftrag erstellst.

Die OpenAPI 3.1-Beschreibung liegt unter `/api/v1/openapi.json`.
