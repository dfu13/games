import { getDailyIndex, getDailyInfo, getPreviousDateKey } from '../../shared/daily';
import { mountGameShell } from '../../shared/shell';
import {
  dailyBoardKey,
  loadJson,
  saveJson,
  statsKey,
  unlimitedBoardKey,
  type GameMode,
  type GameStatus,
} from '../../shared/storage';

const GAME_ID = 'gradie';
const TOTAL_ROUNDS = 5;
const MEMORIZE_MS = 5000;
const TOTAL_COLORS = 4096; // 16^3 (#000 - #FFF)
const MAX_DIST = Math.sqrt(15 * 15 * 3);

type RGB = [number, number, number]; // each 0..15
type RoundPhase = 'ready' | 'memorize' | 'recall' | 'reveal';

interface RoundResult {
  target: number;
  guess: number;
  score: number; // 0..100
  stepsOff: number; // Manhattan channel error |dR|+|dG|+|dB|
}

interface SavedGradie {
  dateKey?: string;
  targets: number[];
  results: RoundResult[];
  phase: RoundPhase;
  status: GameStatus;
  totalScore?: number;
}

interface GradieStats {
  played: number;
  bestScore: number;
  totalPoints: number;
  currentStreak: number;
  maxStreak: number;
  tiers: [number, number, number, number, number, number]; // 475+, 450+, 425+, 400+, 350+, <350
  lastCompletedDateKey: string | null;
}

const TIER_LABELS = ['475+', '450+', '425+', '400+', '350+', '<350'] as const;

function indexToRgb(idx: number): RGB {
  const n = ((idx % TOTAL_COLORS) + TOTAL_COLORS) % TOTAL_COLORS;
  return [(n >> 8) & 0xf, (n >> 4) & 0xf, n & 0xf];
}

function rgbToIndex([r, g, b]: RGB): number {
  return ((r & 0xf) << 8) | ((g & 0xf) << 4) | (b & 0xf);
}

function rgbToHex([r, g, b]: RGB): string {
  return `#${r.toString(16)}${g.toString(16)}${b.toString(16)}`.toUpperCase();
}

function rgbToCss([r, g, b]: RGB): string {
  return `rgb(${r * 17}, ${g * 17}, ${b * 17})`;
}

function scoreColor(guess: RGB, target: RGB): { score: number; stepsOff: number; diffs: RGB } {
  const dr = guess[0] - target[0];
  const dg = guess[1] - target[1];
  const db = guess[2] - target[2];
  const dist = Math.sqrt(dr * dr + dg * dg + db * db);
  const score = Math.max(0, Math.min(100, Math.round((1 - dist / MAX_DIST) * 100)));
  const stepsOff = Math.abs(dr) + Math.abs(dg) + Math.abs(db);
  return { score, stepsOff, diffs: [dr, dg, db] };
}

function scoreBadgeTone(score: number): { cls: string; emoji: string } {
  if (score >= 92) return { cls: 'correct', emoji: '🟩' };
  if (score >= 80) return { cls: 'present', emoji: '🟨' };
  if (score >= 65) return { cls: 'warm', emoji: '🟧' };
  return { cls: 'absent', emoji: '⬜' };
}

function getDailyTargets(dayNumber: number): number[] {
  const picks: number[] = [];
  for (let r = 0; r < TOTAL_ROUNDS; r++) {
    let idx = getDailyIndex(`${GAME_ID}-r${r}`, dayNumber, TOTAL_COLORS);
    while (picks.includes(idx)) {
      idx = (idx + 137) % TOTAL_COLORS;
    }
    picks.push(idx);
  }
  return picks;
}

function getRandomTargets(): number[] {
  const picks: number[] = [];
  while (picks.length < TOTAL_ROUNDS) {
    const idx = Math.floor(Math.random() * TOTAL_COLORS);
    if (!picks.includes(idx)) picks.push(idx);
  }
  return picks;
}

