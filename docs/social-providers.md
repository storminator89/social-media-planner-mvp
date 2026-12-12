# Threads, TikTok, Pinterest und Reddit verbinden

Wähle unter **Verbindungen** den gewünschten Dienst, melde dich dort an und erlaube den Profilzugriff. Takt zeigt den Namen erst nach einer erfolgreichen Abfrage beim Anbieter. Für Threads kannst du den Versand von Textbeiträgen freigeben, für [Pinterest den Versand von Bild-Pins](pinterest-login.md). Bei [Reddit](reddit-login.md) kannst du einen Textbeitrag nach Prüfung der Community-Regeln senden. TikTok Studio übernimmt den letzten Schritt für Videos.

## Einmalige Einrichtung je Installation

1. Wende die Datenbankmigrationen bis einschließlich `0030_reddit_publications` an. Der gehostete Worker benötigt `DB`, die vertrauenswürdige Benutzerkennung aus Sites, `TAKT_SITE_ID` und `TAKT_SITE_ORIGIN`. Verwende als Origin die HTTPS-Adresse des Planers ohne abschließenden Schrägstrich.
2. Setze das Worker-Secret `TAKT_SOCIAL_KEYRING_JSON` auf `{"activeKeyId":"current","keys":{"current":"<32 zufällige Bytes in Base64>"}}`. Bewahre den Schlüssel serverseitig auf. Er wird für die verschlüsselten Freigaben benötigt.
3. Öffne im Planer **Verbindungen → Einrichtung** beim gewünschten Dienst. Kopiere die Rückkehradresse und registriere sie unverändert in der zugehörigen Web-App. Sie besteht aus dem Origin und dem Pfad aus der Tabelle.
4. Hinterlege die App-ID und das zugehörige Client-Secret auf dem Server. Richte nur die gewünschten Dienste ein. Persönliche Passwörter oder manuell kopierte Kontotoken brauchst du dafür nicht.

