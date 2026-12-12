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

const GAME_ID = 'bitgrid';
const MAX_GUESSES = 6;
const ROWS = 3;
const COLS = 4;
const TOTAL_BITS = ROWS * COLS; // 12
const TOTAL_PATTERNS = 1 << TOTAL_BITS; // 4,096

interface SavedBitgrid {
  dateKey?: string;
  target: number;
  guesses: number[];
  status: GameStatus;
}

interface GridEval {
  rowMatches: number[]; // out of 4
  colMatches: number[]; // out of 3
  total: number; // out of 12
}

function bitAt(mask: number, r: number, c: number): number {
  return (mask >> (r * COLS + c)) & 1;
}

function toggleBit(mask: number, r: number, c: number): number {
  return mask ^ (1 << (r * COLS + c));
}

function evalMask(guess: number, target: number): GridEval {
  const rowMatches = [0, 0, 0];
  const colMatches = [0, 0, 0, 0];
  let total = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (bitAt(guess, r, c) === bitAt(target, r, c)) {
        rowMatches[r]++;
        colMatches[c]++;
        total++;
      }
    }
  }
  return { rowMatches, colMatches, total };
}

function formatHex(mask: number): string {
  return `0x${mask.toString(16).toUpperCase().padStart(3, '0')}`;
}

const style = document.createElement('style');
style.textContent = `
  .bitgrid-workspace {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .bitgrid-editor {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
    padding: 16px 18px;
    border-radius: var(--radius-md);
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    flex-wrap: wrap;
  }
  .bit-matrix {
    display: grid;
    grid-template-columns: repeat(4, 46px);
    gap: 7px;
  }
  .bit-cell {
    width: 46px;
    height: 46px;
    border-radius: 7px;
    border: 1.5px solid var(--border-strong);
    background: var(--bg-paper);
    cursor: pointer;
    transition: background 0.12s ease, border-color 0.12s ease, transform 0.08s ease;
  }
  .bit-cell:hover { border-color: var(--accent); }
  .bit-cell:active { transform: scale(0.95); }
  .bit-cell.on {
    background: var(--accent);
    border-color: var(--accent);
    box-shadow: inset 0 0 0 2px hsla(0, 0%, 100%, 0.18);
  }
  .bitgrid-editor-actions {
    display: flex;
    flex-direction: column;
    gap: 8px;
    flex: 1;
    min-width: 170px;
  }
  .bitgrid-tool-row {
    display: flex;
    gap: 6px;
  }
  .bitgrid-history {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
    gap: 10px;
  }
  .mini-card {
    padding: 10px 12px;
    border-radius: var(--radius-md);
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    display: flex;
    flex-direction: column;
    gap: 8px;
    cursor: pointer;
    transition: border-color 0.14s ease;
  }
  .mini-card:hover { border-color: var(--accent); }
  .mini-card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-family: var(--font-mono);
    font-size: 11.5px;
    color: var(--ink-muted);
  }
  .mini-grid-wrap {
    display: grid;
    grid-template-columns: repeat(4, 22px) 26px;
    gap: 4px;
    align-items: center;
    justify-content: center;
  }
  .mini-cell {
    width: 22px;
    height: 22px;
    border-radius: 4px;
    border: 1px solid var(--border-strong);
    background: var(--bg-paper);
  }
  .mini-cell.on {
    background: var(--accent);
    border-color: var(--accent);
  }
  .mini-clue {
    width: 22px;
    height: 22px;
    border-radius: 4px;
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--ink-secondary);
    background: var(--bg-code);
  }
  .mini-clue.perfect {
    background: var(--clue-correct);
    color: #fff;
  }
`;
document.head.appendChild(style);

let mode: GameMode = 'daily';
let dayInfo = getDailyInfo();
let target = getDailyIndex(GAME_ID, dayInfo.dayNumber, TOTAL_PATTERNS);
let guesses: number[] = [];
let draftMask = 0b0101_1010_0101;
let status: GameStatus = 'playing';

