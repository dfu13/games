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

const GAME_ID = 'sumlock';
const MAX_GUESSES = 6;
const CODE_LEN = 4;

// Generate all 5,040 distinct-digit 4-digit codes (10 * 9 * 8 * 7)
const ALL_CODES: string[] = [];
for (let a = 0; a <= 9; a++) {
  for (let b = 0; b <= 9; b++) {
    if (b === a) continue;
    for (let c = 0; c <= 9; c++) {
      if (c === a || c === b) continue;
      for (let d = 0; d <= 9; d++) {
        if (d === a || d === b || d === c) continue;
        ALL_CODES.push(`${a}${b}${c}${d}`);
      }
    }
  }
}

interface SavedSumlock {
  dateKey?: string;
  target: string;
  guesses: string[];
  status: GameStatus;
}

interface SumlockEval {
  exact: number;
  misplaced: number;
  sumDir: '=' | '▲' | '▼';
  evenDir: '=' | '▲' | '▼';
  guessSum: number;
}

function digitSum(code: string): number {
  let s = 0;
  for (const ch of code) s += Number(ch);
  return s;
}

function evenCount(code: string): number {
  let c = 0;
  for (const ch of code) if (Number(ch) % 2 === 0) c++;
  return c;
}

function evalCode(guess: string, target: string): SumlockEval {
  let exact = 0;
  let misplaced = 0;
  for (let i = 0; i < CODE_LEN; i++) {
    if (guess[i] === target[i]) exact++;
    else if (target.includes(guess[i])) misplaced++;
  }
  const gs = digitSum(guess);
  const ts = digitSum(target);
  const ge = evenCount(guess);
  const te = evenCount(target);
  return {
    exact,
    misplaced,
    sumDir: gs === ts ? '=' : ts > gs ? '▲' : '▼',
    evenDir: ge === te ? '=' : te > ge ? '▲' : '▼',
    guessSum: gs,
  };
}

const style = document.createElement('style');
style.textContent = `
  .sumlock-board {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 16px;
  }
  .sumlock-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 12px;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-subtle);
    background: var(--bg-surface);
  }
  .sumlock-row.active {
    border-color: var(--accent);
    background: var(--bg-paper);
  }
  .sumlock-row.empty {
    background: transparent;
    border-style: dashed;
    opacity: 0.48;
  }
  .sumlock-digits {
    display: flex;
    gap: 7px;
  }
  .digit-tile {
    width: 40px;
    height: 44px;
    border-radius: 6px;
    border: 1.5px solid var(--border-strong);
    background: var(--bg-paper);
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: var(--font-mono);
    font-size: 20px;
    font-weight: 700;
  }
  .digit-tile.filled {
    border-color: var(--ink-secondary);
  }
  .digit-tile.solved {
    background: var(--clue-correct);
    border-color: var(--clue-correct);
    color: #fff;
  }
  .sumlock-clues {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    justify-content: flex-end;
  }
  .numpad {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 6px;
  }
  .num-key {
    height: 44px;
    border-radius: 6px;
    border: none;
    background: var(--key-bg);
    color: var(--ink-primary);
    font-family: var(--font-mono);
    font-size: 16px;
    font-weight: 600;
    cursor: pointer;
    transition: background 0.12s ease, opacity 0.12s ease;
  }
  .num-key:hover { background: var(--key-bg-hover); }
  .num-key.used { opacity: 0.4; }
  .num-key.action {
    font-family: var(--font-sans);
    font-size: 13px;
  }
  .num-key.submit {
    background: var(--accent);
    color: #fff;
  }
  .num-key.submit:hover { background: var(--accent-hover); }
`;
document.head.appendChild(style);

let mode: GameMode = 'daily';
let dayInfo = getDailyInfo();
let target = ALL_CODES[getDailyIndex(GAME_ID, dayInfo.dayNumber, ALL_CODES.length)];
let guesses: string[] = [];
let currentInput = '';
let status: GameStatus = 'playing';

function loadState(nextMode: GameMode): void {
  mode = nextMode;
  dayInfo = getDailyInfo();
  currentInput = '';
  if (mode === 'daily') {
    const dailyTarget = ALL_CODES[getDailyIndex(GAME_ID, dayInfo.dayNumber, ALL_CODES.length)];
    const saved = loadJson<SavedSumlock>(dailyBoardKey(GAME_ID));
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
    const saved = loadJson<SavedSumlock>(unlimitedBoardKey(GAME_ID));
    if (saved && typeof saved.target === 'string' && Array.isArray(saved.guesses)) {
      target = saved.target;
      guesses = saved.guesses.slice(0, MAX_GUESSES);
      status = saved.status ?? 'playing';
    } else {
      target = ALL_CODES[Math.floor(Math.random() * ALL_CODES.length)];
      guesses = [];
      status = 'playing';
    }
  }
}

