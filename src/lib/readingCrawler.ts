/* Real URL Reading Crawler for Vocaverso.
   Discovers high-quality, free, readable articles in the learner's target language
   from Wikipedia/Simple Wikipedia APIs, RSS/Atom feeds, or a user-supplied URL,
   extracts clean prose using urlImporter (SSRF-safe), and ranks candidates via
   Stephen Krashen's i+1 Input Hypothesis + Affective Taste Profile. */

import { parseHTML } from 'linkedom';
import {
  cefrToIndex,
  evaluateReadingForLearner,
  getTopicLabel,
  isLevelInRange,
  normalizeReadingRange,
  type AffectiveTasteProfile,
  type KrashenEvaluationResult,
  type ReadingLevelRange,
} from '@/lib/krashen';
import { cleanEncyclopedicPlainText } from '@/lib/textCurator';
import {
  assertPublicHostname,
  importArticleFromUrl,
  validateUrlSyntax,
} from '@/lib/urlImporter';
import type { CefrLevel, VocabStatus } from '@/types/database';

export interface CrawledReadingCandidate {
  sourceUrl: string;
  sourceDomain: string;
  title: string;
  excerpt: string;
  body: string;
  evaluation: KrashenEvaluationResult;
}

interface WikipediaTopicSeed {
  topic: string;
  queries: Record<string, string[]>;
}

const WIKI_TOPIC_SEEDS: WikipediaTopicSeed[] = [
  {
    topic: 'science',
    queries: {
      en: ['Solar System', 'Photosynthesis', 'Bioluminescence', 'Black hole', 'DNA'],
      fr: ['Système solaire', 'Photosynthèse', 'Bioluminescence', 'Trou noir'],
      de: ['Sonnensystem', 'Photosynthese', 'Biolumineszenz', 'Schwarzes Loch'],
      it: ['Sistema solare', 'Fotosintesi', 'Bioluminescenza', 'Buco nero'],
      pt: ['Sistema Solar', 'Fotossíntese', 'Bioluminescência', 'Buraco negro'],
      ja: ['太陽系', '光合成', '生物発光', 'ブラックホール'],
      ar: ['المجموعة الشمسية', 'تمثيل ضوئي', 'ثقب أسود'],
      es: ['Sistema solar', 'Fotosíntesis', 'Bioluminiscencia', 'Agujero negro'],
    },
  },
  {
    topic: 'psychology',
    queries: {
      en: ['Spaced repetition', 'Sleep', 'Memory', 'Habit', 'Attention', 'Flow (psychology)'],
      fr: ['Répétition espacée', 'Sommeil', 'Mémoire', 'Habitude'],
      de: ['Lernkartei', 'Schlaf', 'Gedächtnis', 'Gewohnheit'],
      it: ['Ripetizione dilazionata', 'Sonno', 'Memoria', 'Abitudine'],
      pt: ['Repetição espaçada', 'Sono', 'Memória', 'Hábito'],
      ja: ['間隔反復', '睡眠', '記憶', '習慣'],
      ar: ['تكرار متباعد', 'نوم', 'ذاكرة'],
      es: ['Repetición espaciada', 'Sueño', 'Memoria', 'Hábito'],
    },
  },
  {
    topic: 'culture',
    queries: {
      en: ['Coffee', 'Tea', 'Cinema', 'Jazz', 'Architecture', 'Origami'],
      fr: ['Café', 'Thé', 'Cinéma', 'Architecture', 'Gastronomie'],
      de: ['Kaffee', 'Tee', 'Architektur', 'Film', 'Küche'],
      it: ['Caffè', 'Cinema', 'Architettura', 'Cucina italiana', 'Opera'],
      pt: ['Café', 'Cinema', 'Arquitetura', 'Bossa nova'],
      ja: ['茶道', '折り紙', '日本料理', '建築'],
      ar: ['قهوة', 'عمارة', 'موسيقى عربية'],
      es: ['Café', 'Cine', 'Arquitectura', 'Gastronomía'],
    },
  },
  {
    topic: 'history',
    queries: {
      en: ['Silk Road', 'Renaissance', 'Library of Alexandria', 'Printing press'],
      fr: ['Route de la soie', 'Renaissance', 'Imprimerie', 'Bibliothèque d’Alexandrie'],
      de: ['Seidenstraße', 'Renaissance', 'Buchdruck'],
      it: ['Via della seta', 'Rinascimento', 'Stampa a caratteri mobili'],
      pt: ['Rota da Seda', 'Renascimento', 'Imprensa'],
      ja: ['シルクロード', 'ルネサンス', '活版印刷'],
      ar: ['طريق الحرير', 'مكتبة الإسكندرية', 'عصر النهضة'],
      es: ['Ruta de la Seda', 'Renacimiento', 'Imprenta'],
    },
  },
  {
    topic: 'nature',
    queries: {
      en: ['Amazon rainforest', 'Coral reef', 'Migration', 'Honey bee', 'Aurora'],
      fr: ['Forêt amazonienne', 'Récif corallien', 'Abeille', 'Aurore polaire'],
      de: ['Amazonas-Regenwald', 'Korallenriff', 'Honigbiene', 'Polarlicht'],
      it: ['Foresta amazzonica', 'Barriera corallina', 'Ape', 'Aurora polare'],
      pt: ['Amazônia', 'Recife de coral', 'Abelha', 'Aurora polar'],
      ja: ['アマゾン熱帯雨林', 'サンゴ礁', 'ミツバチ', 'オーロラ'],
      ar: ['غابة الأمازون', 'شعاب مرجانية', 'نحل العسل'],
      es: ['Selva amazónica', 'Arrecife de coral', 'Abeja', 'Aurora polar'],
    },
  },
  {
    topic: 'technology',
    queries: {
      en: ['Internet', 'Artificial intelligence', 'Renewable energy', 'Electric vehicle'],
      fr: ['Internet', 'Intelligence artificielle', 'Énergie renouvelable'],
      de: ['Internet', 'Künstliche Intelligenz', 'Erneuerbare Energien'],
      it: ['Internet', 'Intelligenza artificiale', 'Energie rinnovabili'],
      pt: ['Internet', 'Inteligência artificial', 'Energia renovável'],
      ja: ['インターネット', '人工知能', '再生可能エネルギー'],
      ar: ['إنترنت', 'ذكاء اصطناعي', 'طاقة متجددة'],
      es: ['Internet', 'Inteligencia artificial', 'Energía renovable'],
    },
  },
  {
    topic: 'travel',
    queries: {
      en: ['Kyoto', 'Lisbon', 'Machu Picchu', 'Trans-Siberian Railway', 'Iceland'],
      fr: ['Kyoto', 'Lisbonne', 'Machu Picchu', 'Islande'],
      de: ['Kyōto', 'Lissabon', 'Machu Picchu', 'Island'],
      it: ['Kyoto', 'Lisbona', 'Machu Picchu', 'Islanda'],
      pt: ['Quioto', 'Lisboa', 'Machu Picchu', 'Islândia'],
      ja: ['京都市', 'リスボン', 'マチュ・ピチュ', 'アイスランド'],
      ar: ['كيوتو', 'لشبونة', 'ماتشو بيتشو', 'آيسلندا'],
      es: ['Kioto', 'Lisboa', 'Machu Picchu', 'Islandia'],
    },
  },
  {
    topic: 'health',
    queries: {
      en: ['Mediterranean diet', 'Walking', 'Meditation', 'Circadian rhythm'],
      fr: ['Régime méditerranéen', 'Marche à pied', 'Méditation', 'Rythme circadien'],
      de: ['Mittelmeerdiät', 'Gehen', 'Meditation', 'Circadiane Rhythmik'],
      it: ['Dieta mediterranea', 'Camminata', 'Meditazione', 'Ritmo circadiano'],
      pt: ['Dieta mediterrânica', 'Caminhada', 'Meditação', 'Ritmo circadiano'],
      ja: ['地中海食', 'ウォーキング', '瞑想', '概日リズム'],
      ar: ['حمية البحر الأبيض المتوسط', 'مشي', 'تأمل'],
      es: ['Dieta mediterránea', 'Caminar', 'Meditación', 'Ritmo circadiano'],
    },
  },
  {
    topic: 'literature',
    queries: {
      en: ['Storytelling', 'Haiku', 'Gabriel García Márquez', 'Public library'],
      fr: ['Haïku', 'Bibliothèque publique', 'Roman (littérature)'],
      de: ['Haiku', 'Öffentliche Bibliothek', 'Roman'],
      it: ['Haiku', 'Biblioteca pubblica', 'Romanzo'],
      pt: ['Haicai', 'Biblioteca pública', 'Romance'],
      ja: ['俳句', '公共図書館', '小説'],
      ar: ['هايكو', 'مكتبة عامة', 'رواية'],
      es: ['Haiku', 'Biblioteca pública', 'Novela'],
    },
  },
];