function loadState(nextMode: GameMode): void {
  mode = nextMode;
  dayInfo = getDailyInfo();
  if (mode === 'daily') {
    const dailyTarget = getDailyIndex(GAME_ID, dayInfo.dayNumber, TOTAL_PATTERNS);
    const saved = loadJson<SavedBitgrid>(dailyBoardKey(GAME_ID));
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
    const saved = loadJson<SavedBitgrid>(unlimitedBoardKey(GAME_ID));
    if (saved && typeof saved.target === 'number' && Array.isArray(saved.guesses)) {
      target = saved.target;
      guesses = saved.guesses.slice(0, MAX_GUESSES);
      status = saved.status ?? 'playing';
    } else {
      target = Math.floor(Math.random() * TOTAL_PATTERNS);
      guesses = [];
      status = 'playing';
    }
  }
  draftMask = guesses.length > 0 ? guesses[guesses.length - 1] : 0b0000_0000_0000;
}

function persist(): void {
  saveJson<SavedBitgrid>(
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
  title: 'Bitgrid',
  maxGuesses: MAX_GUESSES,
  answerSpaceNote: 'Answer space: 4,096 binary 4×3 matrices (2¹² patterns).',
  helpHtml: `
    <p class="help-copy">Deduce the secret <strong>4×3 pattern</strong> of ON/OFF switches in six tries.</p>
    <ul class="help-list">
      <li>Toggle tiles on the 4×3 grid and submit your guess.</li>
      <li>Numbers along the <strong>right edge</strong> show how many tiles in that row match the secret (out of 4).</li>
      <li>Numbers along the <strong>bottom edge</strong> show how many tiles in that column match the secret (out of 3).</li>
      <li>Click any past guess card to copy it back into the editor — flip 1–2 tiles and watch the row/column match counts shift!</li>
    </ul>
  `,
  onModeChange(next) {
    if (next === mode) return;
    loadState(next);
    render();
  },
  onNewPractice() {
    mode = 'unlimited';
    target = Math.floor(Math.random() * TOTAL_PATTERNS);
    guesses = [];
    draftMask = 0;
    status = 'playing';
    persist();
    render();
    shell.showToast('New practice pattern ready', 1300);
  },
  getCurrentSummary: () => ({
    mode,
    status,
    tries: guesses.length,
    answerLabel: formatHex(target),
  }),
  getShareText() {
    const score = status === 'won' ? `${guesses.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`;
    const header =
      mode === 'daily'
        ? `Bitgrid #${dayInfo.dayNumber} ${score}`
        : `Bitgrid (Practice) ${score}`;
    const rows = guesses.map((g) => {
      const ev = evalMask(g, target);
      const bars = Math.round((ev.total / TOTAL_BITS) * 6);
      return `${'🟩'.repeat(bars)}${'⬜'.repeat(6 - bars)} ${ev.total}/12`;
    });
    return `${header}\n\n${rows.join('\n')}\n\ngames.davidrayfu.com/bitgrid`;
  },
});

function submitMask(): void {
  if (status !== 'playing') return;
  if (guesses.includes(draftMask)) {
    shell.showToast('You already tested that exact pattern');
    return;
  }

  guesses.push(draftMask);
  const won = draftMask === target;
  const lost = !won && guesses.length >= MAX_GUESSES;
  if (won) status = 'won';
  else if (lost) status = 'lost';

  persist();
  if (mode === 'daily' && (won || lost)) {
    recordDailyStats(GAME_ID, dayInfo.dateKey, won, guesses.length, MAX_GUESSES);
  }
  render();

  if (won) {
    shell.showToast('12/12 — Pattern cracked!', 2200);
    if (mode === 'daily') window.setTimeout(() => shell.openStats(), 900);
  } else if (lost) {
    shell.showToast('Out of tries — target revealed below', 2600);
    if (mode === 'daily') window.setTimeout(() => shell.openStats(), 1100);
  }
}

