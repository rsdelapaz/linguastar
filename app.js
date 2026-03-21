/**
 * APP.JS — Motor de la aplicación LinguaStar
 * ==========================================
 * PATRONES USADOS:
 *   - State Machine  : WizardFlow gestiona pasos del wizard
 *   - Observer       : EventBus para comunicación entre módulos
 *   - Registry       : ContentRegistry (en content.js) para preguntas
 *   - Factory        : ExerciseFactory crea el HTML de cada tipo de ejercicio
 *   - Repository     : StateRepo gestiona persistencia
 *   - Strategy       : Cada tipo de ejercicio es una estrategia de renderizado
 *
 * PRINCIPIOS SOLID:
 *   - SRP: Cada objeto tiene una única responsabilidad
 *   - OCP: Añadir un tipo de ejercicio = añadir una entrada en ExerciseFactory
 *   - LSP: Todas las estrategias de ejercicio implementan la misma interfaz
 *   - ISP: Interfaces pequeñas y específicas
 *   - DIP: Los módulos dependen de abstracciones, no de implementaciones concretas
 */

'use strict';

// ─────────────────────────────────────────────────────────────
// CONSTANTS
// ─────────────────────────────────────────────────────────────
const STORAGE_KEY  = 'linguastar_v4';
const TIMER_SECS   = 25;
const MAX_LIVES    = 3;
const XP_PER_LEVEL_BASE     = 200;
const XP_GROWTH_FACTOR      = 1.4;

// Modos de partida: corta / media / larga
const GAME_MODES = [
  { id:'short',  label:'Corta',   emoji:'⚡', questions:3,  desc:'3 preguntas rápidas' },
  { id:'medium', label:'Media',   emoji:'🎯', questions:5,  desc:'5 preguntas' },
  { id:'long',   label:'Larga',   emoji:'🏆', questions:10, desc:'10 preguntas completas' },
];

// Niveles descriptivos
const LEVEL_META = [
  { n:1, label:'Nivel Básico',    desc:'Primeros pasos',    emoji:'⭐' },
  { n:2, label:'Nivel Medio',     desc:'Construyendo bases', emoji:'🌟' },
  { n:3, label:'Nivel Avanzado',  desc:'Aplicando reglas',   emoji:'💫' },
  { n:4, label:'Nivel Experto',   desc:'Dominio avanzado',   emoji:'✨' },
  { n:5, label:'Nivel Maestro',   desc:'Reto final',         emoji:'🏆' },
];

// Logros: condición es una función pura (s) => boolean
const TROPHIES = [
  { id:'first_win',   em:'🥇', name:'Primera Victoria',    hint:'Responde 5 preguntas correctamente',  check: s => s.totalCorrect >= 5 },
  { id:'all_topics',  em:'🌟', name:'Exploradora Completa', hint:'Completa al menos 1 nivel en 10 temas', check: s => Object.keys(s.done).length >= 10 },
  { id:'streak3',     em:'🔥', name:'En Racha',             hint:'Juega 3 días seguidos',               check: s => s.streak >= 3 },
  { id:'perfect',     em:'💎', name:'Perfección',           hint:'Completa una ronda sin errores',      check: s => s.perfectRuns >= 1 },
  { id:'combo5',      em:'🎯', name:'Combo x5',             hint:'Consigue un combo de 5 seguidas',     check: s => s.maxCombo >= 5 },
  { id:'speed5',      em:'⚡', name:'Velocidad Láser',      hint:'5 respuestas ultrarrápidas',          check: s => s.fastAnswers >= 5 },
  { id:'crossword3',  em:'📝', name:'Crucigrama Pro',       hint:'Completa 3 crucigramas',              check: s => (s.crosswords||0) >= 3 },
  { id:'wordsearch3', em:'🔍', name:'Buscadora',            hint:'Encuentra palabras en 3 sopas',       check: s => (s.wordSearches||0) >= 3 },
  { id:'level5',      em:'🏆', name:'Maestra LinguaStar',   hint:'Sube al nivel 5',                    check: s => s.level >= 5 },
];

// Temas de la aplicación (paleta de colores y contextos narrativos)
const THEMES = {
  kpop:       { name:'K-Pop Stars',       emoji:'🎤', hue:315, ctx:['Tu grupo graba un nuevo álbum. El director revisa tu texto:','Audición en Seoul. El jurado evalúa tu español:','Tu fanbase espera un mensaje sin errores:','El letrista pide tu ayuda con la canción:'] },
  ballet:     { name:'Ballet Royale',     emoji:'🩰', hue:340, ctx:['El programa del espectáculo tiene una errata. ¡Corrígela!','La maestra de ballet te hace una pregunta de lengua:','Antes del estreno, el impresor espera tu revisión:','La directora artística pone a prueba tu español:'] },
  gymnastics: { name:'Gimnasia',          emoji:'🎀', hue:195, ctx:['El juez del campeonato te pone un reto de lengua:','Tu entrenadora necesita que completes esta frase:','Para el discurso del podio, usa el español correctamente:','Tu ficha de inscripción tiene un error. ¡Corrígelo!'] },
  h2o:        { name:'H2O Sirenas',       emoji:'🧜‍♀️', hue:185, ctx:['Emma y Cleo descifran un mensaje submarino:','El diario secreto de Mako Island dice:','Zane encontró una botella con este mensaje:','El libro mágico de la cueva pide que respondas:'] },
  hannah:     { name:'Hannah Montana',    emoji:'⭐',  hue:270, ctx:['Miley escribe la letra de su nueva canción:','Lilly te manda un mensaje antes del concierto:','El guión del episodio tiene un error. ¡Encuéntralo!','Oliver necesita tu ayuda con el trabajo de lengua:'] },
  princesas:  { name:'Princesas Disney',  emoji:'👸',  hue:330, ctx:['Cenicienta recibió un mensaje del Príncipe. ¡Ayúdala a leerlo bien!','Elsa escribe en su diario del castillo de hielo:','Ariel encontró un mensaje en una botella del mundo humano:','Bella busca la respuesta correcta en la gran biblioteca del castillo:'] },
  adivinanzas:{ name:'Adivinanzas',       emoji:'🤔',  hue:40,  ctx:['¡Adivina, adivinanza! Para resolverla necesitas saber lengua:','El duende del bosque te propone un reto lingüístico:','La esfinge del laberinto pregunta antes de dejarte pasar:','El libro de los misterios tiene este enigma para ti:'] },
  chistes:    { name:'Chistes',           emoji:'😂',  hue:55,  ctx:['Para contar el chiste bien, ¡hay que escribirlo sin faltas!','El mago de la risa necesita que corrijas su guión:','El payaso Risitas te manda este trabalenguas:','El libro de los chistes tiene una errata. ¡Búscala!'] },
  brainrot:   { name:'Italian Brainrot',  emoji:'🦅',  hue:20,  ctx:['Tralalero Tralala necesita que corrijas su mensaje:','Bombardiro Crocodilo te desafía con esta pregunta:','Cappuccino Assassino pide tu ayuda con el español:','Bombombini Gusini encontró este texto con errores:'] },
};

// ─────────────────────────────────────────────────────────────
// STATE REPOSITORY — Única fuente de verdad, persistencia aislada
// ─────────────────────────────────────────────────────────────
const StateRepo = (() => {
  const DEFAULT = {
    name: 'Jugadora',
    level: 1, xp: 0, xpNext: XP_PER_LEVEL_BASE,
    points: 0, streak: 0, lastDay: null,
    theme: 'kpop',
    done: {}, stars: {}, badges: [], mistakes: {},
    totalCorrect: 0, perfectRuns: 0, fastAnswers: 0,
    maxCombo: 0, crosswords: 0, wordSearches: 0,
    // Screen time
    sessionCount: 0,        // sessions played today
    sessionCountDate: null, // date string of last count reset
    totalPlayToday: 0,      // minutes played today
    playDateToday: null,
  };

  let _state = { ...DEFAULT };

  return {
    load() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          // Normalize badges: old versions stored as object {}, new version is array []
          if (parsed.badges && !Array.isArray(parsed.badges)) {
            parsed.badges = Object.keys(parsed.badges);
          }
          _state = { ...DEFAULT, ...parsed };
        }
      } catch { _state = { ...DEFAULT }; }
    },
    save() {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(_state)); } catch { /* quota exceeded */ }
    },
    get()      { return _state; },
    patch(obj) { Object.assign(_state, obj); this.save(); },
    reset()    { _state = { ...DEFAULT }; this.save(); },
  };
})();

