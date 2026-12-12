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

const GAME_ID = 'deckle';
const MAX_GUESSES = 6;
const HAND_SIZE = 3;

const SUITS = [
  { id: 0, sym: '♠', name: 'Spades', red: false },
  { id: 1, sym: '♥', name: 'Hearts', red: true },
  { id: 2, sym: '♦', name: 'Diamonds', red: true },
  { id: 3, sym: '♣', name: 'Clubs', red: false },
] as const;

const RANKS = [
  { id: 0, label: '7', val: 7 },
  { id: 1, label: '8', val: 8 },
  { id: 2, label: '9', val: 9 },
  { id: 3, label: '10', val: 10 },
  { id: 4, label: 'J', val: 11 },
  { id: 5, label: 'Q', val: 12 },
  { id: 6, label: 'K', val: 13 },
  { id: 7, label: 'A', val: 14 },
] as const;

// 32 cards (0..31): cardId = suit * 8 + rank
// C(32, 3) = 4,960 unordered 3-card hands
const ALL_HANDS: [number, number, number][] = [];
for (let a = 0; a < 32; a++) {
  for (let b = a + 1; b < 32; b++) {
    for (let c = b + 1; c < 32; c++) {
      ALL_HANDS.push([a, b, c]);
    }
  }
}

function cardSuit(id: number): number {
  return Math.floor(id / 8);
}

function cardRank(id: number): number {
  return id % 8;
}

function cardLabel(id: number): string {
  return `${RANKS[cardRank(id)].label}${SUITS[cardSuit(id)].sym}`;
}

function handValueSum(hand: number[]): number {
  return hand.reduce((acc, id) => acc + RANKS[cardRank(id)].val, 0);
}

function handType(hand: number[]): string {
  const ranks = hand.map(cardRank).sort((a, b) => a - b);
  const suits = hand.map(cardSuit);
  const flush = suits[0] === suits[1] && suits[1] === suits[2];
  const straight = ranks[1] === ranks[0] + 1 && ranks[2] === ranks[1] + 1;
  if (flush && straight) return 'Straight Flush';
  if (ranks[0] === ranks[2]) return 'Three of a Kind';
  if (straight) return 'Straight';
  if (flush) return 'Flush';
  if (ranks[0] === ranks[1] || ranks[1] === ranks[2]) return 'Pair';
  return 'High Card';
}

interface HandEval {
  exact: number;
  rankOnly: number;
  suitOverlap: number;
  sumDir: '=' | '▲' | '▼';
  sameType: boolean;
  guessType: string;
  guessSum: number;
}

function evalHand(guess: number[], target: number[]): HandEval {
  const tSet = new Set(target);
  const exact = guess.filter((c) => tSet.has(c)).length;

  // Remaining rank multiset overlap (excluding exact cards)
  const tRemRanks: Record<number, number> = {};
  for (const c of target) {
    if (!guess.includes(c)) tRemRanks[cardRank(c)] = (tRemRanks[cardRank(c)] ?? 0) + 1;
  }
  let rankOnly = 0;
  for (const c of guess) {
    if (tSet.has(c)) continue;
    const r = cardRank(c);
    if ((tRemRanks[r] ?? 0) > 0) {
      rankOnly++;
      tRemRanks[r]--;
    }
  }

  // Suit multiset overlap across full 3-card hand
  const tSuits: Record<number, number> = {};
  for (const c of target) tSuits[cardSuit(c)] = (tSuits[cardSuit(c)] ?? 0) + 1;
  let suitOverlap = 0;
  for (const c of guess) {
    const s = cardSuit(c);
    if ((tSuits[s] ?? 0) > 0) {
      suitOverlap++;
      tSuits[s]--;
    }
  }

  const gs = handValueSum(guess);
  const ts = handValueSum(target);
  const gType = handType(guess);
  const tType = handType(target);
  return {
    exact,
    rankOnly,
    suitOverlap,
    sumDir: gs === ts ? '=' : ts > gs ? '▲' : '▼',
    sameType: gType === tType,
    guessType: gType,
    guessSum: gs,
  };
}

