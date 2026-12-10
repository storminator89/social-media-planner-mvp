# Beiträge an einen Kanal übergeben

Wähle die Kanäle im Editor und speichere den Entwurf oder einen Kalendertermin. Öffne anschließend den gewünschten Kanal in der **Queue** oder wähle **Übergabe** in der Inhaltsübersicht. Dort stehen der gespeicherte Kanaltext, die Bildvorschauen, die kopierbaren Alternativtexte und die Dateidownloads bereit. Für Reddit und Pinterest gibt es zusätzlich einen Titel aus dem gespeicherten Titel oder der ersten Textzeile.

In der gehosteten Queue führt **Versand prüfen** bei geeigneten Varianten von Facebook, Instagram, Bluesky und Mastodon zur jeweiligen Versandansicht. Bei Mastodon übernimmt der Versanddialog den gespeicherten Text der Mastodon-Variante. Für Varianten mit Mastodon-Anhängen ist die manuelle Übergabe verfügbar.

- Threads öffnet den offiziellen Beitragseditor nach dem Login. [Threads](https://www.threads.com/intent/post)
- TikTok Studio führt zum Video-Upload. [TikTok Studio](https://www.tiktok.com/tiktokstudio/upload)
- Pinterest erklärt, wie du das gespeicherte Bild oder Video als Pin hochlädst. [Pinterest-Hilfe](https://help.pinterest.com/de/article/create-a-pin-from-an-image-or-video)
- Reddit öffnet die Beitragsmaske, in der du die passende Community auswählst. [Reddit](https://www.reddit.com/submit)

Veröffentliche den Beitrag auf der Plattform. Danach kannst du im Übergabedialog **Veröffentlichung erfassen** wählen und den Originalbeitrag verlinken. Den Status findest du am Kanal in der Queue und im Versandverlauf.

Die Automations-API listet diese Ziele unter `GET /api/v1/channels`. Verwende `mode: "draft"` zum Speichern oder `mode: "plan"` für einen Kalendertermin. Der offizielle Beitragseditor übernimmt den letzten Veröffentlichungsschritt.
