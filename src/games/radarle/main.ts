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

const GAME_ID = 'radarle';
const MAX_GUESSES = 6;
const GRID_SIZE = 50; // 1..50 x 1..50 = 2,500 coordinates
const TOTAL_POINTS = GRID_SIZE * GRID_SIZE;

interface Point {
  x: number;
  y: number;
}

interface SavedRadarle {
  dateKey?: string;
  target: Point;
  guesses: Point[];
  status: GameStatus;
}

function indexToPoint(idx: number): Point {
  const n = ((idx % TOTAL_POINTS) + TOTAL_POINTS) % TOTAL_POINTS;
  return { x: (n % GRID_SIZE) + 1, y: Math.floor(n / GRID_SIZE) + 1 };
}

function distInt(a: Point, b: Point): number {
  return Math.round(Math.hypot(a.x - b.x, a.y - b.y));
}

function heatTone(d: number): { cls: string; emoji: string; label: string } {
  if (d === 0) return { cls: 'correct', emoji: '🎯', label: 'Bullseye!' };
  if (d <= 3) return { cls: 'warm', emoji: '🟧', label: 'Burning' };
  if (d <= 10) return { cls: 'present', emoji: '🟨', label: 'Warm' };
  if (d <= 22) return { cls: 'cool', emoji: '🟦', label: 'Cool' };
  return { cls: 'absent', emoji: '⬜', label: 'Cold' };
}

const style = document.createElement('style');
style.textContent = `
  .radar-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 210px;
    gap: 16px;
    align-items: start;
  }
  .radar-wrap {
    position: relative;
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    padding: 10px;
  }
  .radar-svg {
    display: block;
    width: 100%;
    height: auto;
    cursor: crosshair;
    user-select: none;
  }
  .radar-controls {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: 10px;
    flex-wrap: wrap;
  }
  .coord-inputs {
    display: flex;
    align-items: center;
    gap: 6px;
    font-family: var(--font-mono);
    font-size: 12.5px;
  }
  .coord-inputs input {
    width: 58px;
    height: 32px;
    padding: 0 8px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    background: var(--bg-input);
    font-family: var(--font-mono);
    font-weight: 600;
  }
  .radar-sidebar {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .ping-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    border-radius: var(--radius-md);
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    font-family: var(--font-mono);
    font-size: 12.5px;
  }
  .ping-card.empty {
    height: 38px;
    background: transparent;
    border-style: dashed;
    opacity: 0.45;
  }
  .radar-hover-pill {
    font-family: var(--font-mono);
    font-size: 12px;
    color: var(--ink-muted);
  }
  @media (max-width: 680px) {
    .radar-layout {
      grid-template-columns: 1fr;
    }
  }
`;
document.head.appendChild(style);

let mode: GameMode = 'daily';
let dayInfo = getDailyInfo();
let target: Point = indexToPoint(getDailyIndex(GAME_ID, dayInfo.dayNumber, TOTAL_POINTS));
let guesses: Point[] = [];
let status: GameStatus = 'playing';
let hoverPt: Point = { x: 25, y: 25 };

function loadState(nextMode: GameMode): void {
  mode = nextMode;
  dayInfo = getDailyInfo();
  if (mode === 'daily') {
    const dailyTarget = indexToPoint(getDailyIndex(GAME_ID, dayInfo.dayNumber, TOTAL_POINTS));
    const saved = loadJson<SavedRadarle>(dailyBoardKey(GAME_ID));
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
    const saved = loadJson<SavedRadarle>(unlimitedBoardKey(GAME_ID));
    if (saved && saved.target && Array.isArray(saved.guesses)) {
      target = saved.target;
      guesses = saved.guesses.slice(0, MAX_GUESSES);
      status = saved.status ?? 'playing';
    } else {
      target = indexToPoint(Math.floor(Math.random() * TOTAL_POINTS));
      guesses = [];
      status = 'playing';
    }
  }
}

function persist(): void {
  saveJson<SavedRadarle>(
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
  title: 'Radarle',
  maxGuesses: MAX_GUESSES,
  wide: true,
  answerSpaceNote: 'Answer space: 2,500 integer coordinates on a 50 × 50 grid (1–50, 1–50).',
  helpHtml: `
    <p class="help-copy">Locate the hidden target point <strong>(X, Y)</strong> on the 50×50 grid in six sonar pings.</p>
    <ul class="help-list">
      <li>Click anywhere on the radar (or enter exact X, Y coordinates) to drop a ping.</li>
      <li>Each ping returns the <strong>rounded Euclidean distance</strong> (<code>d</code>) and draws a dashed range ring.</li>
      <li>Where two range rings intersect, only a handful of points remain — use a third ping to lock in the exact bullseye (<code>d = 0</code>)!</li>
    </ul>
  `,
  onModeChange(next) {
    if (next === mode) return;
    loadState(next);
    render();
  },
  onNewPractice() {
    mode = 'unlimited';
    target = indexToPoint(Math.floor(Math.random() * TOTAL_POINTS));
    guesses = [];
    status = 'playing';
    persist();
    render();
    shell.showToast('New radar target locked', 1300);
  },
  getCurrentSummary: () => ({
    mode,
    status,
    tries: guesses.length,
    answerLabel: `(${target.x}, ${target.y})`,
  }),
  getShareText() {
    const score = status === 'won' ? `${guesses.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`;
    const header =
      mode === 'daily'
        ? `Radarle #${dayInfo.dayNumber} ${score}`
        : `Radarle (Practice) ${score}`;
    const trail = guesses.map((p) => {
      const d = distInt(p, target);
      return `${heatTone(d).emoji} ${d}`;
    });
    return `${header}\n\n${trail.join(' → ')}\n\ngames.davidrayfu.com/radarle`;
  },
});

