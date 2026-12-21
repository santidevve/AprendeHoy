export type TutorialCategory =
  | 'Inicio rápido'
  | 'Lectura e importación'
  | 'Audio y pronunciación'
  | 'Repaso y métricas';

export interface TutorialSection {
  id: string;
  heading: string;
  paragraphs: string[];
  steps?: string[];
  tip?: string;
  warning?: string;
  shortcuts?: Array<{ key: string; action: string }>;
}

export interface TutorialGuide {
  slug: string;
  title: string;
  summary: string;
  category: TutorialCategory;
  readingMinutes: number;
  keywords: string[];
  ctaHref: string;
  ctaLabel: string;
  sections: TutorialSection[];
}

export const TUTORIAL_CATEGORIES: TutorialCategory[] = [
  'Inicio rápido',
  'Lectura e importación',
  'Audio y pronunciación',
  'Repaso y métricas',
];

export const TUTORIAL_GUIDES: TutorialGuide[] = [
  {
    slug: 'primeros-pasos',
    title: 'Primeros pasos en Vocaverso',
    summary:
      'Configura tu idioma nativo, elige el idioma que estás estudiando, define tu nivel CEFR y comienza tu primera lectura en menos de 5 minutos.',
    category: 'Inicio rápido',
    readingMinutes: 3,
    keywords: ['registro', 'idioma', 'cefr', 'meta diaria', 'inicio', 'configuracion'],
    ctaHref: '/settings',
    ctaLabel: 'Ir a Configuración',
    sections: [
      {
        id: 'filosofia',
        heading: 'Cómo funciona el método de Vocaverso',
        paragraphs: [
          'Vocaverso combina dos hábitos probados para adquirir cualquier idioma: lectura comprensible con textos reales y repetición espaciada (SM-2). Todo funciona sin modelos de IA ni costos ocultos: las traducciones se cachean en tu base de datos y la narración neuronal se genera con MS Edge TTS.',
          'La interfaz se organiza en tres módulos esenciales en la barra lateral: Inicio (tu progreso y estadísticas), Lecturas (tu biblioteca y lector interactivo) y Repaso SRS (tus tarjetas diarias).',
        ],
      },
      {
        id: 'configuracion-inicial',
        heading: 'Paso a paso para configurar tu cuenta',
        paragraphs: [
          'Antes de importar tu primer artículo, ajusta tus preferencias básicas para que las traducciones, el contador de palabras y las voces TTS coincidan con tu idioma.',
        ],
        steps: [
          'Abre Configuración en la parte inferior izquierda del menú lateral.',
          'Selecciona tu idioma nativo (por ejemplo, Español) para que las traducciones del diccionario se muestren en ese idioma.',
          'Elige el idioma que estás estudiando (Inglés, Francés, Alemán, Italiano, Portugués, Japonés, Árabe o Español) y tu nivel actual (A1 a C2).',
          'Define tu meta diaria de minutos (recomendamos 15–20 minutos para mantener una racha sostenible).',
          'Guarda los cambios y haz clic en Lecturas para abrir un texto o importar tu primera URL.',
        ],
        tip: 'Puedes estudiar varios idiomas en la misma cuenta: cada idioma conserva su propio nivel, progreso, racha y cola independiente de tarjetas SRS.',
      },
    ],
  },
  {
    slug: 'importar-url',
    title: 'Importar lecturas desde URL',
    summary:
      'Convierte cualquier artículo web, blog o noticia pública en una lectura limpia y clicable gracias a Mozilla Readability.',
    category: 'Lectura e importación',
    readingMinutes: 4,
    keywords: ['url', 'importar', 'readability', 'articulos', 'noticias', 'ssrf', 'web'],
    ctaHref: '/texts',
    ctaLabel: 'Probar importador de URL',
    sections: [
      {
        id: 'como-importar',
        heading: 'Extraer un artículo paso a paso',
        paragraphs: [
          'El importador de URLs descarga la página web desde el servidor, elimina menús, anuncios, banners y pies de página usando @mozilla/readability, y te entrega el texto limpio en párrafos listos para estudiar.',
        ],
        steps: [
          'Entra en la sección Lecturas y haz clic en el botón naranja "+ Importar URL".',
          'Pega el enlace público del artículo (debe empezar por http:// o https://) y pulsa "Extraer".',
          'Revisa la vista previa editable: puedes ajustar el título, corregir párrafos y elegir el nivel CEFR (A1–C2).',
          'Opcionalmente marca "Generar audio MS Edge TTS automáticamente al guardar" para que la narración MP3 quede lista.',
          'Haz clic en "Guardar lectura" para abrirla directamente en el Lector Interactivo.',
        ],
      },
      {
        id: 'sitios-compatibles',
        heading: 'Qué sitios funcionan mejor y qué hacer si uno bloquea la descarga',
        paragraphs: [
          'Los artículos de prensa abierta, Wikipedia, blogs técnicos, cuentos cortos y sitios editoriales con HTML estático se extraen con excelente precisión.',
          'Por seguridad (protección anti-SSRF), Vocaverso bloquea direcciones locales (localhost, 127.0.0.1 o IPs privadas) y limita cada descarga a 10 segundos y 3 MB.',
        ],
        warning:
          'Si un sitio exige suscripción (paywall), bloquea bots o renderiza todo el contenido con JavaScript en el cliente, copia el texto del artículo y usa el botón "Pegar texto" en /texts.',
      },
    ],
  },
  {
    slug: 'subir-y-pegar-textos',
    title: 'Subir archivos .txt / .srt y pegar texto',
    summary:
      'Aprende con subtítulos de series, películas, videos de YouTube, podcasts o textos propios sin limpiar marcas de tiempo a mano.',
    category: 'Lectura e importación',
    readingMinutes: 3,
    keywords: ['srt', 'txt', 'subtitulos', 'archivo', 'manual', 'pegar', 'videos'],
    ctaHref: '/texts',
    ctaLabel: 'Subir un archivo ahora',
    sections: [
      {
        id: 'importar-subtitulos',
        heading: 'Cómo limpia Vocaverso tus archivos .srt',
        paragraphs: [
          'Estudiar con subtítulos de tus series o videos favoritos es una de las formas más rápidas de adquirir lenguaje real y coloquial. Al subir un archivo .srt, Vocaverso elimina automáticamente los números de secuencia, las marcas de tiempo (00:00:01,000 --> 00:00:04,500) y las etiquetas HTML o ASS como <i> o {\\an8}.',
          'Además, agrupa las líneas consecutivas en párrafos fluidos y elimina repeticiones frecuentes de subtítulos automáticos.',
        ],
        steps: [
          'En Lecturas, pulsa "Subir .txt / .srt".',
          'Selecciona tu archivo (hasta 2 MB).',
          'Opcionalmente escribe un título personalizado (si lo dejas vacío, se generará desde el nombre del archivo) y asigna el nivel CEFR.',
          'Pulsa "Importar archivo" y comienza a leer de inmediato.',
        ],
      },
      {
        id: 'pegar-manual',
        heading: 'Cuándo usar "Pegar texto"',
        paragraphs: [
          'Si estás leyendo un libro electrónico, un correo o un artículo con muro de pago, el botón "Pegar texto" te permite crear una lectura en segundos conservando tus saltos de párrafo.',
        ],
        tip: 'Para textos largos de varios capítulos, divídelos en lecturas de 300 a 800 palabras: el audio TTS se generará más rápido y podrás terminar una sesión completa cada día.',
      },
    ],
  },
  {
    slug: 'lector-interactivo',
    title: 'Dominar el Lector Interactivo',
    summary:
      'Saca el máximo provecho a los clics en palabras y frases, la caché de diccionario, el soporte CJK/RTL, el Focus Mode y la edición manual.',
    category: 'Lectura e importación',
    readingMinutes: 5,
    keywords: ['lector', 'palabras', 'frases', 'focus mode', 'rtl', 'japones', 'arabe', 'atajos'],
    ctaHref: '/texts',
    ctaLabel: 'Abrir una lectura',
    sections: [
      {
        id: 'colores-vocabulario',
        heading: 'Significado de los colores en el texto',
        paragraphs: [
          'Cada palabra del texto refleja tu nivel de familiaridad actual para que tu vista detecte al instante lo que aún estás aprendiendo:',
        ],
        steps: [
          'Gris neutro suave (Nueva · tecla 1): palabra que aún no has clasificado o que acabas de descubrir.',
          'Naranja suave (Aprendiendo · tecla 2): palabra en estudio activo; entra automáticamente a tu cola diaria de Repaso SRS.',
          'Sin resaltado (Conocida · tecla 3): palabra dominada; mantiene la lectura limpia y aumenta tu porcentaje de comprensión.',
        ],
      },
      {
        id: 'diccionario-y-frases',
        heading: 'Traducción de palabras, frases y edición manual',
        paragraphs: [
          'Al hacer clic en cualquier palabra, Vocaverso busca primero en la caché compartida de Supabase. Si es la primera vez que aparece, consulta las APIs gratuitas MyMemory y Free Dictionary API y guarda el resultado para futuras lecturas.',
          'Si seleccionas dos o más palabras seguidas con el ratón, aparecerá una barra naranja superior con el botón "Traducir frase" para guardar expresiones compuestas.',
          '¿La traducción automática no encaja con el contexto? Pulsa el ícono del lápiz en el panel derecho (WordDrawer) para escribir tu propia traducción y añadir una nota personal que también aparecerá en tus tarjetas SRS.',
        ],
      },
      {
        id: 'idiomas-especiales-y-focus',
        heading: 'Japonés, Árabe, Focus Mode y atajos rápidos',
        paragraphs: [
          'Vocaverso usa Intl.Segmenter para separar automáticamente palabras en idiomas sin espacios (japonés, chino, tailandés) y activa dir="rtl" automáticamente en árabe y hebreo.',
          'Usa el botón "Focus Mode" en la barra superior para ocultar el menú lateral y concentrarte al 100% en la lectura, o ajusta el tamaño de letra con A- / A+.',
        ],
        shortcuts: [
          { key: '1', action: 'Marcar palabra seleccionada como Nueva' },
          { key: '2', action: 'Marcar como Aprendiendo (enviar a SRS)' },
          { key: '3', action: 'Marcar como Conocida' },
        ],
      },
    ],
  },
  {
    slug: 'audio-tts',
    title: 'Narración con MS Edge TTS',
    summary:
      'Escucha cada lectura con voces neuronales gratuitas cacheadas como MP3, ajusta la velocidad y aprende a usar el respaldo del navegador.',
    category: 'Audio y pronunciación',
    readingMinutes: 4,
    keywords: ['tts', 'audio', 'edge', 'mp3', 'velocidad', 'pronunciacion', 'reintentar'],
    ctaHref: '/texts',
    ctaLabel: 'Probar audio en una lectura',
    sections: [
      {
        id: 'generar-y-cachear',
        heading: 'Generación única con caché permanente',
        paragraphs: [
          'En la barra superior del Lector Interactivo encontrarás el reproductor de MS Edge TTS. Al pulsar "Generar audio (MS Edge TTS)", el servidor sintetiza la lectura con una voz neuronal de alta calidad y guarda el archivo MP3 en el bucket tts-audio de Supabase Storage.',
          'Las siguientes veces que abras esa lectura, el audio cargará al instante sin volver a sintetizarse ni consumir tu cuota diaria.',
        ],
        steps: [
          'Elige la voz neuronal disponible para el idioma de la lectura (por ejemplo, Aria o Sonia en inglés, Nanami en japonés, Denise en francés).',
          'Pulsa "Generar audio (MS Edge TTS)" y espera unos segundos mientras se crea el MP3.',
          'Una vez listo, usa Play/Pause, los botones -10s / +10s para repetir frases difíciles y el selector de velocidad (0.75x, 1.0x, 1.25x o 1.5x).',
        ],
      },
      {
        id: 'reintentos-y-fallback',
        heading: 'Reintentos y respaldo del navegador',
        paragraphs: [
          'Si el servicio público de Microsoft Edge experimenta un límite momentáneo, el estado cambia a fallido y aparece el botón "Reintentar audio".',
          'En todo momento también puedes escuchar la lectura completa con "Escuchar (navegador)" o pronunciar cualquier palabra individual desde el ícono de altavoz del WordDrawer usando Web Speech API.',
        ],
        tip: 'Escuchar a 0.75x durante la primera lectura y a 1.0x en una segunda pasada acelera notablemente la comprensión auditiva.',
      },
    ],
  },
  {
    slug: 'repaso-srs',
    title: 'Cómo funciona el Repaso SRS (SM-2)',
    summary:
      'Domina las tarjetas espaciadas con el algoritmo SM-2 para recordar vocabulario a largo plazo dedicando pocos minutos al día.',
    category: 'Repaso y métricas',
    readingMinutes: 4,
    keywords: ['srs', 'sm-2', 'tarjetas', 'flashcards', 'repaso', 'anki', 'memoria'],
    ctaHref: '/review',
    ctaLabel: 'Ir al Repaso SRS',
    sections: [
      {
        id: 'como-calificar',
        heading: 'Cómo calificar cada tarjeta con honestidad',
        paragraphs: [
          'Todas las palabras marcadas como "Aprendiendo" en el lector aparecen automáticamente en Repaso SRS cuando vence su fecha de revisión. El algoritmo SM-2 calcula el intervalo óptimo según tu facilidad para recordarlas.',
        ],
        steps: [
          'Lee el frente de la tarjeta (palabra, fonética, audio y oración de ejemplo) e intenta recordar el significado.',
          'Haz clic en la tarjeta o presiona la barra Espaciadora para ver la traducción, definición y tu nota personal.',
          'Califica del 1 al 4: 1 (Otra vez) reinicia la tarjeta para repasarla pronto; 2 (Difícil) acorta el crecimiento; 3 (Bien) sigue la curva estándar; 4 (Fácil) amplía el intervalo más rápido.',
        ],
        shortcuts: [
          { key: 'Espacio', action: 'Voltear tarjeta y mostrar respuesta' },
          { key: '1', action: 'Otra vez (<1d)' },
          { key: '2', action: 'Difícil' },
          { key: '3', action: 'Bien' },
          { key: '4', action: 'Fácil' },
        ],
      },
      {
        id: 'promocion-y-anki',
        heading: 'Promoción automática a Conocida y exportación a Anki',
        paragraphs: [
          'Cuando una tarjeta supera 4 repasos correctos consecutivos y alcanza un intervalo de 21 días o más, Vocaverso la asciende automáticamente al estado "Conocida".',
          'Si también usas Anki, puedes descargar todo tu vocabulario desde Configuración en formato .tsv listo para importar.',
        ],
      },
    ],
  },
  {
    slug: 'estadisticas-y-progreso',
    title: 'Entender tus estadísticas y progreso',
    summary:
      'Interpreta tus gráficos de minutos diarios, palabras acumuladas, tasa de retención SRS y racha en el panel de Inicio.',
    category: 'Repaso y métricas',
    readingMinutes: 3,
    keywords: ['estadisticas', 'dashboard', 'graficos', 'retencion', 'racha', 'minutos'],
    ctaHref: '/dashboard',
    ctaLabel: 'Ver mis estadísticas',
    sections: [
      {
        id: 'medicion-real',
        heading: 'Cómo se miden tus minutos reales de estudio',
        paragraphs: [
          'Mientras tienes una lectura abierta y la pestaña del navegador está activa, Vocaverso envía un pulso silencioso (heartbeat) cada 30 segundos que suma tiempo real de lectura y guarda tu avance de desplazamiento.',
          'A ese tiempo se suman automáticamente los segundos dedicados en cada sesión de Repaso SRS. Cuando alcanzas tu meta diaria, la barra del gráfico se resalta en naranja intenso.',
        ],
      },
      {
        id: 'rangos-y-retencion',
        heading: 'Rangos 7d / 30d / 90d y retención SRS',
        paragraphs: [
          'En la esquina superior derecha de Inicio puedes cambiar entre 7, 30 y 90 días para evaluar tu constancia semanal o tu crecimiento trimestral.',
          'La tasa de retención SRS calcula el porcentaje de tarjetas calificadas como Difícil, Bien o Fácil sobre el total de repasos del periodo. Un rango saludable suele ubicarse entre 80% y 92%.',
          'Al final de Inicio encontrarás la lista compacta "En aprendizaje ahora" con tus próximas 5 palabras prioritarias y su nivel de dominio.',
        ],
      },
    ],
  },
  {
    slug: 'configuracion-y-atajos',
    title: 'Configuración, PWA, exportación y atajos',
    summary:
      'Instala Vocaverso como app móvil/escritorio (PWA), activa el modo oscuro, exporta tus palabras a CSV/Anki y consulta todos los atajos.',
    category: 'Inicio rápido',
    readingMinutes: 4,
    keywords: ['pwa', 'instalar', 'modo oscuro', 'exportar', 'csv', 'anki', 'atajos', 'faq'],
    ctaHref: '/settings',
    ctaLabel: 'Abrir Configuración',
    sections: [
      {
        id: 'instalar-pwa',
        heading: 'Instalar Vocaverso como Progressive Web App (PWA)',
        paragraphs: [
          'Vocaverso funciona como una PWA instalable sin tiendas de aplicaciones, con acceso desde tu pantalla de inicio y caché offline para las lecturas que ya abriste.',
        ],
        steps: [
          'En Chrome, Edge o Android: abre Configuración y pulsa el botón "Instalar app" (o usa el ícono de instalar en la barra de direcciones).',
          'En Safari (iPhone / iPad): toca el botón Compartir y selecciona "Añadir a pantalla de inicio".',
        ],
      },
      {
        id: 'modo-oscuro-y-exportacion',
        heading: 'Modo oscuro y respaldo CSV / Anki (.tsv)',
        paragraphs: [
          'Puedes alternar entre el modo claro (gris piedra y naranja) y el modo oscuro (carbón y naranja suave) desde el menú lateral o desde Configuración.',
          'Para respaldar tus palabras, entra en Configuración → "Exportar mis palabras" y elige entre CSV (compatible con Excel y Google Sheets) o Anki (.tsv).',
        ],
      },
      {
        id: 'tabla-atajos',
        heading: 'Resumen completo de atajos de teclado',
        paragraphs: [
          'Los atajos funcionan cuando no estás escribiendo dentro de un campo de texto:',
        ],
        shortcuts: [
          { key: '1 / 2 / 3 (Lector)', action: 'Cambiar palabra a Nueva, Aprendiendo o Conocida' },
          { key: 'Espacio (Repaso SRS)', action: 'Voltear la tarjeta actual' },
          { key: '1 / 2 / 3 / 4 (Repaso SRS)', action: 'Calificar Otra vez, Difícil, Bien o Fácil' },
          { key: 'Esc (Móvil)', action: 'Cerrar el menú lateral desplegable' },
        ],
      },
    ],
  },
];

export function getTutorialBySlug(slug: string): TutorialGuide | undefined {
  return TUTORIAL_GUIDES.find((g) => g.slug === slug);
}

export function getAdjacentTutorials(slug: string): {
  prev: TutorialGuide | null;
  next: TutorialGuide | null;
} {
  const index = TUTORIAL_GUIDES.findIndex((g) => g.slug === slug);
  if (index === -1) return { prev: null, next: null };
  return {
    prev: index > 0 ? TUTORIAL_GUIDES[index - 1] : null,
    next: index < TUTORIAL_GUIDES.length - 1 ? TUTORIAL_GUIDES[index + 1] : null,
  };
}

export function searchTutorials(query: string): TutorialGuide[] {
  const q = query.trim().toLowerCase();
  if (!q) return TUTORIAL_GUIDES;
  return TUTORIAL_GUIDES.filter(
    (g) =>
      g.title.toLowerCase().includes(q) ||
      g.summary.toLowerCase().includes(q) ||
      g.category.toLowerCase().includes(q) ||
      g.keywords.some((k) => k.toLowerCase().includes(q))
  );
}