function loadGradieStats(): GradieStats {
  const empty: GradieStats = {
    played: 0,
    bestScore: 0,
    totalPoints: 0,
    currentStreak: 0,
    maxStreak: 0,
    tiers: [0, 0, 0, 0, 0, 0],
    lastCompletedDateKey: null,
  };
  const saved = loadJson<Partial<GradieStats>>(statsKey(GAME_ID));
  if (!saved) return empty;
  return {
    played: Number(saved.played) || 0,
    bestScore: Number(saved.bestScore) || 0,
    totalPoints: Number(saved.totalPoints) || 0,
    currentStreak: Number(saved.currentStreak) || 0,
    maxStreak: Number(saved.maxStreak) || 0,
    tiers:
      Array.isArray(saved.tiers) && saved.tiers.length === 6
        ? (saved.tiers.map((n) => Number(n) || 0) as GradieStats['tiers'])
        : empty.tiers,
    lastCompletedDateKey:
      typeof saved.lastCompletedDateKey === 'string' ? saved.lastCompletedDateKey : null,
  };
}

function tierIndex(totalScore: number): number {
  if (totalScore >= 475) return 0;
  if (totalScore >= 450) return 1;
  if (totalScore >= 425) return 2;
  if (totalScore >= 400) return 3;
  if (totalScore >= 350) return 4;
  return 5;
}

function recordGradieDaily(dateKey: string, totalScore: number): void {
  const stats = loadGradieStats();
  if (stats.lastCompletedDateKey === dateKey) return;
  stats.played += 1;
  stats.bestScore = Math.max(stats.bestScore, totalScore);
  stats.totalPoints += totalScore;
  const yesterday = getPreviousDateKey(dateKey);
  stats.currentStreak =
    stats.lastCompletedDateKey === yesterday ? stats.currentStreak + 1 : 1;
  stats.maxStreak = Math.max(stats.maxStreak, stats.currentStreak);
  stats.tiers[tierIndex(totalScore)] += 1;
  stats.lastCompletedDateKey = dateKey;
  saveJson(statsKey(GAME_ID), stats);
}

