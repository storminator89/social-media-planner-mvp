# Mit Bluesky verbinden

Du hast schon einen Entwurf mit Text oder Bildern? Wähle **Verbinden & prüfen** bei Bluesky in der Queue. Nach der Anmeldung kannst du die gespeicherte Variante einschließlich der Bilder und Alternativtexte prüfen.

Im Bluesky-Versand kannst du **Mit Bluesky verbinden** wählen. Nach der Freigabe öffnet Takt im gleichen Tab den Editor. Bei einem gespeicherten Beitrag prüft Takt zusätzlich den Planerstand und frühere Versandbelege. Der Tab merkt sich das Ziel für fünf Minuten. Bei deaktiviertem Tab-Speicher öffne die Versandansicht erneut. Du bestätigst jeden Versand separat.

Alternativ öffne in Takt **Verbindungen → Mit Bluesky verbinden**. Wähle dein Konto bei Bluesky und bestätige den Zugriff. Takt prüft die Konto-ID und zeigt anschließend deinen Handle. Wenn der Versand aktiviert ist, führt **Versand öffnen** zur Vorschau für Text und bis zu vier Bilder. Erst deine Bestätigung sendet den Beitrag.

Unterstützt werden von Bluesky gehostete Konten mit `did:plc`, einem Server unter `*.host.bsky.network` und dem Anmeldedienst `https://bsky.social`. Auch ein eigener Handle ist möglich, wenn er auf dieses Konto verweist. Selbst gehostete Server sind ausgeschlossen.

## Einmalige Einrichtung

1. Spiele die Datenbankmigrationen gemäß dem [Migrationsjournal](../drizzle/meta/_journal.json) ein. Die bisherigen Versandtabellen bleiben erhalten.
2. Setze `TAKT_BLUESKY_OAUTH_ENABLED=true`. Der exakte HTTPS-Ursprung des Planers steht in `TAKT_BLUESKY_SITE_ORIGIN` oder, wenn diese Variable fehlt, in `TAKT_SITE_ORIGIN`. Verwende keinen abschließenden Schrägstrich.
3. Hinterlege auf dem Planer-Worker das Secret `TAKT_BLUESKY_KEYRING_JSON` mit einem eigenen zufälligen AES-256-Schlüssel, beispielsweise im Format `{"activeKeyId":"current","keys":{"current":"<32 Zufallsbytes als Base64>"}}`. Bewahre beim Schlüsselwechsel die alten Schlüssel auf, bis bestehende Sitzungen abgelaufen sind. Takt unterstützt bis zu vier Schlüssel.
4. Für den Versand setze zusätzlich `TAKT_BLUESKY_OAUTH_PUBLISHING_ENABLED=true`. Dadurch fordert Takt beim Login nur den Zugriff auf die Identität, das Erstellen von Beiträgen und das Hochladen von Bildern an. Ohne diese Einstellung gilt nur der Profilzugriff. Nach einem Wechsel des Umfangs ist eine neue Anmeldung erforderlich.
5. Prüfe, dass `https://<Planer-Domain>/bluesky-client-metadata.json` öffentlich ohne Anmeldung und Weiterleitung eine JSON-Antwort mit HTTP 200 liefert. Bluesky lädt dieses Dokument selbst. Die darin enthaltene `client_id` muss exakt der abgerufenen URL entsprechen. Der Rückruf geht immer an `https://<Planer-Domain>/api/providers/bluesky/oauth/callback` und benötigt weiterhin die sichere Takt-Sitzung.

Bei einem privaten Planer kann der öffentliche API-Worker das Metadaten-Dokument ausliefern. Setze in diesem Fall auf **beiden** Workern `TAKT_BLUESKY_CLIENT_ORIGIN=https://<API-Domain>`, `TAKT_BLUESKY_SITE_ORIGIN=https://<Planer-Domain>` und dieselben beiden OAuth-Schalter. Prüfe anschließend die öffentliche URL auf der API-Domain. Der API-Worker benötigt für die Metadaten weder den Schlüsselbund noch einen Zugriff auf die Anmeldedaten.

Ein funktionierendes, fest eingerichtetes Konto mit [App-Passwort](bluesky.md) behält für seinen bisherigen Inhaber Vorrang. Für den Umstieg deaktiviere die alte Konfiguration mit `TAKT_BLUESKY_ENABLED=false`, entferne das alte App-Passwort aus dem Worker und widerrufe es bei Bluesky. Verbinde danach das Konto über den neuen Button. Öffne vorhandene Vorschauen erneut, bevor du sie sendest.

## Freigaben und Laufzeit

- Der Profilzugriff verwendet `atproto` und endet mit dem von Bluesky ausgegebenen Zugriffstoken.
- Beim Versand ergänzt Takt `repo:app.bsky.feed.post?action=create` und `blob:image/*`. Takt fordert keine Rechte zum Ändern oder Löschen von Beiträgen an. Falls Bluesky ein Erneuerungstoken liefert, erneuert Takt den Zugang beim nächsten bestätigten Versand. Die Sitzung läuft höchstens 14 Tage. Nach einer unklaren Erneuerung ist eine neue Anmeldung erforderlich.
- Takt nutzt PAR, PKCE mit S256 und einen eigenen DPoP-Schlüssel pro Anmeldung. Der Server prüft die Konto-ID gegen das DID-Dokument, die Servermetadaten und den öffentlichen Handle. Zugangsdaten und private Schlüssel bleiben verschlüsselt auf dem Planer-Worker.
- **Trennen** entfernt den Zugriff in Takt. Eine bei Bluesky bestehende Freigabe lässt sich zusätzlich in den dortigen Kontoeinstellungen widerrufen.

[OAuth-Profil des AT Protocol](https://atproto.com/specs/oauth) · [Berechtigungen](https://atproto.com/specs/permission) · [Öffentliche Servermetadaten](https://bsky.social/.well-known/oauth-authorization-server)
