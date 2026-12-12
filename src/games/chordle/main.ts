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

const GAME_ID = 'chordle';
const MAX_GUESSES = 6;
const MOTIF_LEN = 4;

const SCALE = [
  { id: 0, name: 'C', label: 'C4', freq: 261.63 },
  { id: 1, name: 'D', label: 'D4', freq: 293.66 },
  { id: 2, name: 'E', label: 'E4', freq: 329.63 },
  { id: 3, name: 'F', label: 'F4', freq: 349.23 },
  { id: 4, name: 'G', label: 'G4', freq: 392.0 },
  { id: 5, name: 'A', label: 'A4', freq: 440.0 },
  { id: 6, name: 'B', label: 'B4', freq: 493.88 },
  { id: 7, name: 'C′', label: 'C5', freq: 523.25 },
] as const;

// 8^4 - 8 = 4,088 distinct 4-note motifs (excludes 4 identical notes)
const ALL_MOTIFS: number[][] = [];
for (let a = 0; a < 8; a++) {
  for (let b = 0; b < 8; b++) {
    for (let c = 0; c < 8; c++) {
      for (let d = 0; d < 8; d++) {
        if (a === b && b === c && c === d) continue;
        ALL_MOTIFS.push([a, b, c, d]);
      }
    }
  }
}

interface SavedChordle {
  dateKey?: string;
  target: number[];
  guesses: number[][];
  listens: number;
  status: GameStatus;
}

type NoteState = 'correct' | 'present' | 'absent';

let audioCtx: AudioContext | null = null;
function getAudio(): AudioContext {
  if (!audioCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

function playNote(noteIdx: number, delaySec = 0, durationSec = 0.55): void {
  try {
    const ctx = getAudio();
    const now = ctx.currentTime + delaySec;
    const freq = SCALE[noteIdx].freq;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 2, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, now);
    filter.frequency.exponentialRampToValueAtTime(650, now + durationSec);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + durationSec);

    const subGain = ctx.createGain();
    subGain.gain.value = 0.25;

    osc1.connect(filter);
    osc2.connect(subGain);
    subGain.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + durationSec + 0.02);
    osc2.stop(now + durationSec + 0.02);
  } catch {
    // Ignore audio errors in environments without audio output
  }
}

function playSequence(notes: number[]): void {
  notes.forEach((n, idx) => playNote(n, idx * 0.34, 0.52));
}

function evalMotif(guess: number[], targetSeq: number[]): { state: NoteState; dir: '✓' | '↑' | '↓' }[] {
  const states: NoteState[] = new Array<NoteState>(MOTIF_LEN).fill('absent');
  const rem: Record<number, number> = {};
  for (let i = 0; i < MOTIF_LEN; i++) {
    if (guess[i] === targetSeq[i]) states[i] = 'correct';
    else rem[targetSeq[i]] = (rem[targetSeq[i]] ?? 0) + 1;
  }
  for (let i = 0; i < MOTIF_LEN; i++) {
    if (states[i] === 'correct') continue;
    const n = guess[i];
    if ((rem[n] ?? 0) > 0) {
      states[i] = 'present';
      rem[n]--;
    }
  }
  return states.map((state, i) => ({
    state,
    dir: guess[i] === targetSeq[i] ? '✓' : targetSeq[i] > guess[i] ? '↑' : '↓',
  }));
}

function formatMotif(notes: number[]): string {
  return notes.map((n) => SCALE[n].name).join(' · ');
}

const style = document.createElement('style');
style.textContent = `
  .chordle-audio-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 12px 14px;
    border-radius: var(--radius-md);
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    margin-bottom: 14px;
    flex-wrap: wrap;
  }
  .chordle-audio-left {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .listen-count {
    font-family: var(--font-mono);
    font-size: 12px;
    color: var(--ink-muted);
  }
  .chordle-rows {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 16px;
  }
  .chordle-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 7px 10px;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-subtle);
    background: var(--bg-surface);
  }
  .chordle-row.active { border-color: var(--accent); background: var(--bg-paper); }
  .chordle-row.empty { background: transparent; border-style: dashed; opacity: 0.45; }
  .chordle-slots {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 7px;
    flex: 1;
    max-width: 310px;
  }
  .note-tile {
    height: 46px;
    border-radius: 6px;
    border: 1.5px solid var(--clue-empty-border);
    background: var(--clue-empty-bg);
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    font-family: var(--font-mono);
    font-size: 15px;
    font-weight: 700;
  }
  .note-tile.tbd { border-color: var(--ink-secondary); }
  .note-tile.correct { background: var(--clue-correct); border-color: var(--clue-correct); color: #fff; }
  .note-tile.present { background: var(--clue-present); border-color: var(--clue-present); color: #fff; }
  .note-tile.absent { background: var(--clue-absent); border-color: var(--clue-absent); color: #fff; }
  .note-arrow { font-size: 12px; opacity: 0.9; }
  .piano-keys {
    display: grid;
    grid-template-columns: repeat(8, 1fr);
    gap: 5px;
    margin-bottom: 10px;
  }
  .piano-key {
    height: 68px;
    border-radius: 0 0 7px 7px;
    border: 1px solid var(--border-strong);
    background: var(--bg-paper);
    color: var(--ink-primary);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    padding-bottom: 8px;
    gap: 2px;
    cursor: pointer;
    box-shadow: 0 2px 0 var(--border-subtle);
    transition: transform 0.08s ease, background 0.12s ease;
  }
  .piano-key:hover { background: var(--bg-surface-hover); }
  .piano-key:active { transform: translateY(2px); }
  .piano-key strong { font-family: var(--font-mono); font-size: 14px; }
  .piano-key small { font-size: 10px; color: var(--ink-muted); font-family: var(--font-mono); }
  .chordle-actions {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
`;
document.head.appendChild(style);

