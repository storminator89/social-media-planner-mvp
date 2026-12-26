# Kunden & Freigaben

Öffne **Mehr → Kunden & Freigaben**. Jeder Kundenbereich hat ein eigenes Team, eigene Fassungen und einen eigenen Verlauf.

## Einen Beitrag abstimmen

1. **Kunde anlegen**. Gib dem Bereich einen Namen und wähle deinen Anzeigenamen. Eine zugeordnete Marke beschränkt die Auswahl beim Teilen auf Entwürfe mit dieser Marke. Die Zuordnung gilt für die Lebensdauer des Bereichs.
2. **Team → Einladen**. Vergib einen Anzeigenamen und eine Rolle. Gib den einmalig angezeigten Code über einen vertraulichen Weg an die gewünschte Person weiter. Die erste andere Person mit Site-Zugriff kann ihn 48 Stunden lang einmalig einlösen. Der Code ist bis zur Einlösung widerrufbar.
3. Das Teammitglied öffnet dieselbe Takt-Site mit seinem eigenen Konto und wählt **Beitreten**. Der Code allein verschafft keinen Zugang zur Site. Bei einer privaten Einzelbereitstellung muss der Betreiber den Zugriff für weitere Personen zuerst separat regeln.
4. **Zur Freigabe**. Schreibe einen Beitrag oder teile als Inhaber eine gespeicherte Kanalversion. Kontrolliere Titel, Text und Kanal in der Vorschau. Auf Wunsch kannst du die Originalmedien einschließlich eventuell enthaltener Dateimetadaten mit allen Mitgliedern teilen. Das Team erhält weder andere Varianten noch Zugriff auf die übrige Mediathek, das Markenwissen oder verbundene Konten.
5. Eine **zweite Person** prüft die Fassung und kann sie freigeben oder mit einer konkreten Bitte zurückgeben. Eine Überarbeitung setzt die Freigabe zurück. Unter **Verlauf** stehen bis zu drei Fassungen und 40 Vorgänge pro Beitrag. Bei parallelen Änderungen aktualisiere den Bereich vor dem nächsten Schritt.
6. Als Inhaber wählst du **In Entwürfe übernehmen → Entwurf öffnen**. Takt legt je freigegebener Fassung eine eigene Kopie an. Der ursprüngliche Beitrag bleibt erhalten. Termin und Versand legst du anschließend separat fest. Die Freigabe bezieht sich nur auf die geprüfte Fassung. Spätere Änderungen an einer persönlichen Kopie sind unabhängig davon.

## Rollen

| Rolle | Rechte innerhalb des Bereichs |
| --- | --- |
| Inhaber | Team und Bereich verwalten, Entwürfe teilen, schreiben, kommentieren, fremde Fassungen prüfen und freigegebene Kopien übernehmen |
| Redaktion | Eigene Texte einreichen, Fassungen überarbeiten und kommentieren |
| Freigabe | Kommentieren, Änderungen anfordern und fremde Fassungen freigeben |
| Lesen | Geteilte Inhalte und Verlauf ansehen |

Unter **Team** kannst du Rollen ändern oder den Zugriff beenden. Entfällt das Prüfrecht, verfallen offene Freigaben dieser Person. Geteilte Medien werden bei jedem Abruf auf Mitgliedschaft geprüft. Bereits gelesene oder heruntergeladene Inhalte lassen sich nicht zurückholen. Das Entfernen eines Beitrags oder Kundenbereichs löscht seine geteilten Fassungen, die persönlichen Kopien bleiben bestehen.

## Betrieb

Der gehostete Planer benötigt HTTPS, eine vertrauenswürdige Anmeldeinstanz pro Benutzer, die Planner-Datenbank mit Migration `0044_editorial_records` und den serverseitigen Schlüssel `TAKT_AI_VAULT_KEY`. Für gemeinsame Medien wird zusätzlich der bestehende Medienspeicher verwendet. Der Freigabeablauf benötigt keinen OpenAI-Aufruf.

Pro Konto sind bis zu zwölf Bereiche möglich, pro Bereich bis zu 24 Personen einschließlich offener Einladungen und 40 Beiträge. Bei umfangreichen Medienbeschreibungen, Texten und Verläufen kann die Speichergrenze früher erreicht sein. Entferne abgeschlossene Vorgänge, sobald das Team sie nicht mehr braucht.
