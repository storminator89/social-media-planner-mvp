import {formatFor} from './design-formats.mjs';

// The same versioned, data-only format is read by the canvas and the server.
// A photo names an embedded asset or a planner media ID, never a URL, HTML or CSS.
export const designLimits = Object.freeze({
  designs: 200,
  pages: 10,
  layers: 80,
  layerName: 60,
  prompts: 64,
  guides: 32,
  total: 650,
  text: 1200,
  bytes: 384 * 1024
});
export const designFonts = Object.freeze({
  sans: 'DM Sans',
  black: 'Archivo Black',
  serif: 'DM Serif Display',
  poster: 'Anton',
  hand: 'Caveat',
  mono: 'Space Mono',
  inter: 'Inter',
  montserrat: 'Montserrat',
  outfit: 'Outfit',
  spacegrotesk: 'Space Grotesk',
  poppins: 'Poppins',
  manrope: 'Manrope',
  sourcesans3: 'Source Sans 3',
  nunito: 'Nunito',
  quicksand: 'Quicksand',
  josefinsans: 'Josefin Sans',
  raleway: 'Raleway',
  sora: 'Sora',
  rubik: 'Rubik',
  figtree: 'Figtree',
  sourceserif4: 'Source Serif 4',
  playfairdisplay: 'Playfair Display',
  cormorantgaramond: 'Cormorant Garamond',
  lora: 'Lora',
  bitter: 'Bitter',
  librebaskerville: 'Libre Baskerville',
  fraunces: 'Fraunces',
  bodonimoda: 'Bodoni Moda',
  abrilfatface: 'Abril Fatface',
  youngserif: 'Young Serif',
  bebasneue: 'Bebas Neue',
  oswald: 'Oswald',
  barlowcondensed: 'Barlow Condensed',
  leaguespartan: 'League Spartan',
  bungee: 'Bungee',
  alfaslabone: 'Alfa Slab One',
  righteous: 'Righteous',
  antonsc: 'Anton SC',
  lilitaone: 'Lilita One',
  archivonarrow: 'Archivo Narrow',
  blackopsone: 'Black Ops One',
  unbounded: 'Unbounded',
  racingsansone: 'Racing Sans One',
  concertone: 'Concert One',
  paytoneone: 'Paytone One',
  pacifico: 'Pacifico',
  dancingscript: 'Dancing Script',
  kalam: 'Kalam',
  courgette: 'Courgette',
  sacramento: 'Sacramento',
  cookie: 'Cookie',
  lobster: 'Lobster',
  patrickhand: 'Patrick Hand',
  shadowsintolight: 'Shadows Into',
  kaushanscript: 'Kaushan Script',
  parisienne: 'Parisienne',
  sourcecodepro: 'Source Code Pro',
  jetbrainsmono: 'JetBrains Mono',
  orbitron: 'Orbitron',
  silkscreen: 'Silkscreen',
  rajdhani: 'Rajdhani',
  chakrapetch: 'Chakra Petch'
});
export const designWeights = Object.freeze({
  sans: [400, 900],
  inter: [100, 900],
  montserrat: [100, 900],
  outfit: [100, 900],
  spacegrotesk: [300, 700],
  manrope: [200, 800],
  sourcesans3: [200, 900],
  nunito: [200, 1000],
  quicksand: [300, 700],
  josefinsans: [100, 700],
  raleway: [100, 900],
  sora: [100, 800],
  rubik: [300, 900],
  figtree: [300, 900],
  sourceserif4: [200, 900],
  playfairdisplay: [400, 900],
  cormorantgaramond: [300, 700],
  lora: [400, 700],
  bitter: [100, 900],
  librebaskerville: [400, 700],
  fraunces: [100, 900],
  bodonimoda: [400, 900],
  oswald: [200, 700],
  leaguespartan: [100, 900],
  archivonarrow: [400, 700],
  unbounded: [200, 900],
  dancingscript: [400, 700],
  sourcecodepro: [200, 900],
  jetbrainsmono: [100, 800],
  orbitron: [400, 900]
});
export const fontCategories = Object.freeze({
  sans: 'Sans',
  serif: 'Serifen',
  mono: 'Technisch',
  hand: 'Handschrift',
  black: 'Plakat',
  poster: 'Plakat',
  inter: 'Sans',
  montserrat: 'Sans',
  outfit: 'Sans',
  spacegrotesk: 'Sans',
  poppins: 'Sans',
  manrope: 'Sans',
  sourcesans3: 'Sans',
  nunito: 'Sans',
  quicksand: 'Sans',
  josefinsans: 'Sans',
  raleway: 'Sans',
  sora: 'Sans',
  rubik: 'Sans',
  figtree: 'Sans',
  sourceserif4: 'Serifen',
  playfairdisplay: 'Serifen',
  cormorantgaramond: 'Serifen',
  lora: 'Serifen',
  bitter: 'Serifen',
  librebaskerville: 'Serifen',
  fraunces: 'Serifen',
  bodonimoda: 'Serifen',
  abrilfatface: 'Serifen',
  youngserif: 'Serifen',
  bebasneue: 'Plakat',
  oswald: 'Plakat',
  barlowcondensed: 'Plakat',
  leaguespartan: 'Plakat',
  bungee: 'Plakat',
  alfaslabone: 'Plakat',
  righteous: 'Plakat',
  antonsc: 'Plakat',
  lilitaone: 'Plakat',
  archivonarrow: 'Plakat',
  blackopsone: 'Plakat',
  unbounded: 'Plakat',
  racingsansone: 'Plakat',
  concertone: 'Plakat',
  paytoneone: 'Plakat',
  pacifico: 'Handschrift',
  dancingscript: 'Handschrift',
  kalam: 'Handschrift',
  courgette: 'Handschrift',
  sacramento: 'Handschrift',
  cookie: 'Handschrift',
  lobster: 'Handschrift',
  patrickhand: 'Handschrift',
  shadowsintolight: 'Handschrift',
  kaushanscript: 'Handschrift',
  parisienne: 'Handschrift',
  sourcecodepro: 'Technisch',
  jetbrainsmono: 'Technisch',
  orbitron: 'Technisch',
  silkscreen: 'Technisch',
  rajdhani: 'Technisch',
  chakrapetch: 'Technisch'
});
export const marketArtwork = Object.freeze([
  'tomato',
  'avocado',
  'berries',
  'bread',
  'banana',
  'cheese',
  'apple',
  'orange',
  'peppers',
  'cucumber',
  'milk',
  'pastry',
  'grapes',
  'peach',
  'broccoli',
  'carrot',
  'lemon',
  'potato',
  'rolls',
  'pretzel',
  'butter',
  'eggs',
  'honey',
  'beans'
]);
export const stockPhotos = Object.freeze({
  kaffeezeit: 'Kaffeezeit · Lachende Frau im Café · Menschen · Fotografie · KI-generiert',
  hofladen: 'Im Hofladen · Gemüsehändlerin mit Möhren · Markt · Menschen · Fotografie · KI-generiert',
  laufrunde: 'Laufrunde · Zwei Frauen am See · Sport · Menschen · Fotografie · KI-generiert',
  radmacher: 'Radwerkstatt · Mechaniker mit Brille und Fahrrad · Schwarz-Weiß · Menschen · Fotografie · KI-generiert',
  markttag: 'Markttag · Paar mit Dahlien auf dem Wochenmarkt · Menschen · Fotografie · KI-generiert',
  backstube: 'Backstube · Bäcker mit Brot am Ofen · Handwerk · Menschen · Fotografie · KI-generiert',
  bauatelier: 'Am Modell · Architektin am Tisch im Atelier · Menschen · Fotografie · KI-generiert',
  projektteam: 'Im Gespräch · Team am Laptop · Büro · Menschen · Fotografie · KI-generiert',
  pilzpasta: 'Zum Mittag · Bandnudeln mit Pilzen · Restaurant · Fotografie · KI-generiert',
  apfelkiste: 'Apfelernte · Rote Äpfel in der Obstkiste · Markt · Fotografie · KI-generiert',
  bergkaese: 'Bergkäse · Käse am Stück auf einer Holztheke · Markt · Fotografie · KI-generiert',
  krustenbrot: 'Krustenbrot · Angeschnittenes Brot auf Leinen · Bäckerei · Fotografie · KI-generiert'
});
export const aiMarks = Object.freeze({
  'ai-logo-openai': 'OpenAI · Firmenlogo · Freigestellt',
  'ai-logo-anthropic': 'Anthropic · Firmenlogo · Freigestellt',
  'ai-logo-google': 'Google / Google DeepMind · Firmenlogo · Freigestellt',
  'ai-logo-meta': 'Meta · Firmenlogo · Freigestellt',
  'ai-logo-mistral': 'Mistral AI · Firmenlogo · Freigestellt',
  'ai-logo-deepseek': 'DeepSeek · Firmenlogo · Freigestellt',
  'ai-logo-xai': 'xAI · Firmenlogo · Freigestellt',
  'ai-logo-alibaba': 'Alibaba / Qwen · Firmenlogo · Freigestellt',
  'ai-logo-cohere': 'Cohere · Firmenlogo · Freigestellt',
  'ai-logo-moonshot': 'Moonshot AI · Firmenlogo · Freigestellt',
  'ai-logo-microsoft': 'Microsoft · Firmenlogo · Freigestellt',
  'ai-logo-nvidia': 'NVIDIA · Firmenlogo · Freigestellt',
  'ai-logo-aws': 'AWS · Firmenlogo · Freigestellt',
  'ai-logo-huggingface': 'Hugging Face · Firmenlogo · Freigestellt',
  'ai-logo-baidu': 'Baidu · Firmenlogo · Freigestellt',
  'ai-logo-tencent': 'Tencent · Firmenlogo · Freigestellt',
  'ai-logo-adobe': 'Adobe · Firmenlogo · Freigestellt',
  'ai-logo-midjourney': 'Midjourney · Firmenlogo · Freigestellt',
  'ai-logo-stability': 'Stability AI · Firmenlogo · Freigestellt',
  'ai-logo-bfl': 'Black Forest Labs · Firmenlogo · Freigestellt',
  'ai-logo-ideogram': 'Ideogram · Firmenlogo · Freigestellt',
  'ai-logo-recraft': 'Recraft · Firmenlogo · Freigestellt',
  'ai-logo-runway': 'Runway · Firmenlogo · Freigestellt',
  'ai-logo-luma': 'Luma AI · Firmenlogo · Freigestellt',
  'ai-logo-pika': 'Pika · Firmenlogo · Freigestellt',
  'ai-logo-minimax': 'MiniMax · Firmenlogo · Freigestellt',
  'ai-logo-elevenlabs': 'ElevenLabs · Firmenlogo · Freigestellt',
  'ai-logo-suno': 'Suno · Firmenlogo · Freigestellt',
  'ai-logo-perplexity': 'Perplexity · Firmenlogo · Freigestellt',
  'ai-logo-zhipu': 'Zhipu AI · Firmenlogo · Freigestellt',
  'ai-logo-ai21': 'AI21 Labs · Firmenlogo · Freigestellt'
});
export const aiPhotos = Object.freeze({
  'ai-carousel-release-1': 'Modell-Release – Aufmacher · KI-Redaktion · KI-generiert',
  'ai-carousel-release-2': 'Modell-Release – Neuerungen · KI-Redaktion · KI-generiert',
  'ai-carousel-release-3': 'Modell-Release – Zugang · KI-Redaktion · KI-generiert',
  'ai-carousel-release-4': 'Modell-Release – Praxistest · KI-Redaktion · KI-generiert',
  'ai-carousel-release-5': 'Modell-Release – Fazit und Quelle · KI-Redaktion · KI-generiert',
  'ai-carousel-videonews-1': 'Video-News – Aufmacher · KI-Redaktion · KI-generiert',
  'ai-carousel-videonews-2': 'Video-News – Briefing · KI-Redaktion · KI-generiert',
  'ai-carousel-videonews-3': 'Video-News – Bewegung · KI-Redaktion · KI-generiert',
  'ai-carousel-videonews-4': 'Video-News – Schnitt · KI-Redaktion · KI-generiert',
  'ai-carousel-videonews-5': 'Video-News – Verfügbarkeit · KI-Redaktion · KI-generiert',
  'ai-carousel-coding-1': 'GPT und Claude – Aufmacher · KI-Redaktion · KI-generiert',
  'ai-carousel-coding-2': 'GPT und Claude – Testaufbau · KI-Redaktion · KI-generiert',
  'ai-carousel-coding-3': 'GPT und Claude – Patch-Review · KI-Redaktion · KI-generiert',
  'ai-carousel-coding-4': 'GPT und Claude – Prüfung · KI-Redaktion · KI-generiert',
  'ai-carousel-coding-5': 'GPT und Claude – Einordnung · KI-Redaktion · KI-generiert',
  'ai-carousel-localcloud-1': 'Lokal oder Cloud – Aufmacher · KI-Redaktion · KI-generiert',
  'ai-carousel-localcloud-2': 'Lokal oder Cloud – Lokal · KI-Redaktion · KI-generiert',
  'ai-carousel-localcloud-3': 'Lokal oder Cloud – Cloud · KI-Redaktion · KI-generiert',
  'ai-carousel-localcloud-4': 'Lokal oder Cloud – Kosten · KI-Redaktion · KI-generiert',
  'ai-carousel-localcloud-5': 'Lokal oder Cloud – Entscheidung · KI-Redaktion · KI-generiert',
  'ai-carousel-weekly-1': 'Die KI-Woche – Titel · KI-Redaktion · KI-generiert',
  'ai-carousel-weekly-2': 'Die KI-Woche – Modell · KI-Redaktion · KI-generiert',
  'ai-carousel-weekly-3': 'Die KI-Woche – Werkzeug · KI-Redaktion · KI-generiert',
  'ai-carousel-weekly-4': 'Die KI-Woche – Forschung · KI-Redaktion · KI-generiert',
  'ai-carousel-weekly-5': 'Die KI-Woche – Ausblick · KI-Redaktion · KI-generiert',
  'ai-carousel-creator-1': 'Creator-Woche – Titel · KI-Redaktion · KI-generiert',
  'ai-carousel-creator-2': 'Creator-Woche – Bild · KI-Redaktion · KI-generiert',
  'ai-carousel-creator-3': 'Creator-Woche – Video · KI-Redaktion · KI-generiert',
  'ai-carousel-creator-4': 'Creator-Woche – Stimme · KI-Redaktion · KI-generiert',
  'ai-carousel-creator-5': 'Creator-Woche – Praxistipp · KI-Redaktion · KI-generiert',
  'ai-news-release-1': "OpenAI im Release-Check · KI-Redaktion · KI-generiert",
  'ai-news-release-2': "Claude im ersten Test · KI-Redaktion · KI-generiert",
  'ai-news-release-3': "Gemini im Überblick · KI-Redaktion · KI-generiert",
  'ai-news-release-4': "Llama im Modell-Check · KI-Redaktion · KI-generiert",
  'ai-news-release-5': "Mistral im Praxistest · KI-Redaktion · KI-generiert",
  'ai-news-release-6': "DeepSeek im Detail · KI-Redaktion · KI-generiert",
  'ai-news-release-7': "Grok im Faktencheck · KI-Redaktion · KI-generiert",
  'ai-news-release-8': "Qwen im Modell-Check · KI-Redaktion · KI-generiert",
  'ai-news-release-9': "Command für Unternehmen · KI-Redaktion · KI-generiert",
  'ai-news-release-10': "Kimi im Langzeittest · KI-Redaktion · KI-generiert",
  'ai-news-dispatch-1': "OpenAI · Meldung · KI-Redaktion · KI-generiert",
  'ai-news-dispatch-2': "Anthropic · Meldung · KI-Redaktion · KI-generiert",
  'ai-news-dispatch-3': "Google DeepMind · Forschung · KI-Redaktion · KI-generiert",
  'ai-news-dispatch-4': "Meta · Strategie · KI-Redaktion · KI-generiert",
  'ai-news-dispatch-5': "Microsoft · Produkte · KI-Redaktion · KI-generiert",
  'ai-news-dispatch-6': "NVIDIA · Infrastruktur · KI-Redaktion · KI-generiert",
  'ai-news-dispatch-7': "AWS · Cloud · KI-Redaktion · KI-generiert",
  'ai-news-dispatch-8': "Hugging Face · Hub · KI-Redaktion · KI-generiert",
  'ai-news-dispatch-9': "Baidu · Modelle · KI-Redaktion · KI-generiert",
  'ai-news-dispatch-10': "Tencent · Plattform · KI-Redaktion · KI-generiert",
  'ai-news-visual-1': "Bildmodelle im Praxistest · KI-Redaktion · KI-generiert",
  'ai-news-visual-2': "Adobe Firefly · KI-Redaktion · KI-generiert",
  'ai-news-visual-3': "Midjourney · KI-Redaktion · KI-generiert",
  'ai-news-visual-4': "Stable Diffusion · KI-Redaktion · KI-generiert",
  'ai-news-visual-5': "Black Forest Labs · KI-Redaktion · KI-generiert",
  'ai-news-visual-6': "Ideogram · KI-Redaktion · KI-generiert",
  'ai-news-visual-7': "Recraft · KI-Redaktion · KI-generiert",
  'ai-news-visual-8': "Bildbearbeitung mit KI · KI-Redaktion · KI-generiert",
  'ai-news-visual-9': "KI-Produktfotografie · KI-Redaktion · KI-generiert",
  'ai-news-visual-10': "Konsistente Figuren · KI-Redaktion · KI-generiert",
  'ai-news-motion-1': "Runway · KI-Redaktion · KI-generiert",
  'ai-news-motion-2': "Luma AI · KI-Redaktion · KI-generiert",
  'ai-news-motion-3': "Pika · KI-Redaktion · KI-generiert",
  'ai-news-motion-4': "MiniMax · KI-Redaktion · KI-generiert",
  'ai-news-motion-5': "ElevenLabs · KI-Redaktion · KI-generiert",
  'ai-news-motion-6': "KI-Synchronisation · KI-Redaktion · KI-generiert",
  'ai-news-motion-7': "KI-Transkription · KI-Redaktion · KI-generiert",
  'ai-news-motion-8': "KI-3D · KI-Redaktion · KI-generiert",
  'ai-news-motion-9': "Video-Workflow · KI-Redaktion · KI-generiert",
  'ai-news-motion-10': "Generative Musik · KI-Redaktion · KI-generiert",
  'ai-news-compare-1': "GPT oder Claude? · KI-Redaktion · KI-generiert",
  'ai-news-compare-2': "Claude oder Gemini? · KI-Redaktion · KI-generiert",
  'ai-news-compare-3': "Qwen oder Llama? · KI-Redaktion · KI-generiert",
  'ai-news-compare-4': "Mistral oder DeepSeek? · KI-Redaktion · KI-generiert",
  'ai-news-compare-5': "Perplexity oder Gemini? · KI-Redaktion · KI-generiert",
  'ai-news-compare-6': "Firefly oder Midjourney? · KI-Redaktion · KI-generiert",
  'ai-news-compare-7': "FLUX oder Ideogram? · KI-Redaktion · KI-generiert",
  'ai-news-compare-8': "Runway oder Luma? · KI-Redaktion · KI-generiert",
  'ai-news-compare-9': "Pika oder MiniMax? · KI-Redaktion · KI-generiert",
  'ai-news-compare-10': "Grok oder Kimi? · KI-Redaktion · KI-generiert",
  'ai-news-metric-1': "Benchmark lesen · KI-Redaktion · KI-generiert",
  'ai-news-metric-2': "Latenz messen · KI-Redaktion · KI-generiert",
  'ai-news-metric-3': "Kostenvergleich · KI-Redaktion · KI-generiert",
  'ai-news-metric-4': "Coding-Test · KI-Redaktion · KI-generiert",
  'ai-news-metric-5': "Langer Kontext · KI-Redaktion · KI-generiert",
  'ai-news-metric-6': "Multimodaler Test · KI-Redaktion · KI-generiert",
  'ai-news-metric-7': "Faktenqualität · KI-Redaktion · KI-generiert",
  'ai-news-metric-8': "Sprachqualität · KI-Redaktion · KI-generiert",
  'ai-news-metric-9': "Lasttest · KI-Redaktion · KI-generiert",
  'ai-news-metric-10': "Reproduzierbarkeit · KI-Redaktion · KI-generiert",
  'ai-news-workflow-1': "Programmieren mit KI · KI-Redaktion · KI-generiert",
  'ai-news-workflow-2': "Agenten im Alltag · KI-Redaktion · KI-generiert",
  'ai-news-workflow-3': "Recherche mit KI · KI-Redaktion · KI-generiert",
  'ai-news-workflow-4': "Dokumente auswerten · KI-Redaktion · KI-generiert",
  'ai-news-workflow-5': "Prompt-Design · KI-Redaktion · KI-generiert",
  'ai-news-workflow-6': "KI im Support · KI-Redaktion · KI-generiert",
  'ai-news-workflow-7': "KI im Team · KI-Redaktion · KI-generiert",
  'ai-news-workflow-8': "MCP im Einsatz · KI-Redaktion · KI-generiert",
  'ai-news-workflow-9': "Lokale Modelle · KI-Redaktion · KI-generiert",
  'ai-news-workflow-10': "Redaktions-Workflow · KI-Redaktion · KI-generiert",
  'ai-news-technical-1': "Open Weights · KI-Redaktion · KI-generiert",
  'ai-news-technical-2': "API-Wechsel · KI-Redaktion · KI-generiert",
  'ai-news-technical-3': "Tool Calling · KI-Redaktion · KI-generiert",
  'ai-news-technical-4': "Strukturierte Ausgabe · KI-Redaktion · KI-generiert",
  'ai-news-technical-5': "Tokenisierung · KI-Redaktion · KI-generiert",
  'ai-news-technical-6': "Serving · KI-Redaktion · KI-generiert",
  'ai-news-technical-7': "Fine-Tuning · KI-Redaktion · KI-generiert",
  'ai-news-technical-8': "Quantisierung · KI-Redaktion · KI-generiert",
  'ai-news-technical-9': "Zhipu AI · KI-Redaktion · KI-generiert",
  'ai-news-technical-10': "AI21 · KI-Redaktion · KI-generiert",
  'ai-news-brief-1': "Paper der Woche · KI-Redaktion · KI-generiert",
  'ai-news-brief-2': "Sicherheit im Betrieb · KI-Redaktion · KI-generiert",
  'ai-news-brief-3': "KI-Regulierung · KI-Redaktion · KI-generiert",
  'ai-news-brief-4': "Datenschutz · KI-Redaktion · KI-generiert",
  'ai-news-brief-5': "Training und Rechte · KI-Redaktion · KI-generiert",
  'ai-news-brief-6': "KI-Inhalte kennzeichnen · KI-Redaktion · KI-generiert",
  'ai-news-brief-7': "Rechenzentren · KI-Redaktion · KI-generiert",
  'ai-news-brief-8': "Evaluierung · KI-Redaktion · KI-generiert",
  'ai-news-brief-9': "Menschliche Freigabe · KI-Redaktion · KI-generiert",
  'ai-news-brief-10': "Datenherkunft · KI-Redaktion · KI-generiert",
  'ai-news-editorial-1': "KI-Wochenrückblick · KI-Redaktion · KI-generiert",
  'ai-news-editorial-2': "Kurz erklärt · KI-Redaktion · KI-generiert",
  'ai-news-editorial-3': "Pro und Kontra · KI-Redaktion · KI-generiert",
  'ai-news-editorial-4': "Fünf Links · KI-Redaktion · KI-generiert",
  'ai-news-editorial-5': "Interview · KI-Redaktion · KI-generiert",
  'ai-news-editorial-6': "Meinung · KI-Redaktion · KI-generiert",
  'ai-news-editorial-7': "Community-Frage · KI-Redaktion · KI-generiert",
  'ai-news-editorial-8': "Checkliste · KI-Redaktion · KI-generiert",
  'ai-news-editorial-9': "Mythos oder Fakt? · KI-Redaktion · KI-generiert",
  'ai-news-editorial-10': "Meldung aktualisiert · KI-Redaktion · KI-generiert",
  'ai-workdesk': 'Laptop und blaues Glas im Seitenlicht · KI-Redaktion · KI-generiert',
  'ai-infrastructure-1': 'Gang im Rechenzentrum · KI-Redaktion · KI-generiert',
  'ai-infrastructure-2': 'Chipfertigung mit Wafer · KI-Redaktion · KI-generiert',
  'ai-infrastructure-3': 'Roboterarm in der Fabrik · KI-Redaktion · KI-generiert',
  'ai-infrastructure-4': 'Rechenzentrum im Winter · KI-Redaktion · KI-generiert',
  'ai-infrastructure-5': 'Kühlleitungen im Serverraum · KI-Redaktion · KI-generiert',
  'ai-infrastructure-6': 'KI-Chip in Nahaufnahme · KI-Redaktion · KI-generiert',
  'ai-infrastructure-7': 'Ingenieurin mit Platine · KI-Redaktion · KI-generiert',
  'ai-infrastructure-8': 'Strommasten in trockener Landschaft · KI-Redaktion · KI-generiert',
  'ai-infrastructure-9': 'Offenes Elektronikgehäuse · KI-Redaktion · KI-generiert',
  'ai-creative-1': 'Sprecherin im Tonstudio · KI-Redaktion · KI-generiert',
  'ai-creative-2': 'Filmprojektor mit Lichtkegel · KI-Redaktion · KI-generiert',
  'ai-creative-3': 'Kamerafrau beim Außendreh · KI-Redaktion · KI-generiert',
  'ai-creative-4': 'Architekturmodell am Bildschirm · KI-Redaktion · KI-generiert',
  'ai-creative-5': 'Farbdrucke auf dem Tisch · KI-Redaktion · KI-generiert',
  'ai-creative-6': 'Glasobjekte auf Rot · KI-Redaktion · KI-generiert',
  'ai-creative-7': '3D-Entwurf im Designmuseum · KI-Redaktion · KI-generiert',
  'ai-creative-8': 'Filmemacher mit Filmstreifen · KI-Redaktion · KI-generiert',
  'ai-creative-9': 'Mikrofon vor grüner Studiowand · KI-Redaktion · KI-generiert',
  'ai-research-1': 'Forscherin am Mikroskop · KI-Redaktion · KI-generiert',
  'ai-research-2': 'Forschungsteam im Gespräch · KI-Redaktion · KI-generiert',
  'ai-research-3': 'Entwickler am Bildschirm · KI-Redaktion · KI-generiert',
  'ai-research-4': 'Zwei Studierende in der Bibliothek · KI-Redaktion · KI-generiert',
  'ai-research-5': 'Universitätsfassade aus Beton · KI-Redaktion · KI-generiert',
  'ai-research-6': 'Notizbuch und Brille am Laptop · KI-Redaktion · KI-generiert',
  'ai-research-7': 'Team prüft Forschungsergebnisse · KI-Redaktion · KI-generiert',
  'ai-research-8': 'Treppen hinter Glas · KI-Redaktion · KI-generiert',
  'ai-research-9': 'Nächtliches Prüflabor · KI-Redaktion · KI-generiert',
  'ai-materials-1': 'Prisma auf Kobaltblau · KI-Redaktion · KI-generiert',
  'ai-materials-2': 'Graphitblöcke im Seitenlicht · KI-Redaktion · KI-generiert',
  'ai-materials-3': 'Bernsteinfarbenes Glas · KI-Redaktion · KI-generiert',
  'ai-materials-4': 'Blaue Lichtreflexe auf Metall · KI-Redaktion · KI-generiert',
  'ai-materials-5': 'Gefaltetes rotes Papier · KI-Redaktion · KI-generiert',
  'ai-materials-6': 'Grüne Glaskugel · KI-Redaktion · KI-generiert',
  'ai-materials-7': 'Origami aus hellem Papier · KI-Redaktion · KI-generiert',
  'ai-materials-8': 'Lichtspuren in Magenta · KI-Redaktion · KI-generiert',
  'ai-materials-9': 'Orange Keramikkacheln · KI-Redaktion · KI-generiert',
  'ai-practice-1': 'Laptoparbeit im Café · KI-Redaktion · KI-generiert',
  'ai-practice-2': 'Teilnehmer beim Workshop · KI-Redaktion · KI-generiert',
  'ai-practice-3': 'Alter mechanischer Zähler · KI-Redaktion · KI-generiert',
  'ai-practice-4': 'Redaktion am Tablet · KI-Redaktion · KI-generiert',
  'ai-practice-5': 'Kupferregler in Nahaufnahme · KI-Redaktion · KI-generiert',
  'ai-practice-6': 'Filmworkshop hinter den Kulissen · KI-Redaktion · KI-generiert',
  'ai-practice-7': 'Prototyp aus Acryl und Metall · KI-Redaktion · KI-generiert',
  'ai-practice-8': 'Blick aus der U-Bahn · KI-Redaktion · KI-generiert',
  'ai-practice-9': 'Tageslicht in der Werkstatt · KI-Redaktion · KI-generiert'
});
export const designArtwork = Object.freeze({
  ...aiMarks,
  ...aiPhotos,
  ...stockPhotos,
  ramenrush: 'Ramen · Japanische Nudeln, Ei & Chili · Freigestellt',
  berrywave: 'Erdbeerwelle · Erdbeere in Sahne · Freigestellt',
  nightmix: 'Am Mischpult · DJ und Vinyl im Club',
  orbitbeat: 'Kopfhörer · Chrom und Violett · Freigestellt',
  campvista: 'Gipfelnacht · Zelt in den Dolomiten',
  tinyjapan: 'Japan im Kleinen · Fuji und Tempel · Freigestellt',
  forehand: 'Matchball · Tennis von oben',
  orbitball: 'Anstoß · Fußball auf Rasen · Freigestellt',
  citruslook: 'Sonnenbrille · Mode in Rot und Gelb',
  dewglass: 'Serum · Kosmetik mit Blättern und Wasser · Freigestellt',
  workclay: 'Drehscheibe · Hände beim Töpfern',
  microcloud: 'Cloud · Prozessor aus Glas · Freigestellt',
  sundog: 'Fahrtwind · Hund mit Sonnenbrille im Cabrio',
  marketrush: 'Einkaufswagen · Frisches Gemüse und Brot · Freigestellt',
  smokybit: 'Smashburger · Am Grill',
  bloombee: 'Hummel aus Filz · Blüte · Freigestellt',
  palmdog: 'Ballondackel · Chromblau · Hund · Freistil · Freigestellt',
  citronpool: 'Zitronenpool · Sommer · Freistil · Freigestellt',
  popflower: 'Plüschblume · Smiley · Freistil · Freigestellt',
  tapespin: 'Mixtape · Glaskassette · Freistil · Freigestellt',
  poppyhead: 'Mohn und Marmor · Skulptur · Freistil',
  nightcorn: 'Popcornmond · Sommerkino · Freistil',
  tomatoprint: 'Tomaten · Risodruck · Freistil',
  jumpzine: 'Sprung · Tanzcollage · Freistil',
  tillbasket: 'Marktkorb · Salat, Tomaten und Baguette · Freigestellt',
  violetsole: 'Sneaker · Lavendel und Silber · Freigestellt',
  balmglass: 'Parfüm · Kirsche und Bernstein · Freigestellt',
  softgrid: 'Glasobjekt · Blaue Schleife',
  tracklight: 'Nachtlauf · Läuferin im Streiflicht',
  chromelily: 'Chromlilie · Blüte aus Silber',
  figseason: 'Feigen · Auf dem Markt',
  peachfloat: 'Pfirsiche · Mit Wassertropfen · Freigestellt',
  pastabloom: 'Spaghetti · Tomate und Basilikum',
  teaclub: 'Erdbeer-Matcha · Eistee',
  fieldnotes: 'Architektin · Porträt im Atelier',
  paperhands: 'Croissant · Frisch aus dem Ofen',
  mockboard: 'Aufsteller · Blumenladen und Bäckerei · Mockup',
  mockpaper: 'Prospekt · Wochenangebote am Markt · Mockup',
  mockcup: 'Kaffeebecher · Café · Mockup',
  mockbag: 'Stofftasche · Frische Einkäufe · Mockup',
  mockphone: 'Smartphone · Display · Mockup',
  mockcan: 'Getränkedose · Sommer · Mockup',
  pastries: 'Frühstück · Croissant, Zimtschnecke und Schokobrötchen · Panorama',
  alpinerail: 'Alpenbahn · Herbst im Gebirge · Panorama',
  berryfarm: 'Beerenmarkt · Erdbeeren, Heidelbeeren und Himbeeren · Panorama',
  sprint: 'Laufschuh',
  speaker: 'Porträt',
  coast: 'Küste',
  coffee: 'Kaffeepause',
  bloom: 'Blüte',
  clay: 'Keramik',
  gelato: 'Himbeere & Pistazie',
  soda: 'Blutorangen-Limonade',
  stereo: 'Kopfhörer',
  serum: 'Serum',
  beach: 'Strand & Sonnenschirme',
  pasta: 'Pasta mit Tomate',
  alley: 'Altstadt am Mittelmeer',
  spritz: 'Aperitif am Meer',
  burger: 'Cheeseburger',
  butterroll: 'Buttercroissant',
  smoothie: 'Erdbeerdrink',
  mango: 'Mango',
  stollen: 'Weihnachtsstollen',
  bunny: 'Schokohase',
  krapfen: 'Berliner mit Streuseln',
  pumpkin: 'Halloweenkürbis',
  sorbet: 'Sorbet in der Waffel',
  tulips: 'Bunte Tulpen',
  apples: 'Kiste mit Äpfeln',
  gift: 'Geschenk mit Schleife',
  xmasmarket: 'Weihnachtsmarkt im Schnee',
  eastereggs: 'Bunte Ostereier',
  carnival: 'Karneval in Köln',
  ghost: 'Gespenst im Wald',
  riviera: 'Sommertag am Meer',
  cosmos: 'Rosa Blüten',
  foliage: 'Goldener Herbstwald',
  punch: 'Heißer Punsch',
  spices: 'Obst & Gewürze für Punsch',
  eggpaint: 'Ostereier bemalen',
  mask: 'Karnevalsmaske',
  lanterns: 'Leuchtende Kürbisse',
  beachbag: 'Strandtasche',
  vase: 'Tulpen in der Vase',
  crumble: 'Apfel-Crumble',
  dough: 'Haferstreusel',
  cinnamonstars: 'Zimtsterne',
  gingerbread: 'Lebkuchen',
  braid: 'Hefezopf',
  chocoeggs: 'Schokoeier',
  lemonade: 'Orangenlimonade',
  crisps: 'Paprikachips',
  cupcake: 'Grusel-Cupcake',
  sweets: 'Fruchtbonbons',
  melon: 'Wassermelone',
  asparagus: 'Grüner Spargel',
  squash: 'Hokkaido-Kürbis',
  mushrooms: 'Braune Champignons',
  headphones: 'Schwarze Funkkopfhörer',
  boombox: 'Gelber Lautsprecher',
  earbuds: 'Kabellose Ohrhörer',
  lamp: 'Rote Tischleuchte',
  fizz: 'Traubensecco mit Glas',
  marzipan: 'Glücksschwein mit Kleeblatt',
  pralines: 'Pralinen in Herzschachtel',
  roses: 'Rote Rosen',
  macarons: 'Bunte Macarons',
  peonies: 'Strauß mit Pfingstrosen',
  shortcake: 'Erdbeertörtchen',
  candle: 'Duftkerze im Glas',
  flask: 'Thermosflasche mit Becher',
  toolroll: 'Werkzeugtasche',
  schoolbag: 'Blauer Schulrucksack',
  pencils: 'Buntstifte',
  notebooks: 'Bunte Notizbücher',
  lunchbox: 'Brotdose mit Pausenbrot',
  skewers: 'Gemüsespieße',
  corn: 'Gegrillte Maiskolben',
  vegburger: 'Veggie-Burger',
  wiesnheart: 'Lebkuchenherz',
  sausages: 'Weißwürste auf dem Teller',
  radish: 'Bund Radieschen',
  beats: 'Musik mit Kopfhörern',
  bags: 'Shoppingtaschen am Black Friday',
  fireworks: 'Silvesterfeuerwerk',
  cheers: 'Anstoßen mit Wunderkerze',
  dinner: 'Abendessen am Valentinstag',
  letter: 'Liebesbrief mit rotem Herz',
  motherhug: 'Mutter und Tochter im Garten',
  breakfasttray: 'Frühstück mit Pfingstrosen',
  hike: 'Vater und Sohn beim Wandern',
  lakecoffee: 'Kaffeepause am Bergsee',
  schoolcone: 'Schultüte zum Schulanfang',
  bento: 'Bunte Pausenbox',
  coals: 'Frisches Gemüse auf dem Grill',
  herbdip: 'Kräuterdip mit Zitrone',
  wiesn: 'Riesenrad auf dem Oktoberfest',
  brotzeit: 'Bayerische Brotzeit mit Brezel',
  tomato: 'Tomaten',
  avocado: 'Avocado',
  berries: 'Erdbeeren',
  bread: 'Brot',
  banana: 'Bananen',
  cheese: 'Käse',
  apple: 'Äpfel',
  orange: 'Orangen',
  peppers: 'Paprika',
  cucumber: 'Gurke',
  milk: 'Milch',
  pastry: 'Croissant',
  grapes: 'Weintrauben',
  peach: 'Pfirsiche',
  broccoli: 'Brokkoli',
  carrot: 'Karotten',
  lemon: 'Zitronen',
  potato: 'Kartoffeln',
  rolls: 'Brötchen',
  pretzel: 'Brezel',
  butter: 'Butter',
  eggs: 'Eier',
  honey: 'Honig',
  beans: 'Kaffeebohnen',
  bgberrybasket: 'Picknick auf Karostoff · Kulisse',
  bgcherrypair: 'Granatroter Papierfächer · Kulisse',
  bgtomatovine: 'Basilikum auf grünen Fliesen · Kulisse',
  bgyoungcheese: 'Sockel in Kobaltblau · Kulisse',
  bgsalmoncut: 'Schiefer auf Eis · Kulisse',
  bgasparagus: 'Packpapier mit Messingklammer · Kulisse',
  bgpineland: 'Türkiser Pool mit Palmblatt · Kulisse',
  bggrapeharvest: 'Weinberge im Abendlicht · Kulisse',
  bgegghtile: 'Eierkarton und Feder · Kulisse',
  bgmatchaswirl: 'Matchapulver mit Bambusbesen · Kulisse',
  bgcitrussoda: 'Rosa Rundbogen am Meer · Kulisse',
  bgbubblepop: 'Bonbonfarbene Luftblasen · Kulisse',
  bgmintzero: 'Mintgrünes Riffelglas · Kulisse',
  bgorchardjuice: 'Unter dem Apfelbaum · Kulisse',
  bgoatpack: 'Milchwelle auf Himmelblau · Kulisse',
  bgsparklewater: 'Über und unter dem Bergsee · Kulisse',
  bgpeachtea: 'Café unter dem Sonnenschirm · Kulisse',
  bgroadster: 'Rennstrecke bei Sonnenuntergang · Kulisse',
  bgwheelcheck: 'Rotes Rolltor · Kulisse',
  bgdrillbit: 'Wendeltreppe aus Stahl · Kulisse',
  bgplumbers: 'Kupferrohr auf blauen Fliesen · Kulisse',
  bgpaintroller: 'Kobaltblau auf Leinen · Kulisse',
  bgoakwork: 'Werkbank im Morgenlicht · Kulisse',
  bgbikebench: 'Rote Radrennbahn · Kulisse',
  bgsparkwire: 'Kabel und Funken · Kulisse',
  bgheartcare: 'Flügel aus Papier · Kulisse',
  bgdentalshine: 'Glas und Porzellan · Kulisse',
  bgrestmoon: 'Polarlicht über Wolken · Kulisse',
  bgkneestride: 'Terrasse aus Terrakotta · Kulisse',
  bglabmorn: 'Petri im Prisma · Kulisse',
  bgearecho: 'Akustikwellen in Indigo · Kulisse',
  bgforestspa: 'Quelle im Nebelwald · Kulisse',
  bgmedicalbag: 'Alte Apothekentheke · Kulisse',
  bgvisionlens: 'Lichtbrechung auf Mint · Kulisse',
  bgloungechair: 'Nische im Abendlicht · Kulisse',
  bgdoorway: 'Wand mit Blauregen · Kulisse',
  bgcouchsoft: 'Chromkugel im Atelier · Kulisse',
  bgwallclock: 'Treppe in Ocker und Blau · Kulisse',
  bgkeyswing: 'Villa mit Panoramablick · Kulisse',
  bgkitchencut: 'Fliesen und Birnbaum · Kulisse',
  bglinenlamp: 'Vorhang in der Abendsonne · Kulisse',
  bgknottedrug: 'Hochflor in Himbeerrot · Kulisse',
  bgbookforest: 'Märchenwald aus Papier · Kulisse',
  bgspaceglass: 'Milchstraße in der Kuppel · Kulisse',
  bgpenciltip: 'Gelber Zeichenblock · Kulisse',
  bgatomlab: 'Labor im Sonnenstrahl · Kulisse',
  bgwordglobe: 'Arkaden im Süden · Kulisse',
  bgcapflight: 'Konfetti über dem Campus · Kulisse',
  bgstackbooks: 'Bibliothek im Gegenlicht · Kulisse',
  bgorigamicrane: 'Faltpapier in Jade · Kulisse',
  bgfluffywalk: 'Hundewiese im Morgenlicht · Kulisse',
  bgcatsleep: 'Bordeauxrotes Samtsofa · Kulisse',
  bgbunnyhop: 'Wiesentunnel mit Gänseblümchen · Kulisse',
  bgfishglobe: 'Sonnenstrahlen im Korallenriff · Kulisse',
  bgcoralpaws: 'Seifenblasen am Himmel · Kulisse',
  bgparakeet: 'Tropenblätter in Pink · Kulisse',
  bgponyfield: 'Koppel im Frühnebel · Kulisse',
  bghoneyflight: 'Sonnenblumen am Himmel · Kulisse',
  bgswanpair: 'See mit rosa Morgennebel · Kulisse',
  bgwovenband: 'Samt und feine Goldkante · Kulisse',
  bgbowcake: 'Buttercreme auf Rosé · Kulisse',
  bgfoldinvite: 'Geprägtes Papier mit Siegel · Kulisse',
  bglovebouquet: 'Ranunkeln auf Kobalt · Kulisse',
  bgbridecar: 'Küstenstraße am Mittelmeer · Kulisse',
  bgtoastpair: 'Discokugel auf Rosé · Kulisse',
  bgribbonkey: 'Torbogen im Rosengarten · Kulisse',
  bgcampglow: 'Seeblick aus dem Zelt · Kulisse',
  bgriverpaddle: 'Bergfluss aus der Luft · Kulisse',
  bgtrailboot: 'Alpenwiese im Morgenrot · Kulisse',
  bgforestfox: 'Herbst im Nebelwald · Kulisse',
  bgsummitrope: 'Sandsteinschlucht im Licht · Kulisse',
  bgsnowbird: 'Über den Wolken · Kulisse',
  bgcampkit: 'Riemen auf Segeltuch · Kulisse',
  bgfunga: 'Moos im Gegenlicht · Kulisse',
  bgtrailfinder: 'Höhenlinien auf Kraftpapier · Kulisse',
  bgtramrail: 'Regennasse Gleise · Kulisse',
  bglatekiosk: 'Abgerissene Plakate · Kulisse',
  bgskyroof: 'Grachten im Abendlicht · Kulisse',
  bgmuseumsteps: 'Licht im Ausstellungssaal · Kulisse',
  bgneonmovie: 'Roter Samtvorhang · Kulisse',
  bgtrainstop: 'Unter dem Bahnhofsdach · Kulisse',
  bgcityferry: 'Blick zwischen Containern · Kulisse',
  bgnightbridge: 'Lichtspuren am Ufer · Kulisse',
  bgdiceclub: 'Grüner Spieltisch · Kulisse',
  bgarcadehall: 'Neonlicht im Nebel · Kulisse',
  bgchesswing: 'Geschwungenes Schachbrett · Kulisse',
  bgdartboard: 'Zielscheibe in Ölfarbe · Kulisse',
  bgbowlroll: 'Neonlicht auf Parkett · Kulisse',
  bgtablekick: 'Grüner Kickertisch · Kulisse',
  bgpuzzleparty: 'Bauklötze auf Gelb · Kulisse',
  bgjoystick: 'Digitales Lichtraster · Kulisse',
  bgsunroof: 'Solarmodule bei Sonnenaufgang · Kulisse',
  bgwindcoast: 'Steilküste bei Westwind · Kulisse',
  bgplugride: 'Salbeigrüne Halle · Kulisse',
  bgrepairphone: 'Leiterbahn im Streiflicht · Kulisse',
  bgwaterseed: 'Tau auf grünem Blatt · Kulisse',
  bgclothloop: 'Jeansstoff und Nähgarn · Kulisse',
  bgboxreturn: 'Terrazzo am Mittag · Kulisse',
  bgroofgarden: 'Dachterrasse im Abendrot · Kulisse',
  bgnightenergy: 'Erde bei Nacht · Kulisse'
});
export const textEffects = Object.freeze({
  none: 'Ohne',
  shadow: 'Schatten',
  echo: 'Versatz',
  outline: 'Kontur',
  highlight: 'Hinterlegt',
  neon: 'Leuchten',
  hollow: 'Hohl',
  gradient: 'Verlauf',
  split: 'Doppeldruck'
});
export const photoShadows = Object.freeze({
  soft: 'Schweben',
  block: 'Versatz',
  glow: 'Leuchten',
  sticker: 'Sticker',
  print: 'Druck'
});
// Slot order is part of the persisted design format.
export const collageLayouts = Object.freeze({
  diptych: 2,
  rows: 2,
  left: 3,
  top: 3,
  columns: 3,
  strips: 3,
  quad: 4,
  focus: 4,
  film: 4,
  mix: 5,
  wall: 6,
  stack: 6
});
export const photoFrames = Object.freeze({
  rect: 'Rechteck',
  oval: 'Oval',
  arch: 'Bogen',
  petals: 'Blüte',
  scallop: 'Siegel',
  postage: 'Briefmarke',
  ticket: 'Ticket',
  heart: 'Herz',
  diamond: 'Raute',
  squircle: 'Kissen',
  pebble: 'Kiesel',
  sunburst: 'Stern'
});
export const photoFilters = Object.freeze({
  original: 'Original',
  warm: 'Kräftig',
  quiet: 'Sanft',
  noir: 'Schwarzweiß',
  news: 'Druck',
  vintage: 'Retro',
  coast: 'Riviera',
  amber: 'Honig',
  mist: 'Nebel',
  midnight: 'Nacht',
  paper: 'Sepia',
  citrus: 'Sommer'
});
export const designBrushes = Object.freeze({
  pen: 'Stift',
  brush: 'Pinsel',
  marker: 'Marker',
  neon: 'Neon',
  dots: 'Punkte',
  dashes: 'Gestrichelt',
  arrow: 'Pfeil'
});
export const strokePoints = 320;
export const designShapes = Object.freeze({
  rect: 'Rechteck',
  ellipse: 'Kreis',
  triangle: 'Dreieck',
  star: 'Stern',
  spark: 'Funkeln',
  burst: 'Siegel',
  flower: 'Blume',
  heart: 'Herz',
  ring: 'Ring',
  arch: 'Bogen',
  arrow: 'Pfeil',
  line: 'Linie',
  wave: 'Welle',
  dots: 'Punkte',
  checkers: 'Karo',
  sun: 'Sonne',
  orbit: 'Umlaufbahn',
  scribble: 'Schwung',
  wash: 'Verlauf',
  haze: 'Licht',
  stripes: 'Streifen',
  quote: 'Anführungszeichen',
  leaf: 'Blatt',
  bolt: 'Blitz',
  bubble: 'Sprechblase',
  ticket: 'Preisschild',
  ribbon: 'Banner',
  pin: 'Ortsmarke',
  seal: 'Abzeichen',
  scallop: 'Wellenrand',
  drop: 'Tropfen',
  hex: 'Sechseck',
  diamond: 'Raute',
  petal: 'Blüte'
});

