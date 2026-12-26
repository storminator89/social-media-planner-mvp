# YouTube mit Google verbinden

Wähle bei einem gespeicherten Video in der Queue **Verbinden & prüfen**. Bei eingerichtetem Upload öffnet Takt nach dem Google-Login die gespeicherte Fassung. Du legst die Sichtbarkeit selbst fest und bestätigst den Upload.

Alternativ wählst du **Verbindungen → YouTube → Kanal verknüpfen**. Melde dich bei Google an und wähle den gewünschten YouTube-Kanal. Takt übernimmt den Kanal, wenn Google genau einen eindeutig bestätigt. Bei mehreren oder fehlenden Treffern bleibt die Verbindung offen. Prüfe dann bei YouTube, welchen Kanal du verwendest, und wiederhole die Anmeldung.

Der erste bestätigte Kanal bleibt mit deinem Takt-Konto auf dieser Site verknüpft. Nach Ablauf oder Trennung wählst du **Erneut verbinden** und meldest dich für denselben Kanal an. Ein anderer Kanal wird abgelehnt. Manche Betreiber geben den Kanal bereits vor.

## Video aus der Queue übernehmen

1. Speichere den Beitrag für YouTube mit einem MP4- oder WebM-Video bis 8 MiB. Ein Titel und die Videobeschreibung in der Mediathek reichen zum Planen aus. Der Kanaltext ist optional.
2. Klicke in der gehosteten Queue oder in der Übergabe auf **Upload prüfen**. Takt prüft die gespeicherte Fassung und deinen Kanal. Der Dialog übernimmt die Datei, den Titel und den Kanaltext als Beschreibung. Fehlt der Titel, schlägt Takt die erste Textzeile oder den Dateinamen vor.
3. Eine im Uploadbereich eindeutig identische Datei wählt Takt anhand von Dateigröße, Format und SHA-256-Prüfsumme aus. Eine neue Datei musst du im Uploadbereich zuerst speichern.
4. Prüfe den Zielkanal und ergänze die Angaben für YouTube. Die Plattform begrenzt den Titel auf 100 Zeichen und die Beschreibung auf 5.000 UTF-8-Bytes. Wähle die Sichtbarkeit, Zielgruppe, Kategorie und die Angabe zu synthetischen Inhalten. Bestätige den geprüften Upload separat.

Der Kalendertermin dient der Planung. Den tatsächlichen Upload startest du im Dialog. Ohne Freigabe für die Upload-API kannst du das Video in der Übergabe herunterladen und in YouTube Studio veröffentlichen.

## Upload wiederfinden

Nach der Übertragung öffnest du den Beleg direkt am Beitrag in der **Queue** oder unter **Versandverlauf → Hochgeladen → Upload-Status**. Die Ansicht zeigt die gewählte Sichtbarkeit. **Hochgeladen** bestätigt, dass YouTube die vollständige Videodatei angenommen hat. Die Verarbeitung und die tatsächliche öffentliche Sichtbarkeit können noch offen sein. Mit **Videozustand prüfen** fragst du beides bei YouTube ab.

Bei **Ausgang offen** prüfe zuerst den gespeicherten Vorgang und YouTube Studio. Ein Klick auf den Beleg sendet keine Datei. Auch eine abgelaufene Verbindung erlaubt das Lesen des gespeicherten Status. Für eine neue Abfrage bei YouTube brauchst du die aktive Freigabe.

Takt ordnet nur neue Uploads aus gespeicherten Beiträgen zu. Vor der Bestätigung prüft der Server die Fassung und vergleicht die Videodateien per SHA-256. Ändert sich der Beitrag vor dem Start, öffne ihn erneut. Spätere Änderungen an Titel, Kanaltext oder Datei kennzeichnen den Beleg als **Frühere Fassung**. Ältere und separat gestartete Uploads findest du weiter unter **Verbindungen → YouTube → Uploadverlauf**.

## Einmalig für den Betreiber

