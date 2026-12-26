# Takt per MCP

## ChatGPT und Codex

Öffne einen neuen Chat mit dem Takt-Plugin. Falls die Werkzeuge fehlen, öffne unter **Plugins → Persönlich → Von dir erstellt** das Plugin der Takt-Seite und wähle **Verbinden**. Verwende dasselbe ChatGPT-Konto wie im Planer. Du brauchst dafür keinen Social-Media-Schlüssel.

- **Text** · „Speichere diesen Text in Takt für Facebook und LinkedIn als Entwurf. Kürze nur die LinkedIn-Fassung.“
- **Short** · „Suche in Takt nach workshop.mp4. Lege damit für YouTube, TikTok und Instagram einen Short mit dem Titel Workshop und dem Text Ein Blick hinter die Kulissen an.“
- **Redaktionsplan** · „Importiere diese fünf Beiträge mit ihren Terminen für Europe/Berlin. Zeige mir danach die IDs und alle fehlgeschlagenen Einträge.“

Für eine neue Datei öffne **Einstellungen → MCP & API**, wähle Bild oder Video und ergänze die Beschreibung. Nach dem Upload kannst du den fertigen Auftrag mit der Medien-ID kopieren. Für bereits gespeicherte Dateien reicht der Dateiname im Chat. Bei mehreren Treffern die ID prüfen. Ein Dateianhang im Chat steht Takt nicht automatisch zur Verfügung.

Die Inhaltswerkzeuge erstellen Entwürfe oder reservieren Kalendertermine. Sie ersetzen keine bestehenden Beiträge und rendern keine Videos. Den Versand gibst du in Takt frei.

Auf entsprechend eingerichteten privaten Sites können zusätzlich `run_due_queue` oder `run_due_post` erscheinen. Diese Werkzeuge können fällige, bereits freigegebene Aufträge tatsächlich versenden. Sie erstellen keine Freigabe. Ein erfolgreicher Prüflauf ist kein Veröffentlichungsbeleg. Den Ausgang siehst du im Versandverlauf. `run_due_queue` stößt zusätzlich ein in Takt ausdrücklich aktiviertes [Morgenbriefing](ki-studio.md#morgenbriefing) an, wenn dessen Zeitfenster erreicht ist. Das kann die bestätigten OpenAI-Kosten auslösen. Vorschläge, Zugangsdaten und Kontokennungen erscheinen nicht im Werkzeugergebnis.

## Werkzeuge des privaten Servers

| Aufruf | Ergebnis |
| --- | --- |
| `list_channels` | Ziel-IDs im aktuellen Planer. Aktivierte Ziele können auch manuelle Kanäle sein. |
| `list_media` | Medien-IDs, Dateinamen, Typ und Größe. Optional nach Dateiname mit `query` suchen. |
| `upload_media` | JPEG, PNG, WebP, MP4 oder WebM mit `filename`, `mimeType`, `alt` und `base64` ohne Data-URL. Bis 1 MiB pro Datei. Für bis zu 20 MiB die Upload-Seite oder den lokalen Datei-Client nutzen. |
| `create_post` | Ein Beitrag mit Text und optionalen Medien. Mehrere Kanäle teilen sich eine Beitrags-ID. |
| `deliver_short` | Ein gerendertes MP4- oder WebM-Video mit Caption. Prüfe vor dem Versand die Formatvorgaben der Plattform. |
| `import_posts` | Ein bis zehn Einträge in `posts`, jeweils im Format von `create_post`. Auch Videos über `mediaIds`. Ergebnisse in Eingabereihenfolge. |
| `get_post_status` | Gespeicherter Planungsstand und `sourceMatches` für eine zurückgegebene `id`. Kein Nachweis einer externen Veröffentlichung. |

### Beispiel für create_post

```json
{
  "channels": ["facebook", "linkedin", "x"],
  "text": "Neue Termine für den Workshop sind online.",
  "channelTexts": {"x": "Neue Workshop-Termine!"},
  "mediaIds": ["bild-id-aus-list-media"],
  "channelMediaIds": {"x": [], "linkedin": ["video-id-aus-list-media"]},
  "tags": ["Workshop"],
  "importId": "workshop-01"
}
```

Ohne Medien die Felder `mediaIds` und `channelMediaIds` weglassen. Für eine Bildserie bis zu zehn IDs in der gewünschten Reihenfolge übergeben. Ein Video einzeln verwenden.

### Beispiel für deliver_short

```json
{
  "channels": ["youtube", "instagram", "tiktok"],
  "videoId": "video-id-aus-list-media",
  "title": "Workshop",
  "caption": "Ein Blick hinter die Kulissen.",
  "scheduledAt": "2030-06-05T12:00:00+02:00",
  "timezone": "Europe/Berlin"
}
```

Termine müssen in der Zukunft auf einer vollen Minute liegen und eine UTC- oder Offset-Angabe enthalten. Ohne `scheduledAt` entsteht ein Entwurf. Die Zeitzone des Planers gilt, sofern keine andere übergeben wird.

Gleiche normalisierte Anfragen erhalten pro Werkzeug und Arbeitsbereich denselben Beitragsbeleg. Für absichtlich identische Beiträge verschiedene `importId` verwenden. Bei einer Wiederholung dieselben IDs und Medien-IDs verwenden. Eine geänderte Nutzlast mit derselben expliziten ID führt zum Konflikt. Beim Sammelimport bleiben erfolgreiche Einträge gespeichert, auch wenn andere scheitern. Im Fehlerfall `results` einzeln kontrollieren. Nach einem unterbrochenen Upload vor einem erneuten Upload zuerst `list_media` aufrufen.

## Anschlüsse für Entwickler

- **Private Sites** · Streamable HTTP auf `/mcp` mit Sites-OAuth. Beim Hosting in `.openai/hosting.json` die Liste `capabilities` um `"mcp"` ergänzen. Das Site-Plugin übernimmt die Anmeldung. Die Identität kommt ausschließlich von Sites Dispatch. Den Sites-Worker niemals ohne diesen Schutz exponieren.
- **Eigener Automations-Worker** · [API einrichten](automations-api.md). Danach `POST /mcp` mit `Authorization: Bearer …` und `Content-Type: application/json`. Dieselbe Schnittstelle ist lokal mit konfiguriertem Token auf dem Loopback-Host verfügbar. Der Schlüssel berechtigt auch für die REST-API. Aktiviere dafür nur die benötigten Rechte.
- **Lokale Dateien über stdio** · Node.js ab 22.13. Starte `node scripts/studio-mcp.mjs` im Checkout. Im Prozess müssen `TAKT_API_URL` (Origin des eigenen Automations-Workers oder Loopback-Servers), `TAKT_API_TOKEN` und `TAKT_STUDIO_ROOT` (freigegebener Medienordner) gesetzt sein. Keine Schlüssel in Chat oder Repository speichern. Die Adresse der privaten Sites-Installation ist kein Ersatz für den Automations-Worker.

Lokal nimmt `upload_media` statt Base64 einen relativen `path` und `alt` entgegen. Nutze die zurückgegebene ID mit `create_post` oder `import_posts`. Für den direkten Dateiimport als Entwurf behält das lokale `deliver_short` sein bisheriges Format.

```json
{
  "channels": ["youtube", "instagram"],
  "title": "Workshop",
  "caption": "Ein Blick hinter die Kulissen.",
  "assets": [{"path":"clips/workshop.mp4","alt":"Team beim Workshop"}]
}
```
