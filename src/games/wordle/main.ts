import './wordle.css';
import { initThemeToggle } from '../../shared/theme';
import {
  MAX_GUESSES,
  WIN_MESSAGES,
  WORD_LENGTH,
  buildShareText,
  computeKeyboardStates,
  evaluateGuess,
  getDailyPuzzle,
  getPreviousDateKey,
  getTimeUntilNextDaily,
  isValidGuess,
  pickRandomAnswer,
  validateHardMode,
  type GameMode,
  type GameStatus,
  type TileState,
  type WordlePrefs,
  type WordleStats,
} from './engine';

const STORAGE_DAILY = 'wordle-daily-v1';
const STORAGE_UNLIMITED = 'wordle-unlimited-v1';
const STORAGE_STATS = 'wordle-stats-v1';
const STORAGE_PREFS = 'wordle-prefs-v1';

interface SavedBoard {
  dateKey?: string;
  target: string;
  guesses: string[];
  status: GameStatus;
  hardMode: boolean;
}

interface ActiveGame {
  mode: GameMode;
  dayNumber: number;
  dateKey: string;
  target: string;
  guesses: string[];
  currentInput: string;
  status: GameStatus;
  hardModeLocked: boolean;
  isRevealing: boolean;
}

const KEYBOARD_ROWS = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['enter', 'z', 'x', 'c', 'v', 'b', 'n', 'm', 'backspace'],
] as const;

const el = {
  puzzleBadge: document.getElementById('puzzleBadge') as HTMLElement,
  hardModeBadge: document.getElementById('hardModeBadge') as HTMLElement,
  btnModeDaily: document.getElementById('btnModeDaily') as HTMLButtonElement,
  btnModeUnlimited: document.getElementById('btnModeUnlimited') as HTMLButtonElement,
  btnHelp: document.getElementById('btnHelp') as HTMLButtonElement,
  btnStats: document.getElementById('btnStats') as HTMLButtonElement,
  btnSettings: document.getElementById('btnSettings') as HTMLButtonElement,

  toastStack: document.getElementById('toastStack') as HTMLElement,
  board: document.getElementById('wordleBoard') as HTMLElement,
  keyboard: document.getElementById('wordleKeyboard') as HTMLElement,
  postgameBanner: document.getElementById('postgameBanner') as HTMLElement,
  postgameAnswer: document.getElementById('postgameAnswer') as HTMLElement,
  btnShareInline: document.getElementById('btnShareInline') as HTMLButtonElement,
  btnNewWordInline: document.getElementById('btnNewWordInline') as HTMLButtonElement,

  helpModal: document.getElementById('helpModal') as HTMLElement,
  btnCloseHelp: document.getElementById('btnCloseHelp') as HTMLButtonElement,

  statsModal: document.getElementById('statsModal') as HTMLElement,
  btnCloseStats: document.getElementById('btnCloseStats') as HTMLButtonElement,
  statPlayed: document.getElementById('statPlayed') as HTMLElement,
  statWinPct: document.getElementById('statWinPct') as HTMLElement,
  statStreak: document.getElementById('statStreak') as HTMLElement,
  statMaxStreak: document.getElementById('statMaxStreak') as HTMLElement,
  distChart: document.getElementById('distChart') as HTMLElement,
  countdownTime: document.getElementById('countdownTime') as HTMLElement,
  btnShareModal: document.getElementById('btnShareModal') as HTMLButtonElement,
  btnNextPracticeModal: document.getElementById('btnNextPracticeModal') as HTMLButtonElement,

  settingsModal: document.getElementById('settingsModal') as HTMLElement,
  btnCloseSettings: document.getElementById('btnCloseSettings') as HTMLButtonElement,
  toggleHardMode: document.getElementById('toggleHardMode') as HTMLButtonElement,
  toggleHighContrast: document.getElementById('toggleHighContrast') as HTMLButtonElement,
  hardModeHint: document.getElementById('hardModeHint') as HTMLElement,
};

let prefs: WordlePrefs = loadPrefs();
let stats: WordleStats = loadStats();
let game: ActiveGame = loadModeState('daily');
let countdownTimer: number | null = null;

/* ============================================================================
 * STORAGE HELPERS
 * ========================================================================== */

