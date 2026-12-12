# Persönliches LinkedIn-Konto verbinden

In **Verbindungen** auf **Mit LinkedIn verbinden** klicken und die Freigabe bei LinkedIn bestätigen. Nach Ablauf oder lokaler Trennung startet **Erneut verbinden** denselben Dialog. Die bisherige Verbindung bleibt bei Abbruch unverändert. Eine erfolgreiche Freigabe erhält eine neue Verbindungs-ID.

Takt prüft die Identität des persönlichen Profils. Automatische Verlängerung, Unternehmensseiten und das Veröffentlichen über LinkedIn sind derzeit deaktiviert. Zum vollständigen Widerruf die App zusätzlich in den LinkedIn-Einstellungen entfernen.

## Einmalige Einrichtung durch den Betreiber

1. Im [LinkedIn-Entwicklerportal](https://www.linkedin.com/developers/apps) die Produkte [Sign In with LinkedIn using OpenID Connect](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2) und [Share on LinkedIn](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/share-on-linkedin) freischalten. Den [OAuth-Callback](https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow) exakt wie in `redirectUri` registrieren.
2. Die Datenbank `DB` mit den Migrationen einschließlich `0004_oauth_state.sql` und `0005_provider_credentials.sql` bereitstellen. Prüfen, dass Sites Dispatch beim Start und beim Callback dieselbe authentifizierte Nutzer-ID liefert und fremde Identitätsheader ausschließt.
3. Vor der Freigabe prüfen, dass LinkedIn für diese App ein signiertes ID-Token mit der angeforderten Nonce, den erwarteten Aussteller und dieselbe Profil-ID wie UserInfo liefert. Takt erwartet `token_type=Bearer` und genau die drei durch Leerzeichen getrennten Berechtigungen `openid profile w_member_social`. Die drei Bestätigungen erst nach den Prüfungen und der Freigabe für persönliche Konten setzen.
4. Im Worker die folgenden vier Werte serverseitig setzen. Site-ID, HTTPS-Ursprung ohne abschließenden Schrägstrich, Client-ID und Callback durch die eigenen Werte ersetzen.

| Variable | Wert |
| --- | --- |
| `TAKT_LINKEDIN_CONFIGURATION` | Das folgende JSON als Zeichenkette |
| `TAKT_LINKEDIN_CLIENT_SECRET` | Secret aus der registrierten App |
| `TAKT_TOKEN_KEYRING_JSON` | Bestehendes Secret weiterverwenden. Bei Ersteinrichtung `{"activeKeyId":"current","keys":{"current":"<32 zufällige Bytes in Base64>"}}` mit echtem Zufallsschlüssel setzen |
| `TAKT_LINKEDIN_ENABLED` | Zeichenkette `true` nach erfolgreicher Prüfung |

```json
{
  "siteId": "my-takt-site",
  "siteOrigin": "https://planner.example.com",
  "clientId": "registered_client_id",
  "redirectUri": "https://planner.example.com/api/providers/linkedin/oauth/callback",
  "accountType": "personal",
  "appConfigVersion": "v1",
  "expectedIssuer": "https://www.linkedin.com/oauth",
  "reviewedSiteIdentity": true,
  "reviewedNonceContract": true,
  "approvedPersonalAccount": true
}
```

Änderungen an App oder Site können den Zugriff auf frühere Verbindungen sperren. Vor einer Schlüsselrotation alte Schlüssel für die Entschlüsselung bewahren. Keine Secrets in Browser, Repository oder Protokolle übernehmen.