// ─────────────────────────────────────────────────────────────
// EVENT BUS — Pub/Sub para desacoplar módulos
// ─────────────────────────────────────────────────────────────
const EventBus = (() => {
  const _listeners = {};
  return {
    on(event, fn)  { (_listeners[event] = _listeners[event] || []).push(fn); },
    off(event, fn) { _listeners[event] = (_listeners[event] || []).filter(f => f !== fn); },
    emit(event, data) { (_listeners[event] || []).forEach(fn => fn(data)); },
  };
})();

// ─────────────────────────────────────────────────────────────
// SCREEN TIME — Control de tiempo de pantalla y bienestar
// ─────────────────────────────────────────────────────────────
const ScreenTime = (() => {
  const SESSION_WARN   = 3;   // warn after N sessions
  const SESSION_BLOCK  = 5;   // soft-block after N sessions  
  const MINUTES_WARN   = 20;  // warn after N minutes/day
  const MINUTES_BLOCK  = 40;  // soft-block after N min/day
  let _sessionStart = null;

  function _today() { return new Date().toISOString().slice(0,10); }

  function startSession() {
    _sessionStart = Date.now();
    const s = StateRepo.get();
    const today = _today();
    const sameDay = s.sessionCountDate === today;
    StateRepo.patch({
      sessionCount:    sameDay ? (s.sessionCount || 0) + 1 : 1,
      sessionCountDate: today,
      totalPlayToday:  sameDay ? (s.totalPlayToday || 0) : 0,
      playDateToday:   today,
    });
  }

  function endSession() {
    if (!_sessionStart) return;
    const mins = (Date.now() - _sessionStart) / 60000;
    _sessionStart = null;
    const s = StateRepo.get();
    const today = _today();
    const sameDay = s.playDateToday === today;
    StateRepo.patch({ totalPlayToday: (sameDay ? (s.totalPlayToday || 0) : 0) + mins });
  }

  function check() {
    const s = StateRepo.get();
    const today = _today();
    const sessions = s.sessionCountDate === today ? (s.sessionCount || 0) : 0;
    const mins     = s.playDateToday === today ? Math.round(s.totalPlayToday || 0) : 0;

    if (sessions >= SESSION_BLOCK || mins >= MINUTES_BLOCK) {
      return { level: 'block', sessions, mins };
    }
    if (sessions >= SESSION_WARN || mins >= MINUTES_WARN) {
      return { level: 'warn', sessions, mins };
    }
    return { level: 'ok', sessions, mins };
  }

  function showBreakModal(level, data) {
    const existing = document.getElementById('break-modal');
    if (existing) existing.remove();

    const isBlock = level === 'block';
    const msg = isBlock
      ? `Has jugado <strong>${data.sessions} partidas</strong> y <strong>${data.mins} minutos</strong> hoy. ¡Es momento de descansar la vista y el cerebro! 🧠`
      : `Ya llevas <strong>${data.sessions} partidas</strong> hoy. ¡Recuerda hacer pausas! Tus ojos y tu cerebro lo agradecerán. 👀`;

    const modal = document.createElement('div');
    modal.id = 'break-modal';
    modal.className = `break-modal ${isBlock ? 'break-block' : 'break-warn'}`;
    modal.innerHTML = `
      <div class="break-inner">
        <div class="break-emoji">${isBlock ? '🛑' : '⏰'}</div>
        <h2 class="break-title">${isBlock ? '¡Hora de descansar!' : '¡Atención!'}</h2>
        <p class="break-msg">${msg}</p>
        <div class="break-tips">
          <div class="break-tip">👀 Mira por la ventana 20 segundos</div>
          <div class="break-tip">🚶 Da un pequeño paseo</div>
          <div class="break-tip">💧 Bebe un vaso de agua</div>
        </div>
        ${isBlock
          ? `<button class="btn btn-primary" id="btn-break-ok">✅ ¡Entendido! Vuelvo más tarde</button>`
          : `<button class="btn btn-primary" id="btn-break-ok">✅ ¡Haré una pausa!</button>
             <button class="btn btn-ghost" id="btn-break-cont">Continuar de todas formas</button>`
        }
      </div>`;
    document.body.appendChild(modal);
    requestAnimationFrame(() => modal.classList.add('break-on'));

    document.getElementById('btn-break-ok')?.addEventListener('click', () => {
      modal.classList.remove('break-on');
      setTimeout(() => modal.remove(), 400);
      if (isBlock) WizardFlow.backToTopics();
    });
    document.getElementById('btn-break-cont')?.addEventListener('click', () => {
      modal.classList.remove('break-on');
      setTimeout(() => modal.remove(), 400);
    });
  }

  function checkAndWarn() {
    const result = check();
    if (result.level !== 'ok') showBreakModal(result.level, result);
    return result.level;
  }

  return { startSession, endSession, check, checkAndWarn };
})();

// ─────────────────────────────────────────────────────────────
// MASCOT — Personaje animado que reacciona a las acciones
// ─────────────────────────────────────────────────────────────
const Mascot = (() => {
  const REACTIONS = {
    correct:['🌟','✨','💫','⭐','🎉','🙌','👏','🤩','🥳'],
    wrong:  ['😬','💪','🤔','📚','💡','🧐','😤'],
    combo:  ['🔥','🚀','⚡','💣','🎯','💎'],
    perfect:['👑','🏆','💎','🌈','🎆'],
    hint:   ['💡','😉','👀','🕵️'],
  };

  function react(type, extra) {
    const pool = (type === 'combo' && extra >= 5) ? REACTIONS.perfect : (REACTIONS[type] || REACTIONS.correct);
    const emoji = pool[Math.floor(Math.random() * pool.length)];
    const el = document.createElement('div');
    el.className = 'mascot-pop';
    el.textContent = emoji;
    el.style.cssText = `right:${16 + Math.random()*40}px; bottom:${90 + Math.random()*50}px;`;
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('mascot-on'));
    setTimeout(() => { el.classList.remove('mascot-on'); setTimeout(() => el.remove(), 400); }, 1400);
  }

  function pulsCombo() {
    const el = document.getElementById('g-combo');
    if (el) { el.classList.remove('combo-pulse'); void el.offsetWidth; el.classList.add('combo-pulse'); }
  }

  return { react, pulsCombo };
})();

