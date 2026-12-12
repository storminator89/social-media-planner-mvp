# Threads, TikTok, Pinterest und Reddit verbinden

Wähle unter **Verbindungen** den gewünschten Dienst, melde dich dort an und erlaube den Profilzugriff. Takt zeigt den Namen erst nach einer erfolgreichen Abfrage beim Anbieter. Für diese vier Dienste bleibt der Versand über den jeweiligen Editor manuell. Die Anmeldung erteilt keine Schreibrechte.

## Einmalige Einrichtung je Installation

1. Wende die Datenbankmigrationen bis einschließlich `0025_social_oauth` an. Der gehostete Worker benötigt `DB`, die vertrauenswürdige Benutzerkennung aus Sites, `TAKT_SITE_ID` und `TAKT_SITE_ORIGIN`. Verwende als Origin die HTTPS-Adresse des Planers ohne abschließenden Schrägstrich.
2. Setze das Worker-Secret `TAKT_SOCIAL_KEYRING_JSON` auf `{"activeKeyId":"current","keys":{"current":"<32 zufällige Bytes in Base64>"}}`. Bewahre den Schlüssel serverseitig auf. Er wird für die verschlüsselten Freigaben benötigt.
3. Öffne im Planer **Verbindungen → Einrichtung** beim gewünschten Dienst. Kopiere die Rückkehradresse und registriere sie unverändert in der zugehörigen Web-App. Sie besteht aus dem Origin und dem Pfad aus der Tabelle.
4. Hinterlege die App-ID und das zugehörige Client-Secret auf dem Server. Richte nur die gewünschten Dienste ein. Persönliche Passwörter oder manuell kopierte Kontotoken brauchst du dafür nicht.

| Dienst | App-ID und Worker-Secret | Rückkehrpfad | Angefragtes Recht |
| --- | --- | --- | --- |
| [Threads](https://developers.facebook.com/apps/) | `TAKT_THREADS_CLIENT_ID` und `TAKT_THREADS_CLIENT_SECRET` | `/api/providers/threads/oauth/callback` | `threads_basic` |
| [TikTok](https://developers.tiktok.com/apps/) | `TAKT_TIKTOK_CLIENT_ID` und `TAKT_TIKTOK_CLIENT_SECRET` | `/api/providers/tiktok/oauth/callback` | `user.info.basic` |
| [Pinterest](https://developers.pinterest.com/apps/) | `TAKT_PINTEREST_CLIENT_ID` und `TAKT_PINTEREST_CLIENT_SECRET` | `/api/providers/pinterest/oauth/callback` | `user_accounts:read` |
| [Reddit](https://www.reddit.com/prefs/apps/) | `TAKT_REDDIT_CLIENT_ID` und `TAKT_REDDIT_CLIENT_SECRET` | `/api/providers/reddit/oauth/callback` | `identity` |

### Besonderheiten der Dienste

- **Threads** verwendet die Threads-App-ID und das Threads-App-Secret von Meta. Takt tauscht die kurze Freigabe auf dem Server gegen ein langlebiges Token ein und liest die exakte Konto-ID als Zeichenkette aus `/v1.0/me`. Schließe bei Request-Protokollen und Tracing sensible URLs aus. Der von Meta vorgegebene Austausch über `GET /access_token` enthält das App-Secret und das kurze Token in der Abfrage. [Autorisierung](https://developers.facebook.com/documentation/threads/get-started/get-access-tokens-and-permissions/) · [Langlebige Token](https://developers.facebook.com/documentation/threads/get-started/long-lived-tokens/) · [Profile](https://developers.facebook.com/documentation/threads/threads-profiles/)
- **TikTok** benötigt Login Kit für Web und Zugriff auf den Nutzerprofil-Endpunkt. Trage den **Client Key** als `TAKT_TIKTOK_CLIENT_ID` ein. Takt prüft die `open_id` der Freigabe gegen das Profil und verwendet den Anzeigenamen. [Login Kit für Web](https://developers.tiktok.com/docs/en/login-kit-web) · [Token](https://developers.tiktok.com/docs/en/oauth-get-a-user-access-token) · [Erneuerung](https://developers.tiktok.com/docs/en/oauth-refresh-a-user-access-token) · [Profil](https://developers.tiktok.com/docs/en/tiktok-api-v2-get-user-info)
- **Pinterest** verlangt zur App-Registrierung ein Geschäftskonto und prüft den Zugang. Takt verwendet die produktive API v5 mit kontinuierlich erneuerbarem Token. Prüfe, welche Konten mit der genehmigten Zugriffsstufe verbunden werden dürfen. [App einrichten](https://developers.pinterest.com/docs/getting-started/connect-app/) · [Autorisierung](https://developers.pinterest.com/docs/getting-started/set-up-authentication-and-authorization/) · [API v5](https://github.com/pinterest/api-description/blob/main/v5/openapi.yaml)
- **Reddit** verlangt die Freigabe des API-Zugangs und eine eindeutige Client-Kennung mit Kontakt. Registriere eine Web-App. Setze zusätzlich `TAKT_REDDIT_USER_AGENT` nach dem Muster `web:takt.meine_app:v1.0 (by /u/mein_reddit_name)` und ersetze App-Kennung und Entwicklerkonto durch deine eigenen Angaben. Takt fordert eine temporäre Freigabe für `/api/v1/me` an. [Data API Wiki](https://support.reddithelp.com/hc/en-us/articles/16160319875092-Reddit-Data-API-Wiki) · [OAuth-Ablauf](https://github.com/reddit-archive/reddit/wiki/OAuth2)

## Erneuern und Trennen

Nach Ablauf einer Freigabe kannst du dich erneut anmelden. TikTok und Pinterest bieten eine Erneuerung an, solange das zugehörige Erneuerungstoken gültig ist. Takt fragt das Profil dabei erneut ab. Mit **Trennen** entfernst du den gespeicherten Zugriff aus Takt. Den Widerruf der App-Berechtigung verwaltest du beim Anbieter.

Die Tests verwenden simulierte Antworten. Ob die App für ein bestimmtes Konto zugelassen ist, lässt sich erst mit den registrierten Zugangsdaten beim jeweiligen Anbieter prüfen.
