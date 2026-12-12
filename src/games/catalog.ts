import { getDailyInfo } from '../shared/daily';
import {
  dailyBoardKey,
  loadJson,
  readLiveDailyStatus,
  statsKey,
} from '../shared/storage';

export type GameCategory = 'word' | 'logic' | 'puzzle' | 'arcade';

export interface GameLiveStatus {
  label: string;
  tone: 'ready' | 'progress' | 'won' | 'lost';
  streak?: number;
}

export interface GameEntry {
  id: string;
  title: string;
  path: string;
  category: GameCategory;
  categoryLabel: string;
  description: string;
  meta: string[];
  thumbnailSvg: string;
  getStatus?: () => GameLiveStatus | null;
}

function readGradieLiveStatus(): GameLiveStatus {
  const { dayNumber, dateKey } = getDailyInfo();
  const st = loadJson<{ currentStreak?: number }>(statsKey('gradie'));
  const streak = typeof st?.currentStreak === 'number' ? st.currentStreak : 0;
  const saved = loadJson<{
    dateKey?: string;
    results?: { score: number }[];
    status?: 'playing' | 'won' | 'lost';
    totalScore?: number;
  }>(dailyBoardKey('gradie'));

  if (saved && saved.dateKey === dateKey) {
    const done = Array.isArray(saved.results) ? saved.results.length : 0;
    if (saved.status === 'won' || done >= 5) {
      const score =
        typeof saved.totalScore === 'number'
          ? saved.totalScore
          : (saved.results ?? []).reduce((s, r) => s + (r.score || 0), 0);
      return {
        label: `Daily #${dayNumber} · ${score}/500`,
        tone: 'won',
        streak,
      };
    }
    if (done > 0) {
      return {
        label: `Daily #${dayNumber} · Round ${done}/5`,
        tone: 'progress',
        streak,
      };
    }
  }

  return {
    label: `Daily #${dayNumber} ready`,
    tone: 'ready',
    streak,
  };
}

const GRADIE_SVG = `
<svg viewBox="0 0 180 112" width="180" height="112" aria-hidden="true" class="game-thumb-svg">
  <rect x="14" y="12" width="152" height="46" rx="8" fill="#c7633b" />
  <rect x="26" y="64" width="128" height="5" rx="2.5" fill="var(--border-subtle)" />
  <rect x="26" y="64" width="84" height="5" rx="2.5" fill="var(--accent)" />
  <text x="90" y="39" class="wt-letter-fill" font-size="12">5.0s · MEMORIZE</text>
  <rect x="14"  y="78" width="27" height="22" rx="4" class="wt-correct" />
  <rect x="45"  y="78" width="27" height="22" rx="4" class="wt-correct" />
  <rect x="76"  y="78" width="27" height="22" rx="4" class="wt-present" />
  <rect x="107" y="78" width="27" height="22" rx="4" class="wt-correct" />
  <rect x="138" y="78" width="28" height="22" rx="4" class="wt-correct" />
  <text x="27.5" y="93" class="wt-letter-fill" font-size="10">96</text>
  <text x="58.5" y="93" class="wt-letter-fill" font-size="10">92</text>
  <text x="89.5" y="93" class="wt-letter-fill" font-size="10">88</text>
  <text x="120.5" y="93" class="wt-letter-fill" font-size="10">95</text>
  <text x="152" y="93" class="wt-letter-fill" font-size="10">94</text>
</svg>
`;