// ─────────────────────────────────────────────────────────────
const WordSearchBuilder = (() => {
  const SIZE = 9;
  const DIRS = [[0,1],[1,0],[1,1],[-1,1],[0,-1],[-1,0],[-1,-1],[1,-1]];
  const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  function build(words) {
    const grid = Array.from({ length: SIZE }, () => Array(SIZE).fill(''));
    const placed = [];
    for (const word of words) {
      const w = word.toUpperCase().replace(/[ÁÉÍÓÚ]/g, c => ({Á:'A',É:'E',Í:'I',Ó:'O',Ú:'U'}[c]||c));
      let ok = false;
      for (let t = 0; t < 300 && !ok; t++) {
        const [dr, dc] = DIRS[Math.floor(Math.random() * DIRS.length)];
        const r = Math.floor(Math.random() * SIZE);
        const c = Math.floor(Math.random() * SIZE);
        if (_fits(grid, w, r, c, dr, dc)) {
          for (let i = 0; i < w.length; i++) grid[r+dr*i][c+dc*i] = w[i];
          placed.push({ word: w, r, c, dr, dc });
          ok = true;
        }
      }
      // Fallback: insert horizontally at row idx
      if (!ok) {
        const row = placed.length % SIZE;
        for (let i = 0; i < w.length && i < SIZE; i++) grid[row][i] = w[i];
        placed.push({ word: w, r: row, c: 0, dr: 0, dc: 1 });
      }
    }
    // Fill blanks
    for (let r = 0; r < SIZE; r++)
      for (let c = 0; c < SIZE; c++)
        if (!grid[r][c]) grid[r][c] = ALPHA[Math.floor(Math.random() * ALPHA.length)];
    return { grid, placed };
  }

  function _fits(grid, word, r, c, dr, dc) {
    for (let i = 0; i < word.length; i++) {
      const nr = r + dr*i, nc = c + dc*i;
      if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) return false;
      if (grid[nr][nc] !== '' && grid[nr][nc] !== word[i]) return false;
    }
    return true;
  }

  function checkSelection(placed, r1, c1, r2, c2) {
    const dr = r2-r1, dc = c2-c1;
    const mag = Math.max(Math.abs(dr), Math.abs(dc));
    if (!mag) return null;
    const ur = dr/mag, uc = dc/mag;
    for (const p of placed) {
      if (p.word.length !== mag + 1) continue;
      let match = true;
      for (let i = 0; i < p.word.length; i++) {
        if (p.r+p.dr*i !== r1+Math.round(ur*i) || p.c+p.dc*i !== c1+Math.round(uc*i)) { match = false; break; }
      }
      if (match) return p.word;
    }
    return null;
  }

  return { build, checkSelection, SIZE };
})();

// ─────────────────────────────────────────────────────────────
// EXERCISE FACTORY — Strategy Pattern
// Añadir un nuevo tipo: registrar nueva clave con { render, attach }
// ─────────────────────────────────────────────────────────────
const ExerciseFactory = {
  _strategies: {},

  /** Registra una estrategia de ejercicio */
  register(type, strategy) {
    this._strategies[type] = strategy;
  },

  /**
   * Resuelve los campos temáticos de una pregunta según el themeId activo.
   * Un campo temático es un objeto { themeId: valor, default: valor }.
   * Si el campo es string/array directamente, lo devuelve sin cambios.
   *
   * Campos soportados: intro, q (texto pregunta), opts (opciones MCQ),
   *   sent (frase fill), blanks (opciones fill), clue (crucigrama).
   */
  _resolve(q, themeId) {
    const pick = (val) => {
      if (!val || typeof val !== 'object' || Array.isArray(val)) return val;
      return val[themeId] || val.default || Object.values(val)[0];
    };
    // Devuelve una copia de q con campos temáticos resueltos
    const resolved = { ...q };
    resolved.intro  = pick(q.intro);
    resolved.q      = pick(q.q)     || q.q;
    resolved.opts   = pick(q.opts)  || q.opts;    // puede ser array o map
    resolved.sent   = pick(q.sent)  || q.sent;
    resolved.blanks = pick(q.blanks)|| q.blanks;
    resolved.clue   = pick(q.clue)  || q.clue;
    // ok puede ser un map también (cuando las opciones cambian, el índice correcto también)
    resolved.ok     = pick(q.ok) !== undefined ? pick(q.ok) : q.ok;
    return resolved;
  },

  /** Crea el HTML del ejercicio */
  renderHTML(q, themeCtx) {
    const strategy = this._strategies[q.type];
    if (!strategy) return `<p class="error">Tipo desconocido: ${q.type}</p>`;

    const themeId = themeCtx?.themeId || 'default';
    const rq = this._resolve(q, themeId);  // resolved question

    const wordBlock = rq.word ? `<div class="q-word">${rq.word}</div>` : '';
    let introBlock = '';
    if (rq.intro) {
      introBlock = `<div class="q-intro"><em>${rq.intro}</em></div>`;
    }
    return wordBlock + introBlock + strategy.renderHTML(rq, themeCtx);
  },

  /** Adjunta eventos interactivos tras insertar en DOM */
  attachEvents(q, callbacks, themeCtx) {
    const strategy = this._strategies[q.type];
    if (!strategy?.attachEvents) return;
    const themeId = themeCtx?.themeId || 'default';
    const rq = this._resolve(q, themeId);
    strategy.attachEvents(rq, callbacks);
  },
};

// Estrategia: MCQ
ExerciseFactory.register(QType.MCQ, {
  renderHTML(q) {
    const shuffled = [...q.opts]
      .map((opt, i) => ({ opt, orig: i }))
      .sort(() => Math.random() - 0.5);
    // Guarda el mapping en el elemento (lo leemos en attachEvents)
    window._mcqShuffle = shuffled;
    return `
      <p class="q-text">${q.q}</p>
      <div class="opts" data-correct="${q.ok}">
        ${shuffled.map((item, i) => `
          <button class="opt" data-orig="${item.orig}" data-idx="${i}">
            ${item.opt}
          </button>`).join('')}
      </div>`;
  },
  attachEvents(q, { onAnswer }) {
    document.querySelectorAll('.opt').forEach(btn => {
      btn.addEventListener('click', () => {
        const origIdx = parseInt(btn.dataset.orig);
        const isCorrect = origIdx === q.ok;
        document.querySelectorAll('.opt').forEach(b => {
          b.disabled = true;
          if (parseInt(b.dataset.orig) === q.ok) b.classList.add('opt-ok');
          if (b === btn && !isCorrect) b.classList.add('opt-ng');
        });
        onAnswer(isCorrect);
      });
    });
  },
});

// Estrategia: Fill-blank
ExerciseFactory.register(QType.FILL, {
  renderHTML(q) {
    const shuffled = [...q.blanks]
      .map((b, i) => ({ b, orig: i }))
      .sort(() => Math.random() - 0.5);
    window._fillShuffle = shuffled;
    const sentence = q.sent.replace('_____', '<span id="fill-slot" class="fill-slot">_____</span>');
    return `
      <p class="q-text">${q.q}</p>
      <div class="fill-sent">${sentence}</div>
      <div class="chips">
        ${shuffled.map(item => `
          <button class="chip" data-orig="${item.orig}">${item.b}</button>`
        ).join('')}
      </div>
      <button class="btn-confirm btn btn-primary" id="btn-confirm" disabled>
        ✓ Confirmar
      </button>`;
  },
  attachEvents(q, { onAnswer }) {
    let selected = null;
    document.querySelectorAll('.chip').forEach(chip => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('.chip').forEach(c => c.classList.remove('chip-sel'));
        chip.classList.add('chip-sel');
        selected = parseInt(chip.dataset.orig);
        document.getElementById('fill-slot').textContent = chip.textContent.trim();
        document.getElementById('btn-confirm').disabled = false;
      });
    });
    document.getElementById('btn-confirm').addEventListener('click', () => {
      if (selected === null) return;
      const isCorrect = selected === q.ok;
      document.querySelectorAll('.chip').forEach(c => { c.disabled = true; c.classList.remove('chip-sel'); });
      document.getElementById('btn-confirm').disabled = true;
      // Highlight result
      document.querySelectorAll('.chip').forEach(c => {
        if (parseInt(c.dataset.orig) === q.ok) c.classList.add('opt-ok');
        if (parseInt(c.dataset.orig) === selected && !isCorrect) c.classList.add('opt-ng');
      });
      onAnswer(isCorrect);
    });
  },
});