1. In Google Cloud die **YouTube Data API v3** aktivieren. Den [OAuth-Webclient](https://developers.google.com/identity/protocols/oauth2/web-server) mit der exakten HTTPS-Weiterleitungsadresse aus `redirectUri` registrieren. Die Berechtigungen `openid`, `https://www.googleapis.com/auth/youtube.upload` und `https://www.googleapis.com/auth/youtube.readonly` konfigurieren. Im Testmodus die Google-Konten als Testnutzer eintragen, für den Produktivbetrieb die erforderlichen Prüfungen abschließen.
2. Die Site braucht die vertrauenswürdige Nutzeridentität des Hosts und die Datenbankbindung `DB` mit den gehosteten Migrationen bis einschließlich `0032_youtube_planner_receipts`. Diese Migration ergänzt die Zuordnung zum Planer. Bestehende Uploads bleiben erhalten.
3. Für die Auswahl bei Google im Worker `TAKT_YOUTUBE_ENABLED=true` und `TAKT_YOUTUBE_CONFIGURATION` als JSON-String setzen. Im Beispiel Site-ID, Origin, Client-ID und Callback ersetzen. Bestätige erst nach Prüfung des Hosts und des Google-Webclients, dass jeder berechtigte Nutzer seinen eigenen Kanal bei der ersten Anmeldung festlegen darf.

```json
{
  "siteId": "my-takt-site",
  "siteOrigin": "https://planner.example.com",
  "clientId": "123456789012-example.apps.googleusercontent.com",
  "redirectUri": "https://planner.example.com/api/providers/youtube/oauth/callback",
  "accountType": "channel",
  "channelSelection": "google",
  "appConfigVersion": "v1",
  "reviewedSiteIdentity": true,
  "reviewedGoogleWebContract": true,
  "approvedChannelSelection": true,
  "reviewedCloudUploadContract": false
}
```

4. Die Worker-Secrets `TAKT_YOUTUBE_CLIENT_SECRET` (Google) und `TAKT_TOKEN_KEYRING_JSON` hinterlegen. Den vorhandenen Schlüsselbund beibehalten. Bei Erstinstallation gilt das Format `{"activeKeyId":"current","keys":{"current":"<32 zufällige Bytes in Base64>"}}`. Secrets ausschließlich serverseitig speichern.

**Fester Kanal** bleibt als Option erhalten. Ersetze dafür `channelSelection` und `approvedChannelSelection` durch `"expectedChannelId": "UC1234567890123456789012"` mit der [echten Kanal-ID](https://www.youtube.com/account_advanced) und `"approvedTargetChannel": true`. Bestehende Installationen mit fester ID brauchen keine Änderung. Eine Mischung beider Varianten sperrt die Anmeldung. Auch beim Umstellen auf die Auswahl bei Google bleibt eine bestehende Kanalbindung bestehen.

Mit `npm run check:setup -- --file .dev.vars youtube` prüfst du beide Varianten lokal ohne Google-Anfrage. Der Check bestätigt die Konfiguration. Die tatsächliche Kanalberechtigung prüft Takt bei der Anmeldung.

## Uploads separat freischalten

Für private Uploads die Speicherbindung `BUCKET` einrichten, nach Prüfung `reviewedCloudUploadContract` auf `true` setzen und `TAKT_YOUTUBE_PRIVATE_UPLOAD_ENABLED=true` aktivieren. Für öffentliche und ungelistete Videos ist zusätzlich `TAKT_YOUTUBE_PUBLIC_UPLOAD_ENABLED=true` erforderlich. Google kann die Sichtbarkeit abhängig vom Prüfstatus einschränken.

Takt speichert keinen Google-Refresh-Token. Die Anmeldung startet keinen Upload. Nach erneuter Anmeldung müssen Entwürfe neu vorbereitet und freigegeben werden. Bei unklarem Status eines früheren Uploads zuerst in YouTube Studio prüfen.

## Antworten in der Social Inbox

Für [direkte Antworten](https://developers.google.com/youtube/v3/docs/comments/insert) aktiviere in Google Cloud zusätzlich `https://www.googleapis.com/auth/youtube.force-ssl`. Prüfe vorab die erweiterte Berechtigung und die erforderliche Google-Verifizierung. Setze `TAKT_YOUTUBE_REPLIES_ENABLED=true` auf dem Server. Entferne bei einer bestehenden Anmeldung die alte Freigabe aus Takt und verbinde denselben Kanal erneut. Google muss die zusätzliche Berechtigung bestätigen. Der bestehende Zielkanal bleibt gebunden. Ohne diese Berechtigung bleibt der Entwurf zum Kopieren verfügbar. Takt liest nur öffentliche Videos und sendet nur zu Kommentaren, auf die YouTube Antworten zulässt.