const SUMI_SVG = `
<svg viewBox="0 0 180 112" width="180" height="112" aria-hidden="true" class="game-thumb-svg">
  <g transform="translate(14, 18)">
    <rect x="0" y="0" width="32" height="36" rx="5" fill="var(--bg-paper)" stroke="var(--border-strong)" stroke-width="1.3" />
    <rect x="38" y="0" width="32" height="36" rx="5" fill="var(--bg-paper)" stroke="var(--border-strong)" stroke-width="1.3" />
    <rect x="76" y="0" width="32" height="36" rx="5" fill="var(--bg-paper)" stroke="var(--border-strong)" stroke-width="1.3" />
    <rect x="114" y="0" width="32" height="36" rx="5" fill="var(--bg-paper)" stroke="var(--border-strong)" stroke-width="1.3" />
    <text x="16" y="24" text-anchor="middle" font-family="var(--font-mono)" font-size="17" font-weight="700" fill="var(--ink-primary)">4</text>
    <text x="54" y="24" text-anchor="middle" font-family="var(--font-mono)" font-size="17" font-weight="700" fill="var(--ink-primary)">8</text>
    <text x="92" y="24" text-anchor="middle" font-family="var(--font-mono)" font-size="17" font-weight="700" fill="var(--ink-primary)">1</text>
    <text x="130" y="24" text-anchor="middle" font-family="var(--font-mono)" font-size="17" font-weight="700" fill="var(--ink-primary)">7</text>
  </g>
  <rect x="14" y="68" width="44" height="24" rx="5" class="wt-correct" />
  <rect x="64" y="68" width="44" height="24" rx="5" class="wt-present" />
  <rect x="114" y="68" width="52" height="24" rx="5" class="wt-absent" />
  <text x="36" y="84" class="wt-letter-fill" font-size="11">● 2</text>
  <text x="86" y="84" class="wt-letter-fill" font-size="11">○ 1</text>
  <text x="140" y="84" class="wt-letter-fill" font-size="11">Σ ▲</text>
</svg>
`;

const ADDIE_SVG = `
<svg viewBox="0 0 180 112" width="180" height="112" aria-hidden="true" class="game-thumb-svg">
  <g transform="translate(8, 22)">
    <rect x="0"   y="0" width="21" height="24" rx="4" class="wt-correct" />
    <rect x="24"  y="0" width="21" height="24" rx="4" class="wt-absent" />
    <rect x="48"  y="0" width="21" height="24" rx="4" class="wt-present" />
    <rect x="72"  y="0" width="21" height="24" rx="4" class="wt-correct" />
    <rect x="96"  y="0" width="21" height="24" rx="4" class="wt-correct" />
    <rect x="120" y="0" width="21" height="24" rx="4" class="wt-present" />
    <rect x="144" y="0" width="21" height="24" rx="4" class="wt-absent" />
    <text x="10.5" y="16.5" class="wt-letter-fill" font-size="12">6</text>
    <text x="34.5" y="16.5" class="wt-letter-fill" font-size="12">*</text>
    <text x="58.5" y="16.5" class="wt-letter-fill" font-size="12">1</text>
    <text x="82.5" y="16.5" class="wt-letter-fill" font-size="12">4</text>
    <text x="106.5" y="16.5" class="wt-letter-fill" font-size="12">=</text>
    <text x="130.5" y="16.5" class="wt-letter-fill" font-size="12">8</text>
    <text x="154.5" y="16.5" class="wt-letter-fill" font-size="12">4</text>
  </g>
  <g transform="translate(8, 56)">
    <rect x="0"   y="0" width="21" height="24" rx="4" class="wt-correct" />
    <rect x="24"  y="0" width="21" height="24" rx="4" class="wt-correct" />
    <rect x="48"  y="0" width="21" height="24" rx="4" class="wt-correct" />
    <rect x="72"  y="0" width="21" height="24" rx="4" class="wt-correct" />
    <rect x="96"  y="0" width="21" height="24" rx="4" class="wt-correct" />
    <rect x="120" y="0" width="21" height="24" rx="4" class="wt-correct" />
    <rect x="144" y="0" width="21" height="24" rx="4" class="wt-correct" />
    <text x="10.5" y="16.5" class="wt-letter-fill" font-size="12">6</text>
    <text x="34.5" y="16.5" class="wt-letter-fill" font-size="12">+</text>
    <text x="58.5" y="16.5" class="wt-letter-fill" font-size="12">7</text>
    <text x="82.5" y="16.5" class="wt-letter-fill" font-size="12">4</text>
    <text x="106.5" y="16.5" class="wt-letter-fill" font-size="12">=</text>
    <text x="130.5" y="16.5" class="wt-letter-fill" font-size="12">8</text>
    <text x="154.5" y="16.5" class="wt-letter-fill" font-size="12">0</text>
  </g>
</svg>
`;