// Estrategia: Crossword
ExerciseFactory.register(QType.CROSSWORD, {
  renderHTML(q) {
    const len = (q.answer || '').length;
    const cells = Array.from({ length: len }, (_, i) => `
      <input type="text" class="cw-cell" id="cw-${i}" maxlength="1"
             inputmode="text" autocomplete="off" autocorrect="off">`
    ).join('');
    return `
      <p class="q-text">🔡 Crucigrama</p>
      <div class="cw-clue">🧩 <strong>${q.clue}</strong></div>
      <div class="cw-counter"><span class="cw-counter-n">${len}</span> letras</div>
      <div class="cw-cells">${cells}</div>
      <div class="cw-actions">
        <button class="btn btn-ghost btn-sm" id="btn-cw-hint">💡 Pista: primera letra</button>
        <button class="btn btn-primary btn-confirm" id="btn-cw-check">✓ Comprobar</button>
      </div>`;
  },
  attachEvents(q, { onAnswer }) {
    const len = q.answer.length;
    let hintsUsed = 0;

    for (let i = 0; i < len; i++) {
      const el = document.getElementById(`cw-${i}`);
      if (!el) continue;
      el.addEventListener('input', () => {
        el.value = el.value.toUpperCase().replace(/[^A-ZÁÉÍÓÚÑÜ]/g, '').slice(-1);
        if (el.value && i < len - 1) document.getElementById(`cw-${i+1}`)?.focus();
      });
      el.addEventListener('keydown', e => {
        if (e.key === 'Backspace' && !el.value && i > 0) document.getElementById(`cw-${i-1}`)?.focus();
        if (e.key === 'Enter') checkWord();
      });
    }
    document.getElementById('cw-0')?.focus();

    // Hint: reveal next unfilled letter
    document.getElementById('btn-cw-hint')?.addEventListener('click', () => {
      for (let i = 0; i < len; i++) {
        const el = document.getElementById(`cw-${i}`);
        if (el && !el.value && !el.disabled) {
          el.value = q.answer[i].toUpperCase();
          el.classList.add('cw-hint-fill');
          hintsUsed++;
          if (i < len - 1) document.getElementById(`cw-${i+1}`)?.focus();
          FX.toast(`💡 Letra ${i+1}: "${q.answer[i].toUpperCase()}"`, 'info');
          break;
        }
      }
    });

    function checkWord() {
      const typed = Array.from({ length: len }, (_, i) =>
        document.getElementById(`cw-${i}`)?.value || ''
      ).join('').toUpperCase();

      const isCorrect = typed === q.answer.toUpperCase();
      for (let i = 0; i < len; i++) {
        const el = document.getElementById(`cw-${i}`);
        if (el) {
          el.disabled = true;
          el.classList.add(isCorrect ? 'cw-ok' : 'cw-ng');
          if (!isCorrect) el.value = q.answer[i];
        }
      }
      document.getElementById('btn-cw-check').disabled = true;
      document.getElementById('btn-cw-hint').disabled = true;
      onAnswer(isCorrect);
    }

    document.getElementById('btn-cw-check').addEventListener('click', checkWord);
  },
});

// Estrategia: Word Search — state in closure (NOT on `this`)
ExerciseFactory.register(QType.WORDSEARCH, {
  renderHTML(q) {
    const words = q.words || [];
    const wsData = WordSearchBuilder.build(words);
    // Store on window._wsState so attachEvents can access without `this` issues
    window._wsState = { wsData, found: [], words: words.map(w =>
      w.toUpperCase().replace(/[ÁÉÍÓÚ]/g, c => ({Á:'A',É:'E',Í:'I',Ó:'O',Ú:'U'}[c]||c)))
    };

    const N = WordSearchBuilder.SIZE;
    const cells = wsData.grid.flat().map((letter, idx) => {
      const r = Math.floor(idx / N), c = idx % N;
      return `<div class="ws-cell" data-r="${r}" data-c="${c}">${letter}</div>`;
    }).join('');

    const targets = words.map(w =>
      `<span class="ws-word" id="wt-${w.toUpperCase().replace(/[ÁÉÍÓÚ]/g,c=>({Á:'A',É:'E',Í:'I',Ó:'O',Ú:'U'}[c]||c))}">${w}</span>`
    ).join('');

    return `
      <p class="q-text">🔍 Sopa de Letras</p>
      <p class="q-subtitle">${q.q || 'Encuentra todas las palabras'}</p>
      <div class="ws-words" id="ws-words">${targets}</div>
      <div class="ws-grid" id="ws-grid" style="grid-template-columns:repeat(${N},1fr)">${cells}</div>
      <button class="btn btn-ghost btn-sm ws-hint-btn" id="btn-ws-hint" style="margin-top:8px;align-self:center">
        💡 Pista (revelar una palabra)
      </button>`;
  },

  attachEvents(q, { onAnswer }) {
    const N = WordSearchBuilder.SIZE;
    // Use closure state — NEVER `this` inside event handlers
    const state = window._wsState;
    if (!state) return;

    let pressing = false, startR = -1, startC = -1;
    const cell = (r, c) => document.querySelector(`.ws-cell[data-r="${r}"][data-c="${c}"]`);
    const clearSel = () => document.querySelectorAll('.ws-cell.ws-sel').forEach(el => el.classList.remove('ws-sel'));

    const highlightPath = (r1, c1, r2, c2) => {
      clearSel();
      const dr = r2-r1, dc = c2-c1, mag = Math.max(Math.abs(dr), Math.abs(dc));
      if (!mag) { cell(r1,c1)?.classList.add('ws-sel'); return; }
      const ur = dr/mag, uc = dc/mag;
      for (let i = 0; i <= mag; i++)
        cell(Math.round(r1+ur*i), Math.round(c1+uc*i))?.classList.add('ws-sel');
    };

    const markFound = (word, r1, c1, r2, c2) => {
      const mag = Math.max(Math.abs(r2-r1), Math.abs(c2-c1));
      if (mag > 0) {
        const ur = (r2-r1)/mag, uc = (c2-c1)/mag;
        for (let i = 0; i <= mag; i++)
          cell(Math.round(r1+ur*i), Math.round(c1+uc*i))?.classList.add('ws-found');
      } else {
        cell(r1,c1)?.classList.add('ws-found');
      }
      const wordEl = document.getElementById(`wt-${word}`);
      if (wordEl) wordEl.classList.add('ws-word-found');
      FX.spark(window.innerWidth/2, window.innerHeight*0.55);
      FX.xpPop('+5⭐');
    };

    const checkComplete = () => {
      if (state.found.length >= state.words.length) {
        // Small delay so player sees last word highlighted
        setTimeout(() => onAnswer(true), 600);
      }
    };

    const grid = document.getElementById('ws-grid');
    if (!grid) return;

    const getEventCell = e => {
      let target = e.target;
      if (e.touches) {
        const touch = e.touches[0] || e.changedTouches[0];
        target = document.elementFromPoint(touch.clientX, touch.clientY);
      }
      return target?.closest?.('.ws-cell') || null;
    };

    const startDrag = e => {
      e.preventDefault();
      const cl = getEventCell(e); if (!cl) return;
      pressing = true;
      const r = parseInt(cl.dataset.r), c = parseInt(cl.dataset.c);
      startR = r; startC = c;
      cl.classList.add('ws-sel');
    };

    const moveDrag = e => {
      e.preventDefault();
      if (!pressing) return;
      const cl = getEventCell(e); if (!cl) return;
      highlightPath(startR, startC, parseInt(cl.dataset.r), parseInt(cl.dataset.c));
    };

    const endDrag = e => {
      if (!pressing) return;
      pressing = false;
      let endR = startR, endC = startC;
      const cl = getEventCell(e);
      if (cl) { endR = parseInt(cl.dataset.r); endC = parseInt(cl.dataset.c); }

      const found = WordSearchBuilder.checkSelection(state.wsData.placed, startR, startC, endR, endC);
      clearSel();
      if (found && !state.found.includes(found)) {
        state.found.push(found);
        markFound(found, startR, startC, endR, endC);
        checkComplete();
      }
    };

    grid.addEventListener('mousedown',  startDrag);
    grid.addEventListener('mousemove',  moveDrag);
    grid.addEventListener('mouseup',    endDrag);
    grid.addEventListener('touchstart', startDrag, { passive: false });
    grid.addEventListener('touchmove',  moveDrag,  { passive: false });
    grid.addEventListener('touchend',   endDrag);

    // Hint button — reveals the first unfound word
    const hintBtn = document.getElementById('btn-ws-hint');
    if (hintBtn) {
      hintBtn.addEventListener('click', () => {
        const unfound = state.words.filter(w => !state.found.includes(w));
        if (!unfound.length) return;
        const target = unfound[0];
        const placement = state.wsData.placed.find(p => p.word === target);
        if (!placement) return;
        // Flash the cells of the word
        for (let i = 0; i < placement.word.length; i++) {
          const r = placement.r + placement.dr * i;
          const c2 = placement.c + placement.dc * i;
          const el = cell(r, c2);
          if (el) {
            el.classList.add('ws-hint');
            setTimeout(() => el.classList.remove('ws-hint'), 1800);
          }
        }
        hintBtn.disabled = true;
        hintBtn.textContent = '💡 Pista usada';
        FX.toast('💡 ¡Fíjate en las celdas iluminadas!', 'info');
      });
    }
  },
});

