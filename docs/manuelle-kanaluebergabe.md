# Manuell an Threads, TikTok, Pinterest und Reddit übergeben

Wähle die Kanäle im Editor und speichere den Entwurf oder einen Kalendertermin. Öffne anschließend **Übergabe** für den gewünschten Kanal. Dort stehen der gespeicherte Kanaltext und die zum Kanal gehörenden Dateien zum Kopieren und Herunterladen bereit. Für Reddit und Pinterest bietet Takt zusätzlich einen kopierbaren Titelvorschlag aus dem gespeicherten Titel oder der ersten Textzeile an.

- Threads öffnet den offiziellen Beitragseditor nach dem Login. [Threads](https://www.threads.com/intent/post)
- TikTok Studio führt zum Video-Upload. [TikTok Studio](https://www.tiktok.com/tiktokstudio/upload)
- Pinterest erklärt, wie du das gespeicherte Bild oder Video als Pin hochlädst. [Pinterest-Hilfe](https://help.pinterest.com/de/article/create-a-pin-from-an-image-or-video)
- Reddit öffnet die Beitragsmaske, in der du die passende Community auswählst. [Reddit](https://www.reddit.com/submit)

Veröffentliche den Beitrag auf der Plattform. Danach kannst du im Übergabedialog **Veröffentlichung erfassen** wählen und den Originalbeitrag verlinken. Der Eintrag erscheint im Versandverlauf.

Die Automations-API listet diese Ziele unter `GET /api/v1/channels`. Verwende `mode: "draft"` zum Speichern oder `mode: "plan"` für einen Kalendertermin. Der offizielle Beitragseditor übernimmt den letzten Veröffentlichungsschritt.