interface SavedDeckle {
  dateKey?: string;
  target: number[];
  guesses: number[][];
  status: GameStatus;
}

const style = document.createElement('style');
style.textContent = `
  .deckle-history {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 16px;
  }
  .deckle-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 12px;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-subtle);
    background: var(--bg-surface);
    flex-wrap: wrap;
  }
  .deckle-row.empty {
    height: 52px;
    background: transparent;
    border-style: dashed;
    opacity: 0.45;
  }
  .hand-cards {
    display: flex;
    gap: 6px;
  }
  .playing-card {
    min-width: 44px;
    height: 44px;
    padding: 0 7px;
    border-radius: 6px;
    border: 1.5px solid var(--border-strong);
    background: var(--bg-paper);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-family: var(--font-mono);
    font-size: 14px;
    font-weight: 700;
    color: var(--ink-primary);
  }
  .playing-card.red { color: hsl(354, 66%, 48%); }
  :root[data-theme='dark'] .playing-card.red { color: hsl(354, 76%, 64%); }
  .playing-card.win {
    background: var(--clue-correct);
    border-color: var(--clue-correct);
    color: #fff;
  }
  .deckle-clues {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    justify-content: flex-end;
  }
  .deck-picker {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px;
    border-radius: var(--radius-md);
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
  }
  .deck-suit-row {
    display: grid;
    grid-template-columns: repeat(8, 1fr);
    gap: 5px;
  }
  .deck-btn {
    height: 38px;
    border-radius: 5px;
    border: 1px solid var(--border-strong);
    background: var(--bg-paper);
    color: var(--ink-primary);
    font-family: var(--font-mono);
    font-size: 12.5px;
    font-weight: 600;
    cursor: pointer;
    transition: background 0.12s ease, border-color 0.12s ease, transform 0.08s ease;
  }
  .deck-btn.red { color: hsl(354, 66%, 48%); }
  :root[data-theme='dark'] .deck-btn.red { color: hsl(354, 76%, 64%); }
  .deck-btn:hover { background: var(--bg-surface-hover); }
  .deck-btn.selected {
    background: var(--accent);
    border-color: var(--accent);
    color: #fff;
  }
  .deck-submit-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-top: 8px;
    flex-wrap: wrap;
  }
`;
document.head.appendChild(style);

let mode: GameMode = 'daily';
let dayInfo = getDailyInfo();
let target: number[] = [...ALL_HANDS[getDailyIndex(GAME_ID, dayInfo.dayNumber, ALL_HANDS.length)]];
let guesses: number[][] = [];
let selected: number[] = [];
let status: GameStatus = 'playing';

function loadState(nextMode: GameMode): void {
  mode = nextMode;
  dayInfo = getDailyInfo();
  selected = [];
  if (mode === 'daily') {
    const dailyTarget = [...ALL_HANDS[getDailyIndex(GAME_ID, dayInfo.dayNumber, ALL_HANDS.length)]];
    const saved = loadJson<SavedDeckle>(dailyBoardKey(GAME_ID));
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
    const saved = loadJson<SavedDeckle>(unlimitedBoardKey(GAME_ID));
    if (saved && Array.isArray(saved.target) && Array.isArray(saved.guesses)) {
      target = saved.target;
      guesses = saved.guesses.slice(0, MAX_GUESSES);
      status = saved.status ?? 'playing';
    } else {
      target = [...ALL_HANDS[Math.floor(Math.random() * ALL_HANDS.length)]];
      guesses = [];
      status = 'playing';
    }
  }
}