function loadPrefs(): WordlePrefs {
  try {
    const raw = localStorage.getItem(STORAGE_PREFS);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WordlePrefs>;
      return {
        hardMode: Boolean(parsed.hardMode),
        highContrast: Boolean(parsed.highContrast),
      };
    }
  } catch {
    // ignore
  }
  return { hardMode: false, highContrast: false };
}

function savePrefs(): void {
  try {
    localStorage.setItem(STORAGE_PREFS, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

function loadStats(): WordleStats {
  const empty: WordleStats = {
    played: 0,
    won: 0,
    currentStreak: 0,
    maxStreak: 0,
    distribution: [0, 0, 0, 0, 0, 0],
    lastCompletedDateKey: null,
  };
  try {
    const raw = localStorage.getItem(STORAGE_STATS);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WordleStats>;
      const dist =
        Array.isArray(parsed.distribution) && parsed.distribution.length === 6
          ? (parsed.distribution.map((n) => Number(n) || 0) as WordleStats['distribution'])
          : empty.distribution;
      return {
        played: Number(parsed.played) || 0,
        won: Number(parsed.won) || 0,
        currentStreak: Number(parsed.currentStreak) || 0,
        maxStreak: Number(parsed.maxStreak) || 0,
        distribution: dist,
        lastCompletedDateKey:
          typeof parsed.lastCompletedDateKey === 'string' ? parsed.lastCompletedDateKey : null,
      };
    }
  } catch {
    // ignore
  }
  return empty;
}

function saveStats(): void {
  try {
    localStorage.setItem(STORAGE_STATS, JSON.stringify(stats));
  } catch {
    // ignore
  }
}

function loadModeState(mode: GameMode): ActiveGame {
  const daily = getDailyPuzzle();

  if (mode === 'daily') {
    try {
      const raw = localStorage.getItem(STORAGE_DAILY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<SavedBoard>;
        if (saved.dateKey === daily.dateKey && Array.isArray(saved.guesses)) {
          const guesses = saved.guesses.filter(
            (g): g is string => typeof g === 'string' && g.length === WORD_LENGTH
          );
          const status: GameStatus =
            saved.status === 'won' || saved.status === 'lost' ? saved.status : 'playing';
          return {
            mode: 'daily',
            dayNumber: daily.dayNumber,
            dateKey: daily.dateKey,
            target: daily.target,
            guesses,
            currentInput: '',
            status,
            hardModeLocked: Boolean(saved.hardMode),
            isRevealing: false,
          };
        }
      }
    } catch {
      // ignore
    }

    return {
      mode: 'daily',
      dayNumber: daily.dayNumber,
      dateKey: daily.dateKey,
      target: daily.target,
      guesses: [],
      currentInput: '',
      status: 'playing',
      hardModeLocked: prefs.hardMode,
      isRevealing: false,
    };
  }

  // Unlimited / Practice mode
  try {
    const raw = localStorage.getItem(STORAGE_UNLIMITED);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<SavedBoard>;
      if (
        typeof saved.target === 'string' &&
        saved.target.length === WORD_LENGTH &&
        Array.isArray(saved.guesses)
      ) {
        const guesses = saved.guesses.filter(
          (g): g is string => typeof g === 'string' && g.length === WORD_LENGTH
        );
        const status: GameStatus =
          saved.status === 'won' || saved.status === 'lost' ? saved.status : 'playing';
        return {
          mode: 'unlimited',
          dayNumber: daily.dayNumber,
          dateKey: daily.dateKey,
          target: saved.target,
          guesses,
          currentInput: '',
          status,
          hardModeLocked: Boolean(saved.hardMode),
          isRevealing: false,
        };
      }
    }
  } catch {
    // ignore
  }

  return {
    mode: 'unlimited',
    dayNumber: daily.dayNumber,
    dateKey: daily.dateKey,
    target: pickRandomAnswer(daily.target),
    guesses: [],
    currentInput: '',
    status: 'playing',
    hardModeLocked: prefs.hardMode,
    isRevealing: false,
  };
}

function persistBoard(): void {
  const payload: SavedBoard = {
    dateKey: game.mode === 'daily' ? game.dateKey : undefined,
    target: game.target,
    guesses: game.guesses,
    status: game.status,
    hardMode: game.hardModeLocked,
  };
  try {
    localStorage.setItem(
      game.mode === 'daily' ? STORAGE_DAILY : STORAGE_UNLIMITED,
      JSON.stringify(payload)
    );
  } catch {
    // ignore
  }
}

/* ============================================================================
 * UI RENDERING
 * ========================================================================== */

function buildBoardDom(): void {
  el.board.innerHTML = '';
  for (let r = 0; r < MAX_GUESSES; r++) {
    const row = document.createElement('div');
    row.className = 'board-row';
    row.dataset.row = String(r);
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', `Row ${r + 1}`);

    for (let c = 0; c < WORD_LENGTH; c++) {
      const tile = document.createElement('div');
      tile.className = 'tile';
      tile.dataset.row = String(r);
      tile.dataset.col = String(c);
      tile.dataset.state = 'empty';
      tile.setAttribute('aria-live', 'polite');
      row.appendChild(tile);
    }
    el.board.appendChild(row);
  }
}

function buildKeyboardDom(): void {
  el.keyboard.innerHTML = '';
  KEYBOARD_ROWS.forEach((rowKeys, rowIndex) => {
    const rowEl = document.createElement('div');
    rowEl.className = 'key-row';

    if (rowIndex === 1) {
      const spLeft = document.createElement('div');
      spLeft.className = 'key-spacer';
      rowEl.appendChild(spLeft);
    }

    for (const key of rowKeys) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'key';
      btn.dataset.key = key;

      if (key === 'enter') {
        btn.classList.add('key-wide');
        btn.textContent = 'Enter';
        btn.setAttribute('aria-label', 'Submit guess');
      } else if (key === 'backspace') {
        btn.classList.add('key-wide');
        btn.setAttribute('aria-label', 'Delete letter');
        btn.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 5H9l-7 7 7 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z"/><path d="M12 9l6 6M18 9l-6 6"/></svg>`;
      } else {
        btn.textContent = key;
        btn.setAttribute('aria-label', key.toUpperCase());
      }

      btn.addEventListener('click', () => handleKey(key));
      rowEl.appendChild(btn);
    }

    if (rowIndex === 1) {
      const spRight = document.createElement('div');
      spRight.className = 'key-spacer';
      rowEl.appendChild(spRight);
    }

    el.keyboard.appendChild(rowEl);
  });
}

