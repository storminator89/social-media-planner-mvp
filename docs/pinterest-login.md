# Pinterest verbinden und Bild-Pins veröffentlichen

Für einen gespeicherten Bild-Pin mit freigeschaltetem Versand wählst du in der Queue **Verbinden & prüfen**. Nach der Anmeldung lädt Takt das Bild und öffnet die Auswahl der Pinnwand.

Unter **Verbindungen → Pinterest** wählst du **Mit Pinterest verbinden**. Melde dich auf Pinterest an und bestätige den Zugriff. Zurück in Takt siehst du dein Konto. Wenn die Installation den Direktversand unterstützt, öffnet **Versand öffnen** den Pin-Editor. Du musst kein persönliches Token kopieren.

## Einen Pin vorbereiten

1. Wähle eine eigene öffentliche Pinnwand. Wenn genau eine passende Pinnwand verfügbar ist, wählt Takt sie vor. Geteilte Pinnwände anderer Personen, geheime, geschützte und reine Werbepinnwände stehen nicht zur Verfügung.
2. Wähle ein eigenes Bild aus der Mediathek. Takt unterstützt ein JPEG oder PNG bis **2 MiB** pro Pin. Die Datei wird beim Versand direkt an Pinterest übertragen. Dafür braucht die Mediathek keine öffentliche Bildadresse.
3. Ergänze bei Bedarf Titel, Beschreibung, Alt-Text und Ziellink. Der Titel darf 100 Zeichen enthalten, die Beschreibung 800 und der Alt-Text 500. Der Link muss HTTPS verwenden und darf höchstens 2.048 Zeichen lang sein.
4. Prüfe Konto, Pinnwand und Pin in der **Vorschau**. Erst **Jetzt veröffentlichen** löst den Versand aus. Bei Erfolg führt **Pin öffnen** zum veröffentlichten Pin.

Für einen Termin öffnest du die gespeicherte Pinterest-Variante aus der Queue. Sie benötigt genau ein passendes Bild und einen geplanten Zeitpunkt. **Zum Termin veröffentlichen** ist verfügbar, wenn der Scheduler aktiv ist, der Termin zwischen einer Minute und 30 Tagen in der Zukunft liegt und die Kontofreigabe bis dahin gilt. Mit **Termin stoppen** kannst du den Versand vor dem Start absagen.

## Mit anderen Kanälen planen

Wähle in **Queue → Alle Kanäle** die [gemeinsame Terminprüfung](manuelle-kanaluebergabe.md#mehrere-kanäle-gemeinsam-prüfen). Takt übernimmt den gespeicherten Titel, die Beschreibung, das Bild und den Alt-Text unverändert. Für einen Ziellink oder abweichende Texte öffne die Einzelvorschau.

Wenn genau eine passende Pinnwand verfügbar ist, siehst du sie direkt. Andernfalls wähle die gewünschte Pinnwand. **Mehr laden** ergänzt weitere Ziele. Kontrolliere das Konto und öffne das Bild, um auch den Alt-Text zu prüfen. Erst **Termin freigeben** plant den Versand. Der Pinterest-Beleg nennt die ausgewählte Pinnwand.

## Einmalige Einrichtung für Betreiber

1. Registriere eine [Pinterest-App](https://developers.pinterest.com/apps/) mit einem Geschäftskonto. Prüfe, welche Nutzer und Aktionen die genehmigte Zugriffsstufe zulässt. Takt nutzt die produktive API v5.
2. Kopiere in Takt unter **Verbindungen → Pinterest** die Rückkehradresse. Hinterlege sie exakt als Redirect URI in der Pinterest-App, etwa `https://planer.example.org/api/providers/pinterest/oauth/callback`.
3. Wende die Datenbankmigrationen bis einschließlich `0031_tiktok_publications` an. Der gehostete Planer benötigt die vertrauenswürdige Benutzerkennung von Sites, `DB` und für Bild-Pins den privaten Medienspeicher `BUCKET`.
4. Konfiguriere die folgenden Werte im Worker. Hinterlege Secrets ausschließlich serverseitig.

| Einstellung | Wert |
| --- | --- |
| `TAKT_SITE_ID` | Kennung der Installation |
| `TAKT_SITE_ORIGIN` | HTTPS-Adresse des Planers ohne Pfad und abschließenden Schrägstrich |
| `TAKT_PINTEREST_CLIENT_ID` | App-ID von Pinterest |
| `TAKT_PINTEREST_CLIENT_SECRET` | App-Secret von Pinterest |
| `TAKT_SOCIAL_KEYRING_JSON` | Bestehender [Schlüsselbund für Social-Logins](social-providers.md) als Secret |
| `TAKT_PINTEREST_PUBLISHING_ENABLED` | `true` für Direktversand, sonst nur Profilzugriff |
| `TAKT_SOCIAL_SCHEDULING_ENABLED` | `true` für den optionalen Terminversand |

Für geplante Pins benötigt der regelmäßig laufende Scheduler dieselben Bindings, Werte und Secrets wie der Planer. Beide Worker benötigen Zugriff auf dieselbe Datenbank und denselben Medienspeicher.

## Freigaben und Fehlerfälle

Bei reinem Profilzugriff fordert Takt `user_accounts:read` an. Für den Direktversand kommen die vier von Pinterest für `POST /v5/pins` angegebenen Rechte `boards:read`, `boards:write`, `pins:read` und `pins:write` hinzu. Takt liest bestehende Pinnwände und erstellt Pins. Beim Wechsel zum Direktversand ist eine neue Anmeldung erforderlich.

Takt prüft die erteilten Rechte beim Verbinden und Erneuern. Access- und Refresh-Token werden verschlüsselt gespeichert. Bei abgelaufener Schreibfreigabe öffnet **Erneuern & prüfen** in der Queue direkt die gespeicherte Variante. Unter **Verbindungen** öffnet **Erneuern & öffnen** den Pin-Editor. Bei reinem Profilzugriff wählst du **Zugriff erneuern**. Ist auch das Refresh-Token abgelaufen, melde dich erneut bei Pinterest an. **Trennen** entfernt den gespeicherten Zugriff aus Takt. Die App-Berechtigung kannst du zusätzlich in den Pinterest-Kontoeinstellungen widerrufen.

Vor dem Versand prüft Takt die Freigabe, den Bildinhalt und die Pinnwand erneut. Wurde sie umbenannt oder ist sie inzwischen privat, erstelle eine neue Vorschau mit einem passenden Ziel. Bei einer unklaren Antwort wird der Versand nicht automatisch wiederholt. Prüfe die Pinnwand direkt bei Pinterest, bevor du den Pin erneut erstellst.

Die automatisierten Tests simulieren Pinterest-Antworten. Die reale Freigabe für eine konkrete App und ein Konto lässt sich erst mit deren Zugangsdaten prüfen.

[Pinterest-App einrichten](https://developers.pinterest.com/docs/getting-started/connect-app/) · [OAuth und Token](https://developers.pinterest.com/docs/getting-started/set-up-authentication-and-authorization/) · [API v5 mit Boards und Pins](https://github.com/pinterest/api-description/blob/main/v5/openapi.yaml)
