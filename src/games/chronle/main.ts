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

const GAME_ID = 'chronle';
const MAX_GUESSES = 6;
const START_YEAR = 2016;
const END_YEAR = 2025;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

interface CalDate {
  y: number;
  m: number; // 1..12
  d: number; // 1..31
}

function daysInMonth(y: number, m: number): number {
  return new Date(y, m, 0).getDate();
}

// Build exact 3,653 dates from 2016-01-01 through 2025-12-31
const ALL_DATES: CalDate[] = [];
for (let y = START_YEAR; y <= END_YEAR; y++) {
  for (let m = 1; m <= 12; m++) {
    const dim = daysInMonth(y, m);
    for (let d = 1; d <= dim; d++) {
      ALL_DATES.push({ y, m, d });
    }
  }
}

function weekdayOf(dt: CalDate): number {
  return new Date(dt.y, dt.m - 1, dt.d).getDay();
}

function formatDate(dt: CalDate): string {
  return `${WEEKDAYS[weekdayOf(dt)]}, ${MONTHS[dt.m - 1]} ${dt.d}, ${dt.y}`;
}

function toIso(dt: CalDate): string {
  return `${dt.y}-${String(dt.m).padStart(2, '0')}-${String(dt.d).padStart(2, '0')}`;
}

function fromIso(iso: string): CalDate {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d };
}

function partClue(g: number, t: number, closeRange: number): {
  dir: '✓' | '↑' | '↓';
  tone: 'correct' | 'present' | 'absent';
  emoji: string;
} {
  if (g === t) return { dir: '✓', tone: 'correct', emoji: '🟩' };
  const close = Math.abs(t - g) <= closeRange;
  return {
    dir: t > g ? '↑' : '↓',
    tone: close ? 'present' : 'absent',
    emoji: close ? '🟨' : '⬜',
  };
}

function weekdayClue(g: CalDate, t: CalDate): {
  label: string;
  tone: 'correct' | 'present' | 'absent';
  emoji: string;
} {
  const gw = weekdayOf(g);
  const tw = weekdayOf(t);
  const raw = Math.abs(tw - gw);
  const dist = Math.min(raw, 7 - raw);
  if (dist === 0) return { label: `${WEEKDAYS[gw]} ✓`, tone: 'correct', emoji: '🟩' };
  if (dist === 1) return { label: `${WEEKDAYS[gw]} ±1d`, tone: 'present', emoji: '🟨' };
  return { label: `${WEEKDAYS[gw]} ✕`, tone: 'absent', emoji: '⬜' };
}

interface SavedChronle {
  dateKey?: string;
  target: string;
  guesses: string[];
  status: GameStatus;
}

const style = document.createElement('style');
style.textContent = `
  .chronle-picker {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    padding: 14px;
    border-radius: var(--radius-md);
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    margin-bottom: 16px;
  }
  .chronle-select {
    height: 36px;
    padding: 0 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    background: var(--bg-input);
    color: var(--ink-primary);
    font-family: var(--font-mono);
    font-size: 13.5px;
    font-weight: 600;
    cursor: pointer;
  }
  .chronle-weekday-pill {
    font-family: var(--font-mono);
    font-size: 12.5px;
    color: var(--ink-secondary);
    padding: 4px 10px;
    border-radius: var(--radius-sm);
    background: var(--bg-code);
    border: 1px solid var(--border-subtle);
  }
  .chronle-history {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .chronle-row {
    display: grid;
    grid-template-columns: 1fr 1fr 1fr 1fr;
    gap: 8px;
    padding: 9px 10px;
    border-radius: var(--radius-md);
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
  }
  .chronle-row.empty {
    height: 46px;
    background: transparent;
    border-style: dashed;
    opacity: 0.45;
  }
  .chronle-head {
    display: grid;
    grid-template-columns: 1fr 1fr 1fr 1fr;
    gap: 8px;
    padding: 0 10px 4px;
    font-family: var(--font-mono);
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--ink-muted);
    text-align: center;
  }
  .chronle-cell {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 6px 4px;
    border-radius: 5px;
    font-family: var(--font-mono);
    font-size: 12.5px;
    font-weight: 600;
  }
`;
document.head.appendChild(style);

let mode: GameMode = 'daily';
let dayInfo = getDailyInfo();
let target: CalDate = ALL_DATES[getDailyIndex(GAME_ID, dayInfo.dayNumber, ALL_DATES.length)];
let guesses: CalDate[] = [];
let status: GameStatus = 'playing';
let draft: CalDate = { y: 2020, m: 6, d: 15 };

