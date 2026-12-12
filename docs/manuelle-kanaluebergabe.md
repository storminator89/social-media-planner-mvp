# Beiträge an einen Kanal übergeben

Im gehosteten Editor zeigt jeder Kanal seinen Kontostatus. **Verbundene hinzufügen** ergänzt nur auswählbare Kanäle mit aktiver Versand- oder Uploadfreigabe. Dazu gehören auch ein privater YouTube-Upload und die Übergabe ins TikTok-Postfach. Ein reiner Profilzugriff wie bei X reicht dafür nicht aus. Bei fehlender Verbindung kannst du den Kanal von Hand zum Planen auswählen.

Die Auswahl erhält Textvarianten und Termine. Ist die Kanalwahl durch einen festen Sendeplatz oder eigene Medien je Kanal gesperrt, lässt sie sich auch über die Sammelauswahl nicht ändern. Vor dem Versand prüft Takt die Freigabe erneut.

**Zum Versand** im Editor speichert den Beitrag und springt in die Queue direkt zu seinen Kanälen. Ein neuer Beitrag bleibt dabei ein Entwurf. Ein bestehender Kalendertermin behält seine Planung einschließlich deiner Änderungen. Wenn Takt einen Konflikt meldet, bleibt der Editor mit deiner Eingabe offen. Bis zur Auswahl eines Kanals startet weder eine Anmeldung noch eine Übertragung an einen Anbieter.

Wähle die Kanäle im Editor und speichere den Entwurf oder einen Kalendertermin. Öffne anschließend den gewünschten Kanal in der **Queue** oder wähle **Übergabe** in der Inhaltsübersicht. Dort stehen der gespeicherte Kanaltext, die Bildvorschauen, die kopierbaren Alternativtexte und die Dateidownloads bereit. Für Reddit und Pinterest gibt es zusätzlich einen Titel aus dem gespeicherten Titel oder der ersten Textzeile.

## Mit einem gespeicherten Beitrag anmelden

1. Öffne in der gehosteten **Queue** den gewünschten Entwurf oder Termin. Ist die App für den Versand eingerichtet und das passende Konto noch frei, wähle **Verbinden & prüfen** beim gewünschten Kanal. Das Symbol daneben öffnet weiterhin die manuelle Übergabe.
2. Bestätige den Zugriff direkt beim Anbieter. Bei Instagram zeigt die Schaltfläche den verfügbaren Weg über Instagram oder Facebook. Wähle bei Bedarf eine der freigegebenen Facebook-Seiten. YouTube verwendet den Google-Login.
3. Prüfe Konto, Text und Medien. Die Anmeldung allein veröffentlicht nichts. Für [Pinterest](pinterest-login.md) wählst du die Pinnwand, für [Reddit](reddit-login.md) die Community. Bei [TikTok](tiktok-login.md) schließt du die Veröffentlichung nach der Übertragung im Postfach ab.

Der Tab merkt sich für fünf Minuten nur die Referenz auf den gespeicherten Stand und die Kanalwahl. Zugangsdaten bleiben auf dem Server. Nach einer Änderung des Planerstands öffnest du den Beitrag erneut. Das gilt auch bei deaktiviertem Tab-Speicher. Wenn du bereits angemeldet bist, führt **Versand prüfen** oder **Upload prüfen** direkt zum nächsten Schritt. Bei einer erneuerbaren Freigabe bietet die Queue **Erneuern & prüfen** an.

Bei Mastodon wählst du **Versand prüfen**. Takt benötigt bei kanoa.de getrennte Freigaben für Profil und Schreibzugriff. Nach der Anmeldung kannst du den gespeicherten Text mit **Gespeicherten Text laden** übernehmen und die Sichtbarkeit prüfen. Für Varianten mit Mastodon-Anhängen ist die manuelle Übergabe verfügbar.

## Manuelle Übergabe

- X öffnet auf Wunsch den offiziellen Editor mit dem Kanaltext. Das funktioniert ohne kostenpflichtigen API-Zugang. [X-Übergabe](x-login.md)
- YouTube bietet Titel und Beschreibung zum Kopieren und die Datei zum Herunterladen an. Bei freigeschaltetem Upload lässt sich das Video im Planer prüfen. [YouTube-Upload](youtube-login.md)
- Threads öffnet den offiziellen Beitragseditor nach dem Login. [Threads](https://www.threads.com/intent/post)
- Bei freigeschalteter [TikTok-Übergabe](tiktok-login.md) sendest du dein Video ins Postfach. Alternativ führt TikTok Studio zum manuellen Upload. [TikTok Studio](https://www.tiktok.com/tiktokstudio/upload)
- Pinterest erklärt, wie du das gespeicherte Bild oder Video als Pin hochlädst. [Pinterest-Hilfe](https://help.pinterest.com/de/article/create-a-pin-from-an-image-or-video)
- Reddit öffnet die Beitragsmaske, in der du die passende Community auswählst. [Reddit](https://www.reddit.com/submit)

Veröffentliche den Beitrag auf der Plattform. Danach kannst du im Übergabedialog **Veröffentlichung erfassen** wählen und den Originalbeitrag verlinken. Den Status findest du am Kanal in der Queue und im Versandverlauf.

Die Automations-API listet diese Ziele unter `GET /api/v1/channels`. Verwende `mode: "draft"` zum Speichern oder `mode: "plan"` für einen Kalendertermin. Bei einem passenden Pinterest-Termin kannst du die Pinnwand und den Versand anschließend direkt in der Takt-Queue freigeben. Für Reddit wählst du die Community in der Queue über **Versand prüfen** und bestätigst die Veröffentlichung einzeln. Für TikTok startest du über **Upload prüfen** eine freigegebene Videoübergabe oder nutzt TikTok Studio.