function getTile(row: number, col: number): HTMLElement | null {
  return el.board.querySelector(`.tile[data-row="${row}"][data-col="${col}"]`);
}

function getRowEl(row: number): HTMLElement | null {
  return el.board.querySelector(`.board-row[data-row="${row}"]`);
}

function renderAll(): void {
  // Header badges & mode toggle
  el.btnModeDaily.classList.toggle('active', game.mode === 'daily');
  el.btnModeUnlimited.classList.toggle('active', game.mode === 'unlimited');
  el.puzzleBadge.textContent =
    game.mode === 'daily' ? `Daily #${game.dayNumber}` : 'Practice';

  const activeHardMode =
    game.guesses.length > 0 ? game.hardModeLocked : prefs.hardMode;
  el.hardModeBadge.hidden = !activeHardMode;

  // Board tiles
  for (let r = 0; r < MAX_GUESSES; r++) {
    const rowEl = getRowEl(r);
    rowEl?.classList.remove('shake');

    if (r < game.guesses.length) {
      const guess = game.guesses[r];
      const evals = evaluateGuess(guess, game.target);
      for (let c = 0; c < WORD_LENGTH; c++) {
        const tile = getTile(r, c);
        if (!tile) continue;
        tile.classList.remove('flip', 'pop', 'win-bounce');
        tile.textContent = guess[c];
        tile.dataset.state = evals[c];
        tile.setAttribute('aria-label', `${guess[c].toUpperCase()}, ${evals[c]}`);
      }
    } else if (r === game.guesses.length && game.status === 'playing') {
      for (let c = 0; c < WORD_LENGTH; c++) {
        const tile = getTile(r, c);
        if (!tile) continue;
        const ch = game.currentInput[c] ?? '';
        tile.classList.remove('flip', 'win-bounce');
        tile.textContent = ch;
        tile.dataset.state = ch ? 'tbd' : 'empty';
        tile.setAttribute('aria-label', ch ? ch.toUpperCase() : 'empty');
      }
    } else {
      for (let c = 0; c < WORD_LENGTH; c++) {
        const tile = getTile(r, c);
        if (!tile) continue;
        tile.classList.remove('flip', 'pop', 'win-bounce');
        tile.textContent = '';
        tile.dataset.state = 'empty';
        tile.setAttribute('aria-label', 'empty');
      }
    }
  }

  renderKeyboard();
  renderPostgameBanner();
  renderSettingsUi();
}