const style = document.createElement('style');
style.textContent = `
  .gradie-progress {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 14px;
    flex-wrap: wrap;
  }
  .round-pips {
    display: flex;
    gap: 6px;
  }
  .round-pip {
    min-width: 52px;
    height: 28px;
    padding: 0 8px;
    border-radius: 999px;
    border: 1px solid var(--border-subtle);
    background: var(--bg-surface);
    font-family: var(--font-mono);
    font-size: 11.5px;
    font-weight: 600;
    color: var(--ink-muted);
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .round-pip.current {
    border-color: var(--accent);
    color: var(--accent);
    background: var(--accent-soft);
  }
  .round-pip.done {
    color: #fff;
    border-color: transparent;
  }
  .round-pip.done.correct { background: var(--clue-correct); }
  .round-pip.done.present { background: var(--clue-present); }
  .round-pip.done.warm { background: var(--clue-warm); }
  .round-pip.done.absent { background: var(--clue-absent); }
  .running-total {
    font-family: var(--font-mono);
    font-size: 12.5px;
    font-weight: 600;
    color: var(--ink-secondary);
  }
  .stage-box {
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-lg);
    overflow: hidden;
    background: var(--bg-surface);
    margin-bottom: 16px;
  }
  .flash-swatch {
    height: 184px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    position: relative;
    transition: background-color 0.2s ease;
  }
  .flash-swatch.covered {
    background: repeating-linear-gradient(
      -45deg,
      var(--bg-surface),
      var(--bg-surface) 12px,
      var(--bg-canvas) 12px,
      var(--bg-canvas) 24px
    );
  }
  .memory-label {
    padding: 6px 14px;
    border-radius: 999px;
    background: var(--bg-paper);
    border: 1px solid var(--border-subtle);
    font-size: 12.5px;
    font-weight: 600;
    color: var(--ink-primary);
    box-shadow: 0 2px 8px hsla(24, 20%, 10%, 0.08);
  }
  .timer-bar-track {
    height: 6px;
    background: var(--border-subtle);
    overflow: hidden;
  }
  .timer-bar-fill {
    height: 100%;
    background: var(--accent);
    width: 100%;
    transition: width 0.06s linear;
  }
  .timer-caption {
    padding: 9px 14px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 12.5px;
    color: var(--ink-secondary);
    border-top: 1px solid var(--border-subtle);
  }
  .timer-caption code {
    font-family: var(--font-mono);
    font-weight: 600;
    color: var(--ink-primary);
  }
  .gradie-compare {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin-bottom: 14px;
  }
  .swatch-card {
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    overflow: hidden;
    background: var(--bg-surface);
  }
  .swatch-fill {
    height: 124px;
    transition: background-color 0.1s ease;
  }
  .swatch-fill.covered {
    background: repeating-linear-gradient(
      -45deg,
      var(--bg-surface),
      var(--bg-surface) 10px,
      var(--bg-canvas) 10px,
      var(--bg-canvas) 20px
    );
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .swatch-meta {
    padding: 8px 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 12px;
    color: var(--ink-secondary);
    border-top: 1px solid var(--border-subtle);
  }
  .swatch-meta code {
    font-family: var(--font-mono);
    font-weight: 600;
    color: var(--ink-primary);
  }
  .gradie-controls {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px 16px;
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    margin-bottom: 14px;
  }
  .slider-row {
    display: grid;
    grid-template-columns: 24px 1fr 28px;
    align-items: center;
    gap: 10px;
    font-family: var(--font-mono);
    font-size: 13px;
    font-weight: 600;
  }
  .slider-row input[type="range"] {
    width: 100%;
    accent-color: var(--accent);
    cursor: pointer;
  }
  .slider-r { color: hsl(8, 65%, 48%); }
  .slider-g { color: hsl(142, 42%, 38%); }
  .slider-b { color: hsl(212, 62%, 48%); }
  .gradie-submit-row {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 4px;
  }
  .hex-input {
    width: 104px;
    height: 36px;
    padding: 0 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    background: var(--bg-input);
    font-family: var(--font-mono);
    font-size: 14px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .hex-input:focus { outline: none; border-color: var(--accent); }
  .reveal-summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 14px;
    border-radius: var(--radius-md);
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    margin-bottom: 14px;
    flex-wrap: wrap;
  }
  .reveal-metrics {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .round-log {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .round-log-row {
    display: grid;
    grid-template-columns: 32px 68px 1fr auto;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-radius: var(--radius-md);
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    font-family: var(--font-mono);
    font-size: 12px;
  }
  .pair-chips {
    display: flex;
    gap: 4px;
  }
  .mini-chip {
    width: 30px;
    height: 24px;
    border-radius: 4px;
    border: 1px solid hsla(0, 0%, 0%, 0.14);
  }
`;
document.head.appendChild(style);

let mode: GameMode = 'daily';
let dayInfo = getDailyInfo();
let targets: number[] = getDailyTargets(dayInfo.dayNumber);
let results: RoundResult[] = [];
let phase: RoundPhase = 'ready';
let status: GameStatus = 'playing';
let currentRgb: RGB = [8, 8, 8];
let memorizeTimer: number | null = null;
let memorizeEndsAt = 0;

function stopMemorizeTimer(): void {
  if (memorizeTimer !== null) {
    window.clearInterval(memorizeTimer);
    memorizeTimer = null;
  }
}

function totalScore(): number {
  return results.reduce((sum, r) => sum + r.score, 0);
}

function totalStepsOff(): number {
  return results.reduce((sum, r) => sum + r.stepsOff, 0);
}

function currentRoundIdx(): number {
  if (phase === 'reveal') return Math.max(0, results.length - 1);
  return Math.min(results.length, TOTAL_ROUNDS - 1);
}

