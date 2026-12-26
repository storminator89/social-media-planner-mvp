# X verbinden

## Text ohne API-Kosten übergeben

Über **Verbindungen → X → Beitrag planen** öffnest du den Editor mit X als Ziel. Wenn Takt zusätzlich die Profilanmeldung oder Erneuerung anbietet, führt das Stiftsymbol daneben zur Planung. Dafür brauchst du keinen API-Zugang.

Wähle im gehosteten Editor nur **X** und schreibe deinen Text ohne Anhänge. Bei einem Entwurf ohne Termin erscheint **Speichern & Text in X öffnen**. Takt speichert zuerst den Entwurf und prüft, ob der Text und der Plan unverändert sind. Bei einem Termin, nach längerer Wartezeit oder bei blockierten Pop-ups kannst du in der Queue **Text in X öffnen** wählen. Takt öffnet den [offiziellen X-Editor](https://docs.x.com/x-for-websites/post-button/overview) mit dem gespeicherten Kanaltext. Melde dich dort bei Bedarf an, prüfe das aktive Konto und veröffentliche selbst. Für diesen Weg benötigt Takt keinen X-API-Zugang. Das Konto im X-Tab kann von einem in Takt verknüpften Profil abweichen.

Erst beim Klick wird der Text als Teil der Adresse an X übergeben. Er kann im Browserverlauf erscheinen. Bei Anhängen oder längeren Entwürfen öffnet sich die Übergabe mit Kopier- und Downloadfunktion. Prüfe in X die [gewichtete Textlänge](https://docs.x.com/fundamentals/counting-characters) und füge Mediendateien dort an. Takt zeigt im Planer zur Orientierung bis zu 280 Zeichen an. Über die manuelle Übergabe kannst du den Originalbeitrag anschließend im Versandverlauf erfassen.

## Optionales Profil in Takt anzeigen

In **Verbindungen → Mit X verbinden** öffnet sich die Freigabe bei X direkt. Nach dem Login prüft Takt die Konto-ID mit `GET /2/users/me`. Bei Erfolg erscheint der von X gelieferte Benutzername. Standardmäßig erhält die App nur Leserechte.

## Einmalige Einrichtung durch den Betreiber

1. Prüfe [API-Preise und Zugangsbedingungen](https://docs.x.com/x-api/getting-started/pricing) und richte das freigegebene Kostenlimit beim Anbieter ein. Bereits eine Kontoprüfung kann Gebühren verursachen. Takt kauft keine Credits, verwaltet kein Guthaben und setzt selbst kein Kostenlimit.
2. Registriere eine vertrauliche Web-App für [OAuth 2.0 mit PKCE](https://docs.x.com/fundamentals/authentication/oauth-2-0/authorization-code) mit Leserechten und der exakten HTTPS-Rückrufadresse aus der Konfiguration unten. Benötigt werden `tweet.read` und `users.read`.
3. Wende die gehosteten Datenbankmigrationen einschließlich `0027_x_oauth` an. `DB` muss die Tabelle `x_oauth_aggregates` enthalten. Hinterlege das OAuth-Client-Secret als Worker-Secret `TAKT_X_CLIENT_SECRET` und einen eigenen AES-256-Schlüssel als `TAKT_X_KEYRING_JSON` im Format `{"activeKeyId":"current","keys":{"current":"<32 zufällige Bytes in Base64>"}}`.
4. Setze `TAKT_X_ENABLED=true`. Hinterlege die zwei folgenden JSON-Objekte jeweils als Zeichenkette auf dem Server. Ersetze die Beispieldaten durch die echte Site und die registrierte App.

### TAKT_X_CONFIGURATION

```json
{
  "siteId": "my-takt-site",
  "siteOrigin": "https://planner.example.com",
  "clientId": "registered_client_id",
  "redirectUri": "https://planner.example.com/api/providers/x/oauth/callback",
  "appConfigVersion": "1",
  "offlineAccess": false
}
```

### TAKT_X_ACCESS_POLICY

Trage die vertrauenswürdige Sites-Benutzer-ID des Arbeitsbereichs als `ownerId` ein. Der angemeldete Betreiber findet sie unter `/api/automation/setup`. Die Freigabe gilt für diese Site, App, Konfigurationsversion und diesen Benutzer. Setze `apiCostsApproved` erst nach ausdrücklicher Freigabe der API-Kosten auf `true`. Bei fehlender oder abweichender Freigabe bleibt der Login geschlossen.

```json
{
  "ownerId": "sites-user-id",
  "siteId": "my-takt-site",
  "clientId": "registered_client_id",
  "appConfigVersion": "1",
  "profileAccess": true,
  "storeCredentials": true,
  "apiCostsApproved": true,
  "offlineAccess": false
}
```

## Direkte Antworten in der Social Inbox

Prüfe zuerst die API-Kosten für [Erwähnungen](https://docs.x.com/x-api/posts/user-mention-timeline-by-user-id) und [Antworten](https://docs.x.com/x-api/posts/create-post). Das Öffnen der gemeinsamen Inbox und aktivierte Hinweise können kostenpflichtige Leseaufrufe auslösen. Takt aktiviert diese Funktion nur mit der zusätzlichen Betreiberfreigabe.

1. Entferne vor dem Wechsel den bisherigen Profilzugriff in Takt. Aktiviere in der X-App die Schreibrechte und prüfe das Kostenlimit.
2. Setze `TAKT_X_REPLIES_ENABLED=true` und ergänze in `TAKT_X_ACCESS_POLICY` das Feld `"replyAccess": true`. Die bestehende Freigabe `apiCostsApproved` muss ebenfalls gesetzt sein.
3. Verbinde das Konto erneut. Takt fordert zusätzlich `tweet.write` an. Prüfe den Zielkommentar und bestätige die öffentliche Antwort in der Inbox. Neue eigenständige Beiträge öffnest du weiterhin im X-Editor.

## Zugriff verwalten

- Takt bindet die Freigabe an den angemeldeten Benutzer, den Browser und ein fünf Minuten gültiges Einmalverfahren. Zugangsdaten speichert der Server verschlüsselt.
- Mit `offlineAccess: false` erscheint nach Ablauf die Schaltfläche **Mit X verbinden** erneut. Für die manuelle Erneuerung setze vor der ersten Anmeldung in **beiden** Objekten `offlineAccess` auf `true`. Dann fragt X zusätzlich nach `offline.access`. Eine Erneuerung erfordert eine Bestätigung und eine erneute Kontoprüfung.
- **Zugriff im Planer entfernen** löscht die lokale Freigabe und ermöglicht einen neuen Login. Widerrufe die App-Berechtigung bei Bedarf zusätzlich in X. Trenne das Konto vor dem Abschalten der Serverfreigabe. Bereits gespeicherte Daten sind an die konkrete Konfiguration gebunden. Änderungen an Client, Rechten oder Konfigurationsversion erfordern eine geplante Migration oder das Entfernen der bisherigen Daten durch den Betreiber.
- Das Aktualisieren der Kontenliste liest ausschließlich den gespeicherten Status. Nach unklaren Aktionen gibt es keine automatischen Wiederholungen.