function renderKeyboard(): void {
  const states = computeKeyboardStates(game.guesses, game.target);
  const buttons = el.keyboard.querySelectorAll<HTMLButtonElement>('.key[data-key]');
  buttons.forEach((btn) => {
    const k = btn.dataset.key ?? '';
    const st: TileState | undefined = states.get(k);
    if (st) {
      btn.dataset.state = st;
    } else {
      delete btn.dataset.state;
    }
  });
}

function renderPostgameBanner(): void {
  if (game.status === 'playing') {
    el.postgameBanner.hidden = true;
    return;
  }

  el.postgameBanner.hidden = false;
  if (game.status === 'won') {
    el.postgameAnswer.innerHTML = `Solved in <strong>${game.guesses.length}/${MAX_GUESSES}</strong>`;
  } else {
    el.postgameAnswer.innerHTML = `Answer: <strong>${game.target.toUpperCase()}</strong>`;
  }
  el.btnNewWordInline.hidden = game.mode !== 'unlimited';
}

function renderSettingsUi(): void {
  const canToggleHard =
    game.guesses.length === 0 || game.status !== 'playing' || prefs.hardMode;
  el.toggleHardMode.setAttribute('aria-checked', String(prefs.hardMode));
  el.toggleHardMode.disabled = !canToggleHard;
  el.hardModeHint.textContent = !canToggleHard
    ? 'Hard Mode can only be enabled at the start of a round.'
    : 'Any revealed hints must be used in subsequent guesses.';

  el.toggleHighContrast.setAttribute('aria-checked', String(prefs.highContrast));
  document.documentElement.dataset.contrast = prefs.highContrast ? 'high' : 'standard';
}

function renderStatsModal(): void {
  const winPct = stats.played > 0 ? Math.round((stats.won / stats.played) * 100) : 0;
  el.statPlayed.textContent = String(stats.played);
  el.statWinPct.textContent = String(winPct);
  el.statStreak.textContent = String(stats.currentStreak);
  el.statMaxStreak.textContent = String(stats.maxStreak);

  const maxCount = Math.max(1, ...stats.distribution);
  const highlightIdx =
    game.mode === 'daily' && game.status === 'won' ? game.guesses.length - 1 : -1;

  el.distChart.innerHTML = stats.distribution
    .map((count, i) => {
      const pct = Math.max(7, Math.round((count / maxCount) * 100));
      const hl = i === highlightIdx ? ' highlight' : '';
      return `
        <div class="dist-row">
          <span class="dist-num">${i + 1}</span>
          <div class="dist-bar-wrap">
            <div class="dist-bar${hl}" style="width: ${count > 0 ? pct : 7}%">${count}</div>
          </div>
        </div>
      `;
    })
    .join('');

  el.btnShareModal.hidden = game.status === 'playing';
  el.btnNextPracticeModal.hidden = game.mode !== 'unlimited' || game.status === 'playing';
  updateCountdown();
}

function updateCountdown(): void {
  el.countdownTime.textContent = getTimeUntilNextDaily();
}

/* ============================================================================
 * TOASTS & ANIMATIONS
 * ========================================================================== */

function showToast(message: string, durationMs = 1900): void {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.setAttribute('role', 'status');
  toast.textContent = message;
  el.toastStack.prepend(toast);

  window.setTimeout(() => {
    toast.classList.add('fade-out');
    window.setTimeout(() => toast.remove(), 220);
  }, durationMs);
}

function shakeCurrentRow(): void {
  const rowEl = getRowEl(game.guesses.length);
  if (!rowEl) return;
  rowEl.classList.remove('shake');
  void rowEl.offsetWidth; // restart animation
  rowEl.classList.add('shake');
}

/* ============================================================================
 * GAME ACTIONS
 * ========================================================================== */

