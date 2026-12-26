# Videos ins TikTok-Postfach übertragen

Für ein gespeichertes Video wählst du in der Queue **Verbinden & prüfen**. Bei freigeschalteter Videoübergabe kehrst du nach der Anmeldung zur Vorschau zurück. Du entscheidest dort, ob das Video ins TikTok-Postfach übertragen wird.

Wähle **Verbindungen → Mit TikTok verbinden**, melde dich bei TikTok an und bestätige den Zugriff. Bei freigeschalteter Videoübergabe öffnest du über **Upload öffnen** die Mediathek. In der Queue führt **Upload prüfen** direkt zum gespeicherten Video.

Im **Studio** kannst du einen Short für TikTok rendern und mit Videobeschreibung als Entwurf speichern. Bei passender Freigabe und unverändertem Entwurf öffnet **TikTok-Upload prüfen** direkt die Vorschau. Eine Caption ist für ein einzelnes Video optional.

## Video freigeben

1. Prüfe das angezeigte TikTok-Konto und spiele das Video ab. Takt verwendet genau eine gespeicherte MP4- oder WebM-Datei bis 8 MiB. Der Kanaltext ist eine Kopiervorlage zum Einfügen in TikTok.
2. Erlaube den vorübergehenden Videoabruf und wähle **Ins TikTok-Postfach**. Wer den zufällig erzeugten Link kennt, kann das freigegebene Video bis zu einer Stunde abrufen. Eine Vorschau gilt höchstens fünf Minuten.
3. Über **Status prüfen** fragst du den Stand bei TikTok ab. Bei **Im TikTok-Postfach** öffnest du die Benachrichtigung in TikTok. Dort bearbeitest du das Video, fügst bei Bedarf deinen Text ein, wählst die Sichtbarkeit und veröffentlichst.
4. Überprüfe den Beleg in der Queue noch einmal. **Veröffentlicht** erscheint erst nach der Rückmeldung `PUBLISH_COMPLETE`. Der Status gibt keine Auskunft über die Sichtbarkeit. Takt erzeugt aus der Übertragungs-ID keinen öffentlichen Link.

**Übertragung stoppen** sperrt nach Bestätigung den weiteren Abruf und fragt einen Abbruch bei TikTok an. Prüfe anschließend den Status. Ein laufender Download kann bereits abgeschlossen sein. Ein bereits zugestelltes Video lässt sich nur bei TikTok verwalten. Ist der Ausgang unklar, prüfe zuerst das TikTok-Postfach. Takt wiederholt den Upload nicht automatisch.

**Erneuern & prüfen** öffnet nach erfolgreicher Erneuerung die gespeicherte Variante oder den laufenden Beleg. Bei einem getrennten oder neu verbundenen Konto bleibt der bisherige Beleg im Verlauf. Statusabfragen bei TikTok und Abbruch erfordern dieselbe Verbindung.

