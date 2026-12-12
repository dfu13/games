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

const GAME_ID = 'chromle';
const MAX_GUESSES = 6;
const TOTAL_COLORS = 4096; // 16^3 (#000 - #FFF)

type RGB = [number, number, number]; // each 0..15

interface SavedChromle {
  dateKey?: string;
  target: number;
  guesses: number[];
  status: GameStatus;
}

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

function colorAccuracy(guess: RGB, target: RGB): number {
  const dr = guess[0] - target[0];
  const dg = guess[1] - target[1];
  const db = guess[2] - target[2];
  const maxDist = Math.sqrt(15 * 15 * 3);
  const dist = Math.sqrt(dr * dr + dg * dg + db * db);
  return Math.round((1 - dist / maxDist) * 100);
}

function channelFeedback(g: number, t: number): {
  dir: '✓' | '↑' | '↓';
  tone: 'correct' | 'present' | 'absent';
  emoji: string;
} {
  const diff = t - g;
  if (diff === 0) return { dir: '✓', tone: 'correct', emoji: '🟩' };
  const close = Math.abs(diff) <= 2;
  return {
    dir: diff > 0 ? '↑' : '↓',
    tone: close ? 'present' : 'absent',
    emoji: close ? '🟨' : '⬜',
  };
}

// Inject scoped styles
const style = document.createElement('style');
style.textContent = `
  .chromle-swatches {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin-bottom: 16px;
  }
  .swatch-box {
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    overflow: hidden;
    background: var(--bg-surface);
  }
  .swatch-fill {
    height: 112px;
    transition: background-color 0.14s ease;
  }
  .swatch-caption {
    padding: 8px 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 12px;
    color: var(--ink-secondary);
    border-top: 1px solid var(--border-subtle);
  }
  .swatch-caption code {
    font-family: var(--font-mono);
    font-weight: 600;
    color: var(--ink-primary);
  }
  .chromle-controls {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px 16px;
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    margin-bottom: 16px;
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
  .chromle-submit-row {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 4px;
  }
  .hex-input {
    width: 108px;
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
  .hex-input:focus {
    outline: none;
    border-color: var(--accent);
  }
  .chromle-history {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .chromle-row {
    display: grid;
    grid-template-columns: 36px 56px 1fr 52px;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-radius: var(--radius-md);
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
  }
  .chromle-row.empty-slot {
    height: 46px;
    background: transparent;
    border-style: dashed;
    opacity: 0.45;
  }
  .chromle-chip {
    width: 32px;
    height: 28px;
    border-radius: 5px;
    border: 1px solid hsla(0, 0%, 0%, 0.14);
  }
  .chromle-hex {
    font-family: var(--font-mono);
    font-size: 13px;
    font-weight: 600;
  }
  .chromle-channels {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  .chromle-acc {
    font-family: var(--font-mono);
    font-size: 12.5px;
    font-weight: 600;
    text-align: right;
    color: var(--ink-secondary);
  }
`;
document.head.appendChild(style);

let mode: GameMode = 'daily';
let dayInfo = getDailyInfo();
let targetIdx = getDailyIndex(GAME_ID, dayInfo.dayNumber, TOTAL_COLORS);
let guesses: number[] = [];
let status: GameStatus = 'playing';
let currentRgb: RGB = [8, 8, 8];