function renderMiniGrid(mask: number, label: string, ev?: GridEval, clickIdx?: number): string {
  const cells: string[] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      cells.push(`<div class="mini-cell${bitAt(mask, r, c) ? ' on' : ''}"></div>`);
    }
    const rm = ev ? ev.rowMatches[r] : COLS;
    cells.push(`<div class="mini-clue${rm === COLS ? ' perfect' : ''}" title="Row ${r + 1} matches">${ev ? rm : '✓'}</div>`);
  }
  for (let c = 0; c < COLS; c++) {
    const cm = ev ? ev.colMatches[c] : ROWS;
    cells.push(`<div class="mini-clue${cm === ROWS ? ' perfect' : ''}" title="Column ${c + 1} matches">${ev ? cm : '✓'}</div>`);
  }
  cells.push(`<div></div>`);

  const badge = ev
    ? `<span class="clue-badge ${ev.total === TOTAL_BITS ? 'correct' : ''}">${ev.total}/12</span>`
    : `<span class="clue-badge correct">Answer</span>`;

  return `
    <div class="mini-card" ${clickIdx !== undefined ? `data-copy="${clickIdx}" title="Click to load into editor"` : ''}>
      <div class="mini-card-head">
        <span>${label}</span>
        ${badge}
      </div>
      <div class="mini-grid-wrap">${cells.join('')}</div>
    </div>
  `;
}

function render(): void {
  shell.updateHeader(mode, status, guesses.length, formatHex(target));

  const editorCells: string[] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const on = bitAt(draftMask, r, c) === 1;
      editorCells.push(
        `<button type="button" class="bit-cell${on ? ' on' : ''}" data-r="${r}" data-c="${c}" aria-pressed="${on}" aria-label="Row ${r + 1} Col ${c + 1}"></button>`
      );
    }
  }

  const historyCards = guesses.map((g, idx) =>
    renderMiniGrid(g, `Guess #${idx + 1}`, evalMask(g, target), idx)
  );
  if (status === 'lost') {
    historyCards.push(renderMiniGrid(target, 'Secret Pattern'));
  }

  shell.contentEl.innerHTML = `
    <p class="game-subtitle">Toggle the 4×3 grid and submit. Edge numbers show exact matches per row (of 4) and column (of 3). Click any past guess to copy it.</p>
    <div class="bitgrid-workspace">
      ${
        status === 'playing'
          ? `<div class="bitgrid-editor">
              <div class="bit-matrix">${editorCells.join('')}</div>
              <div class="bitgrid-editor-actions">
                <button id="btnSubmitGrid" class="btn-primary" type="button">Submit (${guesses.length + 1}/${MAX_GUESSES})</button>
                <div class="bitgrid-tool-row">
                  <button id="btnInvertGrid" class="btn-ghost" type="button" style="flex:1">Invert</button>
                  <button id="btnClearGrid" class="btn-ghost" type="button" style="flex:1">Clear</button>
                </div>
              </div>
            </div>`
          : ''
      }
      <div class="bitgrid-history">${historyCards.join('')}</div>
    </div>
  `;

  if (status === 'playing') {
    shell.contentEl.querySelectorAll<HTMLButtonElement>('.bit-cell').forEach((btn) => {
      btn.addEventListener('click', () => {
        draftMask = toggleBit(draftMask, Number(btn.dataset.r), Number(btn.dataset.c));
        render();
      });
    });
    document.getElementById('btnSubmitGrid')?.addEventListener('click', submitMask);
    document.getElementById('btnInvertGrid')?.addEventListener('click', () => {
      draftMask = ~draftMask & (TOTAL_PATTERNS - 1);
      render();
    });
    document.getElementById('btnClearGrid')?.addEventListener('click', () => {
      draftMask = 0;
      render();
    });
  }

  shell.contentEl.querySelectorAll<HTMLElement>('[data-copy]').forEach((card) => {
    card.addEventListener('click', () => {
      if (status !== 'playing') return;
      const idx = Number(card.dataset.copy);
      if (guesses[idx] !== undefined) {
        draftMask = guesses[idx];
        render();
        shell.showToast(`Loaded Guess #${idx + 1} into editor`, 1100);
      }
    });
  });
}

loadState('daily');
render();
