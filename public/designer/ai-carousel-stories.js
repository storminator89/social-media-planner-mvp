// These are editable story structures. Performance claims and dates belong
// to the actual report and are deliberately absent from the sample copy.
export const aiCarouselStories = [
  {
    key: 'release',
    name: 'Modell-Release · Die Analyse',
    tags: 'Release Notes Modellkarte Modellstart Zugang OpenAI GPT',
    palette: ['#142455', '#f7f9ff', '#d2f582', '#253a78', '#e3eafa', '#182451'],
    pages: [
      ['Aufmacher', 'Ein Modell. Was ändert sich?', 'Die wichtigsten Neuerungen und was sie im Alltag bedeuten.', 'hero', ['openai']],
      ['Neuerungen', 'Was steckt im Release?', 'Die auffälligste Funktion anhand eines konkreten Beispiels erklären.', 'split'],
      ['Zugang', 'Wer kann es ausprobieren?', 'Zugang, Tarif, Regionen und Schnittstelle getrennt prüfen.', 'photo'],
      ['Praxistest', 'Die erste Aufgabe', 'Eine wiederholbare Aufgabe wählen. Ergebnis und Aufwand dokumentieren.', 'band'],
      ['Fazit und Quelle', 'Was jetzt wichtig ist', 'Modellkarte und Release Notes verlinken. Ankündigung und eigenen Test auseinanderhalten.', 'close']
    ]
  },
  {
    key: 'videonews',
    name: 'Video-News · Vom Briefing zum Clip',
    tags: 'Video-Modell Image-to-Video Runway generatives Video Kameraführung',
    palette: ['#321b3e', '#fff5e8', '#ffc0bb', '#69334f', '#fbe1d6', '#361a31'],
    pages: [
      ['Aufmacher', 'Was kann das Video-Modell?', 'Der Release im Kurztest mit einem Motiv und einer klaren Kamerabewegung.', 'photo', ['runway']],
      ['Briefing', 'Ein klares Startbild', 'Motiv, Blickrichtung und Kamerabewegung vorgeben.', 'split'],
      ['Bewegung', 'Bleibt die Szene stabil?', 'Hände, Objekte und Licht über den ganzen Clip beobachten.', 'hero'],
      ['Schnitt', 'Was ist im Schnitt brauchbar?', 'Übergänge, Kontinuität und den Aufwand für Korrekturen prüfen.', 'band'],
      ['Verfügbarkeit', 'Vor dem nächsten Dreh', 'Zugang, Clip-Länge und Exportformate anhand der Release Notes prüfen.', 'close']
    ]
  },
  {
    key: 'coding',
    name: 'GPT und Claude · Der Coding-Test',
    tags: 'Modellvergleich Programmieren Softwareentwicklung Benchmarks GPT Claude OpenAI Anthropic',
    palette: ['#20232c', '#fff6e8', '#9be8d6', '#353a49', '#d8efe8', '#1b2931'],
    pages: [
      ['Aufmacher', 'Zwei Modelle, ein Bug', 'GPT und Claude lösen dieselbe Aufgabe unter denselben Bedingungen.', 'duel', ['openai', 'anthropic']],
      ['Testaufbau', 'Der gleiche Startpunkt', 'Derselbe Repository-Stand, derselbe Prompt und dieselben erlaubten Werkzeuge.', 'split'],
      ['Patch-Review', 'Was ändert der Patch?', 'Betroffene Stellen, Umfang und unbeabsichtigte Änderungen prüfen.', 'photo'],
      ['Prüfung', 'Besteht die Lösung den Test?', 'Build, relevante Tests und Randfälle für beide Patches ausführen.', 'band'],
      ['Einordnung', 'Welcher Patch passt besser?', 'Funktion, Lesbarkeit und Aufwand gegeneinander abwägen. Testaufbau verlinken.', 'close']
    ]
  },
  {
    key: 'localcloud',
    name: 'Lokal oder Cloud · Die Entscheidung',
    tags: 'Modellvergleich lokale KI API Hosting Llama Gemini Meta Google Datenschutz',
    palette: ['#192949', '#fff8e9', '#ffc56b', '#2a3c64', '#ffe8c7', '#293453'],
    pages: [
      ['Aufmacher', 'Lokal oder in der Cloud?', 'Zwei Betriebsarten für dieselbe Aufgabe im direkten Vergleich.', 'duel', ['meta', 'google']],
      ['Lokal', 'Was lokal auf dem Tisch liegt', 'Hardware, Speicherbedarf und laufende Wartung erfassen.', 'split', ['meta']],
      ['Cloud', 'Wofür die Cloud sich lohnt', 'Zugang, Limits und Verarbeitung der Daten mitprüfen.', 'photo', ['google']],
      ['Kosten', 'Was ein Durchlauf kostet', 'Laufzeit und Wiederholungen messen. API-Kosten, Strom und Hardware getrennt rechnen.', 'band'],
      ['Entscheidung', 'Welche Lösung passt zur Aufgabe?', 'Datenbedarf, Aufwand und Qualität gewichten. Annahmen offenlegen.', 'close']
    ]
  },
  {
    key: 'weekly',
    name: 'Die KI-Woche · Drei Meldungen',
    tags: 'Wochenrückblick Weekly Digest KI-Woche Modelle Forschung Nachrichten Newsletter',
    palette: ['#122b80', '#fff7df', '#ffd989', '#243c91', '#ffe1a3', '#30213a'],
    pages: [
      ['Titel', 'Die KI-Woche in drei Meldungen', 'Modelle, Werkzeuge und Forschung kompakt eingeordnet.', 'hero'],
      ['Modell', 'Das Modell-Update', 'Welche Funktion kam hinzu, wer hat Zugang und ab wann?', 'band'],
      ['Werkzeug', 'Das Werkzeug der Woche', 'Ein konkreter Anwendungsfall und eine Grenze für die Praxis.', 'photo'],
      ['Forschung', 'Das Paper, das sich lohnt', 'Fragestellung, Methode und die wichtigste offene Frage.', 'split'],
      ['Ausblick', 'Was nächste Woche ansteht', 'Offene Tests, Termine und Primärquellen zum Weiterlesen.', 'close']
    ]
  },
  {
    key: 'creator',
    name: 'Creator-Woche · Bild, Video, Stimme',
    tags: 'Wochenrückblick Creator Kreativstudio generative Bilder Video Audio Produktion',
    palette: ['#3d1c55', '#fff6dd', '#ebf37b', '#5a2e77', '#f0d7f0', '#351944'],
    pages: [
      ['Titel', 'Die Creator-Woche', 'Was sich bei KI-Bildern, Video und Stimme für Projekte ändert.', 'hero'],
      ['Bild', 'Ein Bildtool im Test', 'Wie gut bleiben Stil, Produkt und Format über mehrere Motive erhalten?', 'split'],
      ['Video', 'Ein Clip, eine klare Idee', 'Welche neue Bewegung oder Kameraführung im Test hilft.', 'photo'],
      ['Stimme', 'Wo Stimme natürlicher klingt', 'Aussprache, Rhythmus und Freigabe am selben kurzen Text prüfen.', 'band'],
      ['Praxistipp', 'Das probieren wir als Nächstes', 'Ein kurzes Briefing wählen. Ergebnisse und Originalquellen festhalten.', 'close']
    ]
  }
];
