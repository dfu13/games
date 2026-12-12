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

const GAME_ID = 'pands';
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

interface HandRankScore {
  tier: number;
  category: string;
  key: [number, number, number, number];
}

/**
 * Evaluates a 3-card hand in the 32-card 7–A deck.
 * Hierarchy (matches both standard poker intuition and exact deck rarity):
 * Straight Flush (5) > Three of a Kind (4) > Flush (3) > Straight (2) > Pair (1) > High Card (0)
 */
function scoreHand(hand: number[]): HandRankScore {
  const ranksAsc = hand.map(cardRank).sort((a, b) => a - b);
  const ranksDesc = [...ranksAsc].reverse();
  const suits = hand.map(cardSuit);
  const flush = suits[0] === suits[1] && suits[1] === suits[2];
  const straight = ranksAsc[1] === ranksAsc[0] + 1 && ranksAsc[2] === ranksAsc[1] + 1;

  if (flush && straight) {
    return { tier: 5, category: 'Straight Flush', key: [5, ranksAsc[2], 0, 0] };
  }
  if (ranksAsc[0] === ranksAsc[2]) {
    return { tier: 4, category: 'Three of a Kind', key: [4, ranksAsc[0], 0, 0] };
  }
  if (flush) {
    return { tier: 3, category: 'Flush', key: [3, ranksDesc[0], ranksDesc[1], ranksDesc[2]] };
  }
  if (straight) {
    return { tier: 2, category: 'Straight', key: [2, ranksAsc[2], 0, 0] };
  }
  if (ranksAsc[0] === ranksAsc[1]) {
    return { tier: 1, category: 'Pair', key: [1, ranksAsc[0], ranksAsc[2], 0] };
  }
  if (ranksAsc[1] === ranksAsc[2]) {
    return { tier: 1, category: 'Pair', key: [1, ranksAsc[1], ranksAsc[0], 0] };
  }
  return { tier: 0, category: 'High Card', key: [0, ranksDesc[0], ranksDesc[1], ranksDesc[2]] };
}

function compareHands(guess: number[], target: number[]): -1 | 0 | 1 {
  const g = scoreHand(guess).key;
  const t = scoreHand(target).key;
  for (let i = 0; i < g.length; i++) {
    if (g[i] > t[i]) return 1;
    if (g[i] < t[i]) return -1;
  }
  return 0;
}

type HandOutcome = 'exact' | 'winning' | 'losing' | 'same';

interface HandEval {
  rightRank: number; // 0..3 multiset overlap of ranks
  rightSuit: number; // 0..3 multiset overlap of suits
  sameCategory: boolean;
  guessCategory: string;
  outcome: HandOutcome;
}

function evalHand(guess: number[], target: number[]): HandEval {
  // Full rank multiset overlap (0..3)
  const tRanks: Record<number, number> = {};
  for (const c of target) tRanks[cardRank(c)] = (tRanks[cardRank(c)] ?? 0) + 1;
  let rightRank = 0;
  for (const c of guess) {
    const r = cardRank(c);
    if ((tRanks[r] ?? 0) > 0) {
      rightRank++;
      tRanks[r]--;
    }
  }

  // Full suit multiset overlap (0..3)
  const tSuits: Record<number, number> = {};
  for (const c of target) tSuits[cardSuit(c)] = (tSuits[cardSuit(c)] ?? 0) + 1;
  let rightSuit = 0;
  for (const c of guess) {
    const s = cardSuit(c);
    if ((tSuits[s] ?? 0) > 0) {
      rightSuit++;
      tSuits[s]--;
    }
  }

  const gScore = scoreHand(guess);
  const tScore = scoreHand(target);
  const isExact =
    guess.length === target.length &&
    [...guess].sort((a, b) => a - b).every((c, i) => c === [...target].sort((a, b) => a - b)[i]);

  let outcome: HandOutcome;
  if (isExact) {
    outcome = 'exact';
  } else {
    const cmp = compareHands(guess, target);
    outcome = cmp > 0 ? 'winning' : cmp < 0 ? 'losing' : 'same';
  }

  return {
    rightRank,
    rightSuit,
    sameCategory: gScore.category === tScore.category,
    guessCategory: gScore.category,
    outcome,
  };
}

interface SavedPands {
  dateKey?: string;
  target: number[];
  guesses: number[][];
  status: GameStatus;
}

