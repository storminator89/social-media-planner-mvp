# Ein Beitrag mit eigenen Medien je Kanal

Lade jede Datei einmal über `POST /api/v1/media` hoch. Gib in `X-Planner-Alt-Text` eine URL-kodierte Beschreibung mit. Du kannst dieselbe Medien-ID für mehrere Kanäle im Arbeitsbereich verwenden.

Mit `POST /api/v1/posts` und dem folgenden JSON speicherst du einen Entwurf. Ersetze `studio-video` und `studio-foto` durch die IDs aus den Upload-Antworten. LinkedIn übernimmt den Basistext. TikTok enthält das Video ohne Caption. Pinterest erhält das Foto und eine eigene Beschreibung.

```json
{
  "mode": "draft",
  "text": "Am Samstag öffnen wir unser Studio.",
  "channels": [
    {"id": "linkedin"},
    {"id": "tiktok", "text": "", "mediaIds": ["studio-video"]},
    {"id": "pinterest", "text": "Ein Blick ins Studio", "mediaIds": ["studio-foto"]}
  ]
}
```

Unter **Einstellungen → API** erzeugst du ein kopierbares Beispiel für deine Kanalauswahl. Öffne **Weitere Kanäle** für Bluesky, Mastodon, Reddit, TikTok, X und YouTube. Die Bild-ID ersetzt `uploaded-media-id`, die Video-ID ersetzt `uploaded-video-id`. Mit **Entwurf** oder **Kalender** kannst du alle elf Ziele zusammen verwenden.

Jeder Kanal bekommt seine eigene Liste in der angegebenen Reihenfolge. Ohne `mediaIds` oder mit `[]` bleibt die Variante ohne Anhang. Pro Variante kannst du ein Video oder bis zu zehn unterschiedliche Bilder speichern. Eine ungültige Liste verhindert die gesamte Speicherung.

Für einen Kalendereintrag verwendest du `"mode": "plan"` und ergänzt `scheduledAt` mit einem zukünftigen Zeitpunkt auf die volle Minute inklusive UTC oder Offset. In der Queue kannst du anschließend für TikTok den Upload ins Postfach prüfen und für Pinterest eine Pinnwand auswählen.

## Automatischer Versand

Für `schedule` und `publish` prüfst du zuerst `canPublish` je Ziel über `GET /api/v1/channels`. Eine Anfrage kann z. B. einen Text für LinkedIn, ein Bild für Facebook und ein Reel für Instagram enthalten.

| Kanal | Anhang je Variante |
| --- | --- |
| LinkedIn und Threads | Nur Text |
| Facebook | Optional ein JPEG oder PNG bis 8 MiB |
| Instagram | Ein JPEG bis 8 MiB oder ein MP4-Reel bis 8 MiB |
| [Pinterest](pinterest-login.md#bild-pins-per-api) | Ein JPEG oder PNG bis 2 MiB mit Alt-Text und `boardId` der eigenen öffentlichen Pinnwand |

Verwende einen eigenen `Idempotency-Key` je Auftrag. Wiederhole eine unbeantwortete Anfrage mit demselben Schlüssel und denselben Daten. Eine geänderte Kanalzuordnung oder Bildreihenfolge mit einem bereits verwendeten Schlüssel führt zu HTTP 409. Prüfe bei angenommenen Versandaufträgen den Status pro Kanal über die Adresse im Antwortheader `Location`.
