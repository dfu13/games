import { getDailyIndex, getDailyInfo } from '../../shared/daily';
import { mountGameShell } from '../../shared/shell';
import {
  dailyBoardKey,
  loadJson,
  recordDailyStats,
  saveJson,
  unlimitedBoardKey,
  type GameMode,
  type GameStatus,
} from '../../shared/storage';
import { ANSWERS, VALID_GUESSES } from '../wordle/words';

const GAME_ID = 'shiftle';
const MAX_GUESSES = 6;
const WORD_LEN = 5;

type DistBand = 'exact' | 'close' | 'mid' | 'far';

interface SavedShiftle {
  dateKey?: string;
  target: string;
  guesses: string[];
  status: GameStatus;
}

function evalLetter(gCh: string, tCh: string): { band: DistBand; arrow: string; emoji: string; hint: string } {
  const diff = tCh.charCodeAt(0) - gCh.charCodeAt(0);
  if (diff === 0) return { band: 'exact', arrow: '✓', emoji: '🟩', hint: 'Exact letter' };
  const abs = Math.abs(diff);
  const arrow = diff > 0 ? '→' : '←';
  if (abs <= 3) return { band: 'close', arrow, emoji: '🟧', hint: `1–3 letters ${diff > 0 ? 'later' : 'earlier'} (A→Z)` };
  if (abs <= 9) return { band: 'mid', arrow, emoji: '🟦', hint: `4–9 letters ${diff > 0 ? 'later' : 'earlier'} (A→Z)` };
  return { band: 'far', arrow, emoji: '⬜', hint: `10+ letters ${diff > 0 ? 'later' : 'earlier'} (A→Z)` };
}

const KEYBOARD_ROWS = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['enter', 'z', 'x', 'c', 'v', 'b', 'n', 'm', 'backspace'],
];

const style = document.createElement('style');
style.textContent = `
  .shiftle-legend {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    font-size: 12px;
    margin-bottom: 12px;
  }
  .shiftle-board {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    margin-bottom: 14px;
  }
  .shiftle-row {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 6px;
    width: min(320px, 100%);
  }
  .shiftle-tile {
    height: 58px;
    border-radius: 7px;
    border: 1.5px solid var(--clue-empty-border);
    background: var(--clue-empty-bg);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    line-height: 1;
    gap: 3px;
  }
  .shiftle-tile .ch {
    font-family: var(--font-sans);
    font-size: 22px;
    font-weight: 700;
    text-transform: uppercase;
  }
  .shiftle-tile .dir {
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 600;
    opacity: 0.92;
  }
  .shiftle-tile.tbd { border-color: var(--ink-secondary); }
  .shiftle-tile.exact { background: var(--clue-correct); border-color: var(--clue-correct); color: #fff; }
  .shiftle-tile.close { background: var(--clue-warm); border-color: var(--clue-warm); color: #fff; }
  .shiftle-tile.mid { background: var(--clue-cool); border-color: var(--clue-cool); color: #fff; }
  .shiftle-tile.far { background: var(--clue-absent); border-color: var(--clue-absent); color: #fff; }
  .alpha-ruler {
    display: grid;
    grid-template-columns: repeat(26, 1fr);
    gap: 1px;
    padding: 6px 8px;
    border-radius: var(--radius-sm);
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    font-family: var(--font-mono);
    font-size: 10px;
    text-align: center;
    color: var(--ink-muted);
    margin-bottom: 12px;
    user-select: none;
  }
  .shift-kb {
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: min(490px, 100%);
    margin: 0 auto;
  }
  .shift-kb-row { display: flex; gap: 5px; justify-content: center; }
  .shift-key {
    flex: 1;
    height: 44px;
    border: none;
    border-radius: 6px;
    background: var(--key-bg);
    color: var(--ink-primary);
    font-weight: 600;
    font-size: 14px;
    text-transform: uppercase;
    cursor: pointer;
  }
  .shift-key:hover { background: var(--key-bg-hover); }
  .shift-key.wide { flex: 1.55; font-size: 12px; }
  .shift-spacer { flex: 0.5; }
`;
document.head.appendChild(style);