// ─────────────────────────────────────────────────────────────
// GAME SESSION — Gestiona una partida completa
// ─────────────────────────────────────────────────────────────
const GameSession = (() => {
  let _questions = [], _idx = 0, _score = 0, _correct = 0;
  let _combo = 0, _maxCombo = 0, _lives = MAX_LIVES;
  let _timer = null, _timeLeft = TIMER_SECS;
  let _tStart = 0, _topicId = '', _level = 1, _numQ = 5;
  let _answered = false;

  // ── No-repeat tracking ───────────────────────────────────
  // _seenIds tracks all question IDs shown in this session.
  // Questions are only repeated once every unique ID has been seen.
  let _seenIds = new Set();

  function start(topicId, level, numQuestions) {
    _topicId = topicId; _level = level; _numQ = numQuestions || 5;
    _seenIds = new Set();  // reset no-repeat tracker per session
    _questions = _buildQuestions(topicId, level, _numQ);
    _idx = 0; _score = 0; _correct = 0; _combo = 0; _maxCombo = 0;
    _lives = MAX_LIVES; _tStart = Date.now(); _answered = false;
    _renderQuestion();
  }

  function _buildQuestions(topicId, level, limit) {
    const s = StateRepo.get();
    const mistakes = s.mistakes || {};

    // Get pool for this level (fallback: expand to all levels if needed)
    let pool = ContentRegistry.getByTopicAndLevel(topicId, level);
    if (pool.length === 0) pool = (ContentRegistry._questions[topicId] || []);
    if (pool.length === 0) return [];

    // Split: unseen first (no-repeat guarantee), then seen
    const unseen = pool.filter(q => !_seenIds.has(q.id));
    const seen   = pool.filter(q =>  _seenIds.has(q.id));

    // Within each group: prioritise questions the player got wrong, then shuffle
    const sortByMistakes = arr => {
      const withErr = arr.filter(q => (mistakes[q.id] || 0) > 0)
                         .sort((a, b) => (mistakes[b.id]||0) - (mistakes[a.id]||0));
      const fresh   = arr.filter(q => !(mistakes[q.id] || 0))
                         .sort(() => Math.random() - 0.5);
      return [...withErr, ...fresh];
    };

    const ordered = [...sortByMistakes(unseen), ...sortByMistakes(seen)];

    // Build the session list, cycling if pool < limit
    // Anti-consecutive-duplicate: if the next question would repeat the last one,
    // swap it with the one after (or skip to the next cycle pass).
    const result = [];
    const pass   = [...ordered];
    let lastId   = null;

    while (result.length < limit) {
      if (pass.length === 0) {
        // All questions exhausted: start a new shuffled cycle
        _seenIds.clear();
        pass.push(...[...pool].sort(() => Math.random() - 0.5));
      }

      // If only one question left in pool and it would repeat, just use it
      if (pool.length === 1) {
        const q = pass.shift();
        _seenIds.add(q.id);
        result.push(q);
        lastId = q.id;
        continue;
      }

      // Avoid placing the same question consecutively
      if (pass[0]?.id === lastId && pass.length > 1) {
        // Swap with the next available question
        const tmp = pass[0];
        pass[0] = pass[1];
        pass[1] = tmp;
      }

      const q = pass.shift();
      _seenIds.add(q.id);
      result.push(q);
      lastId = q.id;
    }
    return result;
  }

  function _renderQuestion() {
    if (_idx >= _questions.length) { _end(); return; }
    _answered = false;

    const q = _questions[_idx];
    const total = _questions.length;
    const s = StateRepo.get();
    const theme = THEMES[s.theme] || THEMES.kpop;
    const ctx = theme.ctx[Math.floor(Math.random() * theme.ctx.length)];

    // Update progress UI
    UI.setGameHeader(`Pregunta ${_idx + 1} de ${total}`, _idx / total * 100, _idx, total);
    UI.setLives(_lives);
    UI.setCombo(_combo);

    // Build exercise HTML
    const contextHTML = `
      <div class="q-ctx">
        <span class="q-ctx-emoji">${theme.emoji}</span>
        <div class="q-ctx-text"><strong>${theme.name}:</strong> ${ctx}</div>
      </div>`;

    const themeCtx = { theme, ctx, themeId: s.theme };
    const exerciseHTML = ExerciseFactory.renderHTML(q, themeCtx);
    document.getElementById('q-area').innerHTML = contextHTML + exerciseHTML;

    // Attach interactivity
    ExerciseFactory.attachEvents(q, { onAnswer: (isCorrect) => _handleAnswer(q, isCorrect) }, themeCtx);

    _startTimer();
  }

  function _handleAnswer(q, isCorrect) {
    if (_answered) return;
    _answered = true;
    _stopTimer();

    const s = StateRepo.get();
    let pts = 0;  // declared here so it's accessible in showFeedback below

    if (isCorrect) {
      const timeBonus  = Math.floor((_timeLeft / TIMER_SECS) * 8);
      const comboBonus = _combo >= 4 ? 15 : _combo >= 2 ? 8 : 0;
      pts = q.pts + timeBonus + comboBonus;

      _score   += pts;
      _correct += 1;
      _combo   += 1;
      _maxCombo = Math.max(_maxCombo, _combo);
      UI.setScore(_score);

      const newMistakes = { ...s.mistakes };
      if (newMistakes[q.id]) newMistakes[q.id] = Math.max(0, newMistakes[q.id] - 1);
      const fastAnswers = _timeLeft >= TIMER_SECS - 5 ? (s.fastAnswers || 0) + 1 : (s.fastAnswers || 0);

      StateRepo.patch({
        points: s.points + pts, xp: s.xp + pts,
        totalCorrect: (s.totalCorrect || 0) + 1,
        mistakes: newMistakes, fastAnswers,
      });

      _checkLevelUp();
      FX.spark(window.innerWidth / 2, window.innerHeight * 0.45);
      FX.xpPop(`+${pts}⭐`);
      if (_combo >= 3) {
        FX.toast(`🔥 ¡Combo x${_combo}!`, 'ok');
        Mascot.react('combo', _combo);
        Mascot.pulsCombo();
      } else {
        Mascot.react('correct');
      }
      if (_combo >= 5) FX.confetti(30);
      else if (pts >= 20) FX.confetti(12);

      if (q.type === QType.CROSSWORD) StateRepo.patch({ crosswords: (s.crosswords || 0) + 1 });
      if (q.type === QType.WORDSEARCH) StateRepo.patch({ wordSearches: (s.wordSearches || 0) + 1 });

    } else {
      _lives -= 1;
      _combo  = 0;
      UI.setLives(_lives);
      Mascot.react('wrong');

      const newMistakes = { ...s.mistakes };
      newMistakes[q.id] = (newMistakes[q.id] || 0) + 1;
      StateRepo.patch({ mistakes: newMistakes });
    }

    UI.setCombo(_combo);
    UI.showFeedback(isCorrect, q.exp, pts, () => {
      if (_lives <= 0) { _end(); return; }
      _idx++;
      _renderQuestion();
    });
  }

  function _startTimer() {
    _timeLeft = TIMER_SECS;
    UI.setTimer(_timeLeft, TIMER_SECS);
    _timer = setInterval(() => {
      _timeLeft -= 1;
      UI.setTimer(_timeLeft, TIMER_SECS);
      if (_timeLeft <= 0) {
        _stopTimer();
        if (!_answered) {
          _answered = true;
          _handleAnswer(_questions[_idx], false);
        }
      }
    }, 1000);
  }

  function _stopTimer() { clearInterval(_timer); _timer = null; }

  function _checkLevelUp() {
    const s = StateRepo.get();
    if (s.xp >= s.xpNext) {
      StateRepo.patch({
        xp: s.xp - s.xpNext,
        level: s.level + 1,
        xpNext: Math.floor(s.xpNext * XP_GROWTH_FACTOR),
      });
      FX.toast(`🎊 ¡Subiste al Nivel ${StateRepo.get().level}!`, 'ok');
      FX.confetti(30);
    }
  }

  function _end() {
    _stopTimer();
    const elapsed = Math.floor((Date.now() - _tStart) / 1000);
    const total   = _numQ;   // always the requested count, not actual array length
    const pct     = total > 0 ? _correct / total : 0;
    const stars   = pct >= 0.9 ? 3 : pct >= 0.65 ? 2 : pct >= 0.4 ? 1 : 0;

    const s         = StateRepo.get();
    const prevDone  = s.done[_topicId] || 0;
    const newDone   = pct >= 0.5 ? Math.max(prevDone, _level) : prevDone;
    const starsKey  = `${_topicId}_${_level}`;
    const prevBadges = Array.isArray(s.badges) ? [...s.badges] : [];

    // Streak update
    const today     = new Date().toDateString();
    const yesterday = new Date(Date.now() - 86400000).toDateString();
    let streak = s.streak || 0;
    if (s.lastDay !== today) streak = s.lastDay === yesterday ? streak + 1 : 1;

    StateRepo.patch({
      done:       { ...s.done,  [_topicId]: newDone },
      stars:      { ...s.stars, [starsKey]: Math.max(s.stars[starsKey] || 0, stars) },
      maxCombo:   Math.max(s.maxCombo || 0, _maxCombo),
      perfectRuns: (pct === 1 && total >= 4) ? (s.perfectRuns || 0) + 1 : (s.perfectRuns || 0),
      streak, lastDay: today,
    });

    // Check for new badges
    const newBadges = TROPHIES.filter(t => !prevBadges.includes(t.id) && t.check(StateRepo.get()));
    if (newBadges.length) {
      const cur = Array.isArray(StateRepo.get().badges) ? StateRepo.get().badges : [];
      StateRepo.patch({ badges: [...cur, ...newBadges.map(t => t.id)] });
    }

    EventBus.emit('session:end', {
      score: _score, correct: _correct, total,
      elapsed, stars, pct, newBadges, topicId: _topicId, level: _level,
    });
  }

  function replay() { start(_topicId, _level, _numQ); }

  return { start, replay, getTopicId: () => _topicId, getLevel: () => _level, getNumQ: () => _numQ };
})();

