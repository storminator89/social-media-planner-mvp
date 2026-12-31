# Takt mit Google auf der eigenen Domain

[Zurück zur README](../README.md) · [Bestehende private Site](installation.md) · [Zugänge verwalten](#zugänge-verwalten)

**Mit Google fortfahren** meldet dich an und legt beim ersten Besuch dein persönliches Konto an, sofern die Registrierung freigegeben ist. Google bestätigt deine Identität und E-Mail-Adresse. Eine YouTube-Freigabe oder andere Social-Media-Verbindungen richtest du anschließend separat ein.

[![Google-Anmeldung auf der Domain eines Beispielkunden](bilder/google-anmeldung.jpg)](bilder/google-anmeldung.jpg)

| Betrieb | Einrichtung |
| --- | --- |
| Ein eigener Planer | Eine Adresse wie `takt.example.org` und ein Worker |
| Getrennte Kunden | Eine Installation pro Kunde, etwa `west.takt.example.org` und `ost.takt.example.org` |
| Bestehende ChatGPT-Site | [Sites-Anmeldung beibehalten](installation.md). Ein zusätzlicher Domainname in Sites ändert den Anmeldeweg nicht. |

Jeder Kundenbereich erhält seinen eigenen Worker, seine eigene D1-Datenbank, einen privaten R2-Bucket und eigene Schlüssel. Innerhalb eines Kundenbereichs hat jedes Google-Konto einen eigenen Planer. Eine Einladung gewährt Zugang zur Anwendung. Beiträge, KI-Wissen und Social-Media-Freigaben werden dabei nicht untereinander geteilt. Auch das Betreiberkonto hat in der Oberfläche keinen Zugriff auf fremde Planer.

## Vorbereitung

Du brauchst eine freie, von dir verwaltete Adresse in einer aktiven Cloudflare-Zone, Workers, D1 und R2, Node.js 24 LTS und die [Wrangler-CLI](https://developers.cloudflare.com/workers/wrangler/install-and-update/). Prüfe die Kosten, Speicherorte und Quoten des Hosting-Anbieters. Getestet wurde die CLI mit Wrangler 4.177.0. Der Webserver aus `npm run dev` ist ausschließlich für lokale Beispieldaten gedacht.

Die Befehle verwenden eine Beispieladresse. Ersetze sie durch deine vollständige Adresse in Kleinbuchstaben, ohne Pfad und ohne abschließenden Schrägstrich. Reserviere für Takt einen eigenen Host. Die Anwendung verwaltet beim Kontowechsel den Browserspeicher dieses Ursprungs.

```sh
npm run build
wrangler login
ORIGIN=https://west.takt.example.org
DIR=.takt-domains/west.takt.example.org
CFG="$DIR/wrangler.json"
npm run setup:domain -- --origin "$ORIGIN" --name "Atelier West"
```

Dieser letzte Befehl zeigt die Rückkehradresse für Google und zwei Befehle zum Anlegen der Speicher an. Er führt keine Bereitstellung aus. Verwende ausschließlich `dist/domain/index.js` für die frei erreichbare Adresse. Der separate Build `dist/server/index.js` benötigt den geschützten Sites-Zugang.

## Google einrichten

1. Öffne in der [Google Cloud Console](https://console.cloud.google.com/auth/clients) das Projekt für Takt. Hinterlege App-Name, Supportadresse, berechtigte Domain, Startseite und die erforderlichen Angaben zum Datenschutz.
2. Erstelle unter **Clients** einen OAuth-Client vom Typ **Webanwendung**. Verwende einen eigenen Client für die Anmeldung. Die Anmeldung benötigt nur `openid` und `email`.
3. Trage unter **Autorisierte Weiterleitungs-URIs** die ausgegebene HTTPS-Adresse ein, etwa `https://west.takt.example.org/auth/google/callback`. Registriere pro Kunde die exakte Adresse. Verwende keine Wildcards. Ein separater Client pro Kunde ermöglicht einen unabhängigen Schlüsselwechsel.
4. Lege unter **Zielgruppe** die zulässigen Google-Konten fest. Füge bei Bedarf Testnutzer hinzu. Für den öffentlichen Betrieb müssen die Freigabe und etwaige Überprüfungen durch Google abgeschlossen sein.
5. Lege Client-ID und Client-Secret für die spätere geschützte Eingabe bereit. Halte den Schlüssel aus Git, URLs, Terminalverlauf und Chat heraus.

[Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect) · [Cloudflare Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)

## Kundenspeicher und Registrierung

Führe die zwei von `setup:domain` ausgegebenen Wrangler-Befehle aus. Übernimm die neue D1-ID aus der Ausgabe. Lehne Änderungen an einer anderen bestehenden Wrangler-Konfiguration ab. Belasse den R2-Bucket privat.

```sh
npm run setup:domain -- --origin "$ORIGIN" --name "Atelier West" \
  --database-id "DEINE-D1-UUID" --registration invite \
  --privacy https://example.org/datenschutz --legal https://example.org/impressum
```

Die beiden letzten Linkoptionen sind optional. Verwende für produktive Installationen passende, öffentlich erreichbare Rechtstexte. Die Einstellung `TAKT_REGISTRATION` in `wrangler.json` gehört zu genau dieser Domain.

| Wert | Wirkung |
| --- | --- |
| `invite` | Voreinstellung. Neue Konten benötigen eine Einladung. |
| `open` | Jeder durch die Google-App zugelassene Nutzer kann sich selbst registrieren. Bestehende Inhalte bleiben privat. |
| `closed` | Keine neuen regulären Konten. Bereits registrierte Nutzer können sich anmelden. |

Das Skript legt einen privaten lokalen Ordner unter `.takt-domains/` an. Sichere ihn einschließlich der Zuordnung zur Datenbank und `storage-keys.json` verschlüsselt. Diese Datei enthält die individuellen Schlüssel für KI-Daten und Web Push. Lade sie nur für diese neue Installation hoch. Ein verlorener Speicherschlüssel kann den Zugriff auf verschlüsselte Daten dauerhaft verhindern.

## Bereitstellen

Der Worker liefert den Designer aus derselben Domain wie Takt. Wrangler lädt die mitgelieferten Schriften und Motive aus `public/designer/assets` als statische Dateien hoch. Dafür enthält die erzeugte Konfiguration das Binding `DESIGN_ASSETS`. Bei einer vorhandenen Installation ergänzt der unten beschriebene Schritt mit `--sync` dieses Binding. Führe das Deployment aus dem vollständigen Projekt aus. Eigene Entwürfe und Medien bleiben im kundeneigenen D1- und R2-Speicher.

Für den [Versionsverlauf](grafikdesigner.md#versionsverlauf) benötigt der Worker die Migration `0047_design_history.sql`. Wende ausstehende Migrationen vor dem Worker-Update an. Die neue Tabelle verweist auf die vorhandenen Designs. Die Migration ändert keine bestehenden Entwürfe.

Kontrolliere vorab die Datenbank, den Bucket, den Host und `main` in der erzeugten Konfiguration. Die Migration `9000_domain.sql` bindet die Datenbank an die Domain und aktiviert den Zugriffsschutz. Der Worker prüft die Bindung auch vor Hintergrundläufen. Die Vorschau- und `workers.dev`-Adressen bleiben deaktiviert.

```sh
wrangler d1 migrations apply DB --remote --config "$CFG"
wrangler deploy --dry-run --config "$CFG"
wrangler deploy --config "$CFG" --secrets-file "$DIR/storage-keys.json"
wrangler secret put TAKT_GOOGLE_CLIENT_ID --config "$CFG"
wrangler secret put TAKT_GOOGLE_CLIENT_SECRET --config "$CFG"
```

Gib die Google-Werte jeweils im geschützten Wrangler-Dialog ein. Bis Datenbank und Zugang vollständig sind, sperrt Takt das Öffnen des Planers. Warte, bis Cloudflare DNS und das HTTPS-Zertifikat aktiviert hat. Prüfe, dass keine zusätzlichen Routen oder Cache-Regeln private Antworten verfügbar machen.

### Betreiberzugang

Nur ein ausdrücklich erstellter Betreiberlink berechtigt zur Verwaltung der Zugänge. Die erste reguläre Registrierung erhält keine Sonderrechte.

```sh
npm run domain:access -- --origin "$ORIGIN"
```

Führe den ausgegebenen `wrangler d1 execute`-Befehl mit der erzeugten SQL-Datei aus. Er aktiviert den Hash des Links für diese Datenbank. Öffne den Link aus der genannten privaten Textdatei in einem **abgemeldeten Browser** und wähle dein Betreiberkonto bei Google. Er ist eine Stunde gültig und kann nur einmal eingelöst werden. Ein neu aktivierter Link ersetzt eine offene Betreiber-Einladung. Du kannst einen bestehenden regulären Zugang auf diesem Weg zum Betreiber machen, solange es noch keinen Betreiber gibt. Bereits bestehende Sitzungen dieses Zugangs enden dabei.

Entferne die lokale Linkdatei anschließend. Bewahre die regulären Speicherschlüssel weiterhin gesichert auf.

## Zugänge verwalten

Öffne **Einstellungen → Mein Konto**. Du kannst dich auf diesem Gerät oder unter **Sicherheit** überall abmelden. Beim Abmelden auf allen Geräten entfernt Takt auch die registrierten Versandwarnungen für dein Konto.

Als Betreiber findest du unter **Zugänge verwalten** die Konten dieser Domain. Im Modus `invite` erzeugst du einen einmaligen Link für 48 Stunden. Übergib ihn der gewünschten Person über einen privaten Kanal. Wer den gültigen Link besitzt, kann ihn mit einem bestätigten Google-Konto einlösen. Offene Einladungen lassen sich gemeinsam widerrufen.

<p align="center"><img src="bilder/zugang-verwaltung.jpg" alt="Zugänge für Atelier West mit Einladungslink und der Möglichkeit, einzelne Zugänge zu sperren" width="340"></p>

**Sperren** beendet die Sitzungen der ausgewählten Person, entfernt ihre Push-Geräte und sagt noch nicht beanspruchte Takt-Termine ab. Bereits beim Anbieter geplante und laufende Veröffentlichungen können weiterhin ausgeführt werden. Prüfe diese direkt beim jeweiligen Dienst. **Freigeben** ermöglicht die erneute Anmeldung. Die persönlichen Inhalte bleiben erhalten. Abgesagte Termine werden erst nach ausdrücklicher neuer Freigabe wieder eingeplant.

## Betrieb und Aktualisierung

- Verwende pro Kunde eine separate Installation und neue Speicher. Ein zusätzlicher DNS-Eintrag allein genügt nicht. Nutze eigene Provider-Schlüssel und Rückkehradressen für jede Domain. Der [Kontencheck](konten-check.md) benötigt die ausgegebene Site-ID und die exakte Adresse.
- Die persönliche **Workspace-ID** steht unter **MCP & API → Workspace-Daten** (`/automation.html#api-workspace`). Verwende sie, wenn eine Integration wie die Mastodon-Einrichtung einen festen Inhaber verlangt. Ein für diese ID eingerichteter Zugang bleibt auf diese Person beschränkt. Eine Anmeldung bei Google erteilt keine Versandfreigabe.
- Persönliche OpenAI-Schlüssel richten Nutzer in **Einstellungen → OpenAI** ein. Der Domain-Worker ignoriert einen globalen `TAKT_AI_API_KEY`. Die Einrichtung importiert keine Daten oder Freigaben aus der privaten Site.
- Der Worker prüft die Versandwarteschlange und die [Versandwarnungen](versand.md#versandwarnungen) jede Minute. Prüfe den Cron-Trigger nach der ersten Bereitstellung, aktiviere die gewünschten Kanäle separat und teste die Warnungen mit deinem Gerät. Der private Sites-Timer und das daran gebundene automatische KI-Morgenbriefing sind auf der eigenen Domain deaktiviert.
- Der Login nutzt den Authorization Code Flow mit PKCE S256, einen einmaligen Browserbezug, State und Nonce. Der Server prüft Google-Signatur, Aussteller, Ziel-Client, Gültigkeit und E-Mail-Bestätigung. Ein Konto wird der stabilen Google-Kennung und der Domain zugeordnet. Die E-Mail-Adresse dient zur Anzeige. Google-Zugriffstokens aus der Anmeldung werden nicht gespeichert.
- Die Sitzung liegt in einem sicheren, nur für diesen Host gültigen HttpOnly-Cookie. In der Datenbank liegt sein Hash. Nach zwei Stunden ohne authentifizierte Anfragen oder spätestens nach zwölf Stunden ist eine erneute Anmeldung nötig. Pro Person sind fünf Sitzungen gleichzeitig möglich.
- Aktiviere keine Protokollierung von Cookies, OAuth-Parametern oder Anfragetexten. Prüfe bei offener Registrierung zusätzlich Limits und Missbrauchsschutz auf dem vorgeschalteten Dienst.

Sichere vor Updates D1, R2 und die privaten Schlüssel. Aktualisiere das Repository, baue neu und kopiere ausstehende Migrationen mit `--sync`. Der Befehl behält bestehende Einstellungen und Schlüssel bei.

```sh
npm run build
npm run setup:domain -- --origin "$ORIGIN" --sync
wrangler d1 migrations apply DB --remote --config "$CFG"
wrangler deploy --config "$CFG"
```

Zum Prüfen dienen `npm test` sowie `node tests/domain-browser.mjs` mit Playwright, Chromium und OpenSSL. Der Browsertest verwendet eine temporäre HTTPS-Adresse auf dem lokalen Rechner und einen simulierten Google-Dienst. Prüfe nach der Freischaltung zusätzlich eine echte Anmeldung, einen eigenen Testentwurf, Medien, Abmeldung und einen zweiten Konto- oder Domainzugang.