function loadState(nextMode: GameMode): void {
  mode = nextMode;
  dayInfo = getDailyInfo();
  if (mode === 'daily') {
    const dailyTarget = ALL_DATES[getDailyIndex(GAME_ID, dayInfo.dayNumber, ALL_DATES.length)];
    const saved = loadJson<SavedChronle>(dailyBoardKey(GAME_ID));
    if (saved && saved.dateKey === dayInfo.dateKey && Array.isArray(saved.guesses)) {
      target = dailyTarget;
      guesses = saved.guesses.slice(0, MAX_GUESSES).map(fromIso);
      status = saved.status ?? 'playing';
    } else {
      target = dailyTarget;
      guesses = [];
      status = 'playing';
    }
  } else {
    const saved = loadJson<SavedChronle>(unlimitedBoardKey(GAME_ID));
    if (saved && typeof saved.target === 'string' && Array.isArray(saved.guesses)) {
      target = fromIso(saved.target);
      guesses = saved.guesses.slice(0, MAX_GUESSES).map(fromIso);
      status = saved.status ?? 'playing';
    } else {
      target = ALL_DATES[Math.floor(Math.random() * ALL_DATES.length)];
      guesses = [];
      status = 'playing';
    }
  }
  draft = guesses.length > 0 ? { ...guesses[guesses.length - 1] } : { y: 2020, m: 6, d: 15 };
}

function persist(): void {
  saveJson<SavedChronle>(
    mode === 'daily' ? dailyBoardKey(GAME_ID) : unlimitedBoardKey(GAME_ID),
    {
      dateKey: mode === 'daily' ? dayInfo.dateKey : undefined,
      target: toIso(target),
      guesses: guesses.map(toIso),
      status,
    }
  );
}

const shell = mountGameShell({
  id: GAME_ID,
  title: 'Chronle',
  maxGuesses: MAX_GUESSES,
  answerSpaceNote: `Answer space: ${ALL_DATES.length.toLocaleString()} calendar dates (Jan 1, 2016 – Dec 31, 2025).`,
  helpHtml: `
    <p class="help-copy">Deduce the secret <strong>calendar date</strong> (2016–2025) in six tries.</p>
    <ul class="help-list">
      <li><strong>Year</strong>: <span class="clue-badge present">Amber</span> if within ±1 year, with ↑/↓ direction.</li>
      <li><strong>Month</strong>: <span class="clue-badge present">Amber</span> if within ±2 months, with ↑/↓ direction.</li>
      <li><strong>Day</strong>: <span class="clue-badge present">Amber</span> if within ±4 days, with ↑/↓ direction.</li>
      <li><strong>Weekday</strong>: <span class="clue-badge correct">Green</span> for exact day-of-week match, <span class="clue-badge present">Amber</span> if adjacent (±1 weekday). Combine day range + weekday to nail the exact date!</li>
    </ul>
  `,
  onModeChange(next) {
    if (next === mode) return;
    loadState(next);
    render();
  },
  onNewPractice() {
    mode = 'unlimited';
    target = ALL_DATES[Math.floor(Math.random() * ALL_DATES.length)];
    guesses = [];
    status = 'playing';
    draft = { y: 2020, m: 6, d: 15 };
    persist();
    render();
    shell.showToast('New practice date ready', 1300);
  },
  getCurrentSummary: () => ({
    mode,
    status,
    tries: guesses.length,
    answerLabel: formatDate(target),
  }),
  getShareText() {
    const score = status === 'won' ? `${guesses.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`;
    const header =
      mode === 'daily'
        ? `Chronle #${dayInfo.dayNumber} ${score}`
        : `Chronle (Practice) ${score}`;
    const rows = guesses.map((g) => {
      const y = partClue(g.y, target.y, 1).emoji;
      const m = partClue(g.m, target.m, 2).emoji;
      const d = partClue(g.d, target.d, 4).emoji;
      const w = weekdayClue(g, target).emoji;
      return `${y}${m}${d}${w}`;
    });
    return `${header}\n\n${rows.join('\n')}\n\ngames.davidrayfu.com/chronle`;
  },
});

