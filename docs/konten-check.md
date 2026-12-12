# Einrichtung für die Anmeldung prüfen

Der Check ist für Betreiber einer Takt-Installation gedacht. Wer ein Konto verbinden möchte, öffnet [Verbindungen](../README.md#konten-verbinden) oder nutzt die [Anmeldung direkt im Editor](manuelle-kanaluebergabe.md#konto-direkt-im-editor-verbinden). Zugangsdaten der Anbieter-Apps bleiben beim Betreiber.

## Einrichtung im Planer

1. Öffne im gehosteten Planer **Verbindungen → Einrichtung**. Auf dem Smartphone ist das der Zahnrad-Button. Wähle den Dienst aus.
2. Prüfe, welchen Kontotyp der Anbieter verlangt und welche Inhalte Takt unterstützt. **Anleitung** öffnet die öffentliche Dokumentation des Anbieters.
3. Kopiere bei der App-Registrierung die Rückkehradresse für die öffentliche Domain deiner Installation. Ist die Zwischenablage gesperrt, kannst du die markierte Adresse selbst kopieren. Instagram bietet zwei Anmeldewege. **Direkt** und **Über Facebook** zeigen jeweils die passende Adresse und die benötigten Einstellungen. Der Wechsel der Ansicht ändert die aktive Serverkonfiguration nicht.
4. Öffne **Servereinstellungen**. Die Liste enthält die Namen der Variablen für den gewählten Weg. Hinterlege die Werte und geheimen Schlüssel beim Betreiber des Workers. Eine genaue Prüfung auf fehlende Einstellungen ist mit dem lokalen Check unten möglich.
5. Aktualisiere den Status im Dialog. **Zum Konto** führt zur Kontozeile. Erst dort startest du die Anmeldung. Für Mastodon sind Profil und Schreibzugriff getrennt. Der X-Editor funktioniert ohne API-Schlüssel.

Die Übersicht verwendet den zuletzt abgerufenen Kontostatus. Ein reiner Profilzugriff genügt hier nicht für **Verbunden**. Bei TikTok bedeutet **Verbunden**, dass der Upload ins Postfach freigegeben ist. Bei YouTube genügt der private Upload. Die Freigabe eines konkreten Beitrags erfolgt separat.

## Private Vorlage für eine neue Installation

**Schon Konten eingerichtet?** Behalte die vorhandenen Schlüssel. Mit neu erzeugten Schlüsseln lassen sich gespeicherte Freigaben nicht mehr entschlüsseln. Verwende dann [Konfiguration prüfen](#konfiguration-prüfen).

Für eine neue Site kannst du die benötigten Einstellungen mit Node.js ab 22.13 erzeugen. Verwende den öffentlichen HTTPS-Ursprung deines Planers ohne Pfad und die Site-ID des Workers. Das Beispiel bereitet Instagram mit direkter Anmeldung und Facebook mit Seitenwahl vor.

```sh
npm run setup:accounts -- --origin https://planner.example --site meine-site --out .dev.vars.neu instagram facebook
```

- Ohne Kanalauswahl erstellt der Befehl eine Vorlage für alle elf Dienste. `--via-facebook` richtet die Instagram-Vorlage auf den Weg über die Facebook-Seite aus.
- Bei der automatischen Facebook-Seitenwahl setzt die gezielte Anmeldung für Instagram zusätzlich `--delivery` und einen eingerichteten Medienspeicher voraus. Ohne diese Freigaben steht nur die allgemeine Facebook-Anmeldung zur Verfügung.
- Standardmäßig sind die Versandschalter aus. Mit `--delivery` setzt du sie in der neuen Datei für die ausgewählten Dienste. Bei Instagram schließt das den befristeten Medienzugriff durch Meta ein. Bei TikTok geht es um das Postfach und bei YouTube um private Uploads. Die öffentliche YouTube-Freigabe, die X-API und die Kostenfreigabe bleiben aus.
- Die neue Datei heißt `.dev.vars` oder z. B. `.dev.vars.neu`. Wähle den Projektstamm oder einen privaten Ordner außerhalb des Projekts. Takt legt die Datei exklusiv an, mit Unix-Dateirechten `0600`. Ist der Name vergeben, bricht der Befehl ab. Die Schlüssel stehen nur in der Datei. Bewahre sie sicher auf und lade sie nie in Git hoch.

Öffne die Datei lokal. Ergänze leere Werte, auch innerhalb der JSON-Felder. Hinterlege die angegebene Rückkehradresse beim Anbieter. Bestätige die Angaben für [LinkedIn](linkedin-login.md) und [YouTube](youtube-login.md) erst nach der jeweiligen Prüfung. Bei YouTube wählst du den Kanal beim ersten Google-Login aus. Prüfe anschließend dieselbe Auswahl.

```sh
npm run check:setup -- --file .dev.vars.neu instagram facebook
```

Übertrage die benötigten Werte als Einstellungen und Secrets auf den passenden Worker. Die äußeren einfachen Anführungszeichen um JSON sind nur für die lokale Datei nötig. Das Erstellen und Prüfen der Vorlage kontaktiert keine Anbieter, ändert keine laufende Installation und veröffentlicht keine Beiträge.

## Rückkehradressen für die Registrierung

Nutze Node.js ab 22.13 im Projektverzeichnis. Ersetze die Beispieldomain durch die öffentliche Adresse des Planers, ohne Pfad oder abschließenden Schrägstrich.

```sh
npm run check:setup -- --callbacks https://planner.example
```

Der Befehl erzeugt die Adressen lokal. Kopiere die passende Adresse unverändert in die Anbieter-App. Bei Instagram gibt es zwei Möglichkeiten. Für den direkten Login verwende die Instagram-Adresse. Für die Anmeldung über eine Facebook-Seite gilt die Facebook-Adresse. Mastodon verwendet zwei getrennte Freigaben auf kanoa.de. Takt registriert sie beim Verbinden. Bei Bluesky gehört die Adresse in das [öffentliche Metadatendokument](bluesky-login.md).

## Konfiguration prüfen

Die Werte der Worker-Einstellungen kannst du als Umgebungsvariablen bereitstellen oder in einer lokalen, von Git ignorierten Datei `.dev.vars` ablegen. Verwende pro Zeile einen Namen und einen Wert, etwa `TAKT_SITE_ORIGIN=https://planner.example`. Umschließe einzeilige JSON-Werte mit einfachen Anführungszeichen. Halte die Datei privat. Mit `--file` liest Takt ausschließlich die angegebene Datei. Ohne `--file` liest es die Prozessumgebung.

```sh
npm run check:setup -- --file .dev.vars
npm run check:setup -- --file .dev.vars facebook instagram
npm run check:setup -- --file .dev.vars --require-delivery linkedin youtube
npm run --silent check:setup -- --json threads pinterest tiktok reddit
```

Ohne Auswahl prüft Takt alle elf Kanäle. Die Namen für die Auswahl zeigt `npm run check:setup -- --help`. Der Check verwendet die tatsächlichen Statusabfragen des Workers und die Prüfungen der Queue mit einer leeren Datenbank und einem simulierten Medienspeicher. Er öffnet keinen Login und kontaktiert keine Anbieter. Die Ausgabe enthält öffentliche Rückkehradressen und die Namen der zu prüfenden Einstellungen. Werte von Secrets, Kontokennungen und Token bleiben verborgen.

| Ergebnis | Bedeutung |
| --- | --- |
| Einrichtung offen | Takt kann den Login mit diesen Einstellungen lokal nicht anbieten. Prüfe die aufgeführten Felder im [Leitfaden zum Dienst](../README.md#konten-verbinden). |
| Nur Anmeldung | Die Anmeldung steht im Planer bereit. Die Einstellungen für den Versand oder Upload fehlen noch. |
| Anmeldung und Versand | Takt kann die Versandprüfung nach der Anmeldung anbieten. Der Nutzer muss das passende Konto beim Anbieter freigeben. |
| Anmeldung und Video-Upload | YouTube unterstützt mindestens den privaten Upload. Für öffentliche oder nicht gelistete Videos ist eine zusätzliche Freigabe nötig. |
| Anmeldung und Postfach | Bei TikTok wird der Upload ins Postfach geprüft. Die Veröffentlichung schließt der Nutzer bei TikTok ab. |
| Profil und separate Schreibfreigabe | Mastodon erfordert nach dem Profilzugriff eine weitere Zustimmung für Beiträge. |
| X-Editor | Der Text kann ohne API-Kosten an X übergeben werden. Ein optionaler Profilzugriff erlaubt keinen automatischen Versand. |

### Automatische Prüfung

Im JSON-Ergebnis enthält `channels` pro Dienst die Felder `id`, `login`, `delivery`, `callbacks` und `issues`. `login` bezeichnet eine lokal verfügbare Anmeldung. `delivery` bezeichnet die Möglichkeit, nach Zustimmung den vorgesehenen Versand oder Upload zu prüfen. Ein geplanter Veröffentlichungstermin ist davon unabhängig.

- Exitcode `0` bedeutet, dass die gewählten Anmeldungen lokal verfügbar sind. Der kostenlose X-Editor zählt ohne aktivierten API-Zugang als nutzbar.
- Mit `--require-delivery` müssen alle gewählten Dienste zusätzlich einen Versand oder Upload unterstützen. Wähle dafür die gewünschten Dienste einzeln aus. X erfüllt diese Bedingung auch mit Profilzugriff nicht.
- Exitcode `1` weist auf fehlende oder unpassende Einstellungen hin. Exitcode `2` steht für ungültige Argumente, eine nicht lesbare Datei oder einen Fehler der lokalen Prüfumgebung.

## Medienspeicher

Wenn **Verbindungen → Prüfen** bei einem Konto **Medienspeicher fehlt** anzeigt, prüfe die Bindung `BUCKET` des gehosteten Workers. Die Kontoverbindung bleibt erhalten. Der Editor lässt die betroffenen Kanäle bei **Verbundene hinzufügen** aus. Du kannst sie zum Planen weiterhin einzeln auswählen.

| Kanal | Benötigte Funktion |
| --- | --- |
| Instagram direkt oder über Facebook, Pinterest, TikTok | `BUCKET.get` liest die gespeicherten Medien. Für TikTok braucht auch der separate Medien-Worker Zugriff auf die Datei. |
| YouTube | `BUCKET.put` legt die private Videokopie ab. `BUCKET.get` liest sie zur Prüfung vor dem Upload. |
| Facebook | Für einen Textbeitrag reicht die Kontofreigabe. Bilder benötigen zusätzlich `BUCKET.get`. |

Prüfe die Bindung auch in den eingesetzten Diensten für Terminversand und API. Verwende den bisherigen Speicher mit den hochgeladenen Dateien. Wähle anschließend **Status aktualisieren** und öffne die Queue erneut. Bereits freigegebene Pins können innerhalb ihres gültigen Versandfensters automatisch weiterlaufen. Prüfe den Versandverlauf, bevor du manuell einen weiteren Beitrag anlegst.

Takt erkennt die verfügbaren Funktionen ohne Testdatei oder Schreibzugriff. Ob sich eine bestimmte Datei tatsächlich lesen lässt, zeigt die Versandprüfung. Der lokale Befehl `check:setup` verwendet einen simulierten Speicher.

## Vor dem ersten echten Beitrag

Prüfe die tatsächlichen Datenbankmigrationen, die Medienspeicher-Bindung und die Erreichbarkeit der Rückkehradresse. Gleiche die Adresse mit dem Eintrag beim Anbieter ab. Der lokale Check kennt weder die Gültigkeit der App-Schlüssel noch den Prüfstatus beim Anbieter oder die Identität des angemeldeten Benutzers. Für die kontogebundenen Dienste simuliert er die konfigurierte Inhaberkennung. Melde dich anschließend im gehosteten Takt an und prüfe das angezeigte Zielkonto. Öffne mit einem Entwurf die Versandprüfung. Erst nach deiner ausdrücklichen Bestätigung wird ein Upload oder eine Veröffentlichung angestoßen.
