# Reddit verbinden und Textbeiträge veröffentlichen

Für einen gespeicherten Textbeitrag wählst du in der Queue **Verbinden & prüfen**. Bei freigeschaltetem Versand übernimmt Takt nach der Anmeldung Titel und Text. Die Community wählst du anschließend selbst.

Unter **Verbindungen → Mit Reddit verbinden** meldest du dich auf Reddit an und bestätigst die angezeigten Rechte. Zurück in Takt siehst du dein Konto als `u/name`. Du brauchst kein Passwort oder Token in den Planer einzutragen.

## Einen Beitrag senden

1. Öffne **Versand prüfen** bei einer gespeicherten Reddit-Variante in der Queue. Mit **Versand öffnen** unter **Verbindungen** erstellst du einen Beitrag ohne gespeicherten Entwurf.
2. Gib die Community als `r/name` oder `name` ein und wähle **Prüfen**. Takt zeigt die Regeln und die für dein Konto verfügbaren Beitrags-Flairs an. Lies die Regeln vor dem Senden. Wähle bei Bedarf Flair, NSFW und Spoiler.
3. Ergänze einen Titel und je nach Community den Text. Der Versanddialog erlaubt höchstens 300 Zeichen im Titel und 20.000 im Text. Die Community kann strengere Vorgaben haben. Der Planer speichert Titel mit bis zu 200 Zeichen. Den Titel kannst du für die Freigabe anpassen. Den gespeicherten Kanaltext änderst du im Planer.
4. Kontrolliere Konto, Community, Titel und Inhalt in der **Vorschau**. Erst **Auf Reddit veröffentlichen** sendet den öffentlichen Beitrag. Der Versandverlauf zeigt die Community und bei bestätigtem Versand den Link zum Original.

Die Vorschau gilt höchstens fünf Minuten. Bei einer Änderung von Konto, Regeln, Flair oder gespeicherter Fassung öffne eine neue Vorschau. Wenn der Ausgang unklar ist, rufe den Beleg erneut auf und prüfe dein Profil direkt bei Reddit. Takt wiederholt den Versand nicht automatisch. Die Bestätigung von Reddit garantiert keine dauerhafte Sichtbarkeit in der Community.

Der Direktversand unterstützt öffentliche Communities mit Textbeiträgen und abbildbaren Regeln. Bei Medien, privaten Communities oder speziellen Vorgaben wie regulären Ausdrücken nutze den **Reddit-Editor**. Takt prüft Längen, bestimmte Pflicht- und Sperrbegriffe, Flair und NSFW. Inhaltliche Regeln, Moderation und Kontoauflagen beurteilt Reddit.

In der [Automations-API](../README.md) kannst du für `reddit` Entwürfe mit `draft` und Termine mit `plan` anlegen. Ein reiner Titel ist mit `text: ""` ohne Medien möglich. Die Auswahl der Community und die Freigabe erfolgen für jeden Beitrag im Planer. Kalendertermine lösen auf Reddit keinen automatischen Versand aus.

## Einmalige Einrichtung für Betreiber

1. Beantrage vorab die ausdrückliche Genehmigung für deinen Anwendungsfall bei Reddit. Kommerzielle Nutzung benötigt eine entsprechende Vereinbarung mit Reddit. Beachte die [Responsible Builder Policy](https://support.reddithelp.com/hc/en-us/articles/42728983564564), die [Developer Terms](https://redditinc.com/policies/developer-terms) und die [Data API Terms](https://redditinc.com/policies/data-api-terms).
2. Registriere eine [Web-App](https://www.reddit.com/prefs/apps/) und kopiere aus **Verbindungen → Reddit → Einrichtung** die vollständige Rückkehradresse. Der Pfad lautet `/api/providers/reddit/oauth/callback`. Hinterlege die Adresse exakt mit dem HTTPS-Origin des Planers.
3. Wende auf der gemeinsam genutzten `DB` die Migrationen bis einschließlich `0031_tiktok_publications` der Reihe nach an. Der Planer benötigt die vertrauenswürdige Nutzerkennung des gehosteten Systems.
4. Setze die folgenden Werte im Planer-Worker. Hinterlege die Secrets ausschließlich serverseitig. Für Reddit benötigt der Scheduler keine Zugangsdaten.

| Einstellung | Wert |
| --- | --- |
| `TAKT_SITE_ID` | Kennung der Installation |
| `TAKT_SITE_ORIGIN` | HTTPS-Adresse ohne Pfad und abschließenden Schrägstrich |
| `TAKT_SOCIAL_KEYRING_JSON` | Gemeinsames [Secret für verschlüsselte Freigaben](social-providers.md#einmalige-einrichtung-je-installation) |
| `TAKT_REDDIT_CLIENT_ID` | Client-ID der genehmigten Web-App |
| `TAKT_REDDIT_CLIENT_SECRET` | Secret der Web-App |
| `TAKT_REDDIT_USER_AGENT` | Eindeutige App-Kennung, Version und Entwicklerkonto, etwa `web:takt.meine_app:v1.0 (by /u/mein_reddit_name)` |
| `TAKT_REDDIT_PUBLISHING_ENABLED` | `true` für genehmigten Versand, sonst weglassen |

Für die Profilanzeige verlangt Takt eine temporäre Freigabe für `identity`. Mit aktiviertem Versand müssen Nutzer erneut zustimmen. Takt fordert `identity read submit flair` mit `duration=permanent` an. Bei einer abgelaufenen, erneuerbaren Schreibfreigabe führt **Erneuern & prüfen** in der Queue direkt zur gewählten Variante. **Erneuern & öffnen** unter **Verbindungen** öffnet den Editor. Takt erneuert nur auf Klick, prüft die Konto-ID und speichert die Token verschlüsselt. Bei fehlgeschlagener Erneuerung kann eine neue Anmeldung nötig sein.

**Trennen** entfernt den gespeicherten Zugriff aus Takt. In den [Reddit-App-Einstellungen](https://www.reddit.com/prefs/apps/) kannst du die Berechtigung auch bei Reddit widerrufen.

Die automatisierten Tests verwenden simulierte Antworten. Prüfe mit der genehmigten App zunächst Anmeldung, Regelauswahl und Vorschau. Veröffentliche nur in einer Community, die den jeweiligen Beitrag erlaubt.

[Data API Wiki](https://support.reddithelp.com/hc/en-us/articles/16160319875092) · [OAuth](https://github.com/reddit-archive/reddit/wiki/OAuth2) · [API-Referenz](https://www.reddit.com/dev/api/)