const style = document.createElement('style');
style.textContent = `
  .pands-history {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 16px;
  }
  .pands-row {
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
  .pands-row.empty {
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
  .pands-clues {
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
    const saved = loadJson<SavedPands>(dailyBoardKey(GAME_ID));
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
    const saved = loadJson<SavedPands>(unlimitedBoardKey(GAME_ID));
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
  saveJson<SavedPands>(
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
  title: 'Pands',
  maxGuesses: MAX_GUESSES,
  wide: true,
  answerSpaceNote: 'Answer space: 4,960 unordered 3-card hands from a 32-card 7–A deck, C(32, 3).',
  helpHtml: `
    <p class="help-copy">Deduce the secret <strong>3-card poker hand</strong> (order doesn’t matter) from the 32-card 7–A deck in six tries.</p>
    <ul class="help-list">
      <li><strong>Ranks x/3</strong> — how many of your 3 ranks appear in the secret hand.</li>
      <li><strong>Suits x/3</strong> — how many of your 3 suits appear in the secret hand.</li>
      <li><strong>Category ✓/✕</strong> — whether your hand has the same poker category as the secret hand.</li>
      <li><strong>Winning / Losing / Same</strong> — tells whether your hand beats, loses to, or ties the secret hand in a showdown!</li>
    </ul>
    <p class="help-copy">Hand order (strongest to weakest): <strong>Straight Flush &gt; Three of a Kind &gt; Flush &gt; Straight &gt; Pair &gt; High Card</strong>.</p>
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
    answerLabel: `${target.map(cardLabel).join(' ')} (${scoreHand(target).category})`,
  }),
  getShareText() {
    const score = status === 'won' ? `${guesses.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`;
    const header =
      mode === 'daily'
        ? `Pands #${dayInfo.dayNumber} ${score}`
        : `Pands (Practice) ${score}`;
    const rows = guesses.map((g) => {
      const ev = evalHand(g, target);
      const cat = ev.sameCategory ? '🟩' : '⬛';
      const out =
        ev.outcome === 'exact'
          ? '🏆 Exact'
          : ev.outcome === 'winning'
            ? '▲ Win'
            : ev.outcome === 'losing'
              ? '▼ Lose'
              : '= Same';
      return `R${ev.rightRank}/3 S${ev.rightSuit}/3 ${cat} ${out}`;
    });
    return `${header}\n\n${rows.join('\n')}\n\ngames.davidrayfu.com/pands`;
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
    shell.showToast('Showdown solved!', 2200);
    if (mode === 'daily') window.setTimeout(() => shell.openStats(), 900);
  } else if (lost) {
    shell.showToast(`Hand: ${target.map(cardLabel).join(' ')}`, 2800);
    if (mode === 'daily') window.setTimeout(() => shell.openStats(), 1100);
  }
}

function outcomeBadge(outcome: HandOutcome): { text: string; tone: string; title: string } {
  switch (outcome) {
    case 'exact':
      return { text: 'Exact Hand ✓', tone: 'correct', title: 'Exact 3-card match!' };
    case 'same':
      return { text: 'Same Hand =', tone: 'present', title: 'Tie — same poker strength (same ranks, different suits)' };
    case 'winning':
      return { text: 'Winning ▲', tone: 'warm', title: 'Your guess beats the secret hand (secret is weaker)' };
    case 'losing':
      return { text: 'Losing ▼', tone: 'cool', title: 'Your guess loses to the secret hand (secret is stronger)' };
  }
}

function render(): void {
  shell.updateHeader(
    mode,
    status,
    guesses.length,
    `${target.map(cardLabel).join(' ')} (${scoreHand(target).category})`
  );

  const historyHtml = Array.from({ length: MAX_GUESSES }, (_, i) => {
    if (i >= guesses.length) return `<div class="pands-row empty"></div>`;
    const g = guesses[i];
    const ev = evalHand(g, target);
    const isWin = ev.outcome === 'exact';
    const cardsHtml = g
      .map((id) => {
        const isRed = SUITS[cardSuit(id)].red;
        return `<span class="playing-card${isWin ? ' win' : isRed ? ' red' : ''}">${cardLabel(id)}</span>`;
      })
      .join('');
    const rankTone = ev.rightRank === 3 ? 'correct' : ev.rightRank > 0 ? 'present' : 'absent';
    const suitTone = ev.rightSuit === 3 ? 'correct' : ev.rightSuit > 0 ? 'present' : 'absent';
    const out = outcomeBadge(ev.outcome);
    return `
      <div class="pands-row">
        <div class="hand-cards">${cardsHtml}</div>
        <div class="pands-clues">
          <span class="clue-badge ${rankTone}" title="Matching card ranks">Ranks ${ev.rightRank}/3</span>
          <span class="clue-badge ${suitTone}" title="Matching card suits">Suits ${ev.rightSuit}/3</span>
          <span class="clue-badge ${ev.sameCategory ? 'correct' : 'absent'}" title="Poker hand category match">${ev.guessCategory} ${ev.sameCategory ? '✓' : '✕'}</span>
          <span class="clue-badge ${out.tone}" title="${out.title}">${out.text}</span>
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
    selected.length === HAND_SIZE
      ? `${selected.map(cardLabel).join(' · ')} (${scoreHand(selected).category})`
      : selected.length > 0
        ? `${selected.map(cardLabel).join(' · ')} (${selected.length}/3)`
        : 'Pick 3 cards from the 7–A deck';

  shell.contentEl.innerHTML = `
    <p class="game-subtitle">Pick 3 cards to play a showdown against the hidden hand. Use rank/suit counts, category match, and win/lose/tie feedback to narrow it down.</p>
    <div class="pands-history">${historyHtml}</div>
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
