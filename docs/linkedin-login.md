# Persönliches LinkedIn-Konto verbinden

Bei einem gespeicherten LinkedIn-Text wählst du in der Queue **Verbinden & prüfen**. Ist die App für den Versand eingerichtet, öffnet sich nach der Anmeldung die Vorschau mit deinem persönlichen Profil und dem gespeicherten LinkedIn-Text.

In **Verbindungen** auf **Mit LinkedIn verbinden** klicken und die Freigabe bei LinkedIn bestätigen. Nach Ablauf oder lokaler Trennung startet **Erneut verbinden** denselben Dialog. Die bisherige Verbindung bleibt bei Abbruch unverändert. Eine erfolgreiche Freigabe erhält eine neue Verbindungs-ID.

Takt prüft die Identität des persönlichen Profils. Der Zugang wird nicht automatisch verlängert. Zum vollständigen Widerruf die App zusätzlich in den LinkedIn-Einstellungen entfernen.

## Text und Bild veröffentlichen

Nach Freischaltung des Versands einen Textbeitrag in der Queue öffnen oder direkt beim verbundenen LinkedIn-Konto erstellen. In der Vorschau das persönliche Profil und den Text prüfen. **Jetzt veröffentlichen** sendet den Beitrag öffentlich an LinkedIn. Bei einer gespeicherten, geplanten Variante lässt sich mit **Zum Termin veröffentlichen** der automatische Versand freigeben. Ein zukünftiger Termin muss innerhalb der Gültigkeit der aktuellen Kontofreigabe liegen.

Gespeicherte Beiträge mit bis zu 3.000 Zeichen können ein JPG oder PNG bis 10 MB enthalten. In der Queue den Beitrag für LinkedIn öffnen und Text sowie Bild prüfen. Erst nach Freigabe registriert Takt das Bild, lädt es hoch und veröffentlicht den Beitrag mit der zugehörigen Bild-ID. Für mehrere Bilder und Videos die manuelle Übergabe verwenden. Bei einem unklaren Ergebnis zuerst auf LinkedIn nachsehen. Takt wiederholt den Versand in diesem Fall nicht automatisch.

## Einmalige Einrichtung durch den Betreiber