function loadState(nextMode: GameMode): void {
  stopMemorizeTimer();
  mode = nextMode;
  dayInfo = getDailyInfo();
  currentRgb = [8, 8, 8];

  if (mode === 'daily') {
    const dailyTargets = getDailyTargets(dayInfo.dayNumber);
    const saved = loadJson<SavedGradie>(dailyBoardKey(GAME_ID));
    if (saved && saved.dateKey === dayInfo.dateKey && Array.isArray(saved.results)) {
      targets = dailyTargets;
      results = saved.results.slice(0, TOTAL_ROUNDS);
      status = saved.status ?? (results.length >= TOTAL_ROUNDS ? 'won' : 'playing');
      // Prevent reload-peeking: if they left during memorize/recall, put them straight in recall
      if (status !== 'playing') {
        phase = 'reveal';
      } else if (saved.phase === 'recall' || saved.phase === 'memorize') {
        phase = 'recall';
      } else {
        phase = 'ready';
      }
    } else {
      targets = dailyTargets;
      results = [];
      status = 'playing';
      phase = 'ready';
    }
  } else {
    const saved = loadJson<SavedGradie>(unlimitedBoardKey(GAME_ID));
    if (saved && Array.isArray(saved.targets) && saved.targets.length === TOTAL_ROUNDS && Array.isArray(saved.results)) {
      targets = saved.targets;
      results = saved.results.slice(0, TOTAL_ROUNDS);
      status = saved.status ?? (results.length >= TOTAL_ROUNDS ? 'won' : 'playing');
      if (status !== 'playing') phase = 'reveal';
      else if (saved.phase === 'recall' || saved.phase === 'memorize') phase = 'recall';
      else phase = 'ready';
    } else {
      targets = getRandomTargets();
      results = [];
      status = 'playing';
      phase = 'ready';
    }
  }
}

function persist(): void {
  const payload: SavedGradie = {
    dateKey: mode === 'daily' ? dayInfo.dateKey : undefined,
    targets,
    results,
    phase,
    status,
    totalScore: totalScore(),
  };
  saveJson(mode === 'daily' ? dailyBoardKey(GAME_ID) : unlimitedBoardKey(GAME_ID), payload);
}

const shell = mountGameShell({
  id: GAME_ID,
  title: 'Gradie',
  maxGuesses: TOTAL_ROUNDS,
  answerSpaceNote: 'Answer space: 4,096 colors per round (12-bit RGB hex #000–#FFF) · 5 rounds scored out of 500.',
  helpHtml: `
    <p class="help-copy">Test your color memory across <strong>5 rounds</strong>.</p>
    <ul class="help-list">
      <li>Tap <strong>Show Color (5s)</strong> to study the target swatch for five seconds.</li>
      <li>Once it hides, you get <strong>one single guess</strong> to recreate it from memory using the R, G, B sliders (0–F) or a 3-digit hex code.</li>
      <li>Each round scores up to <strong>100 points</strong> based on how close your RGB mix is to the hidden swatch (maximum <strong>500/500</strong>).</li>
    </ul>
  `,
  onModeChange(next) {
    if (next === mode) return;
    loadState(next);
    render();
  },
  onNewPractice() {
    stopMemorizeTimer();
    mode = 'unlimited';
    targets = getRandomTargets();
    results = [];
    phase = 'ready';
    status = 'playing';
    currentRgb = [8, 8, 8];
    persist();
    render();
    shell.showToast('New 5-round color run ready', 1300);
  },
  getCurrentSummary: () => ({
    mode,
    status,
    tries: results.length,
    answerLabel: `${totalScore()}/500`,
  }),
  getShareText() {
    const score = totalScore();
    const off = totalStepsOff();
    const header =
      mode === 'daily'
        ? `Gradie #${dayInfo.dayNumber} · ${score}/500 (off by ${off})`
        : `Gradie (Practice) · ${score}/500 (off by ${off})`;
    const rounds = results
      .map((r, i) => `R${i + 1} ${scoreBadgeTone(r.score).emoji} ${r.score}`)
      .join(' · ');
    return `${header}\n\n${rounds}\n\ngames.davidrayfu.com/gradie`;
  },
  renderCustomStats({ statPlayed, statWinPct, statStreak, statMaxStreak, distChart, labels, distTitle }) {
    const st = loadGradieStats();
    const avg = st.played > 0 ? Math.round(st.totalPoints / st.played) : 0;
    statPlayed.textContent = String(st.played);
    statWinPct.textContent = String(st.bestScore);
    statStreak.textContent = String(avg);
    statMaxStreak.textContent = String(st.currentStreak);
    if (labels[0]) labels[0].textContent = 'Played';
    if (labels[1]) labels[1].textContent = 'Best /500';
    if (labels[2]) labels[2].textContent = 'Avg /500';
    if (labels[3]) labels[3].textContent = 'Streak';
    distTitle.textContent = 'Score Distribution (/500)';

    const maxCount = Math.max(1, ...st.tiers);
    const activeTier =
      mode === 'daily' && status !== 'playing' ? tierIndex(totalScore()) : -1;

    distChart.innerHTML = st.tiers
      .map((count, i) => {
        const pct = Math.max(8, Math.round((count / maxCount) * 100));
        const hl = i === activeTier ? ' highlight' : '';
        return `
          <div class="dist-row">
            <span class="dist-num" style="width:36px">${TIER_LABELS[i]}</span>
            <div class="dist-bar-wrap">
              <div class="dist-bar${hl}" style="width: ${count > 0 ? pct : 8}%">${count}</div>
            </div>
          </div>
        `;
      })
      .join('');
  },
});