let mode: GameMode = 'daily';
let dayInfo = getDailyInfo();
let target = ALL_MOTIFS[getDailyIndex(GAME_ID, dayInfo.dayNumber, ALL_MOTIFS.length)];
let guesses: number[][] = [];
let currentInput: number[] = [];
let listens = 0;
let status: GameStatus = 'playing';

function loadState(nextMode: GameMode): void {
  mode = nextMode;
  dayInfo = getDailyInfo();
  currentInput = [];
  if (mode === 'daily') {
    const dailyTarget = ALL_MOTIFS[getDailyIndex(GAME_ID, dayInfo.dayNumber, ALL_MOTIFS.length)];
    const saved = loadJson<SavedChordle>(dailyBoardKey(GAME_ID));
    if (saved && saved.dateKey === dayInfo.dateKey && Array.isArray(saved.guesses)) {
      target = dailyTarget;
      guesses = saved.guesses.slice(0, MAX_GUESSES);
      listens = saved.listens ?? 0;
      status = saved.status ?? 'playing';
    } else {
      target = dailyTarget;
      guesses = [];
      listens = 0;
      status = 'playing';
    }
  } else {
    const saved = loadJson<SavedChordle>(unlimitedBoardKey(GAME_ID));
    if (saved && Array.isArray(saved.target) && Array.isArray(saved.guesses)) {
      target = saved.target;
      guesses = saved.guesses.slice(0, MAX_GUESSES);
      listens = saved.listens ?? 0;
      status = saved.status ?? 'playing';
    } else {
      target = ALL_MOTIFS[Math.floor(Math.random() * ALL_MOTIFS.length)];
      guesses = [];
      listens = 0;
      status = 'playing';
    }
  }
}

function persist(): void {
  saveJson<SavedChordle>(
    mode === 'daily' ? dailyBoardKey(GAME_ID) : unlimitedBoardKey(GAME_ID),
    {
      dateKey: mode === 'daily' ? dayInfo.dateKey : undefined,
      target,
      guesses,
      listens,
      status,
    }
  );
}

const shell = mountGameShell({
  id: GAME_ID,
  title: 'Chordle',
  maxGuesses: MAX_GUESSES,
  answerSpaceNote: 'Answer space: 4,088 four-note motifs in C Major (C4–C5).',
  helpHtml: `
    <p class="help-copy">Listen to the secret <strong>4-note melody</strong> in C Major and recreate it in six tries.</p>
    <ul class="help-list">
      <li>Tap <strong>Play Target</strong> to hear the melody (replay anytime — fewer listens earns bragging rights!).</li>
      <li>Tap keys on the C4–C5 keyboard (or press <code>1–8</code>) to enter four notes.</li>
      <li>After submitting, tiles show <span class="clue-badge correct">Green</span> (exact note), <span class="clue-badge present">Amber</span> (in melody, other spot), or <span class="clue-badge absent">Gray</span> — plus <strong>↑ / ↓</strong> pitch contour arrows!</li>
    </ul>
  `,
  onModeChange(next) {
    if (next === mode) return;
    loadState(next);
    render();
  },
  onNewPractice() {
    mode = 'unlimited';
    target = ALL_MOTIFS[Math.floor(Math.random() * ALL_MOTIFS.length)];
    guesses = [];
    currentInput = [];
    listens = 0;
    status = 'playing';
    persist();
    render();
    shell.showToast('New practice melody ready — hit Play!', 1500);
  },
  getCurrentSummary: () => ({
    mode,
    status,
    tries: guesses.length,
    answerLabel: formatMotif(target),
  }),
  getShareText() {
    const score = status === 'won' ? `${guesses.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`;
    const header =
      mode === 'daily'
        ? `Chordle #${dayInfo.dayNumber} ${score} · 🎧${listens}`
        : `Chordle (Practice) ${score} · 🎧${listens}`;
    const rows = guesses.map((g) =>
      evalMotif(g, target)
        .map((e) => (e.state === 'correct' ? '🟩' : e.state === 'present' ? '🟨' : '⬛'))
        .join('')
    );
    return `${header}\n\n${rows.join('\n')}\n\ngames.davidrayfu.com/chordle`;
  },
});

function addNote(noteIdx: number): void {
  if (status !== 'playing') return;
  playNote(noteIdx);
  if (currentInput.length >= MOTIF_LEN) return;
  currentInput.push(noteIdx);
  render();
}