function persist(): void {
  saveJson<SavedSumlock>(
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
  title: 'Sumlock',
  maxGuesses: MAX_GUESSES,
  answerSpaceNote: 'Answer space: 5,040 distinct-digit 4-digit codes (10 × 9 × 8 × 7).',
  helpHtml: `
    <p class="help-copy">Crack the hidden <strong>4-digit vault code</strong> in six tries. All four digits are distinct (0–9).</p>
    <ul class="help-list">
      <li><span class="clue-badge correct">● Exact</span> — right digit in the right position.</li>
      <li><span class="clue-badge present">○ Moved</span> — right digit in a different position.</li>
      <li><span class="clue-badge">Σ ▲/▼/=</span> — tells whether the secret’s <strong>digit sum</strong> is higher, lower, or equal to yours.</li>
      <li><span class="clue-badge">Evens ▲/▼/=</span> — tells whether the secret has more, fewer, or the same number of <strong>even digits</strong>.</li>
    </ul>
  `,
  onModeChange(next) {
    if (next === mode) return;
    loadState(next);
    render();
  },
  onNewPractice() {
    mode = 'unlimited';
    target = ALL_CODES[Math.floor(Math.random() * ALL_CODES.length)];
    guesses = [];
    currentInput = '';
    status = 'playing';
    persist();
    render();
    shell.showToast('New practice code ready', 1300);
  },
  getCurrentSummary: () => ({
    mode,
    status,
    tries: guesses.length,
    answerLabel: target,
  }),
  getShareText() {
    const score = status === 'won' ? `${guesses.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`;
    const header =
      mode === 'daily'
        ? `Sumlock #${dayInfo.dayNumber} ${score}`
        : `Sumlock (Practice) ${score}`;
    const rows = guesses.map((g) => {
      const ev = evalCode(g, target);
      const dots = '🟢'.repeat(ev.exact) + '🟡'.repeat(ev.misplaced) + '⚫'.repeat(CODE_LEN - ev.exact - ev.misplaced);
      const sumEmoji = ev.sumDir === '=' ? '🟰' : ev.sumDir === '▲' ? '⬆️' : '⬇️';
      return `${dots} Σ${sumEmoji}`;
    });
    return `${header}\n\n${rows.join('\n')}\n\ngames.davidrayfu.com/sumlock`;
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
    if (currentInput.length < CODE_LEN) {
      shell.showToast('Enter 4 distinct digits');
      return;
    }
    if (guesses.includes(currentInput)) {
      shell.showToast('Code already tried');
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
      shell.showToast('Vault unlocked!', 2200);
      if (mode === 'daily') window.setTimeout(() => shell.openStats(), 900);
    } else if (lost) {
      shell.showToast(`Code was ${target}`, 2600);
      if (mode === 'daily') window.setTimeout(() => shell.openStats(), 1100);
    }
    return;
  }
  if (/^[0-9]$/.test(key)) {
    if (currentInput.length >= CODE_LEN) return;
    if (currentInput.includes(key)) {
      shell.showToast('All 4 digits must be distinct');
      return;
    }
    currentInput += key;
    render();
  }
}

function render(): void {
  shell.updateHeader(mode, status, guesses.length, target);

  const rowsHtml = Array.from({ length: MAX_GUESSES }, (_, r) => {
    if (r < guesses.length) {
      const g = guesses[r];
      const ev = evalCode(g, target);
      const isWin = ev.exact === CODE_LEN;
      const digits = g
        .split('')
        .map((d) => `<span class="digit-tile ${isWin ? 'solved' : 'filled'}">${d}</span>`)
        .join('');
      const sumTone = ev.sumDir === '=' ? 'correct' : '';
      const evenTone = ev.evenDir === '=' ? 'correct' : '';
      return `
        <div class="sumlock-row">
          <div class="sumlock-digits">${digits}</div>
          <div class="sumlock-clues">
            <span class="clue-badge ${ev.exact > 0 ? 'correct' : 'absent'}" title="Exact position">● ${ev.exact}</span>
            <span class="clue-badge ${ev.misplaced > 0 ? 'present' : 'absent'}" title="Right digit, wrong spot">○ ${ev.misplaced}</span>
            <span class="clue-badge ${sumTone}" title="Target digit sum vs yours (${ev.guessSum})">Σ${ev.guessSum} ${ev.sumDir}</span>
            <span class="clue-badge ${evenTone}" title="Target even-digit count vs yours">Evens ${ev.evenDir}</span>
          </div>
        </div>
      `;
    }
    if (r === guesses.length && status === 'playing') {
      const digits = Array.from({ length: CODE_LEN }, (_, c) => {
        const ch = currentInput[c] ?? '';
        return `<span class="digit-tile ${ch ? 'filled' : ''}">${ch}</span>`;
      }).join('');
      const liveSum = currentInput.length > 0 ? `Σ ${digitSum(currentInput)}` : 'Type 4 distinct digits';
      return `
        <div class="sumlock-row active">
          <div class="sumlock-digits">${digits}</div>
          <div class="sumlock-clues"><span class="clue-badge">${liveSum}</span></div>
        </div>
      `;
    }
    const emptyDigits = Array.from({ length: CODE_LEN }, () => `<span class="digit-tile"></span>`).join('');
    return `<div class="sumlock-row empty"><div class="sumlock-digits">${emptyDigits}</div></div>`;
  }).join('');

  const padKeys = ['1', '2', '3', '4', '5', 'backspace', '6', '7', '8', '9', '0', 'enter'];
  const keypadHtml =
    status === 'playing'
      ? `<div class="numpad">
          ${padKeys
            .map((k) => {
              if (k === 'backspace') return `<button type="button" class="num-key action" data-k="backspace">⌫</button>`;
              if (k === 'enter') return `<button type="button" class="num-key action submit" data-k="enter">Enter</button>`;
              const used = currentInput.includes(k) ? ' used' : '';
              return `<button type="button" class="num-key${used}" data-k="${k}">${k}</button>`;
            })
            .join('')}
        </div>`
      : '';

  shell.contentEl.innerHTML = `
    <p class="game-subtitle">Deduce the 4 distinct digits using exact/misplaced counts, digit sum (Σ), and even-digit parity.</p>
    <div class="sumlock-board">${rowsHtml}</div>
    ${keypadHtml}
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
  } else if (/^[0-9]$/.test(e.key)) {
    handleKey(e.key);
  }
});

loadState('daily');
render();
