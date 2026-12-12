# YouTube mit Google verbinden

In **Kanäle → YouTube** auf **Kanal verknüpfen** klicken und bei Google den freigegebenen Kanal auswählen. Nach Ablauf oder Trennung öffnet **Erneut verbinden** denselben Google-Dialog. Für Nutzer sind weder Schlüssel noch eine Kanal-ID erforderlich.

## Einmalig für den Betreiber

1. In Google Cloud die **YouTube Data API v3** aktivieren. Den [OAuth-Webclient](https://developers.google.com/identity/protocols/oauth2/web-server) mit der exakten HTTPS-Weiterleitungsadresse aus `redirectUri` registrieren. Die Berechtigungen `openid`, `https://www.googleapis.com/auth/youtube.upload` und `https://www.googleapis.com/auth/youtube.readonly` konfigurieren. Im Testmodus die Google-Konten als Testnutzer eintragen, für den Produktivbetrieb die erforderlichen Prüfungen abschließen.
2. Die [Kanal-ID](https://www.youtube.com/account_advanced) des zugelassenen Ziels ermitteln. Die aktuelle Konfiguration bindet eine Site an genau diesen Kanal. Die Site braucht die vertrauenswürdige Nutzeridentität des Hosts und die Datenbankbindung `DB` mit allen Migrationen einschließlich `0006_youtube_lifecycle` und `0011_youtube_policy_ack`.
3. Im Worker `TAKT_YOUTUBE_ENABLED=true` und `TAKT_YOUTUBE_CONFIGURATION` als JSON-String setzen. Im Beispiel Site-ID, Origin, Client-ID, Callback und Kanal-ID ersetzen. Die Bestätigungen erst nach Prüfung der Site-Identität, des Google-Webclients und des Zielkanals setzen.

```json
{
  "siteId": "my-takt-site",
  "siteOrigin": "https://planner.example.com",
  "clientId": "123456789012-example.apps.googleusercontent.com",
  "redirectUri": "https://planner.example.com/api/providers/youtube/oauth/callback",
  "accountType": "channel",
  "expectedChannelId": "UC1234567890123456789012",
  "appConfigVersion": "v1",
  "reviewedSiteIdentity": true,
  "reviewedGoogleWebContract": true,
  "approvedTargetChannel": true,
  "reviewedCloudUploadContract": false
}
```

4. Die Worker-Secrets `TAKT_YOUTUBE_CLIENT_SECRET` (Google) und `TAKT_TOKEN_KEYRING_JSON` hinterlegen. Den vorhandenen Schlüsselbund beibehalten. Bei Erstinstallation gilt das Format `{"activeKeyId":"current","keys":{"current":"<32 zufällige Bytes in Base64>"}}`. Secrets ausschließlich serverseitig speichern.

## Uploads separat freischalten

Für private Uploads die Speicherbindung `BUCKET` einrichten, nach Prüfung `reviewedCloudUploadContract` auf `true` setzen und `TAKT_YOUTUBE_PRIVATE_UPLOAD_ENABLED=true` aktivieren. Für öffentliche und ungelistete Videos ist zusätzlich `TAKT_YOUTUBE_PUBLIC_UPLOAD_ENABLED=true` erforderlich. Google kann die Sichtbarkeit abhängig vom Prüfstatus einschränken.

Takt speichert keinen Google-Refresh-Token. Die Anmeldung startet keinen Upload. Nach erneuter Anmeldung müssen Entwürfe neu vorbereitet und freigegeben werden. Bei unklarem Status eines früheren Uploads zuerst in YouTube Studio prüfen.
