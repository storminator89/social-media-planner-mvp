// Headlines are editorial prompts. The templates never imply a particular
// model exists, quote a benchmark result or announce an unverified release.
export const aiStories = [
  ['Modell-Releases', 'release', [
    ['OpenAI im Release-Check', 'Was das neue Modell können soll', 'Keynote, Modellkarte und erster Praxistest', 'openai'],
    ['Claude im ersten Test', 'Wie sich das Modell im Alltag schlägt', 'Schreiben, Coding und lange Dokumente', 'anthropic'],
    ['Gemini im Überblick', 'Was sich bei Gemini ändert', 'Modi, Integrationen und Zugang im Vergleich', 'google'],
    ['Llama im Modell-Check', 'Was sich mit Llama lokal betreiben lässt', 'Modellgewichte, Speicher und Lizenz', 'meta'],
    ['Mistral im Praxistest', 'Wo das Modell für Europa interessant wird', 'Sprachen, Hosting und Datenschutz', 'mistral'],
    ['DeepSeek im Detail', 'Wie DeepSeek komplexe Aufgaben löst', 'Antwortqualität und Rechenaufwand', 'deepseek'],
    ['Grok im Faktencheck', 'Wie gut sind Groks Quellen?', 'Was die Analyse belegt und was offen bleibt', 'xai'],
    ['Qwen im Modell-Check', 'Welche Qwen-Variante passt?', 'Größe, Sprache und lokale Nutzung', 'alibaba'],
    ['Command für Unternehmen', 'Wie Command mit internen Daten arbeitet', 'Suche, Quellen und Integration', 'cohere'],
    ['Kimi im Langzeittest', 'Wie viel Kontext bleibt wirklich hängen?', 'Dokumente, Rückfragen und Quellen', 'moonshot']
  ]],
  ['KI-Labs & Unternehmen', 'dispatch', [
    ['OpenAI · Meldung', 'Was hinter der OpenAI-Meldung steckt', 'Die wichtigste Änderung und ihre Folgen', 'openai'],
    ['Anthropic · Meldung', 'Anthropics nächste Priorität', 'Was die Ankündigung für Teams bedeutet', 'anthropic'],
    ['Google DeepMind · Forschung', 'Neues aus dem Forschungslabor', 'Welche Fragen DeepMind untersucht', 'google'],
    ['Meta · Strategie', 'Metas KI-Strategie', 'Offene Modelle, Produkte und Infrastruktur', 'meta'],
    ['Microsoft · Produkte', 'KI im Arbeitsalltag mit Microsoft', 'Copilot, Zugriff und Kontrolle im Unternehmen', 'microsoft'],
    ['NVIDIA · Infrastruktur', 'Was NVIDIA für KI-Teams verändert', 'Chips, Software und Verfügbarkeit', 'nvidia'],
    ['AWS · Cloud', 'KI auf AWS einordnen', 'Welche Dienste welchen Aufwand sparen', 'aws'],
    ['Hugging Face · Hub', 'Was sich auf dem Hub zu entdecken lohnt', 'Modelle, Datensätze und Demos', 'huggingface'],
    ['Baidu · Modelle', 'Baidus KI-Ökosystem im Überblick', 'Modelle, Werkzeuge und Zugang', 'baidu'],
    ['Tencent · Plattform', 'Tencent und der KI-Markt', 'Wie Modelle in Produkte gelangen', 'tencent']
  ]],
  ['Generative Bilder', 'visual', [
    ['Bildmodelle im Praxistest', 'Ein Briefing, zwei Bildwelten', 'Vergleich mit identischem Prompt', 'openai'],
    ['Adobe Firefly', 'Vom Briefing zur Serie', 'Markenfarben und wiedererkennbare Motive', 'adobe'],
    ['Midjourney', 'Ein Stil, mehrere Motive', 'Wie konstant bleibt die Bildsprache?', 'midjourney'],
    ['Stable Diffusion', 'Bildgenerierung auf eigener Hardware', 'Qualität, Laufzeit und Aufwand', 'stability'],
    ['Black Forest Labs', 'FLUX unter der Lupe', 'Licht, Oberflächen und Bildbearbeitung', 'bfl'],
    ['Ideogram', 'Wie lesbar bleibt die Schrift?', 'Schriftzug, Plakat und Produktetikett', 'ideogram'],
    ['Recraft', 'Vom Entwurf ins Format', 'Grafiken für Feed, Story und Banner', 'recraft'],
    ['Bildbearbeitung mit KI', 'Was bleibt beim Retuschieren erhalten?', 'Objekte, Kanten und Wiedererkennung'],
    ['KI-Produktfotografie', 'Ein Produkt in drei Lichtstimmungen', 'Perspektive und Material prüfen'],
    ['Konsistente Figuren', 'Dieselbe Figur in neuen Szenen', 'Proportionen, Kleidung und Ausdruck']
  ]],
  ['Video, Stimme & 3D', 'motion', [
    ['Runway', 'Was ein kurzer KI-Clip erzählen kann', 'Bewegung, Kontinuität und Kameraführung', 'runway'],
    ['Luma AI', 'Kamerafahrten im Realitätscheck', 'Wie stabil bleibt die Szene im Clip?', 'luma'],
    ['Pika', 'Was aus einem einzelnen Bild wird', 'Image-to-Video anhand eines Motivs', 'pika'],
    ['MiniMax', 'Was generiertes Video im Schnitt leistet', 'Timing, Übergänge und Wiederholbarkeit', 'minimax'],
    ['ElevenLabs', 'Wie natürlich klingt die Stimme?', 'Betonung, Aussprache und Tempo im Hörtest', 'elevenlabs'],
    ['KI-Synchronisation', 'Ein Clip in mehreren Sprachen', 'Stimme, Timing und Freigabe prüfen'],
    ['KI-Transkription', 'Vom Gespräch zum Untertitel', 'Eigennamen, Sprecher und Zeitmarken'],
    ['KI-3D', 'Vom Bild zum 3D-Entwurf', 'Geometrie, Material und Nacharbeit'],
    ['Video-Workflow', 'Wo KI im Filmschnitt Zeit spart', 'Sichten, Kürzen und Versionieren'],
    ['Generative Musik', 'Vom Briefing zur Klangskizze', 'Auswahl, Rechte und Nachbearbeitung', 'suno']
  ]],
  ['Modellvergleiche', 'compare', [
    ['GPT oder Claude?', 'Welches Modell löst die Aufgabe besser?', 'Gleiche Aufgabe, dieselben Bewertungskriterien', 'openai', 'anthropic'],
    ['Claude oder Gemini?', 'Zwei Modelle, ein langes Dokument', 'Quellen, Genauigkeit und Rückfragen', 'anthropic', 'google'],
    ['Qwen oder Llama?', 'Zwei Modelle auf derselben Hardware', 'Speicherbedarf und Antwortqualität', 'alibaba', 'meta'],
    ['Mistral oder DeepSeek?', 'Zwei Antworten auf denselben Prompt', 'Latenz, Qualität und Nachvollziehbarkeit', 'mistral', 'deepseek'],
    ['Perplexity oder Gemini?', 'Wer belegt seine Antworten besser?', 'Recherche mit denselben Fragen testen', 'perplexity', 'google'],
    ['Firefly oder Midjourney?', 'Zwei Werkzeuge, ein Bildbriefing', 'Komposition, Typografie und Korrekturen', 'adobe', 'midjourney'],
    ['FLUX oder Ideogram?', 'Welches Bildmodell trifft den Entwurf?', 'Schrift und Detailtreue auf demselben Motiv', 'bfl', 'ideogram'],
    ['Runway oder Luma?', 'Ein Kameraschwenk im Vergleich', 'Bewegung, Bildfehler und Schnitt', 'runway', 'luma'],
    ['Pika oder MiniMax?', 'Was wird aus einem Standbild?', 'Startbild, Länge und Richtung vorgeben', 'pika', 'minimax'],
    ['Grok oder Kimi?', 'Zwei Modelle bei der Recherche', 'Quellenauswahl und Belegqualität', 'xai', 'moonshot']
  ]],
  ['Tests & Benchmarks', 'metric', [
    ['Benchmark lesen', 'Was der Benchmark wirklich misst', 'Datensatz, Version und Messmethode prüfen'],
    ['Latenz messen', 'Wie schnell ist die erste Antwort?', 'Antwortbeginn und Gesamtzeit getrennt messen'],
    ['Kostenvergleich', 'Was ein kompletter Auftrag kostet', 'Eingabe, Ausgabe und Wiederholungen zählen'],
    ['Coding-Test', 'Zählt der Patch oder der Punktestand?', 'Build, Tests und Wartbarkeit bewerten'],
    ['Langer Kontext', 'Wie gut findet ein Modell die Fundstelle?', 'Treffer aus Anfang, Mitte und Ende prüfen'],
    ['Multimodaler Test', 'Wie gut liest das Modell eine Grafik?', 'Skalen, Legende und Ausreißer prüfen'],
    ['Faktenqualität', 'Wie oft stimmen die Belege?', 'Originalquellen stichprobenartig prüfen'],
    ['Sprachqualität', 'Wie natürlich klingt die Übersetzung?', 'Fachbegriffe, Ton und Bedeutung bewerten'],
    ['Lasttest', 'Was bei vielen Anfragen passiert', 'Wartezeit, Fehlerrate und Kapazität beobachten'],
    ['Reproduzierbarkeit', 'Liefert ein zweiter Test dasselbe Bild?', 'Version, Einstellungen und Daten festhalten']
  ]],
  ['KI im Alltag', 'workflow', [
    ['Programmieren mit KI', 'Von der Idee zum überprüfbaren Patch', 'Kontext geben, Vorschlag prüfen, Tests ausführen'],
    ['Agenten im Alltag', 'Wann ein Agent einen Schritt übernehmen kann', 'Rechte, Freigaben und Fehlerfälle planen'],
    ['Recherche mit KI', 'Von der Frage zur belastbaren Quelle', 'Primärquellen öffnen und Aussagen abgleichen', 'perplexity'],
    ['Dokumente auswerten', 'Antworten aus eigenen Unterlagen', 'Gute Fundstellen und klare Grenzen'],
    ['Prompt-Design', 'Ein Briefing, das sich testen lässt', 'Ziel, Beispiele und Abnahmekriterien'],
    ['KI im Support', 'Wie Vorschläge dem Support helfen', 'Ton, Eskalation und Datenschutz'],
    ['KI im Team', 'Welche Routine sich besser teilen lässt', 'Rollen und Übergaben vor dem Pilot klären'],
    ['MCP im Einsatz', 'Wie Modelle mit Werkzeugen arbeiten', 'Werkzeuge, Berechtigungen und Freigaben'],
    ['Lokale Modelle', 'Wann KI auf dem eigenen Gerät Sinn ergibt', 'Speicher, Datenschutz und Wartung'],
    ['Redaktions-Workflow', 'Wie aus einer KI-News ein guter Post wird', 'Quelle, Einordnung und Freigabe']
  ]],
  ['Open Models & APIs', 'technical', [
    ['Open Weights', 'Was offene Gewichte erlauben', 'Lizenz und Nutzungsbedingungen getrennt lesen', 'huggingface'],
    ['API-Wechsel', 'Was beim Modellwechsel kaputtgehen kann', 'Antwortschema, Limits und Versionen prüfen'],
    ['Tool Calling', 'Wie aus einer Antwort eine Aktion wird', 'Eingaben validieren und Rechte begrenzen'],
    ['Strukturierte Ausgabe', 'Wann ein festes JSON-Schema hilft', 'Felder, Fehler und Wiederholungen planen'],
    ['Tokenisierung', 'Warum Zeichen und Tokens verschieden zählen', 'Sprachen und Kosten anhand echter Texte prüfen'],
    ['Serving', 'Wie Modelle unter Last effizient laufen', 'Batchgröße, Speicher und Antwortzeit', 'nvidia'],
    ['Fine-Tuning', 'Wann sich Fine-Tuning lohnt', 'Datenqualität und Alternativen prüfen'],
    ['Quantisierung', 'Kleineres Modell, welcher Preis?', 'Speichergewinn gegen Qualitätsverlust abwägen'],
    ['Zhipu AI', 'GLM unter der Lupe', 'Modellkarten, API und Einsatzbereiche', 'zhipu'],
    ['AI21', 'Wie AI21 mit langen Aufgaben umgeht', 'Schnittstelle, Latenz und Textqualität', 'ai21']
  ]],
  ['Forschung & Verantwortung', 'brief', [
    ['Paper der Woche', 'Was das Paper zeigt', 'Methode, Ergebnis und offene Frage'],
    ['Sicherheit im Betrieb', 'Wo ein KI-Workflow Schutz braucht', 'Eingaben, Datenzugriff und Ausgabe prüfen'],
    ['KI-Regulierung', 'Was sich durch neue Vorgaben ändert', 'Anwendungsbereich und Fristen im Original prüfen'],
    ['Datenschutz', 'Welche Daten im Modell landen dürfen', 'Zweck, Speicherort und Aufbewahrung klären'],
    ['Training und Rechte', 'Welche Rechte braucht der Trainingsdatensatz?', 'Herkunft, Lizenz und Ausschlüsse dokumentieren'],
    ['KI-Inhalte kennzeichnen', 'Wann ein Hinweis auf KI sinnvoll ist', 'Medium, Publikum und Vorgaben berücksichtigen'],
    ['Rechenzentren', 'Was KI-Infrastruktur an Energie benötigt', 'Verbrauch und Annahmen getrennt ausweisen'],
    ['Evaluierung', 'Wie ein guter KI-Test aufgebaut ist', 'Stichprobe, Vergleich und Bewertung'],
    ['Menschliche Freigabe', 'Wo Menschen im Ablauf entscheiden sollten', 'Verantwortung und Ausnahmen klären'],
    ['Datenherkunft', 'Woher stammt dieses generierte Bild?', 'Quelle, Bearbeitung und Metadaten prüfen']
  ]],
  ['KI-Redaktion', 'editorial', [
    ['KI-Wochenrückblick', 'Die KI-Woche im Überblick', 'Meldungen, Einordnung und Quellen'],
    ['Kurz erklärt', 'Ein KI-Begriff in 60 Sekunden', 'Definition, Beispiel und häufige Verwechslung'],
    ['Pro und Kontra', 'Wann sich das neue Werkzeug lohnt', 'Vorteile und Grenzen für die konkrete Aufgabe'],
    ['Fünf Links', 'Was sich diese Woche zu lesen lohnt', 'Paper, Modellkarten und Praxisbeispiele'],
    ['Interview', 'Was jemand aus der KI-Praxis erzählt', 'Eine Frage, ein Zitat und eine Einordnung'],
    ['Meinung', 'Welche KI-Entwicklung mich überrascht', 'Beobachtung, Begründung und Gegenfrage'],
    ['Community-Frage', 'Wofür nutzt ihr generative KI?', 'Antworten und konkrete Beispiele sammeln'],
    ['Checkliste', 'Vor dem nächsten Modellwechsel', 'Daten, Kosten und Qualität prüfen'],
    ['Mythos oder Fakt?', 'Welche KI-Aussage der Prüfung standhält', 'Behauptung, Beleg und offene Frage'],
    ['Meldung aktualisiert', 'Was wir an der Meldung korrigieren', 'Neue Quelle, Änderung und betroffene Aussage']
  ]]
];