1. Im [LinkedIn-Entwicklerportal](https://www.linkedin.com/developers/apps) die Produkte [Sign In with LinkedIn using OpenID Connect](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2) und [Share on LinkedIn](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/share-on-linkedin) freischalten. Den [OAuth-Callback](https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow) exakt wie in `redirectUri` registrieren.
2. Die Datenbank `DB` mit den Migrationen einschließlich `0004_oauth_state.sql` und `0005_provider_credentials.sql` bereitstellen. Prüfen, dass Sites Dispatch beim Start und beim Callback dieselbe authentifizierte Nutzer-ID liefert und fremde Identitätsheader ausschließt.
3. Vor der Freigabe prüfen, dass LinkedIn für diese App ein signiertes ID-Token mit der angeforderten Nonce, den erwarteten Aussteller und dieselbe Profil-ID wie UserInfo liefert. LinkedIn kann `token_type` weglassen. Wenn vorhanden, muss der Wert `Bearer` sein. Takt prüft genau die drei Berechtigungen `openid profile w_member_social` mit Leerzeichen oder Kommas als Trennzeichen. Die drei Bestätigungen erst nach den Prüfungen und der Freigabe für persönliche Konten setzen.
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

## Versand freischalten

1. Die gehosteten Migrationen bis einschließlich `0034_linkedin_images` einspielen. Zusätzlich zur Anmeldekonfiguration `TAKT_LINKEDIN_PUBLISHING_ENABLED=true` setzen. Die App muss für das Produkt **Share on LinkedIn** und `w_member_social` zugelassen sein.
2. Für Terminversand die LinkedIn-Einstellungen und Secrets auch auf dem Scheduler hinterlegen. Planer und Scheduler müssen dieselbe Datenbank und Site verwenden. Auf beiden Workern `TAKT_SOCIAL_SCHEDULING_ENABLED=true` setzen und den regelmäßig ausgeführten Scheduler prüfen. Die Terminoption erscheint erst nach einem aktuellen Scheduler-Signal.
3. Die Vorschau liest den Namen über `GET https://api.linkedin.com/v2/userinfo` und vergleicht die Profil-ID mit dem angemeldeten Konto. Die Kontenübersicht selbst erzeugt keine LinkedIn-Anfrage.

Takt verwendet für den persönlichen Versand den im [Self-Service-Leitfaden](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/share-on-linkedin) beschriebenen Endpunkt `POST https://api.linkedin.com/v2/ugcPosts` mit `X-Restli-Protocol-Version: 2.0.0`. Autor ist die geprüfte `urn:li:person`. Erst HTTP 201 mit einer gültigen Beitragskennung in `X-RestLi-Id` führt zu einem bestätigten Beleg. Die [LinkedIn-Dokumentation](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/ugc-post-api) erläutert Textlimit, Fehlerfälle und den gesonderten Versionswechsel für Marketing-Partner.

## Private Einrichtung über Takt

Auf der privaten Testseite öffnet der hinterlegte Betreiber unter Konten → LinkedIn die Seite /linkedin.html. Dort die Rückkehradresse kopieren und in der LinkedIn-App unter Auth registrieren. Die Client ID und das Primary Client Secret erst in Takt eingeben. Die numerische App-Nummer aus der URL ist keine Client ID. Nach der Zustimmung bei LinkedIn den Verbindungsstatus prüfen.

Diese Variante setzt die geschützte Sites-Identität, eine private BUCKET-Bindung, TAKT_SITE_ID, TAKT_SITE_ORIGIN, TAKT_LINKEDIN_SETUP_OWNER, TAKT_LINKEDIN_ENABLED=true und zwei unabhängige Secrets voraus. TAKT_LINKEDIN_WRAP_KEY enthält 32 zufällige Bytes in Base64. TAKT_TOKEN_KEYRING_JSON schützt die Zugangstokens. Die App-Daten speichert der Server mit AES-GCM verschlüsselt unter private-config/linkedin/. Der Server bindet sie an Site, Ursprung und Betreiber. Beide Schlüssel für künftige Deployments aufbewahren. Bei gesetzter TAKT_LINKEDIN_CONFIGURATION oder TAKT_LINKEDIN_CLIENT_SECRET ist die Formulareinrichtung gesperrt. Aktive Verbindungen verhindern ein Überschreiben der App-Daten. Die Anmeldung prüft weiterhin Signatur, Aussteller, Nonce, Profil und Freigaben.

Die private Einrichtung nutzt den [Web-Flow für vertrauliche Apps](https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow) mit serverseitigem Client Secret. Wenn der signierte LinkedIn-Nachweis keine Nonce enthält, prüft Takt die Signatur, den Aussteller, die Ziel-App, die Gültigkeit und den Abgleich mit UserInfo. Vor dem Verbinden musst du das angezeigte Profil im selben Browser bestätigen. Eine vorhandene falsche oder fehlerhafte Nonce führt zum Abbruch. Die Bestätigung ist an die ursprüngliche Sitzung und die Laufzeit des einmaligen Anmeldeversuchs gebunden. Pro privater Site steht nur die jeweils letzte ausstehende Bestätigung zur Verfügung.

## Unternehmensseiten

Nach der persönlichen Anmeldung in der privaten Takt-Instanz unter Verbindungen → LinkedIn → Unternehmensseiten eine separate Entwickler-App für die Community Management API einrichten. In der zweiten App die angezeigte HTTPS-Rückkehradresse unter Auth registrieren. Die Client ID und das Secret dieser App im geschützten Formular speichern. Nur der Einrichtungsinhaber kann die App-Daten ändern. Die Zugangsdaten liegen in getrennten verschlüsselten Objekten.

Nach Freigabe durch LinkedIn „Unternehmensseiten verbinden“ wählen. Für Seitenverwaltung und Beiträge fordert Takt `rw_organization_admin` und `w_organization_social` an. Für Kommentare kommen `r_organization_social_feed` und `w_organization_social_feed` hinzu. Die zweite App benötigt kein OpenID-Produkt. LinkedIn vergibt app-spezifische Mitglieds-IDs. Daher prüft Takt die Rollen des angemeldeten Mitglieds über die Seiten-App. Vor der Bestätigung die angezeigten Seitennamen und IDs prüfen. Zum Wechsel der App zuerst den Seitenzugriff entfernen.

Im LinkedIn-Einzelversand den Absender ausdrücklich wählen. Takt prüft die genehmigte Administrator- oder Inhaltsadministratorrolle vor Vorschau und Versand. Die Organisations-ID bleibt an die Vorschau und den Termin gebunden. Bilder werden im Namen der Seite registriert. Die automatische Planung setzt einen aktiven Scheduler voraus. Bei fehlender Freigabe wird kein Seitenbeitrag gesendet.


## Video und Kommentare für Seiten

Öffne für einen gespeicherten MP4-Beitrag die LinkedIn-Einzelvorschau und wähle die Unternehmensseite als Absender. Bei fehlender Seitenfreigabe sendet Takt das Video auch dann nicht, wenn ein persönliches Profil verbunden ist.

Für Antworten im Postfach benötigt der Worker die Migration `0039_linkedin_comment_replies.sql`. Fehlen einer älteren Verbindung die Kommentarrechte, erneuere die Seitenfreigabe. Ob die App diese Rechte verwenden darf, entscheidet LinkedIn.