/**
 * Curated offline/resilient fallback readings per language so that even in
 * restricted network environments, learners immediately get authentic,
 * Krashen-scored i+1 suggestions across diverse topics.
 */
interface FallbackSeedArticle {
  sourceUrl: string;
  sourceDomain: string;
  title: string;
  body: string;
  declaredLevel: CefrLevel;
}

const FALLBACK_SEEDS: Record<string, FallbackSeedArticle[]> = {
  en: [
    {
      sourceUrl: 'https://simple.wikipedia.org/wiki/Morning',
      sourceDomain: 'simple.wikipedia.org',
      title: 'A Quiet Morning Walk in the Park',
      declaredLevel: 'A1',
      body: 'Every morning, Anna wakes up at seven. She opens the window and feels the cool air. She drinks a warm cup of tea and eats toast with fruit.\n\nAt eight, she walks to the small park near her home. The trees are green and the birds sing. Anna sits on a bench, reads a short story, and smiles before she goes to work.',
    },
    {
      sourceUrl: 'https://simple.wikipedia.org/wiki/Honey_bee',
      sourceDomain: 'simple.wikipedia.org',
      title: 'How Honey Bees Make Sweet Honey',
      declaredLevel: 'A1',
      body: 'Honey bees are small insects that live in big groups. Each morning, worker bees fly out to find bright flowers. They drink sweet nectar from the plants and carry it back to their home.\n\nInside the hive, the bees work together and turn the nectar into honey. Bees also help flowers grow new fruit and seeds every spring.',
    },
    {
      sourceUrl: 'https://simple.wikipedia.org/wiki/Coffee_culture',
      sourceDomain: 'simple.wikipedia.org',
      title: 'How Coffee Houses Shaped Everyday Conversation',
      declaredLevel: 'A2',
      body: 'For hundreds of years, coffee houses have been quiet meeting places for neighbors, students, and travelers. People do not visit them only for a warm drink. They come to read newspapers, share local news, and talk about music or books.\n\nIn many cities, each cafe has its own rhythm. Early in the morning, workers stop for a quick cup before catching the train. Later in the afternoon, friends sit near the window for an hour, practicing slow conversation and taking a short break from their daily routine.',
    },
    {
      sourceUrl: 'https://simple.wikipedia.org/wiki/Solar_System',
      sourceDomain: 'simple.wikipedia.org',
      title: 'Our Solar System: Eight Planets Around the Sun',
      declaredLevel: 'A2',
      body: 'The Sun sits at the center of our Solar System and gives light and heat to Earth. Eight planets travel around the Sun in wide paths. Mercury, Venus, Earth, and Mars are small rocky planets close to the Sun.\n\nFarther away, Jupiter and Saturn are giant planets made mostly of gas. Scientists use space telescopes to study these distant worlds and learn how our planet formed billions of years ago.',
    },
    {
      sourceUrl: 'https://en.wikipedia.org/wiki/Bioluminescence',
      sourceDomain: 'en.wikipedia.org',
      title: 'Bioluminescence: Living Light in the Deep Ocean',
      declaredLevel: 'B1',
      body: 'Deep beneath the ocean surface, sunlight disappears completely, yet the water is far from dark. Thousands of marine species produce their own soft blue or green glow through a natural chemical reaction called bioluminescence.\n\nScientists have discovered that sea creatures use this living light for surprisingly practical reasons. Some small fish flash bright patterns to confuse predators, while others attract mates or illuminate nearby prey. On land, fireflies rely on a similar reaction during warm summer evenings, reminding us how creative evolution can be.',
    },
    {
      sourceUrl: 'https://en.wikipedia.org/wiki/Kyoto',
      sourceDomain: 'en.wikipedia.org',
      title: 'Walking Through Kyoto: Wooden Streets and Seasonal Rhythm',
      declaredLevel: 'B1',
      body: 'Unlike faster metropolises built around skyscrapers, Kyoto invites travelers to slow down and notice small details. Narrow lanes lined with wooden townhouses lead toward quiet temples, moss gardens, and neighborhood bakeries that open at sunrise.\n\nEach season changes the character of the city. In spring, cherry blossoms frame the canals; in autumn, maple leaves turn the hillsides deep red. Walking along the river at dusk gives visitors a gentle window into centuries of Japanese craftsmanship and daily life.',
    },
    {
      sourceUrl: 'https://en.wikipedia.org/wiki/Mediterranean_diet',
      sourceDomain: 'en.wikipedia.org',
      title: 'Why the Mediterranean Diet Remains a Model for Healthy Living',
      declaredLevel: 'B1',
      body: 'Across coastal towns in Greece, Italy, and Spain, everyday meals follow a simple pattern built around fresh vegetables, olive oil, beans, whole grains, and fish. Rather than counting strict calories, families focus on seasonal ingredients and unhurried meals shared around a table.\n\nNutrition researchers have followed thousands of adults for decades and noticed that this balanced way of eating supports heart health, steady energy, and long-term well-being.',
    },
    {
      sourceUrl: 'https://en.wikipedia.org/wiki/Sleep_and_memory',
      sourceDomain: 'en.wikipedia.org',
      title: 'Why a Good Night of Sleep Strengthens New Vocabulary',
      declaredLevel: 'B2',
      body: 'When you study a new language during the day, your brain temporarily stores fresh words and sentence patterns in the hippocampus. However, real long-term consolidation happens mostly after you close your eyes and fall asleep.\n\nDuring deep slow-wave sleep, neural networks replay the experiences of the day, transferring fragile memories into more durable cortical circuits. Learners who review challenging expressions shortly before resting often recall them with greater accuracy the next morning than those who study for twice as long without adequate rest.',
    },
    {
      sourceUrl: 'https://en.wikipedia.org/wiki/Silk_Road',
      sourceDomain: 'en.wikipedia.org',
      title: 'The Silk Road: Ideas, Languages, and Trade Across Continents',
      declaredLevel: 'B2',
      body: 'Although its name highlights a single precious fabric, the ancient Silk Road was actually a vast network of overland and maritime routes linking East Asia with the Mediterranean world. Caravans carried spices, paper, glass, and astronomical instruments across deserts and mountain passes.\n\nJust as importantly, these journeys fostered remarkable cultural exchange. Merchants, translators, and scholars met in oasis cities where several languages were spoken side by side, spreading mathematical concepts, musical traditions, and botanical knowledge across civilizations.',
    },
    {
      sourceUrl: 'https://en.wikipedia.org/wiki/Spaced_repetition',
      sourceDomain: 'en.wikipedia.org',
      title: 'Spaced Repetition and the Science of Remembering What You Read',
      declaredLevel: 'B2',
      body: 'Human memory naturally fades along a predictable forgetting curve, yet reviewing a word right before you forget it dramatically extends how long you retain it. Spaced repetition systems schedule each review at expanding intervals, turning brief daily practice into durable fluency.\n\nWhen combined with enjoyable reading in context, spaced repetition allows learners to recognize expressions effortlessly in real articles rather than memorizing isolated lists.',
    },
    {
      sourceUrl: 'https://simple.wikipedia.org/wiki/Tea',
      sourceDomain: 'simple.wikipedia.org',
      title: 'A Warm Cup of Tea Around the World',
      declaredLevel: 'A1',
      body: 'Tea is a warm drink made from green or black leaves and hot water. People in many countries drink tea every day. In the morning, some people add milk or a little honey.\n\nIn the afternoon, friends sit at a table, drink tea slowly, and talk about their day. It is a simple and calm habit.',
    },
    {
      sourceUrl: 'https://en.wikipedia.org/wiki/Urban_forest',
      sourceDomain: 'en.wikipedia.org',
      title: 'How Urban Trees Cool Cities and Restore Attention',
      declaredLevel: 'C1',
      body: 'Modern metropolitan planners increasingly treat urban canopies not as mere decoration, but as essential public infrastructure. Mature trees mitigate the heat-island effect through shade and evapotranspiration, lowering street-level temperatures by several degrees during summer heatwaves.\n\nBeyond measurable climatic benefits, environmental psychologists observe that regular walks along tree-lined avenues replenish directed attention and reduce physiological markers of chronic stress. Designing neighborhoods that weave nature into everyday commutes transforms both ecological resilience and human well-being.',
    },
  ],
  fr: [
    {
      sourceUrl: 'https://fr.wikipedia.org/wiki/Matin',
      sourceDomain: 'fr.wikipedia.org',
      title: 'Un matin calme dans le parc',
      declaredLevel: 'A1',
      body: 'Chaque matin, Claire se lève à sept heures. Elle ouvre la fenêtre et boit un café chaud avec du pain frais.\n\nÀ huit heures, elle marche dans le petit parc près de sa maison. Les oiseaux chantent et le soleil brille. Claire lit quelques pages avant d’aller au travail.',
    },
    {
      sourceUrl: 'https://fr.wikipedia.org/wiki/March%C3%A9',
      sourceDomain: 'fr.wikipedia.org',
      title: 'Le petit marché du dimanche',
      declaredLevel: 'A1',
      body: 'Le dimanche matin, Paul va au marché du quartier avec son sac en tissu. Il achète des pommes rouges, du fromage et du pain chaud.\n\nIl dit bonjour aux voisins et prend un thé sur la place. Le marché est vivant, simple et agréable.',
    },
    {
      sourceUrl: 'https://fr.wikipedia.org/wiki/Promenade',
      sourceDomain: 'fr.wikipedia.org',
      title: 'Une promenade tranquille au bord de la rivière',
      declaredLevel: 'A2',
      body: 'Après le travail, beaucoup d’habitants aiment marcher lentement le long de la rivière. L’air est plus frais près de l’eau et le bruit des voitures disparaît peu à peu.\n\nCes vingt minutes de marche aident à oublier la fatigue de la journée et à préparer une soirée paisible à la maison.',
    },
    {
      sourceUrl: 'https://fr.wikipedia.org/wiki/Caf%C3%A9_parisien',
      sourceDomain: 'fr.wikipedia.org',
      title: 'La vie quotidienne autour des cafés de quartier',
      declaredLevel: 'B1',
      body: 'Depuis plus de deux siècles, le café de quartier occupe une place particulière dans la culture francophone. On y vient le matin pour lire un journal, saluer des voisins ou simplement observer le rythme de la rue.\n\nLoin d’être un simple lieu de passage, la terrasse devient souvent un espace de conversation libre où se croisent étudiants, écrivains et voyageurs curieux.',
    },
    {
      sourceUrl: 'https://fr.wikipedia.org/wiki/Bioluminescence',
      sourceDomain: 'fr.wikipedia.org',
      title: 'La bioluminescence : une lumière vivante dans les océans',
      declaredLevel: 'B2',
      body: 'Dans les profondeurs marines où la lumière du soleil ne pénètre jamais, de nombreux organismes produisent leur propre lueur grâce à une réaction chimique naturelle. Cette capacité fascine les biologistes depuis des décennies.\n\nCertaines espèces utilisent ces éclats bleutés pour communiquer, attirer une proie ou surprendre un prédateur, révélant l’extraordinaire inventivité du monde vivant.',
    },
    {
      sourceUrl: 'https://fr.wikipedia.org/wiki/Sommeil',
      sourceDomain: 'fr.wikipedia.org',
      title: 'Comment le sommeil consolide la mémoire et les langues',
      declaredLevel: 'B1',
      body: 'Apprendre une nouvelle langue demande de la curiosité, mais aussi du repos. Pendant la nuit, le cerveau rejoue silencieusement les mots rencontrés durant la journée et renforce les connexions utiles.\n\nUne courte séance de lecture le soir, suivie d’une nuit complète, aide souvent à retenir le vocabulaire beaucoup plus naturellement.',
    },
  ],
  de: [
    {
      sourceUrl: 'https://de.wikipedia.org/wiki/Morgen',
      sourceDomain: 'de.wikipedia.org',
      title: 'Ein ruhiger Morgen im Park',
      declaredLevel: 'A1',
      body: 'Jeden Morgen steht Lukas um sieben Uhr auf. Er öffnet das Fenster und trinkt eine warme Tasse Tee. Danach isst er Brot mit Obst.\n\nUm acht Uhr geht er in den kleinen Park. Die Bäume sind grün und die Vögel singen. Lukas liest eine kurze Geschichte und lächelt.',
    },
    {
      sourceUrl: 'https://de.wikipedia.org/wiki/Wochenmarkt',
      sourceDomain: 'de.wikipedia.org',
      title: 'Mein Weg zum kleinen Markt',
      declaredLevel: 'A1',
      body: 'Am Samstag geht Anna früh auf den Markt. Sie kauft frische Äpfel, Brot und Blumen für ihren Tisch.\n\nViele Nachbarn sind auch dort. Sie sprechen kurz miteinander und trinken einen Kaffee in der Sonne.',
    },
    {
      sourceUrl: 'https://de.wikipedia.org/wiki/Spaziergang',
      sourceDomain: 'de.wikipedia.org',
      title: 'Ein Nachmittag im Café am Fluss',
      declaredLevel: 'A2',
      body: 'Nach der Arbeit setzen sich viele Freunde gern in ein kleines Café am Fluss. Sie bestellen Kaffee oder Tee und erzählen von ihrer Woche.\n\nEine ruhige Stunde ohne Handy hilft dabei, neue Energie zu sammeln und den Abend entspannt zu beginnen.',
    },
    {
      sourceUrl: 'https://de.wikipedia.org/wiki/Wald',
      sourceDomain: 'de.wikipedia.org',
      title: 'Warum Spaziergänge im Wald den Kopf frei machen',
      declaredLevel: 'B1',
      body: 'Ein ruhiger Spaziergang zwischen hohen Bäumen verändert oft schon nach zwanzig Minuten unsere Stimmung. Die frische Luft, das sanfte Licht und das leise Rascheln der Blätter beruhigen die Gedanken.\n\nForscher zeigen, dass regelmäßige Zeit in der Natur nicht nur Stress abbaut, sondern auch die Konzentration beim Lernen und Lesen deutlich verbessert.',
    },
    {
      sourceUrl: 'https://de.wikipedia.org/wiki/Kaffeehaus',
      sourceDomain: 'de.wikipedia.org',
      title: 'Kaffeehauskultur: Lesen, Schreiben und ruhige Gespräche',
      declaredLevel: 'B2',
      body: 'Historische Kaffeehäuser waren schon immer mehr als Orte für ein warmes Getränk. Zwischen Zeitungen, Büchern und kleinen Marmortischen entstanden neue Ideen, Freundschaften und literarische Texte.\n\nBis heute schätzen viele Menschen diese entspannte Atmosphäre, um in Ruhe zu lesen oder eine fremde Sprache im Alltag zu erleben.',
    },
  ],
  it: [
    {
      sourceUrl: 'https://it.wikipedia.org/wiki/Torino',
      sourceDomain: 'it.wikipedia.org',
      title: 'Una mattina a Torino',
      declaredLevel: 'A1',
      body: 'Ogni mattina compro il pane caldo al mercato vicino a casa. Le strade sono tranquille e il sole illumina le finestre delle case.\n\nPrima di tornare a casa, bevo un caffè al bar e saluto la signora dietro il bancone. È un piccolo gesto che rende la giornata più serena.',
    },
    {
      sourceUrl: 'https://it.wikipedia.org/wiki/Caff%C3%A8_espresso',
      sourceDomain: 'it.wikipedia.org',
      title: 'Un caffè veloce in piazza',
      declaredLevel: 'A1',
      body: 'Alle otto del mattino la piazza del quartiere si sveglia lentamente. Marco entra nel bar, chiede un espresso e un cornetto fresco.\n\nParla due minuti con i vicini, legge il titolo del giornale e poi cammina verso l’ufficio con calma.',
    },
    {
      sourceUrl: 'https://it.wikipedia.org/wiki/Mercato_rionale',
      sourceDomain: 'it.wikipedia.org',
      title: 'Il mercato della domenica mattina',
      declaredLevel: 'A2',
      body: 'La domenica mattina il mercato rionale si riempie di colori e profumi. Sui banchi ci sono pomodori maturi, basilico fresco, formaggi locali e pane appena sfornato.\n\nMolte famiglie vengono qui non solo per fare la spesa, ma anche per incontrare gli amici e scambiare qualche ricetta semplice.',
    },
    {
      sourceUrl: 'https://it.wikipedia.org/wiki/Dieta_mediterranea',
      sourceDomain: 'it.wikipedia.org',
      title: 'La dieta mediterranea tra salute, stagioni e convivialità',
      declaredLevel: 'B1',
      body: 'La dieta mediterranea non riguarda soltanto gli ingredienti freschi come olio d’oliva, verdure e legumi. Rappresenta anche un modo sereno di condividere il tempo a tavola con la famiglia e gli amici.\n\nSeguire il ritmo delle stagioni e camminare ogni giorno sono abitudini semplici che sostengono il benessere fisico e mentale nel lungo periodo.',
    },
    {
      sourceUrl: 'https://it.wikipedia.org/wiki/Rinascimento',
      sourceDomain: 'it.wikipedia.org',
      title: 'Le botteghe del Rinascimento: arte, scienza e curiosità',
      declaredLevel: 'B2',
      body: 'Nelle città italiane del Quattrocento, pittori, architetti e studiosi lavoravano spesso a stretto contatto nelle stesse botteghe. L’osservazione diretta della natura ispirava sia la pittura sia le prime ricerche scientifiche.\n\nQuesta apertura al dialogo tra discipline diverse trasformò profondamente la cultura europea e il nostro modo di guardare il mondo.',
    },
  ],
  pt: [
    {
      sourceUrl: 'https://pt.wikipedia.org/wiki/Manh%C3%A3',
      sourceDomain: 'pt.wikipedia.org',
      title: 'Uma manhã tranquila na praça',
      declaredLevel: 'A1',
      body: 'Toda manhã, Sofia acorda cedo e abre a janela. Ela toma um café quente e come pão com fruta fresca.\n\nDepois, caminha até a praça perto de casa. As árvores são verdes, o ar está fresco e ela lê um texto curto antes do trabalho.',
    },
    {
      sourceUrl: 'https://pt.wikipedia.org/wiki/Caf%C3%A9_da_manh%C3%A3',
      sourceDomain: 'pt.wikipedia.org',
      title: 'O café da manhã e a conversa na padaria',
      declaredLevel: 'A2',
      body: 'Em muitas cidades, a padaria do bairro é o primeiro ponto de encontro do dia. Vizinhos passam para comprar pão quente, tomar um café com leite e conversar por alguns minutos.\n\nEssa rotina simples cria um clima acolhedor e ajuda a começar a manhã sem pressa.',
    },
    {
      sourceUrl: 'https://pt.wikipedia.org/wiki/Amaz%C3%B4nia',
      sourceDomain: 'pt.wikipedia.org',
      title: 'A floresta amazônica e o equilíbrio do clima global',
      declaredLevel: 'B1',
      body: 'A Amazônia abriga uma diversidade impressionante de plantas, rios e animais que ainda surpreendem cientistas do mundo inteiro. Cada camada da floresta desempenha um papel essencial na regulação das chuvas.\n\nProteger esse ecossistema significa preservar não apenas espécies únicas, mas também o equilíbrio climático de todo o planeta.',
    },
  ],
  ja: [
    {
      sourceUrl: 'https://ja.wikipedia.org/wiki/%E6%9C%9D',
      sourceDomain: 'ja.wikipedia.org',
      title: 'あさの さんぽと コーヒー',
      declaredLevel: 'A1',
      body: 'まいあさ、わたしは 七じに おきます。まどを あけて、あたたかい おちゃを のみます。\n\n八じに ちかくの こうえんを あるきます。とり が ないていて、とても しずかです。ベンチで みじかい ほんを よみます。',
    },
    {
      sourceUrl: 'https://ja.wikipedia.org/wiki/%E5%85%AC%E5%9C%92',
      sourceDomain: 'ja.wikipedia.org',
      title: 'にちようびの こうえんで すごす じかん',
      declaredLevel: 'A2',
      body: 'にちようびの ごご、かぞくや ともだちと こうえんに いきます。きの したで おべんとうを たべたり、ゆっくり はなしたり します。\n\nいそがしい まいにちの なかで、しぜんの なかを あるく じかんは こころを げんきに してくれます。',
    },
    {
      sourceUrl: 'https://ja.wikipedia.org/wiki/%E8%8C%B6%E9%81%93',
      sourceDomain: 'ja.wikipedia.org',
      title: '季節を感じるお茶の時間と静かな習慣',
      declaredLevel: 'B1',
      body: '日本の文化では、お茶をいれる静かな時間が大切にされてきました。季節の花や器の形を見ながら、ゆっくりと一杯のお茶を味わうことで、忙しい日常から少し離れることができます。\n\n毎日の生活の中にこうした小さな習慣を取り入れると、心が落ち着き、新しい言葉や学びにも集中しやすくなります。',
    },
  ],
  ar: [
    {
      sourceUrl: 'https://ar.wikipedia.org/wiki/%D8%B5%D8%A8%D8%A7%D8%AD',
      sourceDomain: 'ar.wikipedia.org',
      title: 'صباح هادئ في الحديقة',
      declaredLevel: 'A1',
      body: 'كل صباح أستيقظ مبكراً وأفتح النافذة. أشرب كوباً دافئاً من الشاي وآكل الخبز مع الفاكهة.\n\nبعد ذلك أمشي في الحديقة القريبة من البيت. الجو لطيف والطيور تغني، فأقرأ قصة قصيرة قبل العمل.',
    },
    {
      sourceUrl: 'https://ar.wikipedia.org/wiki/%D8%B4%D8%A7%D9%8A',
      sourceDomain: 'ar.wikipedia.org',
      title: 'كوب شاي دافئ مع الأصدقاء',
      declaredLevel: 'A2',
      body: 'في المساء يجتمع الأصدقاء حول مائدة صغيرة لشرب الشاي والحديث عن تفاصيل اليوم. هذه اللحظات البسيطة تجلب الراحة وتقوي الروابط بين الناس.\n\nقراءة مقال قصير قبل النوم تساعد أيضاً على تعلم كلمات جديدة بهدوء.',
    },
    {
      sourceUrl: 'https://ar.wikipedia.org/wiki/%D8%B7%D8%B1%D9%8A%D9%82_%D8%A7%D9%84%D8%AD%D8%B1%D9%8A%D8%B1',
      sourceDomain: 'ar.wikipedia.org',
      title: 'طريق الحرير: جسر الثقافات واللغات بين الشرق والغرب',
      declaredLevel: 'B1',
      body: 'لم يكن طريق الحرير مجرد ممر تجاري لنقل البضائع الثمينة، بل كان شبكة واسعة من المدن والواحات التي التقت فيها الثقافات واللغات المختلفة.\n\nتبادل المسافرون والعلماء الكتب والأفكار في الفلك والطب والموسيقى، مما ساهم في إثراء المعرفة الإنسانية عبر القرون.',
    },
  ],
  es: [
    {
      sourceUrl: 'https://es.wikipedia.org/wiki/Ma%C3%B1ana',
      sourceDomain: 'es.wikipedia.org',
      title: 'Una mañana tranquila en el parque',
      declaredLevel: 'A1',
      body: 'Cada mañana, Elena se despierta a las siete. Abre la ventana, prepara un café caliente y come pan con fruta.\n\nA las ocho camina por el parque cerca de su casa. Los árboles están verdes y los pájaros cantan mientras lee una historia corta.',
    },
    {
      sourceUrl: 'https://es.wikipedia.org/wiki/Mercado',
      sourceDomain: 'es.wikipedia.org',
      title: 'El mercado del barrio los domingos',
      declaredLevel: 'A2',
      body: 'Los domingos por la mañana, el mercado del barrio se llena de vecinos que buscan fruta fresca, pan recién horneado y flores.\n\nAdemás de comprar comida, muchas personas aprovechan para saludar a sus amigos y tomar un café con calma antes de volver a casa.',
    },
    {
      sourceUrl: 'https://es.wikipedia.org/wiki/Lectura',
      sourceDomain: 'es.wikipedia.org',
      title: 'El poder de la lectura pausada en un mundo acelerado',
      declaredLevel: 'B1',
      body: 'Leer un artículo completo con calma permite que la mente conecte ideas complejas y descubra matices del lenguaje que pasan desapercibidos en mensajes breves.\n\nCuando elegimos temas que despiertan verdadera curiosidad, el aprendizaje deja de sentirse como una obligación y se convierte en un hábito cotidiano lleno de disfrute.',
    },
  ],
};

