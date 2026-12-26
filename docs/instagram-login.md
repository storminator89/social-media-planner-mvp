# Instagram direkt verbinden

Hast du bereits ein JPG oder ein MP4-Reel in der Queue, wähle dort **Mit Instagram verbinden**. Takt öffnet nach dem Login die gespeicherte Instagram-Variante. Bei **Über Facebook verbinden** erfolgt die Freigabe über die [verknüpfte Facebook-Seite](versand.md#facebook-und-instagram-einrichten).

Ist die Facebook-Seite schon verbunden, kannst du bei automatischer Seitenerkennung über **Instagram hinzufügen** das zugehörige Profikonto freigeben. Deine Facebook-Verbindung bleibt bei Abbruch erhalten. Wenn bereits ein Facebook-Versand freigegeben ist, warte auf dessen Abschluss und aktualisiere die Verbindungen. Bei aktiviertem Direktlogin verwendest du die eigene Instagram-Karte.

Mit einem Instagram-Profikonto vom Typ **Business** oder **Creator** kannst du dich direkt bei Instagram anmelden. Dafür brauchst du keine Facebook-Seite. Persönliche Instagram-Konten können die API für Veröffentlichungen nicht nutzen.

1. Wähle **Verbindungen → Mit Instagram verbinden**.
2. Melde dich auf der Instagram-Seite an und erlaube den Profilzugriff und das Veröffentlichen von Inhalten.
3. Prüfe nach der Rückkehr den angezeigten Benutzernamen. Mit **Versand öffnen** erstellst du bei freigeschaltetem Versand einen Bildbeitrag oder ein Reel. Erst eine separate Versandfreigabe löst die Veröffentlichung aus.

Takt übernimmt die Konto-ID und verwahrt die Freigabe verschlüsselt auf dem Server. Nach Ablauf kannst du **Erneut verbinden** wählen. Über **Trennen** entfernst du den gespeicherten Zugriff in Takt. Die App-Berechtigung kannst du zusätzlich in Instagram widerrufen.

## Instagram über Facebook

Wenn der Betreiber die automatische Seitenauswahl für Instagram aktiviert hat, wähle unter **Verbindungen → Anmelden** bei **Facebook & Instagram** die Schaltfläche **Instagram**. Die Freigabe öffnet sich bei Facebook. Wähle dort die Seite mit deinem Business- oder Creator-Profil aus.

Takt übernimmt ein einziges passendes Profil automatisch. Bei mehreren Profilen wählst du anhand des Benutzernamens. Seiten ohne freigegebenes Instagram-Konto stehen für diesen Schritt nicht zur Auswahl. Die normale Facebook-Anmeldung unterstützt weiterhin reine Facebook-Seiten.

Fehlt das gewünschte Profil, prüfe die Verknüpfung in Meta und die freigegebenen Seiten und melde dich erneut an. Eine offene Seitenauswahl kannst du mit **Abbrechen** beenden. Wenn du aus der Queue kommst, behält derselbe Tab die Referenz auf den Beitrag für bis zu fünf Minuten. Nach der Anmeldung prüft Takt, ob die gespeicherte Version noch aktuell ist.

## Einmalige Einrichtung durch den Betreiber

1. Richte im [Meta App Dashboard](https://developers.facebook.com/apps/) die **Instagram API with Instagram Login** ein. Hinterlege die genaue Rückkehradresse `https://<planer-domain>/api/providers/instagram/oauth/callback`. Die App benötigt `instagram_business_basic` und `instagram_business_content_publish`. Prüfe vor dem Einsatz außerhalb der App-Rollen die Anforderungen an App Review und Advanced Access.
2. Wende die Datenbankmigrationen gemäß dem [Migrationsjournal](../drizzle/meta/_journal.json) an. Der gehostete Worker benötigt die `DB`-Bindung, die von Sites bestätigte Benutzerkennung, `TAKT_SITE_ID` und `TAKT_SITE_ORIGIN`. Der Origin ist die exakte HTTPS-Adresse des Planers ohne abschließenden Schrägstrich.
3. Setze `TAKT_INSTAGRAM_LOGIN_ENABLED=true` und trage die **Instagram-App-ID** als `TAKT_INSTAGRAM_CLIENT_ID` ein. Speichere das zugehörige Instagram-App-Secret als Worker-Secret `TAKT_INSTAGRAM_CLIENT_SECRET`. Verwende für `TAKT_SOCIAL_KEYRING_JSON` den bestehenden [Schlüsselbund für Kontoverbindungen](social-providers.md) oder lege ihn einmalig als Worker-Secret im Format `{"activeKeyId":"current","keys":{"current":"<32 zufällige Bytes in Base64>"}}` an.
4. Für den manuellen Versand benötigst du `BUCKET`, `TAKT_META_ENABLED=true` und `TAKT_META_PUBLISHING_ENABLED=true`. Prüfe den [Medienabruf für Instagram](versand.md#facebook-und-instagram-einrichten) und aktiviere danach `TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED=true`. Instagram muss das ausgewählte JPG oder MP4 über einen befristeten HTTPS-Link ohne Planeranmeldung abrufen können.

Für den Terminversand und die Automations-API müssen die beteiligten Worker denselben Instagram-Anmeldeweg verwenden. Übernimm die Site-ID, den Planer-Origin, die Instagram-App-Konfiguration, den Schlüsselbund und die Schalter für Versand und Medien auf den jeweils beteiligten Workern. Prüfe den Zugriff auf dieselbe Datenbank und den Medienspeicher.

Für den direkten Instagram-Login allein brauchst du keine Facebook-App-Konfiguration. Wenn du zusätzlich Facebook verbindest, verwende denselben Origin in `TAKT_META_CONFIGURATION`. Eine dort fest vorgegebene `instagramAccountId` behält Vorrang. Prüfe vor einem Wechsel des Anmeldewegs die bereits freigegebenen Beiträge und verknüpfe anschließend das gewünschte Konto neu.

## Technische Prüfung

Takt tauscht den Autorisierungscode auf dem Server bei Instagram gegen eine kurze Freigabe und diese gegen ein langlebiges Token ein. Der von Meta vorgegebene Aufruf von `GET /access_token` enthält das App-Secret und das kurze Token in der Abfrage. Schließe diese URLs von Protokollen und Tracing aus.

Takt prüft die erteilten Rechte und gleicht die Konto-ID mit dem authentifizierten Profil von `graph.instagram.com/v27.0/me` ab. Auch sehr große numerische IDs aus der Tokenantwort bleiben zifferngenau. Die automatisierten Tests verwenden simulierte Antworten. Eine echte Anmeldung oder Veröffentlichung erfordert eine registrierte App und ein berechtigtes Konto.

[Instagram-Anmeldung und Token](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login/) · [Profil abrufen](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started/) · [Inhalte veröffentlichen](https://developers.facebook.com/documentation/instagram-platform/content-publishing/)
