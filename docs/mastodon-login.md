# Mastodon bei kanoa.de verbinden

Du kannst das Konto auch ohne Entwurf einrichten. Wähle **Verbindungen → Anmelden → Profil verbinden**. Nach der Profilfreigabe kannst du direkt auf der Profilseite **Schreibzugriff einrichten** wählen. Prüfe den Kontonamen und erlaube die separate Freigabe bei kanoa.de. Du kannst diesen Schritt auch später unter **Anmelden** oder **Verbunden** nachholen. Takt prüft vor der zweiten Freigabe erneut, ob das Profil noch übereinstimmt. Bei einem unklaren Status findest du das Konto unter **Prüfen**.

Beginne in der **Queue** bei einem gespeicherten Mastodon-Text mit **Versand prüfen**. Falls noch keine Verbindung besteht, wähle **Profil verbinden**. Melde dich bei kanoa.de an und erlaube den Profilzugriff. Takt kehrt danach zur Versandansicht zurück.

1. Wähle **Schreibzugriff einrichten**. kanoa.de kann die Sitzung der Profilanmeldung weiterverwenden. Bestätige mit demselben Konto. Die Apps **Takt – Profil** und **Takt – Beiträge** haben getrennte Freigaben.
2. Nach der Schreibfreigabe lädt Takt den unveränderten Kanaltext in den leeren Editor. Die Sichtbarkeit ist **Nur Follower**. Eigene Eingaben bleiben erhalten. Öffnest du die Versandansicht ohne erneute Anmeldung, wähle **Gespeicherten Text laden**. Prüfe Sichtbarkeit, Inhalt und gegebenenfalls die Inhaltswarnung.
3. **Vorschau öffnen** zeigt das Konto und den Text. Erst **Jetzt veröffentlichen** sendet den Beitrag.

Brichst du die Profil- oder Schreibfreigabe aus der Queue ab, führt dich **Zurück zum Beitrag** zum gespeicherten Eintrag. Hat kanoa.de den Abbruch eindeutig bestätigt, kannst du die Freigabe innerhalb der ursprünglichen fünf Minuten erneut starten. Takt verwendet dafür die bereits registrierte App und fordert eine neue Bestätigung an. Ein zweiter Versuch verlängert die Frist nicht. Bei einer unklaren Antwort oder nach Ablauf prüfe den Status und nutze bei Bedarf die Wiederherstellung. Der ursprüngliche Tab merkt sich für die Rückkehr fünf Minuten lang nur die Kennung und Revision des Beitrags. Diese Frist läuft über beide Freigaben hinweg. Wenn der Tab-Speicher deaktiviert ist, öffne den Entwurf nach der Anmeldung erneut. Stimmt das Konto nicht überein, bleibt der Versand gesperrt. Nach Änderungen des Planerstands öffnest du die aktuelle Variante erneut aus der Queue.

Takt unterstützt aktuell Text mit bis zu 500 Zeichen einschließlich Inhaltswarnung. Für Medien verwende die manuelle Übergabe. Ein Kalendertermin löst hier keinen automatischen Versand aus.

## Versandbeleg

Wenn du den übernommenen Kanaltext unverändert freigibst, speichert Takt den Beleg zu genau dieser Fassung. Sichtbarkeit und Inhaltswarnung bestimmst du weiterhin im Versanddialog. Änderst du dort den Text, kennzeichnet die Vorschau ihn als **Freier Beitrag**. Um die Änderung auch im Planer zu übernehmen, bearbeite den Entwurf dort und öffne den Versand erneut.

- Nach der Bestätigung führt **Queue → Versandverlauf** zum Beleg mit Konto, Sichtbarkeit, Zeitpunkt und Link zum Original. Die Sichtbarkeit auf kanoa.de gilt auch für diesen Link.
- Bei **Ausgang offen** kann Takt die Veröffentlichung nicht bestätigen. Prüfe das Profil bei kanoa.de. Auch eine Änderung des Textes oder der Sichtbarkeit gibt diesen Planerbeitrag nicht erneut zum Versand frei.
- Nach einer bestätigten Veröffentlichung bleibt eine spätere Änderung des Kanaltextes als neue Fassung planbar. Der alte Beleg bleibt im Verlauf. Eine Terminverschiebung allein erzeugt keine neue Textfassung.
- Für den Verlauf lädt Takt zuerst die jüngsten 100 Planerbelege. Bei einer längeren Historie prüft Takt die aktiven Beiträge gesondert. Ein direkter Beleglink bleibt auch nach Trennung des Kontos im gleichen Arbeitsbereich lesbar, solange die Site-Konfiguration und die zugehörigen Schlüssel vorhanden sind.

Die Zuordnung beginnt mit der neuen Migration. Freie Beiträge und frühere Sendungen ohne gespeicherten Planerbezug bleiben eigenständig. Der Schutz gegen eine Wiederholung desselben Versands bleibt bestehen.

## Einmalige Einrichtung auf dem Planer-Worker

Ältere abgelehnte Schreibfreigaben ohne eindeutige Zuordnung zum Profil erfordern weiterhin die manuelle Wiederherstellung. Das gilt auch, wenn das Profil zwischenzeitlich neu verbunden wurde.

Die Integration verwendet die feste Instanz `https://kanoa.de` und einen über Sites Dispatch angemeldeten Inhaber. Takt registriert die beiden Apps bei der jeweiligen Freigabe. Du brauchst weder persönliche Token noch eine vorab manuell registrierte Mastodon-App.

1. Binde `DB` ein und führe die [gehosteten Migrationen](installation.md#planer-bereitstellen) in Reihenfolge aus. Mastodon verwendet darunter `0009_mastodon_oauth`, `0010_mastodon_publishing` sowie `0012_mastodon_publishing_repair`. Für Belege und den Abgleich manueller Bestätigungen sind alle Migrationen bis einschließlich `0033_mastodon_planner_receipts` erforderlich.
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