| Dienst | App-ID und Worker-Secret | Rückkehrpfad | Angefragtes Recht |
| --- | --- | --- | --- |
| [Threads](https://developers.facebook.com/apps/) | `TAKT_THREADS_CLIENT_ID` und `TAKT_THREADS_CLIENT_SECRET` | `/api/providers/threads/oauth/callback` | `threads_basic`, optional `threads_content_publish` |
| [TikTok](https://developers.tiktok.com/apps/) | `TAKT_TIKTOK_CLIENT_ID` und `TAKT_TIKTOK_CLIENT_SECRET` | `/api/providers/tiktok/oauth/callback` | `user.info.basic` |
| [Pinterest](https://developers.pinterest.com/apps/) | `TAKT_PINTEREST_CLIENT_ID` und `TAKT_PINTEREST_CLIENT_SECRET` | `/api/providers/pinterest/oauth/callback` | `user_accounts:read`, für Pins zusätzlich `boards:read`, `boards:write`, `pins:read` und `pins:write` |
| [Reddit](https://www.reddit.com/prefs/apps/) | `TAKT_REDDIT_CLIENT_ID` und `TAKT_REDDIT_CLIENT_SECRET` | `/api/providers/reddit/oauth/callback` | `identity`, für Textbeiträge zusätzlich `read`, `submit` und `flair` |

### Besonderheiten der Dienste

- **Threads** verwendet die Threads-App-ID und das Threads-App-Secret von Meta. Takt tauscht die kurze Freigabe auf dem Server gegen ein langlebiges Token ein und liest die exakte Konto-ID als Zeichenkette aus `/v1.0/me`. Schließe bei Request-Protokollen und Tracing sensible URLs aus. Der von Meta vorgegebene Austausch über `GET /access_token` enthält das App-Secret und das kurze Token in der Abfrage. [Autorisierung](https://developers.facebook.com/documentation/threads/get-started/get-access-tokens-and-permissions/) · [Langlebige Token](https://developers.facebook.com/documentation/threads/get-started/long-lived-tokens/) · [Profile](https://developers.facebook.com/documentation/threads/threads-profiles/)
- **TikTok** benötigt Login Kit für Web und Zugriff auf den Nutzerprofil-Endpunkt. Trage den **Client Key** als `TAKT_TIKTOK_CLIENT_ID` ein. Takt prüft die `open_id` der Freigabe gegen das Profil und verwendet den Anzeigenamen. [Login Kit für Web](https://developers.tiktok.com/docs/en/login-kit-web) · [Token](https://developers.tiktok.com/docs/en/oauth-get-a-user-access-token) · [Erneuerung](https://developers.tiktok.com/docs/en/oauth-refresh-a-user-access-token) · [Profil](https://developers.tiktok.com/docs/en/tiktok-api-v2-get-user-info)
- **Pinterest** verlangt zur App-Registrierung ein Geschäftskonto und prüft den Zugang. Takt verwendet die produktive API v5 mit kontinuierlich erneuerbarem Token. Prüfe, welche Konten mit der genehmigten Zugriffsstufe verbunden werden dürfen. [App einrichten](https://developers.pinterest.com/docs/getting-started/connect-app/) · [Autorisierung](https://developers.pinterest.com/docs/getting-started/set-up-authentication-and-authorization/) · [API v5](https://github.com/pinterest/api-description/blob/main/v5/openapi.yaml)
- **Reddit** verlangt die Freigabe des API-Zugangs und eine eindeutige Client-Kennung mit Kontakt. Registriere eine Web-App. Setze zusätzlich `TAKT_REDDIT_USER_AGENT` nach dem Muster `web:takt.meine_app:v1.0 (by /u/mein_reddit_name)` und ersetze App-Kennung und Entwicklerkonto durch deine eigenen Angaben. Für das Profil genügt eine temporäre Freigabe. Mit `TAKT_REDDIT_PUBLISHING_ENABLED=true` fragt Takt bei erneuter Anmeldung eine dauerhafte [Freigabe für Textbeiträge](reddit-login.md) an. [Data API Wiki](https://support.reddithelp.com/hc/en-us/articles/16160319875092-Reddit-Data-API-Wiki) · [OAuth-Ablauf](https://github.com/reddit-archive/reddit/wiki/OAuth2)

## Threads direkt veröffentlichen

1. Spiele die gehosteten Migrationen bis einschließlich `0030_reddit_publications` ein. Aktiviere in der Threads-App die [Berechtigung für Veröffentlichungen](https://developers.facebook.com/documentation/threads/create-posts/). Bis zur Genehmigung des erweiterten Zugriffs durch Meta können nur die eingetragenen Threads-Tester der App veröffentlichen.
2. Setze `TAKT_THREADS_PUBLISHING_ENABLED=true`. Verbinde das Konto anschließend unter **Verbindungen → Mit Threads verbinden** erneut. Ein bereits genehmigter reiner Profilzugriff erlaubt keinen Versand. Takt prüft die Konto-ID, die Gültigkeit und beide tatsächlich erteilten Berechtigungen über die [Debug Token API](https://developers.facebook.com/documentation/threads/troubleshooting/debug-access-token/). Schließe auch die Abfrageparameter von `GET /v1.0/debug_token` von Protokollen und Tracing aus. Sie enthalten das [App-Token](https://developers.facebook.com/documentation/threads/get-started/app-access-tokens/) und das Benutzertoken.
3. Wähle **Versand öffnen** oder die Threads-Variante aus der Queue. Prüfe Konto und Text in der **Vorschau** und wähle **Jetzt veröffentlichen**. Threads erlaubt [500 Zeichen pro Textbeitrag](https://developers.facebook.com/documentation/threads/posts/). Emojis zählen mit der Länge ihrer UTF-8-Darstellung in Bytes. Medien erfordern weiterhin die manuelle Übergabe.
4. Für den Terminversand benötigen Planer und Scheduler dieselbe Site-ID, denselben Planer-Origin, dieselbe Datenbank und die gleiche Threads-Konfiguration einschließlich Schlüsselbund. Aktiviere `TAKT_SOCIAL_SCHEDULING_ENABLED=true` auf beiden Workern. Sobald der Scheduler regelmäßig läuft, erscheint für passende gespeicherte Termine **Zum Termin veröffentlichen**. Das Konto muss bis zum geplanten Versand gültig sein.

Der Versand verwendet [`auto_publish_text=true`](https://developers.facebook.com/documentation/threads/reference/publishing/) für einen einzelnen Aufruf von `POST /v1.0/{threads-user-id}/threads`. Bei einer unklaren Antwort wiederholt Takt den Versand nicht automatisch. Prüfe den Beitrag dann direkt bei Threads. Ein bestätigter Versand enthält die numerische Kennung von Meta. Daraus lässt sich keine öffentliche Beitragsadresse ableiten.

## Erneuern und Trennen

Nach Ablauf einer Freigabe kannst du dich erneut anmelden. TikTok, Pinterest und Reddit mit Schreibfreigabe bieten eine Erneuerung an, solange das zugehörige Erneuerungstoken gültig ist. Takt fragt das Profil dabei erneut ab. Mit **Trennen** entfernst du den gespeicherten Zugriff aus Takt. Den Widerruf der App-Berechtigung verwaltest du beim Anbieter.

Die Tests verwenden simulierte Antworten. Ob die App für ein bestimmtes Konto zugelassen ist, lässt sich erst mit den registrierten Zugangsdaten beim jeweiligen Anbieter prüfen.