function persist(): void {
  saveJson<SavedDeckle>(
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
  title: 'Deckle',
  maxGuesses: MAX_GUESSES,
  wide: true,
  answerSpaceNote: 'Answer space: 4,960 unordered 3-card hands from a 32-card 7–A deck, C(32, 3).',
  helpHtml: `
    <p class="help-copy">Deduce the hidden <strong>3-card hand</strong> (order doesn’t matter) from the 32-card 7–A deck in six tries.</p>
    <ul class="help-list">
      <li><span class="clue-badge correct">★ Exact</span> — exact card match (rank + suit).</li>
      <li><span class="clue-badge present">◆ Rank</span> — right rank in a different suit.</li>
      <li><span class="clue-badge">Suits N/3</span> — how many suit slots overlap with the target hand.</li>
      <li><span class="clue-badge">Σ ▲/▼/=</span> — total card value (7=7 … 10=10, J=11, Q=12, K=13, A=14).</li>
      <li><strong>Type</strong> — green if your hand’s poker category (Pair, Flush, Straight, High Card, etc.) matches!</li>
    </ul>
  `,
  onModeChange(next) {
    if (next === mode) return;
    loadState(next);
    render();
  },
  onNewPractice() {
    mode = 'unlimited';
    target = [...ALL_HANDS[Math.floor(Math.random() * ALL_HANDS.length)]];
    guesses = [];
    selected = [];
    status = 'playing';
    persist();
    render();
    shell.showToast('New 3-card hand dealt', 1300);
  },
  getCurrentSummary: () => ({
    mode,
    status,
    tries: guesses.length,
    answerLabel: target.map(cardLabel).join(' '),
  }),
  getShareText() {
    const score = status === 'won' ? `${guesses.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`;
    const header =
      mode === 'daily'
        ? `Deckle #${dayInfo.dayNumber} ${score}`
        : `Deckle (Practice) ${score}`;
    const rows = guesses.map((g) => {
      const ev = evalHand(g, target);
      const cards = '🟩'.repeat(ev.exact) + '🟨'.repeat(ev.rankOnly) + '⬛'.repeat(Math.max(0, 3 - ev.exact - ev.rankOnly));
      const sum = ev.sumDir === '=' ? '🟰' : ev.sumDir === '▲' ? '⬆️' : '⬇️';
      return `${cards} Σ${sum} ${ev.sameType ? '🃏' : '·'}`;
    });
    return `${header}\n\n${rows.join('\n')}\n\ngames.davidrayfu.com/deckle`;
  },
});

function toggleCard(id: number): void {
  if (status !== 'playing') return;
  if (selected.includes(id)) {
    selected = selected.filter((x) => x !== id);
  } else {
    if (selected.length >= HAND_SIZE) {
      shell.showToast('Unselect a card first (3 cards max)');
      return;
    }
    selected = [...selected, id].sort((a, b) => a - b);
  }
  render();
}

function submitHand(): void {
  if (status !== 'playing') return;
  if (selected.length !== HAND_SIZE) {
    shell.showToast('Pick 3 cards first');
    return;
  }
  const sorted = [...selected].sort((a, b) => a - b);
  const key = sorted.join(',');
  if (guesses.some((g) => g.join(',') === key)) {
    shell.showToast('Hand already tried');
    return;
  }

  guesses.push(sorted);
  selected = [];
  const won = key === target.join(',');
  const lost = !won && guesses.length >= MAX_GUESSES;
  if (won) status = 'won';
  else if (lost) status = 'lost';

  persist();
  if (mode === 'daily' && (won || lost)) {
    recordDailyStats(GAME_ID, dayInfo.dateKey, won, guesses.length, MAX_GUESSES);
  }
  render();

  if (won) {
    shell.showToast('Royal deduction!', 2200);
    if (mode === 'daily') window.setTimeout(() => shell.openStats(), 900);
  } else if (lost) {
    shell.showToast(`Hand: ${target.map(cardLabel).join(' ')}`, 2800);
    if (mode === 'daily') window.setTimeout(() => shell.openStats(), 1100);
  }
}