function submitDate(): void {
  if (status !== 'playing') return;
  const maxD = daysInMonth(draft.y, draft.m);
  const clamped: CalDate = { y: draft.y, m: draft.m, d: Math.min(draft.d, maxD) };
  const iso = toIso(clamped);
  if (guesses.some((g) => toIso(g) === iso)) {
    shell.showToast('You already guessed that date');
    return;
  }

  guesses.push(clamped);
  const won = iso === toIso(target);
  const lost = !won && guesses.length >= MAX_GUESSES;
  if (won) status = 'won';
  else if (lost) status = 'lost';

  persist();
  if (mode === 'daily' && (won || lost)) {
    recordDailyStats(GAME_ID, dayInfo.dateKey, won, guesses.length, MAX_GUESSES);
  }
  render();

  if (won) {
    shell.showToast(`Exact date! ${formatDate(target)}`, 2400);
    if (mode === 'daily') window.setTimeout(() => shell.openStats(), 900);
  } else if (lost) {
    shell.showToast(`Date was ${formatDate(target)}`, 2800);
    if (mode === 'daily') window.setTimeout(() => shell.openStats(), 1100);
  }
}

function render(): void {
  shell.updateHeader(mode, status, guesses.length, formatDate(target));
  const maxD = daysInMonth(draft.y, draft.m);
  if (draft.d > maxD) draft.d = maxD;

  const rowsHtml = Array.from({ length: MAX_GUESSES }, (_, i) => {
    if (i >= guesses.length) return `<div class="chronle-row empty"></div>`;
    const g = guesses[i];
    const yc = partClue(g.y, target.y, 1);
    const mc = partClue(g.m, target.m, 2);
    const dc = partClue(g.d, target.d, 4);
    const wc = weekdayClue(g, target);
    return `
      <div class="chronle-row">
        <span class="chronle-cell clue-badge ${yc.tone}">${g.y} ${yc.dir}</span>
        <span class="chronle-cell clue-badge ${mc.tone}">${MONTHS[g.m - 1]} ${mc.dir}</span>
        <span class="chronle-cell clue-badge ${dc.tone}">${g.d} ${dc.dir}</span>
        <span class="chronle-cell clue-badge ${wc.tone}">${wc.label}</span>
      </div>
    `;
  }).join('');

  const yearOpts = Array.from({ length: END_YEAR - START_YEAR + 1 }, (_, i) => START_YEAR + i)
    .map((y) => `<option value="${y}" ${y === draft.y ? 'selected' : ''}>${y}</option>`)
    .join('');
  const monthOpts = MONTHS.map(
    (name, idx) => `<option value="${idx + 1}" ${idx + 1 === draft.m ? 'selected' : ''}>${name}</option>`
  ).join('');
  const dayOpts = Array.from({ length: maxD }, (_, i) => i + 1)
    .map((d) => `<option value="${d}" ${d === draft.d ? 'selected' : ''}>${d}</option>`)
    .join('');

  shell.contentEl.innerHTML = `
    <p class="game-subtitle">Pinpoint the hidden date (2016–2025) by combining Year, Month, Day, and Day-of-Week clues.</p>
    ${
      status === 'playing'
        ? `<div class="chronle-picker">
            <select id="selYear" class="chronle-select" aria-label="Year">${yearOpts}</select>
            <select id="selMonth" class="chronle-select" aria-label="Month">${monthOpts}</select>
            <select id="selDay" class="chronle-select" aria-label="Day">${dayOpts}</select>
            <span id="draftWeekday" class="chronle-weekday-pill">${WEEKDAYS[weekdayOf(draft)]}</span>
            <button id="btnSubmitDate" class="btn-primary" type="button" style="margin-left:auto">Guess (${guesses.length + 1}/${MAX_GUESSES})</button>
          </div>`
        : ''
    }
    <div class="chronle-head">
      <span>Year</span><span>Month</span><span>Day</span><span>Weekday</span>
    </div>
    <div class="chronle-history">${rowsHtml}</div>
  `;

  if (status === 'playing') {
    const selYear = document.getElementById('selYear') as HTMLSelectElement;
    const selMonth = document.getElementById('selMonth') as HTMLSelectElement;
    const selDay = document.getElementById('selDay') as HTMLSelectElement;
    const btnSubmit = document.getElementById('btnSubmitDate') as HTMLButtonElement;

    selYear.addEventListener('change', () => {
      draft.y = Number(selYear.value);
      render();
    });
    selMonth.addEventListener('change', () => {
      draft.m = Number(selMonth.value);
      render();
    });
    selDay.addEventListener('change', () => {
      draft.d = Number(selDay.value);
      render();
    });
    btnSubmit.addEventListener('click', submitDate);
  }
}

loadState('daily');
render();