function submitGuess(): void {
  if (status !== 'playing') return;
  if (currentInput.length < MOTIF_LEN) {
    shell.showToast('Pick 4 notes first');
    return;
  }
  const guess = [...currentInput];
  guesses.push(guess);
  currentInput = [];
  const won = guess.every((n, i) => n === target[i]);
  const lost = !won && guesses.length >= MAX_GUESSES;
  if (won) status = 'won';
  else if (lost) status = 'lost';

  persist();
  if (mode === 'daily' && (won || lost)) {
    recordDailyStats(GAME_ID, dayInfo.dateKey, won, guesses.length, MAX_GUESSES);
  }
  playSequence(guess);
  render();

  if (won) {
    shell.showToast('Perfect pitch!', 2200);
    if (mode === 'daily') window.setTimeout(() => shell.openStats(), 1200);
  } else if (lost) {
    shell.showToast(`Melody: ${formatMotif(target)}`, 2800);
    if (mode === 'daily') window.setTimeout(() => shell.openStats(), 1400);
  }
}

function render(): void {
  shell.updateHeader(mode, status, guesses.length, formatMotif(target));

  const rowsHtml = Array.from({ length: MAX_GUESSES }, (_, r) => {
    if (r < guesses.length) {
      const g = guesses[r];
      const ev = evalMotif(g, target);
      const tiles = g
        .map(
          (n, i) =>
            `<div class="note-tile ${ev[i].state}"><span>${SCALE[n].name}</span><span class="note-arrow">${ev[i].dir}</span></div>`
        )
        .join('');
      return `
        <div class="chordle-row">
          <div class="chordle-slots">${tiles}</div>
          <button type="button" class="btn-ghost" data-replay="${r}" title="Replay this guess">▶</button>
        </div>
      `;
    }
    if (r === guesses.length && status === 'playing') {
      const tiles = Array.from({ length: MOTIF_LEN }, (_, c) => {
        const n = currentInput[c];
        return `<div class="note-tile ${n !== undefined ? 'tbd' : ''}">${n !== undefined ? SCALE[n].name : ''}</div>`;
      }).join('');
      return `
        <div class="chordle-row active">
          <div class="chordle-slots">${tiles}</div>
          <button type="button" class="btn-ghost" id="btnPreviewCurrent" ${currentInput.length === 0 ? 'disabled' : ''}>▶</button>
        </div>
      `;
    }
    const emptyTiles = Array.from({ length: MOTIF_LEN }, () => `<div class="note-tile"></div>`).join('');
    return `<div class="chordle-row empty"><div class="chordle-slots">${emptyTiles}</div></div>`;
  }).join('');

  shell.contentEl.innerHTML = `
    <p class="game-subtitle">Ear-train your way to the hidden 4-note melody in C Major (C4–C5) using pitch contour clues.</p>

    <div class="chordle-audio-bar">
      <div class="chordle-audio-left">
        <button id="btnPlayTarget" class="btn-primary" type="button">▶ Play Target</button>
        <button id="btnPlayRefC" class="btn-ghost" type="button" title="Hear reference C4">Ref C4</button>
      </div>
      <span class="listen-count">Listens: ${listens}</span>
    </div>

    <div class="chordle-rows">${rowsHtml}</div>

    ${
      status === 'playing'
        ? `
      <div class="piano-keys">
        ${SCALE.map(
          (n, idx) =>
            `<button type="button" class="piano-key" data-note="${idx}"><strong>${n.name}</strong><small>${idx + 1}</small></button>`
        ).join('')}
      </div>
      <div class="chordle-actions">
        <button type="button" class="btn-ghost" id="btnChordBack">⌫ Delete</button>
        <button type="button" class="btn-primary" id="btnChordSubmit">Submit Guess</button>
      </div>`
        : ''
    }
  `;

  document.getElementById('btnPlayTarget')?.addEventListener('click', () => {
    listens += 1;
    persist();
    playSequence(target);
    render();
  });
  document.getElementById('btnPlayRefC')?.addEventListener('click', () => playNote(0));
  document.getElementById('btnPreviewCurrent')?.addEventListener('click', () => {
    if (currentInput.length > 0) playSequence(currentInput);
  });
  document.getElementById('btnChordBack')?.addEventListener('click', () => {
    currentInput.pop();
    render();
  });
  document.getElementById('btnChordSubmit')?.addEventListener('click', submitGuess);

  shell.contentEl.querySelectorAll<HTMLButtonElement>('[data-note]').forEach((btn) => {
    btn.addEventListener('click', () => addNote(Number(btn.dataset.note)));
  });
  shell.contentEl.querySelectorAll<HTMLButtonElement>('[data-replay]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.replay);
      if (guesses[idx]) playSequence(guesses[idx]);
    });
  });
}

window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || shell.isModalOpen() || status !== 'playing') return;
  if (e.key >= '1' && e.key <= '8') {
    addNote(Number(e.key) - 1);
  } else if (e.key === 'Backspace') {
    e.preventDefault();
    currentInput.pop();
    render();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    submitGuess();
  }
});

loadState('daily');
render();