Für einen rein persönlichen Planer empfiehlt sich die [manuelle Übergabe](manuelle-kanaluebergabe.md) an [TikTok Studio](https://www.tiktok.com/tiktokstudio/upload). Laut [TikToks App-Review-Vorgaben](https://developers.tiktok.com/docs/en/app-review-guidelines) sind private und rein persönliche Apps von der regulären Freigabe ausgeschlossen.

## Freigabe für Betreiber

1. Registriere eine [TikTok-Entwickler-App](https://developers.tiktok.com/apps/). Aktiviere **Login Kit für Web** und für die Videoübergabe die **Content Posting API**. Beantrage `user.info.basic` und `video.upload`. TikTok benötigt eine öffentlich zugängliche Produktseite, Datenschutzhinweise, Nutzungsbedingungen und eine Demonstration der beantragten Funktionen. Nutze für den ersten Test die TikTok-Sandbox mit genehmigten Testkonten.
2. Kopiere unter **Verbindungen → TikTok → Einrichtung** die vollständige Rückkehradresse. Hinterlege sie exakt bei TikTok, etwa `https://planer.example.org/api/providers/tiktok/oauth/callback`.
3. Verifiziere die Domain für den Videoabruf bei TikTok, etwa per DNS für `video.example.org`. Alternativ verifiziere das URL-Präfix `https://video.example.org/tiktok-media/`. Der Abruf muss ohne Anmeldung und Weiterleitung funktionieren. Halte den Bucket privat.
4. Spiele die Datenbankmigrationen gemäß dem [Migrationsjournal](../drizzle/meta/_journal.json) in Reihenfolge ein und erstelle mit `npm run build` die Worker. Verwende den geschützten Planer mit vertrauenswürdiger Sites-Identität und den getrennten Medien-Worker aus `dist/tiktok-media/index.js` auf der verifizierten Domain. Dieser Worker gibt ausschließlich das über einen gültigen Link angefragte Video aus. Er benötigt keine App-Secrets.
5. Richte die Bindings aus der Tabelle ein. Schließe die URL-Pfade unter `/tiktok-media/` von Logs, Tracing und Caches aus. Aktivieren der Upload-Funktion oder Ändern der Mediendomain erfordert eine neue Anmeldung mit Zustimmung. Ein bereits erteilter Profilzugriff bleibt auf das Profil beschränkt.

| Einstellung | Planer | Medien-Worker |
| --- | --- | --- |
| `DB` und `BUCKET` | Datenbank und private Mediathek | Gleiche Bindings |
| `TAKT_SITE_ID` | Installationskennung | Identisch |
| `TAKT_SITE_ORIGIN` | HTTPS-Adresse des Planers ohne abschließenden Schrägstrich | Identisch |
| `TAKT_TIKTOK_MEDIA_ORIGIN` | Verifizierte HTTPS-Adresse, etwa `https://video.example.org`, ohne Pfad oder abschließenden Schrägstrich | Identisch |
| `TAKT_TIKTOK_UPLOAD_ENABLED` | `true` für Upload ins Postfach | `true` |
| `TAKT_TIKTOK_CLIENT_ID` | Client Key | Entfällt |
| `TAKT_TIKTOK_CLIENT_SECRET` | Client Secret als Worker-Secret | Entfällt |
| `TAKT_SOCIAL_KEYRING_JSON` | [Schlüsselbund für verschlüsselte Freigaben](social-providers.md#einmalige-einrichtung-je-installation) | Entfällt |

Bei reinem Profilzugriff genügt [Login Kit](https://developers.tiktok.com/docs/en/login-kit-web) mit `user.info.basic`. Lasse in diesem Fall die Upload-Option, die separate Domain und den Medien-Worker weg. Im Upload-Modus fordert Takt zusätzlich `video.upload` an. Es gibt keinen automatischen Upload durch Kalender, Scheduler oder öffentliche Beitrags-API. Die API unterstützt `draft` und `plan` für TikTok. Ein einzelnes Video mit Medienbeschreibung kann ohne Kanaltext als `text: ""` geplant werden.

## Grenzen und Überprüfung

Takt übergibt das Video per [PULL_FROM_URL](https://developers.tiktok.com/docs/en/content-posting-api-media-transfer-guide). Es vergleicht die Datei vor der Freigabe und bei jedem Abruf mit dem SHA-256-Wert der Vorschau. Die Datenbank speichert vom Abrufschlüssel nur den Hash. Nach gemeldeter Zustellung, Fehler oder angefordertem Abbruch wird der Link gesperrt. Auch ein getrennter Zugriff verhindert weitere Abrufe. Der Browser erhält den externen Abrufschlüssel nicht.

TikTok empfiehlt MP4 mit H.264. Jede Bildkante muss zwischen 360 und 4.096 Pixeln liegen. TikTok erlaubt 23 bis 60 Bilder pro Sekunde und maximal zehn Minuten für den Upload. Takt prüft die Maße und die dem Browser bekannte Dauer. Bei WebM kann die Dauer fehlen. TikTok prüft die endgültigen Codec-, Laufzeit- und Kontogrenzen.

Pro Arbeitsbereich und TikTok-Konto begrenzt Takt die Starts auf sechs pro Minute und fünf noch offene Übertragungen innerhalb von 24 Stunden. Prüfe bei Bedarf den Status früherer Übergaben. Zwischen zwei Abfragen desselben Belegs liegen mindestens drei Sekunden. Für das tatsächliche Konto können weitere Beschränkungen gelten.

Die Tests verwenden simulierte Antworten und lokal erzeugte Videos. Prüfe die freigeschaltete App mit einem Testkonto bis zur Zustellung im TikTok-Postfach. Die Veröffentlichung bleibt ein eigener Schritt in TikTok.

[Upload einrichten](https://developers.tiktok.com/docs/en/content-posting-api-get-started-upload-content) · [Upload-Referenz](https://developers.tiktok.com/docs/en/content-posting-api-reference-upload-video) · [Status prüfen](https://developers.tiktok.com/docs/en/content-posting-api-reference-get-video-status) · [Vorgaben zur Weitergabe](https://developers.tiktok.com/docs/en/content-sharing-guidelines)
