# Beiträge an einen Kanal übergeben

Wähle die Kanäle im Editor und speichere den Entwurf oder einen Kalendertermin. Öffne anschließend den gewünschten Kanal in der **Queue** oder wähle **Übergabe** in der Inhaltsübersicht. Dort stehen der gespeicherte Kanaltext, die Bildvorschauen, die kopierbaren Alternativtexte und die Dateidownloads bereit. Für Reddit und Pinterest gibt es zusätzlich einen Titel aus dem gespeicherten Titel oder der ersten Textzeile.

In der gehosteten Queue führt **Versand prüfen** bei geeigneten Varianten von Facebook, Instagram, Bluesky, Mastodon, LinkedIn, Threads, [Reddit](reddit-login.md) und [Pinterest](pinterest-login.md) zur jeweiligen Versandansicht. Bei Mastodon übernimmt der Versanddialog den gespeicherten Text der Mastodon-Variante. Für Varianten mit Mastodon-Anhängen ist die manuelle Übergabe verfügbar.

- X öffnet auf Wunsch den offiziellen Editor mit dem Kanaltext. Das funktioniert ohne kostenpflichtigen API-Zugang. [X-Übergabe](x-login.md)
- YouTube bietet Titel und Beschreibung zum Kopieren und die Datei zum Herunterladen an. Bei freigeschaltetem Upload lässt sich das Video im Planer prüfen. [YouTube-Upload](youtube-login.md)
- Threads öffnet den offiziellen Beitragseditor nach dem Login. [Threads](https://www.threads.com/intent/post)
- Bei freigeschalteter [TikTok-Übergabe](tiktok-login.md) sendest du dein Video ins Postfach. Alternativ führt TikTok Studio zum manuellen Upload. [TikTok Studio](https://www.tiktok.com/tiktokstudio/upload)
- Pinterest erklärt, wie du das gespeicherte Bild oder Video als Pin hochlädst. [Pinterest-Hilfe](https://help.pinterest.com/de/article/create-a-pin-from-an-image-or-video)
- Reddit öffnet die Beitragsmaske, in der du die passende Community auswählst. [Reddit](https://www.reddit.com/submit)

Veröffentliche den Beitrag auf der Plattform. Danach kannst du im Übergabedialog **Veröffentlichung erfassen** wählen und den Originalbeitrag verlinken. Den Status findest du am Kanal in der Queue und im Versandverlauf.

Die Automations-API listet diese Ziele unter `GET /api/v1/channels`. Verwende `mode: "draft"` zum Speichern oder `mode: "plan"` für einen Kalendertermin. Bei einem passenden Pinterest-Termin kannst du die Pinnwand und den Versand anschließend direkt in der Takt-Queue freigeben. Für Reddit wählst du die Community in der Queue über **Versand prüfen** und bestätigst die Veröffentlichung einzeln. Für TikTok startest du über **Upload prüfen** eine freigegebene Videoübergabe oder nutzt TikTok Studio.