function handleKey(key: string): void {
  if (isAnyModalOpen()) return;
  if (game.isRevealing) return;

  if (game.status !== 'playing') {
    if (key === 'enter' && game.mode === 'unlimited') {
      startNewUnlimitedWord();
    }
    return;
  }

  if (key === 'backspace') {
    if (game.currentInput.length === 0) return;
    game.currentInput = game.currentInput.slice(0, -1);
    const col = game.currentInput.length;
    const tile = getTile(game.guesses.length, col);
    if (tile) {
      tile.textContent = '';
      tile.dataset.state = 'empty';
      tile.classList.remove('pop');
      tile.setAttribute('aria-label', 'empty');
    }
    return;
  }

  if (key === 'enter') {
    submitCurrentGuess();
    return;
  }

  if (/^[a-z]$/.test(key) && game.currentInput.length < WORD_LENGTH) {
    const col = game.currentInput.length;
    game.currentInput += key;
    const tile = getTile(game.guesses.length, col);
    if (tile) {
      tile.textContent = key;
      tile.dataset.state = 'tbd';
      tile.classList.remove('pop');
      void tile.offsetWidth;
      tile.classList.add('pop');
      tile.setAttribute('aria-label', key.toUpperCase());
    }
  }
}

function submitCurrentGuess(): void {
  const guess = game.currentInput;
  if (guess.length < WORD_LENGTH) {
    shakeCurrentRow();
    showToast('Not enough letters');
    return;
  }

  if (!isValidGuess(guess)) {
    shakeCurrentRow();
    showToast('Not in word list');
    return;
  }

  const hardActive = game.guesses.length > 0 ? game.hardModeLocked : prefs.hardMode;
  if (hardActive) {
    const violation = validateHardMode(guess, game.guesses, game.target);
    if (violation) {
      shakeCurrentRow();
      showToast(violation);
      return;
    }
  }

  if (game.guesses.length === 0) {
    game.hardModeLocked = prefs.hardMode;
  }

  const rowIndex = game.guesses.length;
  const evals = evaluateGuess(guess, game.target);
  const won = guess === game.target;
  const lost = !won && rowIndex + 1 >= MAX_GUESSES;

  game.guesses.push(guess);
  game.currentInput = '';
  game.isRevealing = true;

  if (won) game.status = 'won';
  else if (lost) game.status = 'lost';

  persistBoard();
  if (game.mode === 'daily' && (won || lost)) {
    recordDailyStats(won, game.guesses.length);
  }

  // Animate staggered 3D tile flips
  const STAGGER_MS = 180;
  const FLIP_MID_MS = 250;

  for (let c = 0; c < WORD_LENGTH; c++) {
    const tile = getTile(rowIndex, c);
    if (!tile) continue;

    window.setTimeout(() => {
      tile.classList.add('flip');
    }, c * STAGGER_MS);

    window.setTimeout(() => {
      tile.dataset.state = evals[c];
      tile.setAttribute('aria-label', `${guess[c].toUpperCase()}, ${evals[c]}`);
    }, c * STAGGER_MS + FLIP_MID_MS);
  }

  const revealDoneMs = (WORD_LENGTH - 1) * STAGGER_MS + 540;
  window.setTimeout(() => {
    game.isRevealing = false;
    renderKeyboard();
    renderPostgameBanner();
    renderSettingsUi();

    if (won) {
      // Celebratory wave bounce across the winning row
      for (let c = 0; c < WORD_LENGTH; c++) {
        const tile = getTile(rowIndex, c);
        if (!tile) continue;
        window.setTimeout(() => {
          tile.classList.remove('flip');
          tile.classList.add('win-bounce');
        }, c * 85);
      }
      showToast(WIN_MESSAGES[Math.min(rowIndex, WIN_MESSAGES.length - 1)], 2400);
      if (game.mode === 'daily') {
        window.setTimeout(() => openModal(el.statsModal), 1300);
      }
    } else if (lost) {
      showToast(game.target.toUpperCase(), 3200);
      if (game.mode === 'daily') {
        window.setTimeout(() => openModal(el.statsModal), 1500);
      }
    }
  }, revealDoneMs);
}

function recordDailyStats(won: boolean, guessCount: number): void {
  if (stats.lastCompletedDateKey === game.dateKey) return;

  stats.played += 1;
  if (won) {
    stats.won += 1;
    const yesterday = getPreviousDateKey(game.dateKey);
    stats.currentStreak =
      stats.lastCompletedDateKey === yesterday ? stats.currentStreak + 1 : 1;
    stats.maxStreak = Math.max(stats.maxStreak, stats.currentStreak);
    const idx = Math.min(Math.max(0, guessCount - 1), 5);
    stats.distribution[idx] += 1;
  } else {
    stats.currentStreak = 0;
  }
  stats.lastCompletedDateKey = game.dateKey;
  saveStats();
}