let mode: GameMode = 'daily';
let dayInfo = getDailyInfo();
let target = ANSWERS[getDailyIndex(GAME_ID, dayInfo.dayNumber, ANSWERS.length)];
let guesses: string[] = [];
let currentInput = '';
let status: GameStatus = 'playing';

function loadState(nextMode: GameMode): void {
  mode = nextMode;
  dayInfo = getDailyInfo();
  currentInput = '';
  if (mode === 'daily') {
    const dailyTarget = ANSWERS[getDailyIndex(GAME_ID, dayInfo.dayNumber, ANSWERS.length)];
    const saved = loadJson<SavedShiftle>(dailyBoardKey(GAME_ID));
    if (saved && saved.dateKey === dayInfo.dateKey && Array.isArray(saved.guesses)) {
      target = dailyTarget;
      guesses = saved.guesses.slice(0, MAX_GUESSES);
      status = saved.status ?? 'playing';
    } else {
      target = dailyTarget;
      guesses = [];
      status = 'playing';
    }
  } else {
    const saved = loadJson<SavedShiftle>(unlimitedBoardKey(GAME_ID));
    if (saved && typeof saved.target === 'string' && Array.isArray(saved.guesses)) {
      target = saved.target;
      guesses = saved.guesses.slice(0, MAX_GUESSES);
      status = saved.status ?? 'playing';
    } else {
      target = ANSWERS[Math.floor(Math.random() * ANSWERS.length)];
      guesses = [];
      status = 'playing';
    }
  }
}

function persist(): void {
  saveJson<SavedShiftle>(
    mode === 'daily' ? dailyBoardKey(GAME_ID) : unlimitedBoardKey(GAME_ID),
    {
      dateKey: mode === 'daily' ? dayInfo.dateKey : undefined,
      target,
      guesses,
      status,
    }
  );
}

const shell = mountGameShell({
  id: GAME_ID,
  title: 'Shiftle',
  maxGuesses: MAX_GUESSES,
  answerSpaceNote: `Answer space: ${ANSWERS.length.toLocaleString()} five-letter English words.`,
  helpHtml: `
    <p class="help-copy">Triangulate the hidden <strong>5-letter word</strong> using alphabetical direction and distance in each column.</p>
    <ul class="help-list">
      <li><span class="clue-badge correct">✓ Exact</span> — exact letter in that column.</li>
      <li><span class="clue-badge warm">← / → Close</span> — target letter is <strong>1–3 letters</strong> earlier (←) or later (→) in A–Z.</li>
      <li><span class="clue-badge cool">← / → Mid</span> — target letter is <strong>4–9 letters</strong> away.</li>
      <li><span class="clue-badge absent">← / → Far</span> — target letter is <strong>10+ letters</strong> away.</li>
    </ul>
  `,
  onModeChange(next) {
    if (next === mode) return;
    loadState(next);
    render();
  },
  onNewPractice() {
    mode = 'unlimited';
    target = ANSWERS[Math.floor(Math.random() * ANSWERS.length)];
    guesses = [];
    currentInput = '';
    status = 'playing';
    persist();
    render();
    shell.showToast('New practice word ready', 1300);
  },
  getCurrentSummary: () => ({
    mode,
    status,
    tries: guesses.length,
    answerLabel: target.toUpperCase(),
  }),
  getShareText() {
    const score = status === 'won' ? `${guesses.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`;
    const header =
      mode === 'daily'
        ? `Shiftle #${dayInfo.dayNumber} ${score}`
        : `Shiftle (Practice) ${score}`;
    const rows = guesses.map((g) =>
      g
        .split('')
        .map((ch, i) => evalLetter(ch, target[i]).emoji)
        .join('')
    );
    return `${header}\n\n${rows.join('\n')}\n\ngames.davidrayfu.com/shiftle`;
  },
});

