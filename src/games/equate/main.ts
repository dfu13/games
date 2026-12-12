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

const GAME_ID = 'equate';
const MAX_GUESSES = 6;
const EQ_LEN = 7;

type TileState = 'empty' | 'tbd' | 'absent' | 'present' | 'correct';

interface SavedEquate {
  dateKey?: string;
  target: string;
  guesses: string[];
  status: GameStatus;
}

/**
 * Generates the deterministic answer pool of clean 7-character arithmetic equations
 * (no leading zeros, no trivial +0/-0/*1//1, exact integer results).
 * Total pool size: ~2,900 equations.
 */
function buildEquationPool(): string[] {
  const list: string[] = [];
  // AB + C = DE
  for (let a = 10; a <= 98; a++) {
    for (let b = 1; b <= 9; b++) {
      const c = a + b;
      if (c >= 10 && c <= 99) list.push(`${a}+${b}=${c}`);
    }
  }
  // A + BC = DE
  for (let a = 1; a <= 9; a++) {
    for (let b = 10; b <= 98; b++) {
      const c = a + b;
      if (c >= 10 && c <= 99) list.push(`${a}+${b}=${c}`);
    }
  }
  // AB - C = DE
  for (let a = 11; a <= 99; a++) {
    for (let b = 1; b <= 9; b++) {
      const c = a - b;
      if (c >= 10 && c <= 98) list.push(`${a}-${b}=${c}`);
    }
  }
  // AB * C = DE and A * BC = DE
  for (let a = 10; a <= 49; a++) {
    for (let b = 2; b <= 9; b++) {
      const c = a * b;
      if (c >= 10 && c <= 99) {
        list.push(`${a}*${b}=${c}`);
        list.push(`${b}*${a}=${c}`);
      }
    }
  }
  // AB / C = DE
  for (let c = 10; c <= 49; c++) {
    for (let b = 2; b <= 9; b++) {
      const a = c * b;
      if (a >= 20 && a <= 99) list.push(`${a}/${b}=${c}`);
    }
  }
  // A * B = CDE? No, 7 chars: AB+CD=E? impossible; AB-CD=E (1-digit result)
  for (let a = 11; a <= 99; a++) {
    for (let b = 10; b < a; b++) {
      const c = a - b;
      if (c >= 1 && c <= 9) list.push(`${a}-${b}=${c}`);
    }
  }
  return list;
}

const EQUATION_POOL = buildEquationPool();

function validateEquation(expr: string): string | null {
  if (expr.length !== EQ_LEN) return `Must be ${EQ_LEN} characters`;
  const parts = expr.split('=');
  if (parts.length !== 2) return 'Must include exactly one "="';
  const [lhs, rhs] = parts;
  if (!lhs || !rhs) return 'Incomplete equation';
  if (!/^(0|[1-9][0-9]*)$/.test(rhs)) return 'Right side must be a whole number';

  // Parse simple arithmetic LHS with +, -, *, / (supports 1 or 2 operators, standard precedence)
  if (!/^(0|[1-9][0-9]*)([+\-*/](0|[1-9][0-9]*))+$/.test(lhs)) {
    return 'Invalid math expression';
  }

  const tokens = lhs.match(/\d+|[+\-*/]/g);
  if (!tokens) return 'Invalid math expression';

  // Evaluate * and / left-to-right first
  const reduced: (number | string)[] = [];
  let i = 0;
  let current = Number(tokens[0]);
  i = 1;
  while (i < tokens.length) {
    const op = tokens[i];
    const nextNum = Number(tokens[i + 1]);
    if (op === '*') {
      current = current * nextNum;
    } else if (op === '/') {
      if (nextNum === 0) return 'Cannot divide by zero';
      current = current / nextNum;
    } else {
      reduced.push(current, op);
      current = nextNum;
    }
    i += 2;
  }
  reduced.push(current);

  let total = reduced[0] as number;
  for (let j = 1; j < reduced.length; j += 2) {
    const op = reduced[j] as string;
    const val = reduced[j + 1] as number;
    total = op === '+' ? total + val : total - val;
  }

  if (Math.abs(total - Number(rhs)) > 1e-9) {
    return 'Equation does not compute';
  }
  return null;
}