function switchMode(mode: GameMode): void {
  if (game.isRevealing || game.mode === mode) return;
  game = loadModeState(mode);
  renderAll();
}

function startNewUnlimitedWord(): void {
  if (game.isRevealing) return;
  const daily = getDailyPuzzle();
  game = {
    mode: 'unlimited',
    dayNumber: daily.dayNumber,
    dateKey: daily.dateKey,
    target: pickRandomAnswer(game.target),
    guesses: [],
    currentInput: '',
    status: 'playing',
    hardModeLocked: prefs.hardMode,
    isRevealing: false,
  };
  persistBoard();
  closeAllModals();
  renderAll();
  showToast('New practice word ready', 1300);
}

async function copyShareResult(): Promise<void> {
  const text = buildShareText({
    mode: game.mode,
    dayNumber: game.dayNumber,
    guesses: game.guesses,
    target: game.target,
    won: game.status === 'won',
    hardMode: game.hardModeLocked,
    highContrast: prefs.highContrast,
  });

  try {
    await navigator.clipboard.writeText(text);
    showToast('Result copied to clipboard');
  } catch {
    showToast('Could not copy to clipboard');
  }
}

/* ============================================================================
 * MODAL MANAGEMENT
 * ========================================================================== */

function isAnyModalOpen(): boolean {
  return !el.helpModal.hidden || !el.statsModal.hidden || !el.settingsModal.hidden;
}

function openModal(modal: HTMLElement): void {
  closeAllModals();
  if (modal === el.statsModal) {
    renderStatsModal();
    countdownTimer = window.setInterval(updateCountdown, 1000);
  } else if (modal === el.settingsModal) {
    renderSettingsUi();
  }
  modal.hidden = false;
}

function closeAllModals(): void {
  el.helpModal.hidden = true;
  el.statsModal.hidden = true;
  el.settingsModal.hidden = true;
  if (countdownTimer !== null) {
    window.clearInterval(countdownTimer);
    countdownTimer = null;
  }
}

/* ============================================================================
 * EVENTS & INITIALIZATION
 * ========================================================================== */

function bindEvents(): void {
  el.btnModeDaily.addEventListener('click', () => switchMode('daily'));
  el.btnModeUnlimited.addEventListener('click', () => switchMode('unlimited'));

  el.btnHelp.addEventListener('click', () => openModal(el.helpModal));
  el.btnCloseHelp.addEventListener('click', closeAllModals);

  el.btnStats.addEventListener('click', () => openModal(el.statsModal));
  el.btnCloseStats.addEventListener('click', closeAllModals);

  el.btnSettings.addEventListener('click', () => openModal(el.settingsModal));
  el.btnCloseSettings.addEventListener('click', closeAllModals);

  [el.helpModal, el.statsModal, el.settingsModal].forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeAllModals();
    });
  });

  el.toggleHardMode.addEventListener('click', () => {
    if (el.toggleHardMode.disabled) return;
    prefs.hardMode = !prefs.hardMode;
    if (game.guesses.length === 0) {
      game.hardModeLocked = prefs.hardMode;
      persistBoard();
    }
    savePrefs();
    renderAll();
  });

  el.toggleHighContrast.addEventListener('click', () => {
    prefs.highContrast = !prefs.highContrast;
    savePrefs();
    renderSettingsUi();
  });

  el.btnShareInline.addEventListener('click', () => void copyShareResult());
  el.btnShareModal.addEventListener('click', () => void copyShareResult());
  el.btnNewWordInline.addEventListener('click', startNewUnlimitedWord);
  el.btnNextPracticeModal.addEventListener('click', startNewUnlimitedWord);

  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.key === 'Escape') {
      if (isAnyModalOpen()) {
        e.preventDefault();
        closeAllModals();
      }
      return;
    }

    if (isAnyModalOpen()) return;

    if (e.key === 'Enter') {
      e.preventDefault();
      handleKey('enter');
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      handleKey('backspace');
    } else if (/^[a-zA-Z]$/.test(e.key)) {
      handleKey(e.key.toLowerCase());
    }
  });
}

function init(): void {
  initThemeToggle('btnTheme');
  buildBoardDom();
  buildKeyboardDom();
  bindEvents();
  renderAll();
}

init();