// Motion is optional and declarative. Positions are relative to the page
// duration, so resizing a clip or reusing an element keeps its timing.
export const designBlends = Object.freeze({
  normal: 'Normal',
  multiply: 'Multiplizieren',
  screen: 'Negativ multiplizieren',
  overlay: 'Ineinanderkopieren',
  darken: 'Abdunkeln',
  lighten: 'Aufhellen',
  'soft-light': 'Weiches Licht',
  'hard-light': 'Hartes Licht',
  difference: 'Differenz',
  exclusion: 'Ausschluss',
  color: 'Farbe',
  luminosity: 'Helligkeit'
});
export const motionLooks = Object.freeze({
  still: 'Ruhig',
  editorial: 'Magazin',
  burst: 'Pop',
  flow: 'Gleiten',
  launch: 'Auftakt',
  reveal: 'Enthüllen',
  story: 'Erzählen',
  sketch: 'Skizze',
  illustration: 'Motiv beleben'
});
export const motionCampaigns = Object.freeze({
  blackfriday: 'Black Friday',
  newyear: 'Silvester',
  valentine: 'Valentinstag',
  mothersday: 'Muttertag',
  fathersday: 'Vatertag',
  school: 'Schulanfang',
  grill: 'Grillsaison',
  oktoberfest: 'Oktoberfest',
  christmas: 'Weihnachten',
  easter: 'Ostern',
  carnival: 'Karneval',
  halloween: 'Halloween',
  summer: 'Sommer',
  spring: 'Frühling',
  autumn: 'Herbst'
});
export const motionEffects = Object.freeze({
  auto: 'Automatisch',
  still: 'Ruhig',
  fade: 'Einblenden',
  lift: 'Aufsteigen',
  left: 'Von links',
  right: 'Von rechts',
  pop: 'Springen',
  stamp: 'Stempel',
  wipe: 'Wischen',
  turn: 'Drehen',
  pulse: 'Pulsieren',
  swing: 'Pendeln',
  type: 'Tippen',
  strike: 'Durchstreichen',
  settle: 'Sanfter Zoom',
  trace: 'Zeichnen'
});
export const motionTransitions = Object.freeze({
  cut: 'Schnitt',
  fade: 'Überblenden',
  slide: 'Schieben',
  rise: 'Nach oben',
  wipe: 'Vorhang',
  circle: 'Kreis'
});
export const motionOverlays = Object.freeze({
  none: 'Ohne',
  sparkle: 'Glanz',
  snow: 'Schnee',
  confetti: 'Konfetti',
  fireworks: 'Feuerwerk',
  petals: 'Blüten',
  glow: 'Lichtspuren',
  hearts: 'Herzen',
  bubbles: 'Perlen',
  notes: 'Schulsterne',
  embers: 'Funken',
  checks: 'Rauten',
  eggs: 'Ostereier',
  bats: 'Fledermäuse',
  sunbeam: 'Sonnenlicht',
  flowers: 'Gänseblümchen',
  leaves: 'Herbstlaub'
});
function inList(key, choices) {
  expect(typeof key === 'string' && Object.hasOwn(choices, key));
}
function expect(ok) {
  if (!ok) throw new TypeError('Design prüfen. Eine Größe oder ein Element ist ungültig.');
}
function fields(value, names) {
  expect(value && typeof value === 'object' && !Array.isArray(value));
  expect(Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value, name)));
}
function string(value, max) {
  expect(
    typeof value === 'string' &&
      value.length <= max &&
      value.isWellFormed() &&
      !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)
  );
}
function id(value) {
  expect(typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value));
}
function color(value) {
  expect(typeof value === 'string' && /^#[a-f0-9]{6}$/i.test(value));
}
function between(n, min, max) {
  expect(Number.isFinite(n) && n >= min && n <= max);
}
const shared = ['id', 'type', 'x', 'y', 'w', 'h', 'angle', 'opacity', 'locked', 'hidden'];
export const qrPatterns = Object.freeze({square: 'Klassisch', rounded: 'Rund', dots: 'Punkte'});
export const qrDefaults = Object.freeze({link: '', qrInk: '#161631', qrPaper: '#ffffff', pattern: 'square'});
export const qrLinkLimit = 287;
export function qrLink(raw) {
  const value = typeof raw === 'string' ? raw.trim() : '';
  const invalid = () => {
    throw Error('Bitte eine öffentliche HTTPS-Adresse ohne Zugangsdaten eingeben.');
  };
  if (!value || value.length > 1024 || !value.isWellFormed() || /[\u0000-\u001f\u007f\\]/.test(value))
    invalid();
  const address = /^[a-z][a-z\d+.\-]*:/i.test(value) ? value : 'https://' + value;
  if (!/^https:\/\/[^/\s@?#]+(?:[/?#]|$)/i.test(address)) invalid();
  let parsed;
  try {
    parsed = new URL(address);
  } catch {
    invalid();
  }
  const {hostname, href, username, password, protocol} = parsed;
  if (
    protocol !== 'https:' ||
    username ||
    password ||
    !hostname.includes('.') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.localhost') ||
    /^\d+\.\d+\.\d+\.\d+$/.test(hostname) ||
    hostname.split('.').some(s => !s || s.length > 63 || s.startsWith('-') || s.endsWith('-'))
  )
    invalid();
  if (href.length > qrLinkLimit)
    throw Error('Bitte den Link auf höchstens ' + qrLinkLimit + ' Zeichen kürzen.');
  return href;
}
export function qrContrast(ink, paper) {
  const light = hex => {
    const [r, g, b] = [1, 3, 5].map(i => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  return (light(paper) + 0.05) / (light(ink) + 0.05);
}
export const chartTypes = Object.freeze({
  table: 'Tabelle',
  bars: 'Balken',
  columns: 'Säulen',
  line: 'Linie',
  area: 'Fläche',
  ring: 'Ring',
  pie: 'Kreis',
  stack: 'Anteile'
});
export const tableStyles = Object.freeze({band: 'Streifen', lines: 'Linien', box: 'Raster', cards: 'Karten'});
export const chartLimits = Object.freeze({rows: 17, columns: 6, length: 80, colors: 6});
// The label remains exactly as typed. Only a separate number drives the
// geometry. Currency, percent and short unit labels are plain text.
export function chartAmount(raw) {
  if (typeof raw !== 'string' || raw.length > chartLimits.length) return null;
  const match =
    /^(?:[€$£]\s*)?([+\-−]?(?:\d{1,3}(?:\.\d{3})+,\d+|\d+(?:[.,]\d+)?))(?:\s*(?:[%€$£‰°]|[\p{Letter}]{1,10}(?:\/[\p{Letter}]{1,6})?))?$/u.exec(
      raw.trim()
    );
  if (!match) return null;
  const token = match[1].replace('−', '-');
  const value = Number(token.includes(',') ? token.replaceAll('.', '').replace(',', '.') : token);
  if (!Number.isFinite(value) || Math.abs(value) > 1e12) return null;
  const unit = raw.trim().replace(match[1], '').trim();
  if (unit.length > 0 && /^[€$£].+/u.test(unit)) return null;
  return {value, unit};
}
export function chartNumber(raw) {
  return chartAmount(raw)?.value ?? null;
}
export function chartIssue({chart, cells}) {
  const {rows, columns, length} = chartLimits;
  if (!Array.isArray(cells) || cells.length < 2 || cells.length > rows)
    return 'Bitte eine Kopfzeile und 1 bis ' + (rows - 1) + ' Zeilen verwenden.';
  const count = cells[0]?.length;
  if (!Array.isArray(cells[0]) || count < 2 || count > columns)
    return 'Bitte 2 bis ' + columns + ' Spalten verwenden.';
  const circular = ['ring', 'pie', 'stack'].includes(chart);
  if (circular && count !== 2)
    return 'Für Anteile bitte genau zwei Spalten verwenden oder den Diagrammtyp wechseln.';
  if (circular && cells.length - 1 > chartLimits.colors)
    return 'Für Anteile bitte bis zu sechs Zeilen verwenden oder zu Balken wechseln.';
  let positive = false;
  const units = new Set();
  for (const [i, row] of cells.entries()) {
    if (!Array.isArray(row) || row.length !== count) return 'Spaltenzahl in Zeile ' + (i + 1) + ' prüfen.';
    for (const [j, value] of row.entries()) {
      if (
        typeof value !== 'string' ||
        !value.isWellFormed() ||
        value.length > length ||
        /[\u0000-\u001f\u007f]/.test(value)
      )
        return 'Bitte eine Textzeile mit bis zu ' + length + ' Zeichen pro Zelle verwenden.';
      if (i === 0 || j === 0 || chart === 'table') continue;
      const amount = chartAmount(value);
      if (amount === null) return 'Zahl in ' + String.fromCharCode(65 + j) + (i + 1) + ' prüfen.';
      const number = amount.value;
      if (amount.unit) units.add(amount.unit);
      if (units.size > 1) return 'Bitte eine gemeinsame Einheit für das Diagramm verwenden.';
      if (circular && number < 0) return 'Anteile dürfen nicht negativ sein.';
      if (number > 0) positive = true;
    }
  }
  if (circular && !positive) return 'Mindestens ein Anteil muss größer als 0 sein.';
  return '';
}
export const chartKeys = Object.freeze([
  'chart',
  'cells',
  'font',
  'swatches',
  'ink',
  'paper',
  'legend',
  'numbers',
  'tableStyle',
  'emphasis',
  'labelScale'
]);
function validateChart(item) {
  inList(item.chart, chartTypes);
  inList(item.tableStyle, tableStyles);
  inList(item.font, designFonts);
  expect(!chartIssue(item));
  expect(Array.isArray(item.swatches) && item.swatches.length === chartLimits.colors);
  for (const paint of item.swatches) color(paint);
  color(item.ink);
  if (item.paper !== 'transparent') color(item.paper);
  for (const key of ['legend', 'numbers']) expect(typeof item[key] === 'boolean');
  expect(Number.isInteger(item.emphasis));
  between(item.emphasis, 0, item.cells.length - 1);
  between(item.labelScale, 0.65, 1.5);
}

const types = {
  chart: [...shared, ...chartKeys],
  blank: [...shared],
  qr: [...shared, 'link', 'qrInk', 'qrPaper', 'pattern'],
  text: [
    ...shared,
    'text',
    'font',
    'size',
    'color',
    'bold',
    'italic',
    'underline',
    'strike',
    'align',
    'leading',
    'tracking',
    'effect',
    'accent',
    'marks'
  ],
  photo: [
    ...shared,
    'source',
    'radius',
    'fit',
    'zoom',
    'panX',
    'panY',
    'flip',
    'brightness',
    'contrast',
    'saturation'
  ],
  shape: [...shared, 'shape', 'color', 'radius', 'outline']
};
function checkMarks(item) {
  expect(Array.isArray(item.marks) && item.marks.length <= 100);
  let end = 0;
  for (const mark of item.marks) {
    fields(mark, ['from', 'to', 'style']);
    expect(
      Number.isInteger(mark.from) &&
        Number.isInteger(mark.to) &&
        mark.from >= end &&
        mark.to > mark.from &&
        mark.to <= item.text.length
    );
    end = mark.to;
    expect(mark.style && typeof mark.style === 'object' && !Array.isArray(mark.style));
    for (const [name, value] of Object.entries(mark.style)) {
      if (name === 'color' || name === 'highlight') color(value);
      else if (name === 'font') expect(typeof value === 'string' && Object.hasOwn(designFonts, value));
      else if (name === 'scale') between(value, 0.1, 10);
      else if (name === 'script') expect(['super', 'sub'].includes(value));
      else expect(['bold', 'italic', 'strike', 'underline'].includes(name) && typeof value === 'boolean');
    }
  }
}
function validateGradient(fill) {
  fields(fill, ['kind', 'axis', 'stops']);
  expect(['linear', 'radial', 'conic'].includes(fill.kind));
  expect(Array.isArray(fill.axis) && fill.axis.length === 4);
  for (const n of fill.axis) expect(Number.isInteger(n) && n >= 0 && n <= 1000);
  const [x, y, u, v] = fill.axis;
  expect(Math.hypot(u - x, v - y) >= 12);
  const {stops} = fill;
  expect(Array.isArray(stops) && stops.length >= 2 && stops.length <= 5);
  let last = -1;
  for (const stop of stops) {
    fields(stop, ['color', 'at', 'opacity']);
    color(stop.color);
    expect(Number.isInteger(stop.at) && stop.at > last && stop.at <= 100);
    expect(Number.isInteger(stop.opacity) && stop.opacity >= 0 && stop.opacity <= 100);
    last = stop.at;
  }
  expect(stops[0].at === 0 && last === 100);
}

// Compact, page-relative coordinates keep paths independent of export size.
export const keyframeLimit = 24;
export const keyframeCurves = Object.freeze({
  smooth: 'Sanft',
  even: 'Gleichmäßig',
  in: 'Beschleunigen',
  out: 'Abbremsen',
  hold: 'Halten',
  bounce: 'Federn'
});
function checkKeyframes(value) {
  fields(value, ['points', 'group']);
  expect(typeof value.group === 'boolean');
  const list = value.points;
  expect(Array.isArray(list) && list.length > 0 && list.length <= keyframeLimit);
  let previous = -1;
  for (const point of list) {
    fields(point, ['at', 'x', 'y', 'scale', 'angle', 'opacity', 'ease']);
    for (const key of ['at', 'x', 'y', 'scale', 'angle', 'opacity']) expect(Number.isInteger(point[key]));
    between(point.at, previous + 1, 10000);
    previous = point.at;
    between(point.x, -20000, 20000);
    between(point.y, -20000, 20000);
    between(point.angle, -720, 720);
    between(point.scale, 5, 500);
    between(point.opacity, 0, 100);
    inList(point.ease, keyframeCurves);
  }
}
// Clockwise corners in photo space. Reject folded, degenerate and
// razor-thin patches before calculating the projective transform.
export function validCorners(points) {
  if (
    !Array.isArray(points) ||
    points.length !== 8 ||
    !Array.from(points).every(n => Number.isInteger(n) && n >= 0 && n <= 10000)
  )
    return false;
  for (let i = 0; i < 8; i += 2) {
    const j = (i + 2) % 8,
      k = (i + 4) % 8;
    const ax = points[j] - points[i],
      ay = points[j + 1] - points[i + 1];
    const bx = points[k] - points[j],
      by = points[k + 1] - points[j + 1];
    if (ax * by - ay * bx < 100000 || ax * ax + ay * ay < 10000) return false;
  }
  return true;
}
function checkTravel(path) {
  fields(path, ['points', 'smooth', 'pace', 'trip', 'orient', 'spin', 'zoom', 'group']);
  expect(['once', 'back', 'loop'].includes(path.trip));
  expect(['even', 'ease', 'in', 'out'].includes(path.pace));
  for (const k of ['smooth', 'orient', 'group']) expect(typeof path[k] === 'boolean');
  expect(Number.isInteger(path.zoom) && Number.isInteger(path.spin));
  between(path.zoom, 25, 300);
  between(path.spin, -720, 720);
  const pts = path.points;
  expect(Array.isArray(pts) && pts.length >= 4 && pts.length <= 128 && pts.length % 2 === 0);
  for (let i = 0; i < pts.length; i += 2) {
    for (const n of [pts[i], pts[i + 1]]) expect(Number.isInteger(n) && Math.abs(n) <= 15000);
    if (i) expect(pts[i] !== pts[i - 2] || pts[i + 1] !== pts[i - 1]);
  }
}

// Optional, allowlisted properties keep existing schema 1 designs editable.
// Normalised cubic positions only. SVG, markup, styles and URLs never enter
// a design. The same bounds apply to imported graphics and hand-drawn paths.
export const vectorLimits = Object.freeze({paths: 256, knots: 2048, precision: 10000});
function checkVector(vector) {
  fields(vector, ['paths', 'rule', 'cap', 'join', 'thickness']);
  const {paths, rule, cap, join, thickness} = vector;
  expect(['nonzero', 'evenodd'].includes(rule));
  expect(['round', 'square', 'butt'].includes(cap));
  expect(['round', 'bevel', 'miter'].includes(join));
  expect(Number.isInteger(thickness));
  between(thickness, 1, 10000);
  expect(Array.isArray(paths) && paths.length >= 1 && paths.length <= vectorLimits.paths);
  let n = 0;
  for (const path of paths) {
    fields(path, ['closed', 'knots']);
    expect(typeof path.closed === 'boolean');
    const k = path.knots;
    expect(Array.isArray(k) && k.length >= 12 && k.length % 6 === 0);
    n += k.length / 6;
    expect(n <= vectorLimits.knots);
    for (let i = 0; i < k.length; i++) {
      expect(Number.isInteger(k[i]));
      if (i % 6 < 2) between(k[i], 0, vectorLimits.precision);
      else between(k[i], -4 * vectorLimits.precision, 5 * vectorLimits.precision);
    }
  }
}
function layerOptions(item, keys) {
  const optional = (name, validate) => {
    if (!Object.hasOwn(item, name)) return;
    validate(item[name]);
    keys.push(name);
  };
  const number = (name, min, max) => optional(name, value => between(value, min, max));
  const choice = (name, options) =>
    optional(name, value => expect(typeof value === 'string' && Object.hasOwn(options, value)));
  if (item.type !== 'blank')
    optional('motion', value => {
      const base = ['effect', 'start', 'end', 'exit'];
      if (value && Object.hasOwn(value, 'path')) {
        base.push('path');
        checkTravel(value.path);
      }
      if (value && Object.hasOwn(value, 'keys')) {
        base.push('keys');
        checkKeyframes(value.keys);
      }
      fields(value, base);
      inList(value.effect, motionEffects);
      expect(['none', 'fade', 'lift', 'shrink'].includes(value.exit));
      if (value.effect === 'type' || value.effect === 'strike') expect(item.type === 'text');
      if (value.effect === 'trace') expect(item.type === 'shape' && item.shape === 'ink');
      expect(Number.isInteger(value.start) && Number.isInteger(value.end));
      between(value.start, 0, 950);
      between(value.end, value.start + 50, 1000);
    });
  if (item.type !== 'blank') choice('blend', designBlends);
  optional('label', value => {
    string(value, designLimits.layerName);
    expect(value.trim() && !/[\t\r\n\u2028\u2029]/.test(value));
  });
  if ((item.type === 'shape' && item.shape !== 'ink') || (item.type === 'text' && item.effect === 'gradient'))
    optional('gradient', validateGradient);
  if (item.type === 'shape' && item.shape === 'vector') {
    expect(Object.hasOwn(item, 'vector'));
    optional('vector', checkVector);
  } else if (item.type === 'shape' && item.shape === 'ink') {
    // Compact normalized coordinates, not arbitrary paths or render commands.
    expect(Object.hasOwn(item, 'stroke'));
    optional('stroke', stroke => {
      fields(stroke, ['brush', 'width', 'smooth', 'points']);
      const {brush, width, smooth, points} = stroke;
      expect(typeof brush === 'string' && Object.hasOwn(designBrushes, brush));
      expect(Number.isInteger(width));
      between(width, 1, 100000);
      expect(typeof smooth === 'boolean');
      expect(
        Array.isArray(points) &&
          points.length >= 2 &&
          points.length <= strokePoints * 2 &&
          points.length % 2 === 0
      );
      for (const n of points) {
        expect(Number.isInteger(n));
        between(n, 0, 10000);
      }
    });
  } else if (item.type === 'text') {
    number('weight', 100, 1000);
    number('bend', -180, 180);
    optional('letterPath', value => {
      fields(value, ['points', 'smooth', 'trip', 'upright', 'distributed', 'reverse', 'offset']);
      const {points, trip, offset} = value;
      expect(['once', 'loop'].includes(trip));
      for (const field of ['smooth', 'upright', 'distributed', 'reverse'])
        expect(typeof value[field] === 'boolean');
      expect(Number.isInteger(offset));
      between(offset, 0, 1000);
      expect(
        Array.isArray(points) &&
          points.length >= (trip === 'loop' ? 6 : 4) &&
          points.length <= 128 &&
          points.length % 2 === 0
      );
      for (let i = 0; i < points.length; i++) {
        expect(Number.isInteger(points[i]));
        between(points[i], 0, 10000);
        if (i >= 2 && i % 2 === 0) expect(points[i] !== points[i - 2] || points[i + 1] !== points[i - 1]);
      }
      if (trip === 'loop') expect(points[0] !== points.at(-2) || points[1] !== points.at(-1));
    });
    number('strength', 0, 2.5);
    optional('autoHeight', value => expect(typeof value === 'boolean'));
    optional('valign', v => expect(['top', 'middle', 'bottom'].includes(v)));
  } else if (item.type === 'photo') {
    optional('surface', value => {
      fields(value, ['width', 'height', 'corners', 'aspect', 'curve', 'wrap', 'shade', 'radius', 'ink']);
      const {width, height, corners, aspect, curve, wrap, shade, radius, ink} = value;
      expect([width, height, aspect, curve, wrap, shade, radius].every(Number.isInteger));
      expect(formatFor({id: 'custom', width, height}) && validCorners(corners) && typeof ink === 'boolean');
      between(aspect, 1000, 60000);
      between(curve, -45, 45);
      between(wrap, 0, 95);
      between(shade, 0, 100);
      between(radius, 0, 49);
    });
    optional('projection', value => {
      const imprint = Object.hasOwn(value ?? {}, 'imprint');
      fields(value, ['corners', 'curve', 'wrap', 'shade', ...(imprint ? ['imprint'] : [])]);
      if (imprint) {
        const display = Object.hasOwn(value.imprint ?? {}, 'display');
        fields(value.imprint, ['aspect', 'scale', 'stretch', ...(display ? ['display'] : [])]);
        if (display) color(value.imprint.display);
        const {aspect, scale, stretch} = value.imprint;
        expect(Number.isInteger(aspect) && Number.isInteger(scale) && typeof stretch === 'boolean');
        between(aspect, 100, 100000);
        between(scale, 10, 250);
      }
      expect(validCorners(value.corners));
      for (const name of ['curve', 'wrap', 'shade']) expect(Number.isInteger(value[name]));
      between(value.curve, -45, 45);
      between(value.wrap, 0, 95);
      between(value.shade, 0, 100);
    });
    optional('panorama', value => {
      fields(value, ['part', 'count']);
      expect(Number.isInteger(value.part) && Number.isInteger(value.count));
      between(value.count, 2, designLimits.pages);
      between(value.part, 0, value.count - 1);
    });
    optional('recolor', value => {
      fields(value, ['isolate', 'spots']);
      expect(
        typeof value.isolate === 'boolean' &&
          Array.isArray(value.spots) &&
          value.spots.length >= 1 &&
          value.spots.length <= 5
      );
      const colors = new Set();
      for (const spot of value.spots) {
        fields(spot, ['from', 'to', 'range', 'strength']);
        color(spot.from);
        color(spot.to);
        expect(!colors.has(spot.from.toLowerCase()));
        colors.add(spot.from.toLowerCase());
        expect(Number.isInteger(spot.range) && Number.isInteger(spot.strength));
        between(spot.range, 1, 100);
        between(spot.strength, 0, 100);
      }
    });
    optional('matte', v => expect(['light', 'dark'].includes(v)));
    optional('flipY', v => expect(typeof v === 'boolean'));
    choice('frame', photoFrames);
    choice('filter', photoFilters);
    number('intensity', 0, 1);
    number('tilt', -180, 180);
    number('temperature', -1, 1);
    number('hue', -180, 180);
    number('vignette', 0, 1);
    number('blur', 0, 1);
    number('border', 0, 0.15);
    optional('edgeColor', color);
    choice('shadowStyle', photoShadows);
    for (const name of ['shadowColor', 'duoLow', 'duoHigh', 'shadeColor']) optional(name, color);
    expect(Object.hasOwn(item, 'duoLow') === Object.hasOwn(item, 'duoHigh'));
    for (const name of [
      'shadowOpacity',
      'shadowBlur',
      'shadowDistance',
      'shadowWidth',
      'duoMix',
      'shadeDepth',
      'shadeAmount'
    ])
      number(name, 0, 1);
    number('shadowAngle', -180, 180);
    number('shadeAngle', -180, 180);
    optional('grid', grid => {
      fields(grid, ['id', 'layout', 'slot', 'gap', 'inset']);
      id(grid.id);
      expect(typeof grid.layout === 'string' && Object.hasOwn(collageLayouts, grid.layout));
      expect(Number.isInteger(grid.slot));
      between(grid.slot, 0, collageLayouts[grid.layout] - 1);
      between(grid.gap, 0, 5);
      between(grid.inset, 0, 12);
    });
  }
}
function validateSource(source, media) {
  string(source, 106);
  if (source.startsWith('art:')) {
    expect(Object.hasOwn(designArtwork, source.slice(4)));
    return;
  }
  expect(source.startsWith('media:'));
  const key = source.slice(6);
  id(key);
  media.add(key);
}
function validateLayer(item, media) {
  expect(typeof item?.type === 'string' && Object.hasOwn(types, item.type));
  const keys = [...types[item.type]];
  layerOptions(item, keys);
  if (Object.hasOwn(item, 'photoFill')) {
    keys.push('photoFill');
    expect(!item.gradient);
    expect(
      (item.type === 'shape' && item.shape !== 'ink') ||
        (item.type === 'text' && !['hollow', 'gradient'].includes(item.effect))
    );
    fields(item.photoFill, ['source', 'panX', 'panY', 'zoom', 'flip']);
    const {source, panX, panY, zoom, flip} = item.photoFill;
    validateSource(source, media);
    between(panX, 0, 1);
    between(panY, 0, 1);
    between(zoom, 1, 6);
    expect(typeof flip === 'boolean');
  }
  if (Object.hasOwn(item, 'group')) {
    keys.push('group');
    id(item.group);
  }
  fields(item, keys);
  id(item.id);
  for (const name of ['x', 'y']) between(item[name], -16384, 16384);
  for (const name of ['w', 'h']) between(item[name], 1, 16384);
  between(item.angle, -180, 180);
  between(item.opacity, 0, 1);
  expect(typeof item.locked === 'boolean' && typeof item.hidden === 'boolean');
  if (item.type === 'blank') return;
  if (item.type === 'chart') return validateChart(item);
  if (item.type === 'qr') {
    string(item.link, qrLinkLimit);
    if (item.link) {
      let normalized;
      try {
        normalized = qrLink(item.link);
      } catch {
        expect(false);
      }
      expect(normalized === item.link);
    }
    color(item.qrInk);
    color(item.qrPaper);
    expect(qrContrast(item.qrInk, item.qrPaper) >= 5);
    inList(item.pattern, qrPatterns);
    return;
  }
  if (item.type === 'text') {
    color(item.color);
    string(item.text, designLimits.text);
    expect(typeof item.font === 'string' && Object.hasOwn(designFonts, item.font));
    expect(['left', 'center', 'right'].includes(item.align));
    for (const key of ['bold', 'italic', 'strike', 'underline']) expect(typeof item[key] === 'boolean');
    expect(typeof item.effect === 'string' && Object.hasOwn(textEffects, item.effect));
    color(item.accent);
    checkMarks(item);
    between(item.size, 1, 4096);
    between(item.leading, 0.75, 2);
    between(item.tracking, -0.1, 0.5);
    return;
  }
  between(item.radius, 0, 50);
  if (item.type === 'shape') {
    color(item.color);
    expect(
      typeof item.shape === 'string' &&
        (item.shape === 'ink' || item.shape === 'vector' || Object.hasOwn(designShapes, item.shape))
    );
    expect(typeof item.outline === 'boolean');
    return;
  }
  expect(['cover', 'contain'].includes(item.fit) && typeof item.flip === 'boolean');
  between(item.zoom, 1, 5);
  between(item.panX, 0, 1);
  between(item.panY, 0, 1);
  between(item.brightness, 0, 2);
  between(item.contrast, 0, 2);
  between(item.saturation, 0, 2);
  validateSource(item.source, media);
}

// A layer can have an editable caption and a different editable image.
// Colons are excluded from layer IDs, so these two addresses never collide.
export const fillField = key => 'fill:' + key;
export const fieldLayer = key => (typeof key === 'string' && key.startsWith('fill:') ? key.slice(5) : key);
// Quick fields are local references to editable layers of this master.
// Never follow paths, share references between users or silently rewrite locked artwork.
function validatePrompts({prompts, pages}) {
  expect(Array.isArray(prompts) && prompts.length <= designLimits.prompts);
  const seen = new Set();
  for (const prompt of prompts) {
    fields(prompt, ['label', 'targets']);
    string(prompt.label, designLimits.layerName);
    expect(prompt.label.trim() && !/[\r\n]/.test(prompt.label));
    expect(
      Array.isArray(prompt.targets) && prompt.targets.length && prompt.targets.length <= designLimits.total
    );
    let first;
    for (const target of prompt.targets) {
      expect(Array.isArray(target) && target.length === 2);
      const [i, key] = target;
      expect(Number.isInteger(i) && i >= 0 && i < pages.length);
      const layerKey = fieldLayer(key);
      id(layerKey);
      const ref = i + ':' + key;
      expect(!seen.has(ref));
      seen.add(ref);
      const item = pages[i].layers.find(l => l.id === layerKey);
      expect(item && !item.locked && !item.hidden && item.opacity > 0);
      const l = key === layerKey ? item : {type: 'fill', source: item.photoFill?.source};
      if (key !== layerKey) expect(l.source);
      else expect(['text', 'photo', 'qr'].includes(item.type));
      if (first)
        expect(
          first.type === l.type &&
            (l.type === 'text'
              ? first.text === l.text
              : l.type === 'qr'
                ? first.link === l.link
                : first.source === l.source)
        );
      else first = l;
    }
  }
}

export function inspectDesign(data) {
  const typed = Object.hasOwn(data ?? {}, 'kind');
  const element = typed && data.kind === 'element';
  const master = typed && data.kind === 'template';
  const scene = typed && data.kind === 'scene';
  fields(data, [
    'schema',
    'name',
    'size',
    'pages',
    ...(typed ? ['kind'] : []),
    ...(master ? ['prompts'] : [])
  ]);
  if (typed) expect(element || master || scene);
  expect(data.schema === 1);
  string(data.name, 90);
  expect(data.name.trim() && !/[\r\n]/.test(data.name));
  fields(data.size, ['id', 'width', 'height']);
  expect(formatFor(data.size));
  expect(Array.isArray(data.pages) && data.pages.length >= 1 && data.pages.length <= designLimits.pages);
  if (element) {
    const page = data.pages[0];
    expect(
      data.pages.length === 1 &&
        data.size.id === 'custom' &&
        page?.background === 'transparent' &&
        page.template === 'blank'
    );
    expect(!Object.hasOwn(page, 'style') && Array.isArray(page.layers) && page.layers.length > 0);
    expect(
      page.layers.every(
        l =>
          l &&
          !l.hidden &&
          !l.locked &&
          l.opacity > 0 &&
          l.type !== 'blank' &&
          (l.type !== 'text' || (typeof l.text === 'string' && l.text.trim()))
      )
    );
  }
  const media = new Set();
  let total = 0;
  for (const page of data.pages) {
    const keys = ['background', 'layers', 'alt', 'template'];
    if (page && Object.hasOwn(page, 'motion')) {
      expect(!element);
      keys.push('motion');
      fields(page.motion, ['look', 'frames', 'transition', 'overlay']);
      const {look, frames, transition, overlay} = page.motion;
      if (typeof look !== 'string' || !Object.hasOwn(motionCampaigns, look)) inList(look, motionLooks);
      inList(transition, motionTransitions);
      inList(overlay, motionOverlays);
      expect(Number.isInteger(frames) && frames % 5 === 0);
      between(frames, 25, 300);
    }
    if (page && Object.hasOwn(page, 'guides')) {
      expect(!element);
      keys.push('guides');
      fields(page.guides, ['x', 'y', 'locked']);
      const {x, y, locked} = page.guides;
      expect(typeof locked === 'boolean');
      for (const marks of [x, y]) {
        expect(Array.isArray(marks) && marks.length <= designLimits.guides);
        let last = 0;
        for (const v of marks) {
          expect(Number.isInteger(v) && v > last && v < 1000000);
          last = v;
        }
      }
      expect(x.length + y.length > 0);
    }
    if (page && Object.hasOwn(page, 'gradient')) {
      expect(!element && page.background !== 'transparent');
      keys.push('gradient');
      validateGradient(page.gradient);
    }
    if (page && Object.hasOwn(page, 'style')) {
      keys.push('style');
      fields(page.style, ['colors', 'fonts']);
      const {colors, fonts} = page.style;
      expect(Array.isArray(colors) && [0, 5].includes(colors.length));
      expect(Array.isArray(fonts) && [0, 2, 3].includes(fonts.length));
      expect(colors.length || fonts.length);
      for (const value of colors) color(value);
      for (const font of fonts) expect(typeof font === 'string' && Object.hasOwn(designFonts, font));
    }
    fields(page, keys);
    if (page.background !== 'transparent') color(page.background);
    string(page.alt, 500);
    id(page.template);
    expect(Array.isArray(page.layers) && page.layers.length <= designLimits.layers);
    total += page.layers.length;
    expect(total <= designLimits.total);
    const ids = new Set();
    for (const item of page.layers) {
      validateLayer(item, media);
      expect(!ids.has(item.id));
      ids.add(item.id);
    }
  }
  if (scene) {
    const page = data.pages[0],
      background = page.layers[0];
    expect(data.pages.length === 1 && data.size.id === 'custom' && data.name.length <= 60);
    expect(
      page.template === 'mockup' &&
        page.layers.length === 1 &&
        background.type === 'photo' &&
        background.id === 'mockup-scene'
    );
    expect(
      background.source.startsWith('media:') &&
        background.surface?.width === data.size.width &&
        background.surface.height === data.size.height
    );
    expect(
      !background.hidden &&
        background.locked &&
        background.opacity === 1 &&
        background.x === 0 &&
        background.y === 0 &&
        background.w === data.size.width &&
        background.h === data.size.height
    );
  }
  if (master) validatePrompts(data);
  if (new TextEncoder().encode(JSON.stringify(data)).length > designLimits.bytes) {
    throw new TypeError('Das Design ist zu groß. Bitte weniger Elemente verwenden.');
  }
  return [...media];
}