// ─────────────────────────────────────────────────────────────
// UI — Renderizado y control de pantallas
// ─────────────────────────────────────────────────────────────
const UI = (() => {
  // Nombres internos de las pantallas
  const SCREENS = ['welcome','theme','topic','levels','gamemode','game','results','trophies'];

  function show(name) {
    SCREENS.forEach(id => {
      const el = document.getElementById(`sc-${id}`);
      if (el) el.classList.toggle('sc-on', id === name);
    });
    // Update bottom nav
    document.querySelectorAll('.bnav-btn').forEach(btn => {
      btn.classList.toggle('bnav-on', btn.dataset.screen === name);
    });
  }

  function setHUD() {
    const s = StateRepo.get();
    const pct = Math.min(100, (s.xp / s.xpNext) * 100);
    _setText('hud-name',   s.name);
    _setText('hud-level',  `Nivel ${s.level}`);
    _setText('hud-pts',    s.points);
    _setText('hud-streak', `🔥${s.streak}`);
    _setStyle('hud-xp-bar', 'width', pct + '%');
    // Update all theme color if needed
    const theme = THEMES[s.theme] || THEMES.kpop;
    document.body.style.setProperty('--hp', theme.hue);
  }

  function renderTopics() {
    const s = StateRepo.get();
    const grid = document.getElementById('topic-grid');
    if (!grid) return;

    // 13 topics — each gets a unique color class tc-c1..tc-c13
    const topics = [
      { id:'ortografia',    icon:'✏️',  name:'Ortografía',             sub:'b/v, g/j, h, ll/y' },
      { id:'acentuacion',   icon:'´',   name:'Acentuación',            sub:'Agudas, llanas, esdrújulas' },
      { id:'diptongos',     icon:'🔗',  name:'Diptongos e Hiatos',     sub:'Vocales que se unen o separan' },
      { id:'puntuacion',    icon:'.,!', name:'Signos de Puntuación',   sub:'Coma, punto, interrogación...' },
      { id:'genero_numero', icon:'⚖️',  name:'Género y Número',        sub:'Masculino, femenino, singular, plural' },
      { id:'sustantivos',   icon:'🏷️',  name:'Sustantivos',            sub:'Propios, comunes, colectivos' },
      { id:'mayusculas',    icon:'Aa',  name:'Mayúsculas',             sub:'Inicio de frase, nombres propios' },
      { id:'adjetivos',     icon:'🎨',  name:'Adjetivos',              sub:'Calificativos, concordancia' },
      { id:'verbos',        icon:'🏃',  name:'Verbos',                 sub:'Presente, pasado, futuro' },
      { id:'sinonimos',     icon:'🔄',  name:'Sinónimos y Antónimos',  sub:'Palabras con igual o distinto significado' },
      { id:'adverbios',     icon:'📍',  name:'Adverbios',              sub:'Lugar, tiempo, modo, cantidad' },
      { id:'compuestas',    icon:'🧩',  name:'Palabras Compuestas',    sub:'Paraguas = para + aguas' },
      { id:'familias',      icon:'🌳',  name:'Familias de Palabras',   sub:'Raíces y derivados' },
    ];

    grid.innerHTML = topics.map((t, idx) => {
      const done  = s.done[t.id] || 0;
      const starsEarned = [1,2,3,4,5].filter(n => (s.stars[`${t.id}_${n}`] || 0) > 0).length;
      const isNew = done === 0;
      const colorClass = `tc-c${idx + 1}`;

      return `
        <button class="topic-card ${colorClass} ${isNew ? 'tc-new' : ''}"
                data-topic="${t.id}"
                aria-label="Practicar ${t.name}${isNew ? ' (nuevo)' : ''}">
          <div class="tc-icon-wrap">${t.icon}</div>
          <span class="tc-name">${t.name}</span>
          <span class="tc-sub">${t.sub}</span>
          <span class="tc-progress">${done > 0 ? '⭐'.repeat(Math.min(starsEarned, 3)) || '¡Empieza!' : ''}</span>
        </button>`;
    }).join('');

    // Attach click
    grid.querySelectorAll('.topic-card').forEach(btn => {
      btn.addEventListener('click', () => WizardFlow.goToLevels(btn.dataset.topic));
    });
  }

  function renderLevels(topicId) {
    const s = StateRepo.get();
    const path = document.getElementById('level-path');
    if (!path) return;
    const done = s.done[topicId] || 0;
    path.innerHTML = LEVEL_META.map(lv => {
      const completed = done >= lv.n;
      const unlocked  = lv.n === 1 || done >= lv.n - 1;
      const stars     = s.stars[`${topicId}_${lv.n}`] || 0;
      const cls       = completed ? 'lv-done' : unlocked ? 'lv-open' : 'lv-lock';
      return `
        <button class="lv-item ${cls}" ${unlocked ? `data-level="${lv.n}"` : 'disabled'} aria-label="${lv.label}">
          <span class="lv-dot">${completed ? '✓' : lv.emoji}</span>
          <span class="lv-info">
            <span class="lv-label">${lv.label}</span>
            <span class="lv-desc">${lv.desc}</span>
            <span class="lv-stars">${[1,2,3].map(s2 => `<span class="${s2<=stars?'star-on':'star-off'}">⭐</span>`).join('')}</span>
          </span>
          <span class="lv-arrow">${unlocked ? '›' : '🔒'}</span>
        </button>`;
    }).join('');

    path.querySelectorAll('.lv-item:not([disabled])').forEach(btn => {
      btn.addEventListener('click', () => {
        const lvN = parseInt(btn.dataset.level);
        WizardFlow.goToGameMode(topicId, lvN);
      });
    });
  }

  function renderTrophies() {
    const s = StateRepo.get();
    const grid = document.getElementById('trophy-grid');
    if (!grid) return;
    grid.innerHTML = TROPHIES.map(t => {
      const badgeList = Array.isArray(s.badges) ? s.badges : [];
      const unlocked = badgeList.includes(t.id);
      return `
        <div class="trophy-item ${unlocked ? 'trophy-on' : 'trophy-off'}" title="${t.hint}">
          <span class="trophy-em">${t.em}</span>
          <span class="trophy-name">${t.name}</span>
          <span class="trophy-cnd">${t.hint}</span>
        </div>`;
    }).join('');
  }

  function setGameHeader(title, progressPct, current, total) {
    _setText('g-title', title);
    _setStyle('g-progress-bar', 'width', progressPct + '%');
    _setText('g-progress-lbl', `${current}/${total}`);
  }

  function setLives(n) { _setText('g-lives', '❤️'.repeat(Math.max(0, n)) + '🖤'.repeat(Math.max(0, MAX_LIVES - n))); }
  function setCombo(n) { _setText('g-combo', n >= 2 ? `🔥x${n}` : ''); }
  function setScore(n) { _setText('g-score', n); }

  function setTimer(left, max) {
    const C     = 2 * Math.PI * 20;
    const pct   = left / max;
    const ring  = document.getElementById('timer-ring');
    const txt   = document.getElementById('timer-txt');
    if (ring) { ring.style.strokeDashoffset = C * (1 - pct); ring.style.stroke = left <= 5 ? '#f87171' : 'var(--accent)'; }
    if (txt)  { txt.textContent = left; txt.style.color = left <= 5 ? '#f87171' : 'var(--accent)'; }
  }

  function showFeedback(isCorrect, explanation, pts, onContinue) {
    const ov = document.getElementById('feedback-overlay');
    if (!ov) { onContinue(); return; }

    const okEmojis = ['🎉','⭐','🌟','💫','✨','🎊','💥'];
    const ngEmojis = ['😅','💪','🤔','📚','💡','🧠'];

    _setText('fb-emoji', isCorrect ? okEmojis[Math.floor(Math.random() * okEmojis.length)] : ngEmojis[Math.floor(Math.random() * ngEmojis.length)]);
    _setText('fb-title', isCorrect ? '¡Correcto!' : '¡Casi!');
    document.getElementById('fb-title').className = isCorrect ? 'fb-title fb-ok' : 'fb-title fb-ng';
    document.getElementById('fb-exp').innerHTML = explanation || '';

    const ptsEl = document.getElementById('fb-pts');
    if (ptsEl) ptsEl.style.display = (isCorrect && pts > 0) ? 'flex' : 'none';
    _setText('fb-pts-n', pts);

    ov.classList.add('ov-on');

    // CRITICAL FIX: Remove ALL previous handlers by replacing the button with a clone
    // This prevents stacked handlers from firing onContinue multiple times
    const oldBtn = document.getElementById('fb-continue');
    if (!oldBtn) { setTimeout(onContinue, 300); return; }
    const btn = oldBtn.cloneNode(true);
    oldBtn.parentNode.replaceChild(btn, oldBtn);

    btn.addEventListener('click', () => {
      ov.classList.remove('ov-on');
      onContinue();
    }, { once: true });
  }

  function showResults(data) {
    const { score, correct, total, elapsed, stars, pct, newBadges } = data;
    const trophy = pct >= 0.9 ? '🏆' : pct >= 0.65 ? '🥈' : pct >= 0.4 ? '🥉' : '📚';
    const title  = pct >= 0.9 ? '¡Extraordinario!' : pct >= 0.65 ? '¡Muy bien!' : pct >= 0.4 ? '¡Buen intento!' : '¡Sigue practicando!';
    _setText('res-trophy', trophy);
    _setText('res-title',  title);
    _setText('res-sub',    pct >= 0.5
      ? `¡Nivel ${GameSession.getLevel()} completado! ${stars > 0 ? '⭐'.repeat(stars) : ''}`
      : 'Practica un poco más y podrás pasar de nivel.');
    _setText('res-pts',   score);
    _setText('res-cor',   `${correct}/${total}`);
    _setText('res-time',  `${elapsed}s`);

    // Screen time mini-banner
    const st = ScreenTime.check();
    const stEl = document.getElementById('res-screentime');
    if (stEl) {
      if (st.level !== 'ok') {
        stEl.style.display = 'flex';
        stEl.innerHTML = `${st.level === 'block' ? '🛑' : '⏰'} ${st.sessions} partidas · ${st.mins} min hoy
          ${st.level === 'block' ? '— <strong>¡Descansa un poco!</strong>' : '— Recuerda hacer pausas'}`;
      } else {
        stEl.style.display = 'none';
      }
    }

    const unlockEl = document.getElementById('unlock-area');
    if (unlockEl) {
      unlockEl.innerHTML = newBadges.length
        ? newBadges.map(b => `
            <div class="badge-unlock">
              <span class="bu-em">${b.em}</span>
              <strong>${b.name}</strong>
              <span class="bu-cnd">${b.hint}</span>
            </div>`).join('')
        : '';
    }
  }

  // Helpers privados
  function _setText(id, text) { const el = document.getElementById(id); if (el) el.textContent = text; }
  function _setStyle(id, prop, val) { const el = document.getElementById(id); if (el) el.style[prop] = val; }

  return { show, setHUD, renderTopics, renderLevels, renderTrophies, setGameHeader, setLives, setCombo, setScore, setTimer, showFeedback, showResults };
})();

