/**
 * content.js — Motor de contenidos LinguaStar
 * ============================================
 * Contiene SOLO la maquinaria: QType, ContentRegistry, ContentLoader.
 * Las preguntas de cada tema viven en topics/{id}.json y se cargan
 * bajo demanda cuando el jugador selecciona ese tema.
 *
 * Para añadir un tema nuevo sin tocar código:
 *   1. Crea topics/mi_tema.json (copia topics/_PLANTILLA.json)
 *   2. Añade la card del tema en TOPIC_MANIFEST de app.js
 *   ¡Listo!
 *
 * ESQUEMA topics/{id}.json
 * ─────────────────────────
 * {
 *   "meta": { "id": "ortografia", "name": "Ortografía", "icon": "✏️", "version": "1.0" },
 *   "questions": [
 *     {
 *       "id":     "or01",           ← único dentro del tema
 *       "lv":     1,                ← nivel 1-5
 *       "type":   "mcq",            ← mcq | fill | crossword | wordsearch
 *       "intro":  {                 ← contexto temático opcional
 *                   "kpop":     "BTS ...",
 *                   "ballet":   "La bailarina ...",
 *                   "princesas":"Cenicienta ...",
 *                   "h2o":      "Emma ...",
 *                   "brainrot": "Tralalero ...",
 *                   "default":  "..."    ← obligatorio si hay mapa
 *                 },
 *       "q":      "Pregunta",       ← string O mapa { themeId: string }
 *       "opts":   ["a","b","c","d"],← MCQ/FILL: array O mapa { themeId: array }
 *       "ok":     1,                ← índice correcto O mapa { themeId: number }
 *       "sent":   "Frase con ___",  ← solo FILL
 *       "blanks": ["a","b","c","d"],← solo FILL (puede ser mapa)
 *       "clue":   "Pista...",       ← solo CROSSWORD
 *       "answer": "PALABRA",        ← solo CROSSWORD (mayúsculas, sin tildes)
 *       "words":  ["PAL","ABRA"],   ← solo WORDSEARCH
 *       "pts":    10,
 *       "exp":    "Explicación con <b>HTML</b>"
 *     }
 *   ]
 * }
 */

'use strict';

// ─────────────────────────────────────────────────────────────
// QUESTION TYPES — Constantes inmutables
// ─────────────────────────────────────────────────────────────
const QType = Object.freeze({
  MCQ:        'mcq',
  FILL:       'fill',
  CROSSWORD:  'crossword',
  WORDSEARCH: 'wordsearch',
});

// ─────────────────────────────────────────────────────────────
// CONTENT REGISTRY
// Principio OCP: abierto para extensión, cerrado para modificación.
// ─────────────────────────────────────────────────────────────
const ContentRegistry = {
  _questions:     {},           // { topicId: Question[] }
  _loadedFromFile: new Set(),   // topics cuyo JSON externo ya se cargó

  /**
   * Registra preguntas para un tema.
   * @param {string}   topicId
   * @param {object[]} questions
   * @param {boolean}  fromFile  — true: reemplaza inline; false: solo si no hay versión de fichero
   */
  register(topicId, questions, fromFile = false) {
    if (fromFile) {
      this._questions[topicId] = questions;
      this._loadedFromFile.add(topicId);
    } else {
      if (this._loadedFromFile.has(topicId)) return; // fichero tiene prioridad
      if (!this._questions[topicId]) this._questions[topicId] = [];
      this._questions[topicId].push(...questions);
    }
  },

  /**
   * Devuelve las preguntas de un tema para un nivel dado.
   * Primero intenta filtrar por nivel exacto; si no hay, expande a nivel <= pedido.
   */
  getByTopicAndLevel(topicId, level) {
    const all      = this._questions[topicId] || [];
    const exact    = all.filter(q => q.lv === level);
    return exact.length > 0 ? exact : all.filter(q => q.lv <= level);
  },

  isLoadedFromFile(topicId) { return this._loadedFromFile.has(topicId); },
  getTopicIds()             { return Object.keys(this._questions); },
};

// ─────────────────────────────────────────────────────────────
// CONTENT LOADER
// Carga topics/{id}.json bajo demanda (lazy).
// Si el fichero no existe o hay error de red, el juego sigue
// funcionando con los datos que ya hubiera registrados.
// ─────────────────────────────────────────────────────────────
const ContentLoader = {
  _basePath:  './topics/',
  _attempted: new Set(),   // topics ya intentados (no reintentar)
  _pending:   {},          // { topicId: Promise } — evita fetch doble simultáneo

  /**
   * Intenta cargar {topicId}.json.
   * @returns {Promise<boolean>} — true si se cargó correctamente desde fichero
   */
  async tryLoad(topicId) {
    // Ya cargado con éxito antes → nada que hacer
    if (ContentRegistry.isLoadedFromFile(topicId)) return true;

    // Ya intentado y falló → no reintentar
    if (this._attempted.has(topicId)) return false;

    // Fetch ya en vuelo → reutilizar la misma promesa
    if (this._pending[topicId]) return this._pending[topicId];

    this._attempted.add(topicId);

    this._pending[topicId] = (async () => {
      try {
        const url = `${this._basePath}${topicId}.json`;
        const res = await fetch(url);
        if (!res.ok) return false;

        const data = await res.json();
        this._validate(data, topicId);
        ContentRegistry.register(topicId, data.questions, true);

        console.info(`[ContentLoader] ✅ ${topicId}.json → ${data.questions.length} preguntas`);
        return true;

      } catch (err) {
        // Red cortada, 404, o JSON malformado → fallback silencioso a inline
        const isSilent = !err.message ||
          err.message.includes('fetch') ||
          err.message.includes('404') ||
          err.message.includes('NetworkError');
        if (!isSilent) {
          console.warn(`[ContentLoader] ⚠️ ${topicId}.json:`, err.message);
        }
        return false;

      } finally {
        delete this._pending[topicId];
      }
    })();

    return this._pending[topicId];
  },

  /**
   * Carga varios temas en paralelo. Útil para prefetch.
   * @param {string[]} topicIds
   * @returns {Promise<{loaded: string[], inline: string[]}>}
   */
  async loadAll(topicIds) {
    await Promise.allSettled(topicIds.map(id => this.tryLoad(id)));
    const loaded = topicIds.filter(id =>  ContentRegistry.isLoadedFromFile(id));
    const inline = topicIds.filter(id => !ContentRegistry.isLoadedFromFile(id));
    if (loaded.length) console.info(`[ContentLoader] Externos: [${loaded.join(', ')}]`);
    return { loaded, inline };
  },

  /** Valida y normaliza la estructura básica del JSON */
  _validate(data, topicId) {
    if (!Array.isArray(data?.questions)) {
      throw new Error(`"questions" debe ser un array`);
    }
    data.questions.forEach((q, i) => {
      if (!q.id)   q.id   = `${topicId}_${i}`;
      if (!q.lv)   q.lv   = 1;
      if (!q.type) q.type = QType.MCQ;
      if (!q.pts)  q.pts  = 10;
    });
  },
};