function handleKey(key: string): void {
  if (shell.isModalOpen() || status !== 'playing') return;
  if (key === 'backspace') {
    currentInput = currentInput.slice(0, -1);
    render();
    return;
  }
  if (key === 'enter') {
    if (currentInput.length < WORD_LEN) {
      shell.showToast('Not enough letters');
      return;
    }
    if (!VALID_GUESSES.has(currentInput)) {
      shell.showToast('Not in word list');
      return;
    }
    guesses.push(currentInput);
    const won = currentInput === target;
    const lost = !won && guesses.length >= MAX_GUESSES;
    currentInput = '';
    if (won) status = 'won';
    else if (lost) status = 'lost';
    persist();
    if (mode === 'daily' && (won || lost)) {
      recordDailyStats(GAME_ID, dayInfo.dateKey, won, guesses.length, MAX_GUESSES);
    }
    render();
    if (won) {
      shell.showToast('Pinpoint triangulation!', 2200);
      if (mode === 'daily') window.setTimeout(() => shell.openStats(), 900);
    } else if (lost) {
      shell.showToast(`Answer: ${target.toUpperCase()}`, 2600);
      if (mode === 'daily') window.setTimeout(() => shell.openStats(), 1100);
    }
    return;
  }
  if (/^[a-z]$/.test(key) && currentInput.length < WORD_LEN) {
    currentInput += key;
    render();
  }
}

function render(): void {
  shell.updateHeader(mode, status, guesses.length, target.toUpperCase());

  const rowsHtml = Array.from({ length: MAX_GUESSES }, (_, r) => {
    if (r < guesses.length) {
      const g = guesses[r];
      return `<div class="shiftle-row">${g
        .split('')
        .map((ch, i) => {
          const ev = evalLetter(ch, target[i]);
          return `<div class="shiftle-tile ${ev.band}" title="${ev.hint}"><span class="ch">${ch}</span><span class="dir">${ev.arrow}</span></div>`;
        })
        .join('')}</div>`;
    }
    if (r === guesses.length && status === 'playing') {
      return `<div class="shiftle-row">${Array.from({ length: WORD_LEN }, (_, c) => {
        const ch = currentInput[c] ?? '';
        return `<div class="shiftle-tile ${ch ? 'tbd' : ''}"><span class="ch">${ch}</span></div>`;
      }).join('')}</div>`;
    }
    return `<div class="shiftle-row">${'<div class="shiftle-tile"></div>'.repeat(WORD_LEN)}</div>`;
  }).join('');

  const rulerHtml = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
    .split('')
    .map((l) => `<span>${l}</span>`)
    .join('');

  const kbHtml = KEYBOARD_ROWS.map((row, idx) => {
    const keys = row
      .map((k) => {
        if (k === 'enter') return `<button type="button" class="shift-key wide" data-k="enter">Enter</button>`;
        if (k === 'backspace') return `<button type="button" class="shift-key wide" data-k="backspace">⌫</button>`;
        return `<button type="button" class="shift-key" data-k="${k}">${k}</button>`;
      })
      .join('');
    return `<div class="shift-kb-row">${idx === 1 ? '<div class="shift-spacer"></div>' : ''}${keys}${idx === 1 ? '<div class="shift-spacer"></div>' : ''}</div>`;
  }).join('');

  shell.contentEl.innerHTML = `
    <p class="game-subtitle">Each column tells you whether the target letter is earlier (←) or later (→) in the alphabet, and how close it is.</p>
    <div class="shiftle-legend">
      <span class="clue-badge correct">✓ Exact</span>
      <span class="clue-badge warm">1–3 away</span>
      <span class="clue-badge cool">4–9 away</span>
      <span class="clue-badge absent">10+ away</span>
    </div>
    <div class="shiftle-board">${rowsHtml}</div>
    <div class="alpha-ruler" aria-hidden="true">${rulerHtml}</div>
    ${status === 'playing' ? `<div class="shift-kb">${kbHtml}</div>` : ''}
  `;

  shell.contentEl.querySelectorAll<HTMLButtonElement>('[data-k]').forEach((btn) => {
    btn.addEventListener('click', () => handleKey(btn.dataset.k ?? ''));
  });
}

window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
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

loadState('daily');
render();