function startMemorize(): void {
  if (status !== 'playing' || phase !== 'ready') return;
  phase = 'memorize';
  currentRgb = [8, 8, 8];
  memorizeEndsAt = Date.now() + MEMORIZE_MS;
  persist();
  render();

  stopMemorizeTimer();
  memorizeTimer = window.setInterval(() => {
    const rem = Math.max(0, memorizeEndsAt - Date.now());
    const bar = document.getElementById('gradieTimerFill');
    const sec = document.getElementById('gradieTimerSec');
    if (bar) bar.style.width = `${(rem / MEMORIZE_MS) * 100}%`;
    if (sec) sec.textContent = `${(rem / 1000).toFixed(1)}s`;
    if (rem <= 0) {
      stopMemorizeTimer();
      phase = 'recall';
      persist();
      render();
    }
  }, 50);
}

function lockInGuess(): void {
  if (status !== 'playing' || phase !== 'recall') return;
  const rIdx = results.length;
  const targetIdx = targets[rIdx];
  const guessIdx = rgbToIndex(currentRgb);
  const { score, stepsOff } = scoreColor(currentRgb, indexToRgb(targetIdx));

  results.push({ target: targetIdx, guess: guessIdx, score, stepsOff });
  phase = 'reveal';

  if (results.length >= TOTAL_ROUNDS) {
    status = 'won';
    if (mode === 'daily') {
      recordGradieDaily(dayInfo.dateKey, totalScore());
    }
  }

  persist();
  render();

  if (status !== 'playing') {
    shell.showToast(`Final score: ${totalScore()}/500!`, 2400);
    if (mode === 'daily') window.setTimeout(() => shell.openStats(), 1200);
  }
}

function nextRound(): void {
  if (status !== 'playing' || phase !== 'reveal') return;
  phase = 'ready';
  currentRgb = [8, 8, 8];
  persist();
  render();
}

function formatDelta(d: number): string {
  if (d === 0) return '0';
  return d > 0 ? `+${d}` : String(d);
}

