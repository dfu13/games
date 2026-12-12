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

const GAME_ID = 'factorle';
const MAX_GUESSES = 6;
const MIN_NUM = 1000;
const TOTAL_NUMS = 9000; // 1000..9999

type TileState = 'correct' | 'present' | 'absent';

interface SavedFactorle {
  dateKey?: string;
  target: number;
  guesses: number[];
  status: GameStatus;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x;
}

function evalDigits(guess: number, target: number): TileState[] {
  const gs = String(guess);
  const ts = String(target);
  const res: TileState[] = ['absent', 'absent', 'absent', 'absent'];
  const rem: Record<string, number> = {};
  for (let i = 0; i < 4; i++) {
    if (gs[i] === ts[i]) res[i] = 'correct';
    else rem[ts[i]] = (rem[ts[i]] ?? 0) + 1;
  }
  for (let i = 0; i < 4; i++) {
    if (res[i] === 'correct') continue;
    if ((rem[gs[i]] ?? 0) > 0) {
      res[i] = 'present';
      rem[gs[i]]--;
    }
  }
  return res;
}

function primeFactors(n: number): string {
  if (n <= 1) return '1';
  let x = n;
  const parts: string[] = [];
  for (let p = 2; p * p <= x; p++) {
    let e = 0;
    while (x % p === 0) {
      x /= p;
      e++;
    }
    if (e > 0) parts.push(e > 1 ? `${p}^${e}` : String(p));
  }
  if (x > 1) parts.push(String(x));
  return parts.join('×');
}

const style = document.createElement('style');
style.textContent = `
  .fac-rows {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 16px;
  }
  .fac-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 12px;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-subtle);
    background: var(--bg-surface);
  }
  .fac-row.active { border-color: var(--accent); background: var(--bg-paper); }
  .fac-row.empty { background: transparent; border-style: dashed; opacity: 0.45; }
  .fac-digits { display: flex; gap: 6px; }
  .fac-tile {
    width: 40px;
    height: 44px;
    border-radius: 6px;
    border: 1.5px solid var(--clue-empty-border);
    background: var(--clue-empty-bg);
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: var(--font-mono);
    font-size: 20px;
    font-weight: 700;
  }
  .fac-tile.tbd { border-color: var(--ink-secondary); }
  .fac-tile.correct { background: var(--clue-correct); border-color: var(--clue-correct); color: #fff; }
  .fac-tile.present { background: var(--clue-present); border-color: var(--clue-present); color: #fff; }
  .fac-tile.absent { background: var(--clue-absent); border-color: var(--clue-absent); color: #fff; }
  .fac-clues {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    justify-content: flex-end;
  }
  .fac-pad {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 6px;
  }
  .fac-key {
    height: 44px;
    border-radius: 6px;
    border: none;
    background: var(--key-bg);
    color: var(--ink-primary);
    font-family: var(--font-mono);
    font-size: 16px;
    font-weight: 600;
    cursor: pointer;
  }
  .fac-key:hover { background: var(--key-bg-hover); }
  .fac-key.action { font-family: var(--font-sans); font-size: 13px; }
  .fac-key.submit { background: var(--accent); color: #fff; }
  .fac-key.submit:hover { background: var(--accent-hover); }
  .fac-tip {
    font-size: 12px;
    color: var(--ink-muted);
    margin-bottom: 10px;
  }
`;
document.head.appendChild(style);

let mode: GameMode = 'daily';
let dayInfo = getDailyInfo();
let target = MIN_NUM + getDailyIndex(GAME_ID, dayInfo.dayNumber, TOTAL_NUMS);
let guesses: number[] = [];
let currentInput = '';
let status: GameStatus = 'playing';

function loadState(nextMode: GameMode): void {
  mode = nextMode;
  dayInfo = getDailyInfo();
  currentInput = '';
  if (mode === 'daily') {
    const dailyTarget = MIN_NUM + getDailyIndex(GAME_ID, dayInfo.dayNumber, TOTAL_NUMS);
    const saved = loadJson<SavedFactorle>(dailyBoardKey(GAME_ID));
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
    const saved = loadJson<SavedFactorle>(unlimitedBoardKey(GAME_ID));
    if (saved && typeof saved.target === 'number' && Array.isArray(saved.guesses)) {
      target = saved.target;
      guesses = saved.guesses.slice(0, MAX_GUESSES);
      status = saved.status ?? 'playing';
    } else {
      target = MIN_NUM + Math.floor(Math.random() * TOTAL_NUMS);
      guesses = [];
      status = 'playing';
    }
  }
}