function dropPing(pt: Point): void {
  if (status !== 'playing') return;
  const x = Math.min(GRID_SIZE, Math.max(1, Math.round(pt.x)));
  const y = Math.min(GRID_SIZE, Math.max(1, Math.round(pt.y)));
  if (guesses.some((g) => g.x === x && g.y === y)) {
    shell.showToast('Already pinged that coordinate');
    return;
  }

  guesses.push({ x, y });
  const won = x === target.x && y === target.y;
  const lost = !won && guesses.length >= MAX_GUESSES;
  if (won) status = 'won';
  else if (lost) status = 'lost';

  persist();
  if (mode === 'daily' && (won || lost)) {
    recordDailyStats(GAME_ID, dayInfo.dateKey, won, guesses.length, MAX_GUESSES);
  }
  render();

  if (won) {
    shell.showToast(`Direct hit at (${target.x}, ${target.y})!`, 2400);
    if (mode === 'daily') window.setTimeout(() => shell.openStats(), 900);
  } else if (lost) {
    shell.showToast(`Target was (${target.x}, ${target.y})`, 2800);
    if (mode === 'daily') window.setTimeout(() => shell.openStats(), 1100);
  }
}

function render(): void {
  shell.updateHeader(mode, status, guesses.length, `(${target.x}, ${target.y})`);

  // SVG coordinate system: padding 26px, 50 units * 8px = 400px -> total 442 x 442
  const PAD = 26;
  const CELL = 8;
  const BOARD_PX = GRID_SIZE * CELL; // 400
  const TOTAL_PX = PAD + BOARD_PX + 14;
  const toSvgX = (x: number): number => PAD + (x - 0.5) * CELL;
  const toSvgY = (y: number): number => PAD + (GRID_SIZE - y + 0.5) * CELL;

  const gridLines: string[] = [];
  for (let i = 0; i <= GRID_SIZE; i += 5) {
    const pos = PAD + i * CELL;
    const yPos = PAD + (GRID_SIZE - i) * CELL;
    gridLines.push(`<line x1="${pos}" y1="${PAD}" x2="${pos}" y2="${PAD + BOARD_PX}" stroke="var(--border-subtle)" stroke-width="${i % 10 === 0 ? 1 : 0.6}" />`);
    gridLines.push(`<line x1="${PAD}" y1="${yPos}" x2="${PAD + BOARD_PX}" y2="${yPos}" stroke="var(--border-subtle)" stroke-width="${i % 10 === 0 ? 1 : 0.6}" />`);
    if (i > 0 && i % 10 === 0) {
      gridLines.push(`<text x="${pos}" y="${PAD + BOARD_PX + 12}" text-anchor="middle" font-size="9" font-family="var(--font-mono)" fill="var(--ink-muted)">${i}</text>`);
      gridLines.push(`<text x="${PAD - 6}" y="${yPos + 3}" text-anchor="end" font-size="9" font-family="var(--font-mono)" fill="var(--ink-muted)">${i}</text>`);
    }
  }

  const ringsSvg = guesses
    .map((g, idx) => {
      const d = distInt(g, target);
      const cx = toSvgX(g.x);
      const cy = toSvgY(g.y);
      const rPx = d * CELL;
      const color = d === 0 ? 'var(--clue-correct)' : idx === guesses.length - 1 ? 'var(--accent)' : 'var(--ink-secondary)';
      return `
        ${d > 0 ? `<circle cx="${cx}" cy="${cy}" r="${rPx}" fill="none" stroke="${color}" stroke-width="1.4" stroke-dasharray="4 3" opacity="0.72" />` : ''}
        <circle cx="${cx}" cy="${cy}" r="4.2" fill="${color}" stroke="var(--bg-paper)" stroke-width="1.3" />
        <text x="${cx + 7}" y="${cy - 5}" font-size="9.5" font-weight="600" font-family="var(--font-mono)" fill="${color}">${idx + 1}</text>
      `;
    })
    .join('');

  const targetSvg =
    status !== 'playing'
      ? `<g>
          <circle cx="${toSvgX(target.x)}" cy="${toSvgY(target.y)}" r="7" fill="none" stroke="var(--clue-correct)" stroke-width="2" />
          <circle cx="${toSvgX(target.x)}" cy="${toSvgY(target.y)}" r="3" fill="var(--clue-correct)" />
        </g>`
      : '';

  const logHtml = Array.from({ length: MAX_GUESSES }, (_, i) => {
    if (i >= guesses.length) return `<div class="ping-card empty"></div>`;
    const g = guesses[i];
    const d = distInt(g, target);
    const heat = heatTone(d);
    return `
      <div class="ping-card">
        <span>#${i + 1} (${g.x}, ${g.y})</span>
        <span class="clue-badge ${heat.cls}">${d === 0 ? '🎯 HIT' : `d ≈ ${d}`}</span>
      </div>
    `;
  }).join('');

  shell.contentEl.innerHTML = `
    <p class="game-subtitle">Click the 50×50 grid (or type X, Y) to ping. Intersect the dashed distance rings to pinpoint the exact coordinate.</p>
    <div class="radar-layout">
      <div class="radar-wrap">
        <svg id="radarSvg" class="radar-svg" viewBox="0 0 ${TOTAL_PX} ${TOTAL_PX}" role="img" aria-label="50 by 50 radar coordinate grid">
          <defs>
            <clipPath id="radarClip"><rect x="${PAD}" y="${PAD}" width="${BOARD_PX}" height="${BOARD_PX}" /></clipPath>
          </defs>
          <rect x="${PAD}" y="${PAD}" width="${BOARD_PX}" height="${BOARD_PX}" fill="var(--bg-paper)" stroke="var(--border-strong)" stroke-width="1.2" />
          ${gridLines.join('')}
          <g clip-path="url(#radarClip)">
            ${ringsSvg}
            ${targetSvg}
            <g id="radarCrosshair" opacity="0">
              <line id="chV" x1="0" y1="${PAD}" x2="0" y2="${PAD + BOARD_PX}" stroke="var(--accent)" stroke-width="0.8" stroke-dasharray="2 2" />
              <line id="chH" x1="${PAD}" y1="0" x2="${PAD + BOARD_PX}" y2="0" stroke="var(--accent)" stroke-width="0.8" stroke-dasharray="2 2" />
            </g>
          </g>
        </svg>
        ${
          status === 'playing'
            ? `<div class="radar-controls">
                <span id="hoverCoordLabel" class="radar-hover-pill">Cursor: (${hoverPt.x}, ${hoverPt.y})</span>
                <div class="coord-inputs">
                  <label>X <input id="inX" type="number" min="1" max="50" value="${hoverPt.x}" /></label>
                  <label>Y <input id="inY" type="number" min="1" max="50" value="${hoverPt.y}" /></label>
                  <button id="btnPingCoord" class="btn-primary" type="button" style="height:32px;padding:0 12px">Ping</button>
                </div>
              </div>`
            : ''
        }
      </div>
      <div class="radar-sidebar">${logHtml}</div>
    </div>
  `;

  if (status === 'playing') {
    const svg = document.getElementById('radarSvg') as unknown as SVGSVGElement;
    const ch = document.getElementById('radarCrosshair');
    const chV = document.getElementById('chV');
    const chH = document.getElementById('chH');
    const hoverLabel = document.getElementById('hoverCoordLabel');
    const inX = document.getElementById('inX') as HTMLInputElement;
    const inY = document.getElementById('inY') as HTMLInputElement;
    const btnPing = document.getElementById('btnPingCoord') as HTMLButtonElement;

    const clientToGrid = (evt: MouseEvent): Point | null => {
      const rect = svg.getBoundingClientRect();
      const sx = ((evt.clientX - rect.left) / rect.width) * TOTAL_PX;
      const sy = ((evt.clientY - rect.top) / rect.height) * TOTAL_PX;
      const gx = Math.floor((sx - PAD) / CELL) + 1;
      const gy = GRID_SIZE - Math.floor((sy - PAD) / CELL);
      if (gx < 1 || gx > GRID_SIZE || gy < 1 || gy > GRID_SIZE) return null;
      return { x: gx, y: gy };
    };

    svg.addEventListener('mousemove', (evt) => {
      const pt = clientToGrid(evt);
      if (!pt) {
        ch?.setAttribute('opacity', '0');
        return;
      }
      hoverPt = pt;
      const sx = toSvgX(pt.x);
      const sy = toSvgY(pt.y);
      ch?.setAttribute('opacity', '0.65');
      chV?.setAttribute('x1', String(sx));
      chV?.setAttribute('x2', String(sx));
      chH?.setAttribute('y1', String(sy));
      chH?.setAttribute('y2', String(sy));
      if (hoverLabel) hoverLabel.textContent = `Cursor: (${pt.x}, ${pt.y})`;
    });

    svg.addEventListener('mouseleave', () => ch?.setAttribute('opacity', '0'));
    svg.addEventListener('click', (evt) => {
      const pt = clientToGrid(evt);
      if (pt) dropPing(pt);
    });

    btnPing.addEventListener('click', () => {
      dropPing({ x: Number(inX.value), y: Number(inY.value) });
    });
  }
}

loadState('daily');
render();