function evalEquation(guess: string, target: string): TileState[] {
  const res: TileState[] = new Array<TileState>(EQ_LEN).fill('absent');
  const rem: Record<string, number> = {};
  for (let i = 0; i < EQ_LEN; i++) {
    if (guess[i] === target[i]) res[i] = 'correct';
    else rem[target[i]] = (rem[target[i]] ?? 0) + 1;
  }
  for (let i = 0; i < EQ_LEN; i++) {
    if (res[i] === 'correct') continue;
    const ch = guess[i];
    if ((rem[ch] ?? 0) > 0) {
      res[i] = 'present';
      rem[ch]--;
    }
  }
  return res;
}

const PRIORITY: Record<TileState, number> = { empty: 0, tbd: 0, absent: 1, present: 2, correct: 3 };

function computeKeyStates(list: string[], targetStr: string): Map<string, TileState> {
  const map = new Map<string, TileState>();
  for (const g of list) {
    const ev = evalEquation(g, targetStr);
    for (let i = 0; i < EQ_LEN; i++) {
      const ch = g[i];
      const prev = map.get(ch);
      if (!prev || PRIORITY[ev[i]] > PRIORITY[prev]) map.set(ch, ev[i]);
    }
  }
  return map;
}

const style = document.createElement('style');
style.textContent = `
  .eq-grid {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    margin-bottom: 16px;
  }
  .eq-row {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 6px;
    width: min(410px, 100%);
  }
  .eq-tile {
    aspect-ratio: 1;
    border-radius: 6px;
    border: 1.5px solid var(--clue-empty-border);
    background: var(--clue-empty-bg);
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: var(--font-mono);
    font-size: clamp(18px, 3vw, 22px);
    font-weight: 700;
  }
  .eq-tile[data-state='tbd'] { border-color: var(--ink-secondary); }
  .eq-tile[data-state='correct'] { background: var(--clue-correct); border-color: var(--clue-correct); color: #fff; }
  .eq-tile[data-state='present'] { background: var(--clue-present); border-color: var(--clue-present); color: #fff; }
  .eq-tile[data-state='absent'] { background: var(--clue-absent); border-color: var(--clue-absent); color: #fff; }
  .eq-pad {
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: min(460px, 100%);
    margin: 0 auto;
  }
  .eq-pad-row {
    display: flex;
    gap: 5px;
    justify-content: center;
  }
  .eq-key {
    flex: 1;
    height: 44px;
    border: none;
    border-radius: 6px;
    background: var(--key-bg);
    color: var(--ink-primary);
    font-family: var(--font-mono);
    font-size: 15px;
    font-weight: 600;
    cursor: pointer;
  }
  .eq-key:hover { background: var(--key-bg-hover); }
  .eq-key.wide { flex: 1.6; font-family: var(--font-sans); font-size: 13px; }
  .eq-key[data-state='correct'] { background: var(--clue-correct); color: #fff; }
  .eq-key[data-state='present'] { background: var(--clue-present); color: #fff; }
  .eq-key[data-state='absent'] { background: var(--key-absent); color: var(--key-absent-ink); }
`;
document.head.appendChild(style);

let mode: GameMode = 'daily';
let dayInfo = getDailyInfo();
let target = EQUATION_POOL[getDailyIndex(GAME_ID, dayInfo.dayNumber, EQUATION_POOL.length)];
let guesses: string[] = [];
let currentInput = '';
let status: GameStatus = 'playing';

function loadState(nextMode: GameMode): void {
  mode = nextMode;
  dayInfo = getDailyInfo();
  currentInput = '';
  if (mode === 'daily') {
    const dailyTarget = EQUATION_POOL[getDailyIndex(GAME_ID, dayInfo.dayNumber, EQUATION_POOL.length)];
    const saved = loadJson<SavedEquate>(dailyBoardKey(GAME_ID));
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
    const saved = loadJson<SavedEquate>(unlimitedBoardKey(GAME_ID));
    if (saved && typeof saved.target === 'string' && Array.isArray(saved.guesses)) {
      target = saved.target;
      guesses = saved.guesses.slice(0, MAX_GUESSES);
      status = saved.status ?? 'playing';
    } else {
      target = EQUATION_POOL[Math.floor(Math.random() * EQUATION_POOL.length)];
      guesses = [];
      status = 'playing';
    }
  }
}