function render(): void {
  const customBanner =
    status !== 'playing'
      ? `Final Score: <strong>${totalScore()}/500</strong> · Off by <strong>${totalStepsOff()}</strong> total steps`
      : undefined;
  shell.updateHeader(mode, status, results.length, `${totalScore()}/500`, customBanner);

  const rIdx = currentRoundIdx();
  const targetRgb = indexToRgb(targets[rIdx]);

  const pipsHtml = Array.from({ length: TOTAL_ROUNDS }, (_, i) => {
    const res = results[i];
    if (res) {
      const tone = scoreBadgeTone(res.score).cls;
      return `<span class="round-pip done ${tone}">R${i + 1} · ${res.score}</span>`;
    }
    const cur = status === 'playing' && i === results.length ? ' current' : '';
    return `<span class="round-pip${cur}">R${i + 1}</span>`;
  }).join('');

  let stageHtml = '';

  if (status === 'playing' && phase === 'ready') {
    stageHtml = `
      <div class="stage-box">
        <div class="flash-swatch covered">
          <span class="memory-label">Round ${rIdx + 1} of ${TOTAL_ROUNDS}</span>
          <button id="btnStartMemorize" class="btn-primary" type="button">Show Color (5s)</button>
        </div>
        <div class="timer-caption">
          <span>You’ll have 5 seconds to memorize the color, then 1 guess from memory.</span>
          <code>5.0s</code>
        </div>
      </div>
    `;
  } else if (status === 'playing' && phase === 'memorize') {
    const rem = Math.max(0, memorizeEndsAt - Date.now());
    stageHtml = `
      <div class="stage-box">
        <div class="flash-swatch" style="background:${rgbToCss(targetRgb)}"></div>
        <div class="timer-bar-track"><div id="gradieTimerFill" class="timer-bar-fill" style="width:${(rem / MEMORIZE_MS) * 100}%"></div></div>
        <div class="timer-caption">
          <span>Memorize Round ${rIdx + 1} color…</span>
          <code id="gradieTimerSec">${(rem / 1000).toFixed(1)}s</code>
        </div>
      </div>
    `;
  } else if (status === 'playing' && phase === 'recall') {
    stageHtml = `
      <div class="gradie-compare">
        <div class="swatch-card">
          <div class="swatch-fill covered"><span class="memory-label">From memory</span></div>
          <div class="swatch-meta"><span>Target (R${rIdx + 1})</span><code>#???</code></div>
        </div>
        <div class="swatch-card">
          <div class="swatch-fill" id="liveSwatch" style="background:${rgbToCss(currentRgb)}"></div>
          <div class="swatch-meta"><span>Your Recall</span><code id="liveHexLabel">${rgbToHex(currentRgb)}</code></div>
        </div>
      </div>
      <div class="gradie-controls">
        <label class="slider-row">
          <span class="slider-r">R</span>
          <input id="sliderR" type="range" min="0" max="15" value="${currentRgb[0]}" aria-label="Red channel" />
          <span id="valR">${currentRgb[0].toString(16).toUpperCase()}</span>
        </label>
        <label class="slider-row">
          <span class="slider-g">G</span>
          <input id="sliderG" type="range" min="0" max="15" value="${currentRgb[1]}" aria-label="Green channel" />
          <span id="valG">${currentRgb[1].toString(16).toUpperCase()}</span>
        </label>
        <label class="slider-row">
          <span class="slider-b">B</span>
          <input id="sliderB" type="range" min="0" max="15" value="${currentRgb[2]}" aria-label="Blue channel" />
          <span id="valB">${currentRgb[2].toString(16).toUpperCase()}</span>
        </label>
        <div class="gradie-submit-row">
          <input id="hexInput" class="hex-input" type="text" maxlength="4" value="${rgbToHex(currentRgb)}" aria-label="3-digit hex color" />
          <button id="btnLockGuess" class="btn-primary" type="button" style="flex:1">Lock In Guess (1 try)</button>
        </div>
      </div>
    `;
  } else if (phase === 'reveal' && results.length > 0) {
    const last = results[results.length - 1];
    const tRgb = indexToRgb(last.target);
    const gRgb = indexToRgb(last.guess);
    const { diffs } = scoreColor(gRgb, tRgb);
    const tone = scoreBadgeTone(last.score).cls;

    stageHtml = `
      <div class="gradie-compare">
        <div class="swatch-card">
          <div class="swatch-fill" style="background:${rgbToCss(tRgb)}"></div>
          <div class="swatch-meta"><span>Target (R${results.length})</span><code>${rgbToHex(tRgb)}</code></div>
        </div>
        <div class="swatch-card">
          <div class="swatch-fill" style="background:${rgbToCss(gRgb)}"></div>
          <div class="swatch-meta"><span>Your Recall</span><code>${rgbToHex(gRgb)}</code></div>
        </div>
      </div>
      <div class="reveal-summary">
        <div class="reveal-metrics">
          <span class="clue-badge ${tone}">${last.score}/100</span>
          <span class="clue-badge">${last.stepsOff === 0 ? 'Exact match!' : `Off by ${last.stepsOff} ${last.stepsOff === 1 ? 'step' : 'steps'}`}</span>
          <span class="clue-badge">R${formatDelta(diffs[0])} G${formatDelta(diffs[1])} B${formatDelta(diffs[2])}</span>
        </div>
        ${
          status === 'playing'
            ? `<button id="btnNextRound" class="btn-primary" type="button">Next Round (${results.length + 1}/${TOTAL_ROUNDS}) →</button>`
            : ''
        }
      </div>
    `;
  }

  const logHtml =
    results.length > 0
      ? `<div class="round-log">${results
          .map((res, idx) => {
            const tRgb = indexToRgb(res.target);
            const gRgb = indexToRgb(res.guess);
            const tone = scoreBadgeTone(res.score).cls;
            return `
              <div class="round-log-row">
                <span>R${idx + 1}</span>
                <div class="pair-chips">
                  <div class="mini-chip" style="background:${rgbToCss(tRgb)}" title="Target ${rgbToHex(tRgb)}"></div>
                  <div class="mini-chip" style="background:${rgbToCss(gRgb)}" title="Guess ${rgbToHex(gRgb)}"></div>
                </div>
                <span>${rgbToHex(tRgb)} vs ${rgbToHex(gRgb)} · Δ${res.stepsOff}</span>
                <span class="clue-badge ${tone}">${res.score}/100</span>
              </div>
            `;
          })
          .join('')}</div>`
      : '';

  shell.contentEl.innerHTML = `
    <p class="game-subtitle">Study each color for 5 seconds, then mix it from memory in a single guess. Score up to 500 across 5 rounds.</p>
    <div class="gradie-progress">
      <div class="round-pips">${pipsHtml}</div>
      <span class="running-total">Score: ${totalScore()}/${results.length * 100 || 500}</span>
    </div>
    ${stageHtml}
    ${logHtml}
  `;

  document.getElementById('btnStartMemorize')?.addEventListener('click', startMemorize);
  document.getElementById('btnNextRound')?.addEventListener('click', nextRound);

  if (status === 'playing' && phase === 'recall') {
    const sR = document.getElementById('sliderR') as HTMLInputElement;
    const sG = document.getElementById('sliderG') as HTMLInputElement;
    const sB = document.getElementById('sliderB') as HTMLInputElement;
    const valR = document.getElementById('valR') as HTMLElement;
    const valG = document.getElementById('valG') as HTMLElement;
    const valB = document.getElementById('valB') as HTMLElement;
    const liveSwatch = document.getElementById('liveSwatch') as HTMLElement;
    const liveHexLabel = document.getElementById('liveHexLabel') as HTMLElement;
    const hexInput = document.getElementById('hexInput') as HTMLInputElement;
    const btnLock = document.getElementById('btnLockGuess') as HTMLButtonElement;

    const syncLive = (fromInput = false): void => {
      valR.textContent = currentRgb[0].toString(16).toUpperCase();
      valG.textContent = currentRgb[1].toString(16).toUpperCase();
      valB.textContent = currentRgb[2].toString(16).toUpperCase();
      sR.value = String(currentRgb[0]);
      sG.value = String(currentRgb[1]);
      sB.value = String(currentRgb[2]);
      liveSwatch.style.background = rgbToCss(currentRgb);
      const hex = rgbToHex(currentRgb);
      liveHexLabel.textContent = hex;
      if (!fromInput) hexInput.value = hex;
    };

    const onSlide = (): void => {
      currentRgb = [Number(sR.value), Number(sG.value), Number(sB.value)];
      syncLive();
    };
    sR.addEventListener('input', onSlide);
    sG.addEventListener('input', onSlide);
    sB.addEventListener('input', onSlide);

    hexInput.addEventListener('input', () => {
      const clean = hexInput.value.replace(/^#/, '').trim();
      if (/^[0-9a-fA-F]{3}$/.test(clean)) {
        currentRgb = [
          parseInt(clean[0], 16),
          parseInt(clean[1], 16),
          parseInt(clean[2], 16),
        ];
        syncLive(true);
      }
    });

    hexInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        lockInGuess();
      }
    });

    btnLock.addEventListener('click', lockInGuess);
  }
}

loadState('daily');
render();