// ─────────────────────────────────────────────────────────────
// WIZARD FLOW — Máquina de estados del flujo paso a paso
// States: welcome → theme → topic → levels → game → results
// ─────────────────────────────────────────────────────────────
const WizardFlow = {
  _currentTopic: null,

  start() {
    UI.show('welcome');
  },

  goToTheme() {
    UI.show('theme');
    // Render theme cards
    const grid = document.getElementById('theme-grid');
    if (!grid) return;
    const s = StateRepo.get();
    grid.innerHTML = Object.entries(THEMES).map(([id, th]) => `
      <button class="theme-card ${s.theme === id ? 'theme-on' : ''}" data-theme="${id}" aria-label="${th.name}">
        <span class="th-emoji">${th.emoji}</span>
        <span class="th-name">${th.name}</span>
      </button>`).join('');
    grid.querySelectorAll('.theme-card').forEach(btn => {
      btn.addEventListener('click', () => this.selectTheme(btn.dataset.theme));
    });
  },

  selectTheme(themeId) {
    StateRepo.patch({ theme: themeId });
    document.body.style.setProperty('--hp', THEMES[themeId]?.hue || 315);
    // Visual highlight
    document.querySelectorAll('.theme-card').forEach(b => b.classList.toggle('theme-on', b.dataset.theme === themeId));
    FX.toast(`Tema: ${THEMES[themeId]?.name} ${THEMES[themeId]?.emoji}`, 'info');
    setTimeout(() => this.goToTopic(), 400);
  },

  goToTopic() {
    UI.show('topic');
    UI.setHUD();
    UI.renderTopics();
  },

  goToLevels(topicId) {
    this._currentTopic = topicId;
    const topics = {
      ortografia:'Ortografía', acentuacion:'Acentuación', diptongos:'Diptongos e Hiatos',
      puntuacion:'Signos de Puntuación', genero_numero:'Género y Número', sustantivos:'Sustantivos',
      mayusculas:'Uso de Mayúsculas', adjetivos:'Adjetivos', verbos:'Verbos',
      sinonimos:'Sinónimos y Antónimos', adverbios:'Adverbios',
      compuestas:'Palabras Compuestas', familias:'Familias de Palabras',
    };
    const el = document.getElementById('levels-title');
    if (el) el.textContent = topics[topicId] || topicId;

    // Try to load external JSON first (silently falls back to inline if not found)
    ContentLoader.tryLoad(topicId).then(() => {
      UI.renderLevels(topicId);
      UI.show('levels');
    });
  },

  goToGameMode(topicId, level) {
    this._currentTopic = topicId;
    this._currentLevel = level;
    const grid = document.getElementById('gm-grid');
    if (!grid) { this.startGame(topicId, level, 5); return; }

    grid.innerHTML = GAME_MODES.map(m => `
      <button class="gm-card" data-mode="${m.id}" data-q="${m.questions}"
              aria-label="${m.label}: ${m.desc}">
        <span class="gm-emoji">${m.emoji}</span>
        <span class="gm-label">${m.label}</span>
        <span class="gm-q">${m.questions} preguntas</span>
        <span class="gm-desc">${m.desc}</span>
        <span class="gm-time">~${m.questions * 30}s</span>
      </button>`).join('');

    grid.querySelectorAll('.gm-card').forEach(btn => {
      btn.addEventListener('click', () => {
        const numQ = parseInt(btn.dataset.q);
        // Pulse animation
        btn.classList.add('gm-selected');
        setTimeout(() => this.startGame(topicId, level, numQ), 300);
      });
    });
    UI.show('gamemode');
  },

  startGame(topicId, level, numQuestions) {
    // Screen time check before starting
    const st = ScreenTime.checkAndWarn();
    ScreenTime.startSession();
    UI.show('game');
    UI.setLives(MAX_LIVES);
    UI.setCombo(0);
    UI.setScore(0);
    GameSession.start(topicId, level, numQuestions || 5);
  },

  goToResults() {
    ScreenTime.endSession();
    UI.show('results');
  },

  goToTrophies() {
    UI.show('trophies');
    UI.renderTrophies();
  },

  replay() {
    const st = ScreenTime.checkAndWarn();
    if (st === 'block') return; // prevent replay if blocked
    ScreenTime.startSession();
    GameSession.replay();
    UI.show('game');
    UI.setLives(MAX_LIVES);
    UI.setCombo(0);
    UI.setScore(0);
  },

  backToTopics() {
    UI.show('topic');
    UI.setHUD();
    UI.renderTopics();
  },

  backToLevels() {
    if (this._currentTopic) this.goToLevels(this._currentTopic);
    else this.backToTopics();
  },
};