function render(): void {
  shell.updateHeader(mode, status, guesses.length, target.map(cardLabel).join(' '));

  const historyHtml = Array.from({ length: MAX_GUESSES }, (_, i) => {
    if (i >= guesses.length) return `<div class="deckle-row empty"></div>`;
    const g = guesses[i];
    const ev = evalHand(g, target);
    const isWin = ev.exact === HAND_SIZE;
    const cardsHtml = g
      .map((id) => {
        const isRed = SUITS[cardSuit(id)].red;
        return `<span class="playing-card${isWin ? ' win' : isRed ? ' red' : ''}">${cardLabel(id)}</span>`;
      })
      .join('');
    return `
      <div class="deckle-row">
        <div class="hand-cards">${cardsHtml}</div>
        <div class="deckle-clues">
          <span class="clue-badge ${ev.exact > 0 ? 'correct' : 'absent'}" title="Exact cards">★ ${ev.exact}</span>
          <span class="clue-badge ${ev.rankOnly > 0 ? 'present' : 'absent'}" title="Right rank, other suit">◆ ${ev.rankOnly}</span>
          <span class="clue-badge ${ev.suitOverlap === 3 ? 'correct' : ''}" title="Suit overlap">Suits ${ev.suitOverlap}/3</span>
          <span class="clue-badge ${ev.sumDir === '=' ? 'correct' : ''}" title="Target value sum vs ${ev.guessSum}">Σ${ev.guessSum} ${ev.sumDir}</span>
          <span class="clue-badge ${ev.sameType ? 'correct' : ''}" title="Hand category match">${ev.guessType} ${ev.sameType ? '✓' : '✕'}</span>
        </div>
      </div>
    `;
  }).join('');

  const deckRowsHtml = SUITS.map((s) => {
    const btns = RANKS.map((r) => {
      const id = s.id * 8 + r.id;
      const sel = selected.includes(id) ? ' selected' : '';
      const red = s.red ? ' red' : '';
      return `<button type="button" class="deck-btn${red}${sel}" data-card="${id}">${r.label}${s.sym}</button>`;
    }).join('');
    return `<div class="deck-suit-row">${btns}</div>`;
  }).join('');

  const selectedLabel =
    selected.length > 0
      ? `${selected.map(cardLabel).join(' · ')} (${handType(selected)}, Σ${handValueSum(selected)})`
      : 'Pick 3 cards from the 7–A deck';

  shell.contentEl.innerHTML = `
    <p class="game-subtitle">Pick 3 cards (order doesn’t matter) to deduce the hidden hand from exact cards, ranks, suits, value sum, and poker type.</p>
    <div class="deckle-history">${historyHtml}</div>
    ${
      status === 'playing'
        ? `<div class="deck-picker">
            ${deckRowsHtml}
            <div class="deck-submit-bar">
              <span class="clue-badge">${selectedLabel}</span>
              <div style="display:flex;gap:8px">
                <button id="btnClearHand" class="btn-ghost" type="button" ${selected.length === 0 ? 'disabled' : ''}>Clear</button>
                <button id="btnSubmitHand" class="btn-primary" type="button" ${selected.length !== HAND_SIZE ? 'disabled' : ''}>Play Hand (${guesses.length + 1}/${MAX_GUESSES})</button>
              </div>
            </div>
          </div>`
        : ''
    }
  `;

  if (status === 'playing') {
    shell.contentEl.querySelectorAll<HTMLButtonElement>('[data-card]').forEach((btn) => {
      btn.addEventListener('click', () => toggleCard(Number(btn.dataset.card)));
    });
    document.getElementById('btnClearHand')?.addEventListener('click', () => {
      selected = [];
      render();
    });
    document.getElementById('btnSubmitHand')?.addEventListener('click', submitHand);
  }
}

loadState('daily');
render();