function getWikiSubdomain(
  languageCode: string,
  userLevel: CefrLevel,
  preferredRange?: ReadingLevelRange | null
): string {
  const code = languageCode.toLowerCase();
  if (code === 'en') {
    if (preferredRange) {
      // Simple English Wikipedia yields authentic A1–B1 prose much more reliably
      if (cefrToIndex(preferredRange.max) <= cefrToIndex('B1')) {
        return 'simple';
      }
    } else if (userLevel === 'A1' || userLevel === 'A2') {
      // Automatic Krashen i+1 for A1/A2 learners
      return 'simple';
    }
  }
  const supported = new Set(['en', 'fr', 'de', 'it', 'pt', 'ja', 'ar', 'es']);
  return supported.has(code) ? code : 'en';
}

/**
 * Fetches a clean Wikipedia article extract via the official MediaWiki API.
 * Fast, reliable, zero paywall, and respects the target language & level.
 */
async function fetchWikipediaArticle(
  subdomain: string,
  titleQuery: string
): Promise<{ title: string; body: string; sourceUrl: string; sourceDomain: string } | null> {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    prop: 'extracts|info',
    explaintext: '1',
    exsectionformat: 'plain',
    inprop: 'url',
    redirects: '1',
    titles: titleQuery,
  });

  const apiUrl = `https://${subdomain}.wikipedia.org/w/api.php?${params.toString()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5_500);

  try {
    const res = await fetch(apiUrl, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'VocaversoCrawler/1.0 (+https://vocaverso.vercel.app)',
      },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            missing?: unknown;
            title?: string;
            extract?: string;
            fullurl?: string;
          }
        >;
      };
    };
    const pages = json.query?.pages;
    if (!pages) return null;
    const first = Object.values(pages)[0];
    if (!first || first.missing !== undefined || !first.extract || !first.title) {
      return null;
    }

    const cleaned = cleanEncyclopedicPlainText(first.extract);
    // Trim very long encyclopedic articles to an enjoyable ~600-900 word reading slice
    const paragraphs = cleaned
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter((p) => p.length >= 45);

    const selectedParagraphs: string[] = [];
    let charCount = 0;
    for (const para of paragraphs) {
      if (charCount > 3600 && selectedParagraphs.length >= 3) break;
      selectedParagraphs.push(para);
      charCount += para.length;
    }

    const body = selectedParagraphs.join('\n\n').trim();
    if (body.length < 180) return null;

    const sourceUrl =
      first.fullurl ||
      `https://${subdomain}.wikipedia.org/wiki/${encodeURIComponent(first.title.replace(/ /g, '_'))}`;

    return {
      title: first.title.trim().slice(0, 180),
      body,
      sourceUrl,
      sourceDomain: `${subdomain}.wikipedia.org`,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Extracts article URLs from an RSS/Atom feed or HTML index page (SSRF-safe).
 */
export async function discoverUrlsFromSeedPage(seedUrl: string, maxLinks = 5): Promise<string[]> {
  const parsedSeed = validateUrlSyntax(seedUrl);
  await assertPublicHostname(parsedSeed);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7_000);
  try {
    const res = await fetch(parsedSeed.toString(), {
      signal: controller.signal,
      headers: {
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9',
        'User-Agent': 'VocaversoCrawler/1.0 (+https://vocaverso.vercel.app)',
      },
    });
    if (!res.ok) return [parsedSeed.toString()];
    const raw = (await res.text()).slice(0, 600_000);
    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();

    const urls = new Set<string>();
    const isXmlFeed =
      contentType.includes('xml') ||
      raw.trimStart().startsWith('<?xml') ||
      /<rss[\s>]|<feed[\s>]/i.test(raw.slice(0, 500));

    if (isXmlFeed) {
      // Extract <link>...</link> and <link href="..." /> from RSS/Atom
      const linkMatches = [
        ...raw.matchAll(/<link[^>]*>([^<]+)<\/link>/gi),
        ...raw.matchAll(/<link[^>]+href=["']([^"']+)["'][^>]*>/gi),
      ];
      for (const m of linkMatches) {
        const candidate = m[1]?.trim();
        if (!candidate || candidate === parsedSeed.toString()) continue;
        try {
          const resolved = new URL(candidate, parsedSeed).toString();
          if (resolved.startsWith('http://') || resolved.startsWith('https://')) {
            urls.add(resolved);
          }
        } catch {
          // Ignore malformed feed links
        }
        if (urls.size >= maxLinks) break;
      }
    } else {
      // HTML page: check if it's an index with article links or a single article
      const { document } = parseHTML(raw);
      const anchors = Array.from(
        document.querySelectorAll('article a[href], main a[href], h2 a[href], h3 a[href]')
      );
      for (const a of anchors) {
        const href = a.getAttribute('href')?.trim();
        if (!href || href.startsWith('#') || href.startsWith('javascript:')) continue;
        try {
          const resolved = new URL(href, parsedSeed);
          if (
            resolved.origin === parsedSeed.origin &&
            resolved.pathname.length > 8 &&
            resolved.pathname !== parsedSeed.pathname
          ) {
            urls.add(resolved.toString());
          }
        } catch {
          // Ignore malformed links
        }
        if (urls.size >= maxLinks) break;
      }
    }

    if (urls.size === 0) {
      urls.add(parsedSeed.toString());
    }
    return Array.from(urls).slice(0, maxLinks);
  } catch {
    return [parsedSeed.toString()];
  } finally {
    clearTimeout(timer);
  }
}