function loadState(nextMode: GameMode): void {
  mode = nextMode;
  dayInfo = getDailyInfo();
  if (mode === 'daily') {
    const dailyTarget = getDailyIndex(GAME_ID, dayInfo.dayNumber, TOTAL_COLORS);
    const saved = loadJson<SavedChromle>(dailyBoardKey(GAME_ID));
    if (saved && saved.dateKey === dayInfo.dateKey && Array.isArray(saved.guesses)) {
      targetIdx = dailyTarget;
      guesses = saved.guesses.slice(0, MAX_GUESSES);
      status = saved.status ?? 'playing';
    } else {
      targetIdx = dailyTarget;
      guesses = [];
      status = 'playing';
    }
  } else {
    const saved = loadJson<SavedChromle>(unlimitedBoardKey(GAME_ID));
    if (saved && typeof saved.target === 'number' && Array.isArray(saved.guesses)) {
      targetIdx = saved.target;
      guesses = saved.guesses.slice(0, MAX_GUESSES);
      status = saved.status ?? 'playing';
    } else {
      targetIdx = Math.floor(Math.random() * TOTAL_COLORS);
      guesses = [];
      status = 'playing';
    }
  }
  currentRgb = guesses.length > 0 ? indexToRgb(guesses[guesses.length - 1]) : [8, 8, 8];
}

function persist(): void {
  const payload: SavedChromle = {
    dateKey: mode === 'daily' ? dayInfo.dateKey : undefined,
    target: targetIdx,
    guesses,
    status,
  };
  saveJson(mode === 'daily' ? dailyBoardKey(GAME_ID) : unlimitedBoardKey(GAME_ID), payload);
}

const shell = mountGameShell({
  id: GAME_ID,
  title: 'Chromle',
  maxGuesses: MAX_GUESSES,
  answerSpaceNote: 'Answer space: 4,096 colors (12-bit RGB hex #000–#FFF, 16 steps per channel).',
  helpHtml: `
    <p class="help-copy">Match the hidden <strong>12-bit RGB color</strong> (#000 to #FFF) in six tries.</p>
    <ul class="help-list">
      <li>Compare the target swatch with your live mix using the R, G, B sliders (0–F) or type a 3-digit hex code directly.</li>
      <li>After each guess, every channel shows <strong>✓</strong> (exact), <strong>↑</strong> (target is higher), or <strong>↓</strong> (target is lower).</li>
      <li><span class="clue-badge present">Amber</span> means you are within <strong>1–2 hex steps</strong> on that channel; <span class="clue-badge correct">Green</span> is exact!</li>
    </ul>
  `,
  onModeChange(next) {
    if (next === mode) return;
    loadState(next);
    render();
  },
  onNewPractice() {
    mode = 'unlimited';
    targetIdx = Math.floor(Math.random() * TOTAL_COLORS);
    guesses = [];
    status = 'playing';
    currentRgb = [8, 8, 8];
    persist();
    render();
    shell.showToast('New practice color ready', 1300);
  },
  getCurrentSummary: () => ({
    mode,
    status,
    tries: guesses.length,
    answerLabel: rgbToHex(indexToRgb(targetIdx)),
  }),
  getShareText() {
    const targetRgb = indexToRgb(targetIdx);
    const score = status === 'won' ? `${guesses.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`;
    const header =
      mode === 'daily'
        ? `Chromle #${dayInfo.dayNumber} ${score}`
        : `Chromle (Practice) ${score}`;
    const rows = guesses.map((gIdx) => {
      const gRgb = indexToRgb(gIdx);
      const icons = gRgb.map((v, i) => channelFeedback(v, targetRgb[i]).emoji).join('');
      return `${icons} ${colorAccuracy(gRgb, targetRgb)}%`;
    });
    return `${header}\n\n${rows.join('\n')}\n\ngames.davidrayfu.com/chromle`;
  },
});

function submitGuess(): void {
  if (status !== 'playing') return;
  const gIdx = rgbToIndex(currentRgb);
  if (guesses.includes(gIdx)) {
    shell.showToast('You already tried that color');
    return;
  }

  guesses.push(gIdx);
  const won = gIdx === targetIdx;
  const lost = !won && guesses.length >= MAX_GUESSES;
  if (won) status = 'won';
  else if (lost) status = 'lost';

  persist();
  if (mode === 'daily' && (won || lost)) {
    recordDailyStats(GAME_ID, dayInfo.dateKey, won, guesses.length, MAX_GUESSES);
  }
  render();

  if (won) {
    shell.showToast(`Exact match! ${rgbToHex(indexToRgb(targetIdx))}`, 2400);
    if (mode === 'daily') window.setTimeout(() => shell.openStats(), 900);
  } else if (lost) {
    shell.showToast(`Answer was ${rgbToHex(indexToRgb(targetIdx))}`, 2800);
    if (mode === 'daily') window.setTimeout(() => shell.openStats(), 1100);
  }
}