const SCOOT_SVG = `
<svg viewBox="0 0 180 112" width="180" height="112" aria-hidden="true" class="game-thumb-svg">
  <g transform="translate(15, 22)">
    <rect x="0"   y="0" width="26" height="36" rx="5" fill="hsl(18, 66%, 48%)" />
    <rect x="31"  y="0" width="26" height="36" rx="5" class="wt-correct" />
    <rect x="62"  y="0" width="26" height="36" rx="5" fill="hsl(208, 48%, 46%)" />
    <rect x="93"  y="0" width="26" height="36" rx="5" fill="hsl(18, 66%, 48%)" />
    <rect x="124" y="0" width="26" height="36" rx="5" class="wt-absent" />
    <text x="13"  y="18" class="wt-letter-fill" font-size="13">M</text>
    <text x="13"  y="31" class="wt-letter-fill" font-size="9">→</text>
    <text x="44"  y="18" class="wt-letter-fill" font-size="13">O</text>
    <text x="44"  y="31" class="wt-letter-fill" font-size="9">✓</text>
    <text x="75"  y="18" class="wt-letter-fill" font-size="13">U</text>
    <text x="75"  y="31" class="wt-letter-fill" font-size="9">←</text>
    <text x="106" y="18" class="wt-letter-fill" font-size="13">S</text>
    <text x="106" y="31" class="wt-letter-fill" font-size="9">←</text>
    <text x="137" y="18" class="wt-letter-fill" font-size="13">E</text>
    <text x="137" y="31" class="wt-letter-fill" font-size="9">→</text>
  </g>
  <text x="90" y="84" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" fill="var(--ink-muted)">A · · · M → O · · · Z</text>
</svg>
`;

const BITTY_SVG = `
<svg viewBox="0 0 180 112" width="180" height="112" aria-hidden="true" class="game-thumb-svg">
  <g transform="translate(34, 12)">
    <rect x="0"  y="0"  width="20" height="20" rx="3.5" fill="var(--accent)" />
    <rect x="24" y="0"  width="20" height="20" rx="3.5" fill="var(--bg-paper)" stroke="var(--border-strong)" />
    <rect x="48" y="0"  width="20" height="20" rx="3.5" fill="var(--accent)" />
    <rect x="72" y="0"  width="20" height="20" rx="3.5" fill="var(--accent)" />
    <rect x="98" y="0"  width="20" height="20" rx="3.5" class="wt-correct" />
    <text x="108" y="14" class="wt-letter-fill" font-size="11">4</text>

    <rect x="0"  y="24" width="20" height="20" rx="3.5" fill="var(--bg-paper)" stroke="var(--border-strong)" />
    <rect x="24" y="24" width="20" height="20" rx="3.5" fill="var(--accent)" />
    <rect x="48" y="24" width="20" height="20" rx="3.5" fill="var(--bg-paper)" stroke="var(--border-strong)" />
    <rect x="72" y="24" width="20" height="20" rx="3.5" fill="var(--accent)" />
    <rect x="98" y="24" width="20" height="20" rx="3.5" class="wt-absent" />
    <text x="108" y="38" class="wt-letter-fill" font-size="11">3</text>

    <rect x="0"  y="48" width="20" height="20" rx="3.5" fill="var(--accent)" />
    <rect x="24" y="48" width="20" height="20" rx="3.5" fill="var(--accent)" />
    <rect x="48" y="48" width="20" height="20" rx="3.5" fill="var(--bg-paper)" stroke="var(--border-strong)" />
    <rect x="72" y="48" width="20" height="20" rx="3.5" fill="var(--bg-paper)" stroke="var(--border-strong)" />
    <rect x="98" y="48" width="20" height="20" rx="3.5" class="wt-absent" />
    <text x="108" y="62" class="wt-letter-fill" font-size="11">2</text>

    <rect x="0"  y="74" width="20" height="16" rx="3" class="wt-correct" />
    <rect x="24" y="74" width="20" height="16" rx="3" class="wt-absent" />
    <rect x="48" y="74" width="20" height="16" rx="3" class="wt-correct" />
    <rect x="72" y="74" width="20" height="16" rx="3" class="wt-absent" />
    <text x="10" y="86" class="wt-letter-fill" font-size="10">3</text>
    <text x="34" y="86" class="wt-letter-fill" font-size="10">2</text>
    <text x="58" y="86" class="wt-letter-fill" font-size="10">3</text>
    <text x="82" y="86" class="wt-letter-fill" font-size="10">1</text>
  </g>
</svg>
`;