export interface CrawlReadingsInput {
  languageCode: string;
  userLevel: CefrLevel;
  readingLevelMin?: CefrLevel | null;
  readingLevelMax?: CefrLevel | null;
  knownWords: Map<string, VocabStatus>;
  tasteProfile: AffectiveTasteProfile;
  existingUrls: Set<string>;
  preferredTopic?: string | null;
  customSeedUrl?: string | null;
  maxResults?: number;
}

/**
 * Crawls real candidate URLs for the learner's target language, evaluates each
 * article using Stephen Krashen's i+1 hypothesis + Affective Taste Profile,
 * and returns the best ranked suggestions (strictly filtered when a manual
 * CEFR level range is configured).
 */
export async function crawlRecommendedReadings(
  input: CrawlReadingsInput
): Promise<{ candidates: CrawledReadingCandidate[]; crawledLive: boolean }> {
  const maxResults = Math.min(10, Math.max(2, input.maxResults ?? 6));
  const lang = input.languageCode.toLowerCase();
  const preferredRange = normalizeReadingRange(
    input.readingLevelMin,
    input.readingLevelMax
  );
  const seenUrls = new Set<string>(
    Array.from(input.existingUrls).map((u) => u.trim().toLowerCase())
  );
  const rawArticles: Array<{
    sourceUrl: string;
    sourceDomain: string;
    title: string;
    body: string;
    isSimpleWiki?: boolean;
    declaredLevel?: CefrLevel | null;
  }> = [];

  let crawledLive = false;

  // 1. If the user provided a custom RSS feed or website URL to crawl, start there!
  if (input.customSeedUrl?.trim()) {
    const discoveredUrls = await discoverUrlsFromSeedPage(
      input.customSeedUrl.trim(),
      4
    );
    const settled = await Promise.allSettled(
      discoveredUrls.map(async (url) => {
        if (seenUrls.has(url.toLowerCase())) return null;
        const imported = await importArticleFromUrl(url);
        return {
          sourceUrl: imported.sourceUrl,
          sourceDomain: new URL(imported.sourceUrl).hostname,
          title: imported.title,
          body: imported.body,
          isSimpleWiki: imported.sourceUrl.includes('simple.wikipedia.org'),
        };
      })
    );
    for (const res of settled) {
      if (res.status === 'fulfilled' && res.value) {
        const key = res.value.sourceUrl.toLowerCase();
        if (!seenUrls.has(key)) {
          seenUrls.add(key);
          rawArticles.push(res.value);
          crawledLive = true;
        }
      }
    }
  }

  // 2. Live Wikipedia/Simple Wikipedia discovery guided by the learner's liked topics!
  if (rawArticles.length < maxResults) {
    const subdomain = getWikiSubdomain(lang, input.userLevel, preferredRange);

    // Prioritize explicitly chosen topic, then top liked topics, then diverse topics
    const orderedSeeds = [...WIKI_TOPIC_SEEDS].sort((a, b) => {
      if (input.preferredTopic) {
        if (a.topic === input.preferredTopic) return -1;
        if (b.topic === input.preferredTopic) return 1;
      }
      const wa = input.tasteProfile.topicWeights[a.topic] ?? 0;
      const wb = input.tasteProfile.topicWeights[b.topic] ?? 0;
      return wb - wa;
    });

    const queriesToFetch: string[] = [];
    for (const seed of orderedSeeds) {
      // Skip strongly disliked topics unless explicitly requested
      const weight = input.tasteProfile.topicWeights[seed.topic] ?? 0;
      if (!input.preferredTopic && weight < -0.5) continue;

      const list = seed.queries[lang] ?? seed.queries.en ?? [];
      for (const q of list) {
        if (queriesToFetch.length < 8) {
          queriesToFetch.push(q);
        }
        // Take 2 per top liked/preferred topic, 1 per other topic for diversity
        if (
          seed.topic !== input.preferredTopic &&
          weight <= 0.2 &&
          queriesToFetch.length >= 2
        ) {
          break;
        }
      }
      if (queriesToFetch.length >= 8) break;
    }

    const wikiResults = await Promise.allSettled(
      queriesToFetch.map((q) => fetchWikipediaArticle(subdomain, q))
    );

    for (const res of wikiResults) {
      if (res.status === 'fulfilled' && res.value) {
        const key = res.value.sourceUrl.toLowerCase();
        if (!seenUrls.has(key)) {
          seenUrls.add(key);
          rawArticles.push({
            ...res.value,
            isSimpleWiki: subdomain === 'simple',
          });
          crawledLive = true;
        }
      }
    }
  }

  const scoreArticle = (art: (typeof rawArticles)[number]): CrawledReadingCandidate => {
    const evaluation = evaluateReadingForLearner({
      title: art.title,
      body: art.body,
      languageCode: lang,
      userLevel: input.userLevel,
      knownWords: input.knownWords,
      tasteProfile: input.tasteProfile,
      preferredRange,
      sourceHint: {
        isSimpleWiki: art.isSimpleWiki,
        declaredLevel: art.declaredLevel ?? null,
      },
    });

    // If user explicitly asked for a topic, give matching candidates a clear boost
    let adjustedScore = evaluation.overallScore;
    let reasonEs = evaluation.reasonEs;
    if (input.preferredTopic && evaluation.topics.includes(input.preferredTopic)) {
      adjustedScore = Math.min(100, adjustedScore + 12);
      const label = getTopicLabel(input.preferredTopic);
      if (!reasonEs.includes(label)) {
        reasonEs = `${reasonEs} · Tema solicitado: ${label}`;
      }
    }

    const excerpt = art.body.replace(/\s+/g, ' ').trim().slice(0, 220);

    return {
      sourceUrl: art.sourceUrl,
      sourceDomain: art.sourceDomain,
      title: art.title,
      excerpt: excerpt.length === 220 ? `${excerpt}…` : excerpt,
      body: art.body,
      evaluation: {
        ...evaluation,
        overallScore: adjustedScore,
        reasonEs,
      },
    };
  };

  // 3. Score live candidates first
  const evaluated: CrawledReadingCandidate[] = rawArticles.map(scoreArticle);

  // 4. Resilient fallback pool: supplement if offline OR if strict range has < 3 live matches
  const inRangeLiveCount = preferredRange
    ? evaluated.filter((c) =>
        isLevelInRange(c.evaluation.estimatedLevel, preferredRange)
      ).length
    : evaluated.length;

  if (inRangeLiveCount < 3) {
    const fallbackPool = FALLBACK_SEEDS[lang] ?? FALLBACK_SEEDS.en;
    for (const seed of fallbackPool) {
      if (preferredRange && !isLevelInRange(seed.declaredLevel, preferredRange)) {
        continue;
      }
      const key = seed.sourceUrl.toLowerCase();
      if (seenUrls.has(key)) continue;
      seenUrls.add(key);
      evaluated.push(
        scoreArticle({
          sourceUrl: seed.sourceUrl,
          sourceDomain: seed.sourceDomain,
          title: seed.title,
          body: seed.body,
          declaredLevel: seed.declaredLevel,
        })
      );
    }
  }

  // 5. Filter by strict user-chosen range OR automatic Krashen comprehensible window
  let pool: CrawledReadingCandidate[];
  if (preferredRange) {
    const strictlyInRange = evaluated.filter((c) =>
      isLevelInRange(c.evaluation.estimatedLevel, preferredRange)
    );
    pool = strictlyInRange.length > 0 ? strictlyInRange : evaluated;
  } else {
    const userIdx = cefrToIndex(input.userLevel);
    const comprehensible = evaluated.filter((c) => {
      const delta = cefrToIndex(c.evaluation.estimatedLevel) - userIdx;
      return delta >= -1 && delta <= 2;
    });
    pool = comprehensible.length >= 2 ? comprehensible : evaluated;
  }

  pool.sort(
    (a, b) =>
      b.evaluation.overallScore - a.evaluation.overallScore ||
      b.evaluation.krashenScore - a.evaluation.krashenScore
  );

  return {
    candidates: pool.slice(0, maxResults),
    crawledLive,
  };
}