function render(): void {
  const targetRgb = indexToRgb(targetIdx);
  shell.updateHeader(mode, status, guesses.length, rgbToHex(targetRgb));

  const historyRows = Array.from({ length: MAX_GUESSES }, (_, i) => {
    if (i >= guesses.length) {
      return `<div class="chromle-row empty-slot" aria-hidden="true"></div>`;
    }
    const gRgb = indexToRgb(guesses[i]);
    const labels = ['R', 'G', 'B'] as const;
    const badges = gRgb
      .map((v, c) => {
        const fb = channelFeedback(v, targetRgb[c]);
        return `<span class="clue-badge ${fb.tone}">${labels[c]} ${v.toString(16).toUpperCase()} ${fb.dir}</span>`;
      })
      .join('');
    const acc = colorAccuracy(gRgb, targetRgb);
    return `
      <div class="chromle-row">
        <div class="chromle-chip" style="background:${rgbToCss(gRgb)}"></div>
        <span class="chromle-hex">${rgbToHex(gRgb)}</span>
        <div class="chromle-channels">${badges}</div>
        <span class="chromle-acc">${acc}%</span>
      </div>
    `;
  }).join('');

  shell.contentEl.innerHTML = `
    <p class="game-subtitle">Mix R, G, and B (0–F) to nail the exact 12-bit hex color of the target swatch.</p>

    <div class="chromle-swatches">
      <div class="swatch-box">
        <div class="swatch-fill" style="background:${rgbToCss(targetRgb)}"></div>
        <div class="swatch-caption">
          <span>Target</span>
          <code>${status === 'playing' ? '#???' : rgbToHex(targetRgb)}</code>
        </div>
      </div>
      <div class="swatch-box">
        <div class="swatch-fill" id="liveSwatch" style="background:${rgbToCss(currentRgb)}"></div>
        <div class="swatch-caption">
          <span>Your Mix</span>
          <code id="liveHexLabel">${rgbToHex(currentRgb)}</code>
        </div>
      </div>
    </div>

    ${
      status === 'playing'
        ? `
    <div class="chromle-controls">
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
      <div class="chromle-submit-row">
        <input id="hexInput" class="hex-input" type="text" maxlength="4" value="${rgbToHex(currentRgb)}" aria-label="3-digit hex color" />
        <button id="btnSubmitColor" class="btn-primary" type="button" style="flex:1">Submit Guess (${guesses.length + 1}/${MAX_GUESSES})</button>
      </div>
    </div>`
        : ''
    }

    <div class="chromle-history">${historyRows}</div>
  `;

  if (status === 'playing') {
    const sR = document.getElementById('sliderR') as HTMLInputElement;
    const sG = document.getElementById('sliderG') as HTMLInputElement;
    const sB = document.getElementById('sliderB') as HTMLInputElement;
    const valR = document.getElementById('valR') as HTMLElement;
    const valG = document.getElementById('valG') as HTMLElement;
    const valB = document.getElementById('valB') as HTMLElement;
    const liveSwatch = document.getElementById('liveSwatch') as HTMLElement;
    const liveHexLabel = document.getElementById('liveHexLabel') as HTMLElement;
    const hexInput = document.getElementById('hexInput') as HTMLInputElement;
    const btnSubmit = document.getElementById('btnSubmitColor') as HTMLButtonElement;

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
        submitGuess();
      }
    });

    btnSubmit.addEventListener('click', submitGuess);
  }
}

loadState('daily');
render();
