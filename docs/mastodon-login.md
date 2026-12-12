# Mastodon bei kanoa.de verbinden

Du kannst das Konto auch ohne Entwurf einrichten. Wähle **Verbindungen → Anmelden → Profil verbinden**. Nach der Profilfreigabe findest du **Schreibzugriff einrichten** sowohl unter **Anmelden** als auch unter **Verbunden**. Takt prüft vor der zweiten Freigabe erneut, ob das Profil noch übereinstimmt. Bei einem unklaren Status findest du das Konto unter **Prüfen**.

Beginne in der **Queue** bei einem gespeicherten Mastodon-Text mit **Versand prüfen**. Falls noch keine Verbindung besteht, wähle **Profil verbinden**. Melde dich bei kanoa.de an und erlaube den Profilzugriff. Takt kehrt danach zur Versandansicht zurück.

1. Wähle **Schreibzugriff einrichten**. kanoa.de kann die Sitzung der Profilanmeldung weiterverwenden. Bestätige mit demselben Konto. Die Apps **Takt – Profil** und **Takt – Beiträge** haben getrennte Freigaben.
2. Nach der Schreibfreigabe lädt Takt den unveränderten Kanaltext in den leeren Editor. Die Sichtbarkeit ist **Nur Follower**. Eigene Eingaben bleiben erhalten. Öffnest du die Versandansicht ohne erneute Anmeldung, wähle **Gespeicherten Text laden**. Prüfe Sichtbarkeit, Inhalt und gegebenenfalls die Inhaltswarnung.
3. **Vorschau öffnen** zeigt das Konto und den Text. Erst **Jetzt veröffentlichen** sendet den Beitrag.

Der ursprüngliche Tab merkt sich je Anmeldung fünf Minuten lang nur die Kennung und Revision des Beitrags. Wenn der Tab-Speicher deaktiviert ist, öffne den Entwurf nach der Anmeldung erneut. Stimmt das Konto nicht überein, bleibt der Versand gesperrt. Nach Änderungen des Planerstands öffnest du die aktuelle Variante erneut aus der Queue.

Takt unterstützt aktuell Text mit bis zu 500 Zeichen einschließlich Inhaltswarnung. Für Medien verwende die manuelle Übergabe. Ein Kalendertermin löst hier keinen automatischen Versand aus.

## Einmalige Einrichtung auf dem Planer-Worker

Die Integration verwendet die feste Instanz `https://kanoa.de` und einen über Sites Dispatch angemeldeten Inhaber. Takt registriert die beiden Apps bei der jeweiligen Freigabe. Du brauchst weder persönliche Token noch eine vorab manuell registrierte Mastodon-App.

1. Binde `DB` ein und führe die [gehosteten Migrationen](../README.md#konten-verbinden) in Reihenfolge aus. Mastodon verwendet darunter `0009_mastodon_oauth`, `0010_mastodon_publishing` und `0012_mastodon_publishing_repair`.
2. Öffne als angemeldeter Inhaber auf derselben Site `/api/providers/mastodon/oauth/identity` und übernimm `ownerId` als `TAKT_MASTODON_OWNER_ID`.
3. Setze `TAKT_MASTODON_CONFIGURATION` als JSON-Zeichenkette. Ersetze beide Beispielwerte durch die Site-ID und die genaue HTTPS-Adresse des Planers ohne abschließenden Schrägstrich.
4. Hinterlege als Worker-Secret `TAKT_MASTODON_KEYRING_JSON` mit dem Wert `{"activeKeyId":"current","keys":{"current":"<32 zufällige Bytes in Base64>"}}`. Ersetze den Platzhalter durch einen eigenen Schlüssel. Bewahre ihn sicher auf, damit bestehende Freigaben lesbar bleiben.
5. Aktiviere `TAKT_MASTODON_ENABLED=true`. Zum Senden aktiviere zusätzlich `TAKT_MASTODON_PUBLISHING_ENABLED=true`.

```json
{
  "siteId": "my-takt-site",
  "siteOrigin": "https://planner.example.com",
  "instance": "https://kanoa.de"
}
```

| Freigabe | Rückkehrpfad | Angefragte Rechte |
| --- | --- | --- |
| Profil | `/api/providers/mastodon/oauth/callback` | `profile` |
| Beiträge | `/api/providers/mastodon/publishing/oauth/callback` | `profile write:statuses` |

Unter `/mastodon.html` kannst du mit **Berechtigungen und Hilfe → Instanz prüfen** die Konfiguration, Verschlüsselung, Datenbank und Erreichbarkeit prüfen. Der Test registriert keine App. Unter `/mastodon-publish.html` kannst du den Schreibzugriff separat widerrufen. Prüfe bei unklarem Versand den Verlauf in Mastodon, bevor du einen weiteren Beitrag anlegst.

[App-Registrierung](https://docs.joinmastodon.org/methods/apps/) · [Anmeldung](https://docs.joinmastodon.org/methods/oauth/) · [Berechtigungen](https://docs.joinmastodon.org/api/oauth-scopes/)