const PANDS_SVG = `
<svg viewBox="0 0 180 112" width="180" height="112" aria-hidden="true" class="game-thumb-svg">
  <g transform="translate(22, 16)">
    <rect x="0" y="4" width="40" height="56" rx="5" fill="var(--bg-paper)" stroke="var(--border-strong)" stroke-width="1.3" />
    <rect x="48" y="0" width="40" height="56" rx="5" fill="var(--bg-paper)" stroke="var(--border-strong)" stroke-width="1.3" />
    <rect x="96" y="4" width="40" height="56" rx="5" fill="var(--bg-paper)" stroke="var(--border-strong)" stroke-width="1.3" />
    <text x="20" y="38" text-anchor="middle" font-family="var(--font-mono)" font-size="15" font-weight="700" fill="var(--ink-primary)">A♠</text>
    <text x="68" y="34" text-anchor="middle" font-family="var(--font-mono)" font-size="15" font-weight="700" fill="hsl(354, 66%, 50%)">K♥</text>
    <text x="116" y="38" text-anchor="middle" font-family="var(--font-mono)" font-size="15" font-weight="700" fill="hsl(354, 66%, 50%)">9♦</text>
  </g>
  <rect x="16" y="82" width="46" height="20" rx="4" class="wt-present" />
  <rect x="67" y="82" width="46" height="20" rx="4" class="wt-correct" />
  <rect x="118" y="82" width="46" height="20" rx="4" fill="hsl(18, 66%, 48%)" />
  <text x="39" y="96" class="wt-letter-fill" font-size="9.5">R 2/3</text>
  <text x="90" y="96" class="wt-letter-fill" font-size="9.5">S 3/3</text>
  <text x="141" y="96" class="wt-letter-fill" font-size="9.5">WIN ▲</text>
</svg>
`;

/**
 * Central registry of all games served on games.davidrayfu.com.
 */
export const GAMES_CATALOG: GameEntry[] = [
  {
    id: 'gradie',
    title: 'Gradie',
    path: '/gradie/',
    category: 'puzzle',
    categoryLabel: 'Color',
    description:
      'Memorize each hidden color in 5 seconds, then mix it from memory in a single guess. Score up to 500 across 5 rounds.',
    meta: ['4,096 colors', '5s Memory', '5 Rounds / 500'],
    thumbnailSvg: GRADIE_SVG,
    getStatus: readGradieLiveStatus,
  },
  {
    id: 'sumi',
    title: 'Sumi',
    path: '/sumi/',
    category: 'logic',
    categoryLabel: 'Logic',
    description:
      'Crack the 4-digit vault with distinct digits using exact/misplaced counts, digit-sum bounds (Σ), and even-digit parity.',
    meta: ['5,040 codes', 'Bulls & Cows', 'Sum + Parity'],
    thumbnailSvg: SUMI_SVG,
    getStatus: () => readLiveDailyStatus('sumi', 6),
  },
  {
    id: 'addie',
    title: 'Addie',
    path: '/addie/',
    category: 'logic',
    categoryLabel: 'Math',
    description:
      'Deduce the hidden 7-character arithmetic equation using positional tile clues and valid math expressions.',
    meta: ['3,378 equations', '7 Characters', 'Order of Ops'],
    thumbnailSvg: ADDIE_SVG,
    getStatus: () => readLiveDailyStatus('addie', 6),
  },
  {
    id: 'scoot',
    title: 'Scoot',
    path: '/scoot/',
    category: 'word',
    categoryLabel: 'Word',
    description:
      'Triangulate a 5-letter word without yellow tiles — each column reveals alphabetical direction (←/→) and distance band.',
    meta: ['2,244 words', 'A–Z Distance', 'Triangulation'],
    thumbnailSvg: SCOOT_SVG,
    getStatus: () => readLiveDailyStatus('scoot', 6),
  },
  {
    id: 'bitty',
    title: 'Bitty',
    path: '/bitty/',
    category: 'logic',
    categoryLabel: 'Pattern',
    description:
      'Deduce a hidden 4×3 binary switch matrix using Nonogram-style row and column match counts — flip bits and trace the deltas.',
    meta: ['4,096 grids', '4×3 Matrix', 'Differential'],
    thumbnailSvg: BITTY_SVG,
    getStatus: () => readLiveDailyStatus('bitty', 6),
  },
  {
    id: 'pands',
    title: 'Pands',
    path: '/pands/',
    category: 'logic',
    categoryLabel: 'Cards',
    description:
      'Play a 3-card poker showdown against the hidden hand using rank/suit counts, category match, and win/lose/tie clues.',
    meta: ['4,960 hands', '7–A Deck', 'Poker Showdown'],
    thumbnailSvg: PANDS_SVG,
    getStatus: () => readLiveDailyStatus('pands', 6),
  },
];