function persist(): void {
  saveJson<SavedEquate>(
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
  title: 'Equate',
  maxGuesses: MAX_GUESSES,
  answerSpaceNote: `Answer space: ${EQUATION_POOL.length.toLocaleString()} valid 7-character arithmetic equations.`,
  helpHtml: `
    <p class="help-copy">Guess the hidden <strong>7-character equation</strong> (like <code>37+8=45</code> or <code>6*14=84</code>) in six tries.</p>
    <ul class="help-list">
      <li>Every guess must be a mathematically valid equation using <code>0–9</code>, <code>+</code>, <code>-</code>, <code>*</code>, <code>/</code>, and <code>=</code>.</li>
      <li><span class="clue-badge correct">Green</span> = right symbol in the exact spot.</li>
      <li><span class="clue-badge present">Amber</span> = symbol is in the equation in another spot.</li>
      <li><span class="clue-badge absent">Gray</span> = symbol is not in the equation.</li>
    </ul>
  `,
  onModeChange(next) {
    if (next === mode) return;
    loadState(next);
    render();
  },
  onNewPractice() {
    mode = 'unlimited';
    target = EQUATION_POOL[Math.floor(Math.random() * EQUATION_POOL.length)];
    guesses = [];
    currentInput = '';
    status = 'playing';
    persist();
    render();
    shell.showToast('New practice equation ready', 1300);
  },
  getCurrentSummary: () => ({ mode, status, tries: guesses.length, answerLabel: target }),
  getShareText() {
    const score = status === 'won' ? `${guesses.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`;
    const header =
      mode === 'daily'
        ? `Equate #${dayInfo.dayNumber} ${score}`
        : `Equate (Practice) ${score}`;
    const rows = guesses.map((g) =>
      evalEquation(g, target)
        .map((s) => (s === 'correct' ? '🟩' : s === 'present' ? '🟨' : '⬛'))
        .join('')
    );
    return `${header}\n\n${rows.join('\n')}\n\ngames.davidrayfu.com/equate`;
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
    const err = validateEquation(currentInput);
    if (err) {
      shell.showToast(err);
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
      shell.showToast('Q.E.D.!', 2200);
      if (mode === 'daily') window.setTimeout(() => shell.openStats(), 900);
    } else if (lost) {
      shell.showToast(`Answer: ${target}`, 2800);
      if (mode === 'daily') window.setTimeout(() => shell.openStats(), 1100);
    }
    return;
  }
  if (/^[0-9+\-*/=]$/.test(key) && currentInput.length < EQ_LEN) {
    currentInput += key;
    render();
  }
}

function render(): void {
  shell.updateHeader(mode, status, guesses.length, target);
  const keyStates = computeKeyStates(guesses, target);

  const gridHtml = Array.from({ length: MAX_GUESSES }, (_, r) => {
    if (r < guesses.length) {
      const g = guesses[r];
      const ev = evalEquation(g, target);
      return `<div class="eq-row">${g
        .split('')
        .map((ch, c) => `<div class="eq-tile" data-state="${ev[c]}">${ch}</div>`)
        .join('')}</div>`;
    }
    if (r === guesses.length && status === 'playing') {
      return `<div class="eq-row">${Array.from({ length: EQ_LEN }, (_, c) => {
        const ch = currentInput[c] ?? '';
        return `<div class="eq-tile" data-state="${ch ? 'tbd' : 'empty'}">${ch}</div>`;
      }).join('')}</div>`;
    }
    return `<div class="eq-row">${Array.from({ length: EQ_LEN }, () => `<div class="eq-tile" data-state="empty"></div>`).join('')}</div>`;
  }).join('');

  const row1 = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
  const row2 = ['enter', '+', '-', '*', '/', '=', 'backspace'];

  const renderKey = (k: string): string => {
    const st = keyStates.get(k);
    const attr = st ? ` data-state="${st}"` : '';
    if (k === 'enter') return `<button type="button" class="eq-key wide" data-k="enter">Enter</button>`;
    if (k === 'backspace') return `<button type="button" class="eq-key wide" data-k="backspace">⌫</button>`;
    return `<button type="button" class="eq-key"${attr} data-k="${k}">${k}</button>`;
  };

  shell.contentEl.innerHTML = `
    <p class="game-subtitle">Deduce the valid 7-character math equation. Standard order of operations applies.</p>
    <div class="eq-grid">${gridHtml}</div>
    ${
      status === 'playing'
        ? `<div class="eq-pad">
            <div class="eq-pad-row">${row1.map(renderKey).join('')}</div>
            <div class="eq-pad-row">${row2.map(renderKey).join('')}</div>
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
  } else if (/^[0-9+\-*/=]$/.test(e.key)) {
    handleKey(e.key);
  }
});

loadState('daily');
render();