function persist(): void {
  saveJson<SavedFactorle>(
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
  title: 'Factorle',
  maxGuesses: MAX_GUESSES,
  answerSpaceNote: 'Answer space: 9,000 four-digit integers (1000–9999).',
  helpHtml: `
    <p class="help-copy">Find the hidden <strong>4-digit number</strong> (1000–9999) in six tries using number theory and digit matching.</p>
    <ul class="help-list">
      <li>Each guess reveals <strong>Wordle-style digit colors</strong> (exact / misplaced / absent).</li>
      <li><strong>Higher (▲) / Lower (▼)</strong> tells you which direction the target lies.</li>
      <li><strong>GCD</strong> reveals the Greatest Common Divisor between your guess and the target! Probing with highly composite numbers like <code>2310</code> (2×3×5×7×11) or <code>5040</code> reveals prime factors fast.</li>
    </ul>
  `,
  onModeChange(next) {
    if (next === mode) return;
    loadState(next);
    render();
  },
  onNewPractice() {
    mode = 'unlimited';
    target = MIN_NUM + Math.floor(Math.random() * TOTAL_NUMS);
    guesses = [];
    currentInput = '';
    status = 'playing';
    persist();
    render();
    shell.showToast('New practice number ready', 1300);
  },
  getCurrentSummary: () => ({
    mode,
    status,
    tries: guesses.length,
    answerLabel: `${target} (${primeFactors(target)})`,
  }),
  getShareText() {
    const score = status === 'won' ? `${guesses.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`;
    const header =
      mode === 'daily'
        ? `Factorle #${dayInfo.dayNumber} ${score}`
        : `Factorle (Practice) ${score}`;
    const rows = guesses.map((g) => {
      const tiles = evalDigits(g, target)
        .map((s) => (s === 'correct' ? '🟩' : s === 'present' ? '🟨' : '⬛'))
        .join('');
      const dir = g === target ? '🎯' : target > g ? '⬆️' : '⬇️';
      const factor = gcd(g, target) > 1 ? ' 🔗' : '';
      return `${tiles} ${dir}${factor}`;
    });
    return `${header}\n\n${rows.join('\n')}\n\ngames.davidrayfu.com/factorle`;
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
    if (currentInput.length < 4) {
      shell.showToast('Enter a 4-digit number (1000–9999)');
      return;
    }
    const num = Number(currentInput);
    if (num < 1000 || num > 9999) {
      shell.showToast('Must be between 1000 and 9999');
      return;
    }
    guesses.push(num);
    currentInput = '';
    const won = num === target;
    const lost = !won && guesses.length >= MAX_GUESSES;
    if (won) status = 'won';
    else if (lost) status = 'lost';
    persist();
    if (mode === 'daily' && (won || lost)) {
      recordDailyStats(GAME_ID, dayInfo.dateKey, won, guesses.length, MAX_GUESSES);
    }
    render();
    if (won) {
      shell.showToast(`Solved! ${target} = ${primeFactors(target)}`, 2400);
      if (mode === 'daily') window.setTimeout(() => shell.openStats(), 900);
    } else if (lost) {
      shell.showToast(`Answer: ${target}`, 2600);
      if (mode === 'daily') window.setTimeout(() => shell.openStats(), 1100);
    }
    return;
  }
  if (/^[0-9]$/.test(key) && currentInput.length < 4) {
    if (currentInput.length === 0 && key === '0') {
      shell.showToast('Number must be 1000–9999');
      return;
    }
    currentInput += key;
    render();
  }
}

function render(): void {
  shell.updateHeader(mode, status, guesses.length, `${target} (${primeFactors(target)})`);

  const rowsHtml = Array.from({ length: MAX_GUESSES }, (_, r) => {
    if (r < guesses.length) {
      const g = guesses[r];
      const ev = evalDigits(g, target);
      const shared = gcd(g, target);
      const dir = g === target ? '✓ Exact' : target > g ? '▲ Higher' : '▼ Lower';
      const dirTone = g === target ? 'correct' : '';
      const gcdTone = shared === target ? 'correct' : shared > 1 ? 'warm' : '';
      const digits = String(g)
        .split('')
        .map((d, i) => `<span class="fac-tile ${ev[i]}">${d}</span>`)
        .join('');
      return `
        <div class="fac-row">
          <div class="fac-digits">${digits}</div>
          <div class="fac-clues">
            <span class="clue-badge ${dirTone}">${dir}</span>
            <span class="clue-badge ${gcdTone}" title="Greatest Common Divisor with secret">GCD ${shared}</span>
          </div>
        </div>
      `;
    }
    if (r === guesses.length && status === 'playing') {
      const digits = Array.from({ length: 4 }, (_, c) => {
        const ch = currentInput[c] ?? '';
        return `<span class="fac-tile ${ch ? 'tbd' : ''}">${ch}</span>`;
      }).join('');
      const previewFactor =
        currentInput.length === 4 ? `= ${primeFactors(Number(currentInput))}` : '1000–9999';
      return `
        <div class="fac-row active">
          <div class="fac-digits">${digits}</div>
          <div class="fac-clues"><span class="clue-badge">${previewFactor}</span></div>
        </div>
      `;
    }
    return `<div class="fac-row empty"><div class="fac-digits">${'<span class="fac-tile"></span>'.repeat(4)}</div></div>`;
  }).join('');

  const padKeys = ['1', '2', '3', '4', '5', 'backspace', '6', '7', '8', '9', '0', 'enter'];

  shell.contentEl.innerHTML = `
    <p class="game-subtitle">Crack the 4-digit integer (1000–9999). Each guess reveals digit matches, ▲/▼ direction, and GCD(guess, target).</p>
    <div class="fac-tip">Tip: Try factor-rich openers like <code>2310</code> (2×3×5×7×11) or <code>4620</code> to probe primes on turn 1.</div>
    <div class="fac-rows">${rowsHtml}</div>
    ${
      status === 'playing'
        ? `<div class="fac-pad">
            ${padKeys
              .map((k) => {
                if (k === 'backspace') return `<button type="button" class="fac-key action" data-k="backspace">⌫</button>`;
                if (k === 'enter') return `<button type="button" class="fac-key action submit" data-k="enter">Enter</button>`;
                return `<button type="button" class="fac-key" data-k="${k}">${k}</button>`;
              })
              .join('')}
          </div>`
        : ''
    }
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