// ─────────────────────────────────────────────────────────────
// FX — Efectos visuales
// ─────────────────────────────────────────────────────────────
const FX = (() => {
  let _toastTimer = null;

  function toast(msg, type = 'info') {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = `toast toast-${type} toast-on`;
    clearTimeout(_toastTimer);
    _toastTimer = setTimeout(() => el.classList.remove('toast-on'), 2600);
  }

  function xpPop(text) {
    const el = document.createElement('div');
    el.className = 'xp-pop';
    el.textContent = text;
    el.style.cssText = `left:${35 + Math.random() * 30}%;top:35%`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1100);
  }

  function spark(x, y) {
    const colors = ['#f72585','#7209b7','#3a86ff','#fb8500','#2ec4b6','#ffbe0b','#4ade80'];
    for (let i = 0; i < 12; i++) {
      const el = document.createElement('div');
      const angle = (i / 12) * Math.PI * 2 + Math.random() * 0.5;
      const dist  = 30 + Math.random() * 70;
      el.className = 'spark';
      el.style.cssText = `
        left:${x}px; top:${y}px;
        background:${colors[i % colors.length]};
        --tx:${Math.cos(angle)*dist}px; --ty:${Math.sin(angle)*dist}px;
        --dur:${0.4 + Math.random() * 0.5}s;
        width:${4 + Math.random() * 6}px; height:${4 + Math.random() * 6}px;
        border-radius:${Math.random() > 0.5 ? '50%' : '3px'}`;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 900);
    }
  }

  function confetti(count = 12) {
    const canvas = document.getElementById('confetti-canvas');
    if (!canvas) return;
    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;
    const ctx    = canvas.getContext('2d');
    const colors = ['#f72585','#7209b7','#3a86ff','#fb8500','#2ec4b6','#ffbe0b','#4ade80'];
    const ps     = Array.from({ length: count * 5 }, () => ({
      x: Math.random() * canvas.width, y: -10,
      r: 3 + Math.random() * 5,
      color: colors[Math.floor(Math.random() * colors.length)],
      vx: (Math.random() - 0.5) * 5, vy: 2 + Math.random() * 4,
      rot: Math.random() * 360, rotV: (Math.random() - 0.5) * 7,
      circle: Math.random() > 0.5,
    }));
    let frame = 0;
    const animate = () => {
      if (frame > 110) { ctx.clearRect(0, 0, canvas.width, canvas.height); return; }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ps.forEach(p => {
        p.x += p.vx; p.y += p.vy; p.vy += 0.09; p.rot += p.rotV;
        const op = Math.max(0, 1 - frame / 90);
        ctx.save(); ctx.globalAlpha = op; ctx.fillStyle = p.color;
        ctx.translate(p.x, p.y); ctx.rotate(p.rot * Math.PI / 180);
        if (p.circle) { ctx.beginPath(); ctx.arc(0, 0, p.r, 0, Math.PI * 2); ctx.fill(); }
        else ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
        ctx.restore();
      });
      frame++; requestAnimationFrame(animate);
    };
    animate();
  }

  return { toast, xpPop, spark, confetti };
})();

// ─────────────────────────────────────────────────────────────
// EVENT WIRING — Conecta eventos a acciones
// ─────────────────────────────────────────────────────────────
function wireEvents() {
  // Welcome screen
  _on('btn-play',           'click', () => WizardFlow.goToTheme());

  // Theme screen
  _on('btn-theme-skip',     'click', () => WizardFlow.goToTopic());
  _on('btn-theme-back',     'click', () => WizardFlow.start());

  // Topic screen
  _on('btn-topic-trophies', 'click', () => WizardFlow.goToTrophies());

  // Levels screen
  _on('btn-levels-back',    'click', () => WizardFlow.backToTopics());

  // Game mode screen
  _on('btn-gm-back',        'click', () => WizardFlow.backToLevels());

  // Game screen (abort)
  _on('btn-game-back',      'click', () => {
    // Confirm exit mid-game
    WizardFlow.backToLevels();
  });

  // Results screen
  _on('btn-replay',         'click', () => WizardFlow.replay());
  _on('btn-results-topics', 'click', () => WizardFlow.backToTopics());
  _on('btn-results-levels', 'click', () => WizardFlow.backToLevels());

  // Trophies screen
  _on('btn-trophies-back',  'click', () => WizardFlow.backToTopics());

  // Bottom nav
  document.querySelectorAll('.bnav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.screen;
      if (target === 'topic')    WizardFlow.backToTopics();
      if (target === 'trophies') WizardFlow.goToTrophies();
    });
  });

  // Session end → results
  EventBus.on('session:end', data => {
    UI.showResults(data);
    WizardFlow.goToResults();
    UI.setHUD();
    if (data.pct >= 0.65) FX.confetti(data.pct >= 0.9 ? 40 : 20);
  });
}

function _on(id, event, fn) {
  const el = document.getElementById(id);
  if (el) el.addEventListener(event, fn);
  // Dev warning for missing elements (remove in production)
  else console.warn(`[wireEvents] Element #${id} not found`);
}

// ─────────────────────────────────────────────────────────────
// BOOT
// ─────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  StateRepo.load();

  // Apply saved theme hue
  const s = StateRepo.get();
  document.body.style.setProperty('--hp', (THEMES[s.theme] || THEMES.kpop).hue);

  // Streak check
  const today     = new Date().toDateString();
  const yesterday = new Date(Date.now() - 86400000).toDateString();
  if (s.lastDay !== today && s.lastDay) {
    const streak = s.lastDay === yesterday ? s.streak + 1 : 1;
    StateRepo.patch({ streak });
    if (streak > 1) setTimeout(() => FX.toast(`🔥 ¡${streak} días seguidos jugando!`, 'ok'), 1200);
  } else if (!s.lastDay) {
    StateRepo.patch({ streak: 1 });
  }

  wireEvents();
  WizardFlow.start();
});
