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

const WORDLE_SVG = `
<svg viewBox="0 0 180 112" width="180" height="112" aria-hidden="true" class="game-thumb-svg">
  <g transform="translate(15, 10)">
    <rect x="0"   y="0" width="26" height="26" rx="4.5" class="wt-absent" />
    <rect x="31"  y="0" width="26" height="26" rx="4.5" class="wt-present" />
    <rect x="62"  y="0" width="26" height="26" rx="4.5" class="wt-absent" />
    <rect x="93"  y="0" width="26" height="26" rx="4.5" class="wt-absent" />
    <rect x="124" y="0" width="26" height="26" rx="4.5" class="wt-correct" />
    <text x="13"  y="18" class="wt-letter-fill">C</text>
    <text x="44"  y="18" class="wt-letter-fill">R</text>
    <text x="75"  y="18" class="wt-letter-fill">A</text>
    <text x="106" y="18" class="wt-letter-fill">N</text>
    <text x="137" y="18" class="wt-letter-fill">E</text>
  </g>
  <g transform="translate(15, 42)">
    <rect x="0"   y="0" width="26" height="26" rx="4.5" class="wt-absent" />
    <rect x="31"  y="0" width="26" height="26" rx="4.5" class="wt-present" />
    <rect x="62"  y="0" width="26" height="26" rx="4.5" class="wt-correct" />
    <rect x="93"  y="0" width="26" height="26" rx="4.5" class="wt-present" />
    <rect x="124" y="0" width="26" height="26" rx="4.5" class="wt-correct" />
    <text x="13"  y="18" class="wt-letter-fill">P</text>
    <text x="44"  y="18" class="wt-letter-fill">R</text>
    <text x="75"  y="18" class="wt-letter-fill">O</text>
    <text x="106" y="18" class="wt-letter-fill">S</text>
    <text x="137" y="18" class="wt-letter-fill">E</text>
  </g>
  <g transform="translate(15, 74)">
    <rect x="0"   y="0" width="26" height="26" rx="4.5" class="wt-correct" />
    <rect x="31"  y="0" width="26" height="26" rx="4.5" class="wt-correct" />
    <rect x="62"  y="0" width="26" height="26" rx="4.5" class="wt-correct" />
    <rect x="93"  y="0" width="26" height="26" rx="4.5" class="wt-correct" />
    <rect x="124" y="0" width="26" height="26" rx="4.5" class="wt-correct" />
    <text x="13"  y="18" class="wt-letter-fill">S</text>
    <text x="44"  y="18" class="wt-letter-fill">T</text>
    <text x="75"  y="18" class="wt-letter-fill">O</text>
    <text x="106" y="18" class="wt-letter-fill">R</text>
    <text x="137" y="18" class="wt-letter-fill">E</text>
  </g>
</svg>
`;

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

const PLINK_SVG = `
<svg viewBox="0 0 180 112" width="180" height="112" aria-hidden="true" class="game-thumb-svg">
  <line x1="16" y1="24" x2="164" y2="24" stroke="var(--border-strong)" stroke-width="1" />
  <line x1="16" y1="36" x2="164" y2="36" stroke="var(--border-strong)" stroke-width="1" />
  <line x1="16" y1="48" x2="164" y2="48" stroke="var(--border-strong)" stroke-width="1" />
  <line x1="16" y1="60" x2="164" y2="60" stroke="var(--border-strong)" stroke-width="1" />
  <circle cx="38" cy="54" r="6" class="wt-correct" />
  <circle cx="72" cy="42" r="6" class="wt-present" />
  <circle cx="106" cy="30" r="6" class="wt-correct" />
  <circle cx="140" cy="36" r="6" class="wt-correct" />
  <g transform="translate(20, 74)">
    <rect x="0" y="0" width="30" height="24" rx="4.5" class="wt-correct" />
    <rect x="36" y="0" width="30" height="24" rx="4.5" class="wt-present" />
    <rect x="72" y="0" width="30" height="24" rx="4.5" class="wt-correct" />
    <rect x="108" y="0" width="30" height="24" rx="4.5" class="wt-correct" />
    <text x="15" y="16" class="wt-letter-fill" font-size="11">C</text>
    <text x="51" y="16" class="wt-letter-fill" font-size="11">E↑</text>
    <text x="87" y="16" class="wt-letter-fill" font-size="11">G</text>
    <text x="123" y="16" class="wt-letter-fill" font-size="11">A</text>
  </g>
</svg>
`;

const DIVVY_SVG = `
<svg viewBox="0 0 180 112" width="180" height="112" aria-hidden="true" class="game-thumb-svg">
  <g transform="translate(18, 18)">
    <rect x="0" y="0" width="32" height="36" rx="5" class="wt-absent" />
    <rect x="37" y="0" width="32" height="36" rx="5" class="wt-correct" />
    <rect x="74" y="0" width="32" height="36" rx="5" class="wt-present" />
    <rect x="111" y="0" width="32" height="36" rx="5" class="wt-absent" />
    <text x="16" y="24" class="wt-letter-fill" font-size="16">2</text>
    <text x="53" y="24" class="wt-letter-fill" font-size="16">3</text>
    <text x="90" y="24" class="wt-letter-fill" font-size="16">1</text>
    <text x="127" y="24" class="wt-letter-fill" font-size="16">0</text>
  </g>
  <rect x="18" y="68" width="68" height="24" rx="5" fill="var(--accent)" />
  <rect x="92" y="68" width="70" height="24" rx="5" class="wt-absent" />
  <text x="52" y="84" class="wt-letter-fill" font-size="11">GCD 15</text>
  <text x="127" y="84" class="wt-letter-fill" font-size="11">▲ Higher</text>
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

const BLIP_SVG = `
<svg viewBox="0 0 180 112" width="180" height="112" aria-hidden="true" class="game-thumb-svg">
  <rect x="28" y="8" width="124" height="96" rx="6" fill="var(--bg-paper)" stroke="var(--border-strong)" stroke-width="1" />
  <line x1="69" y1="8" x2="69" y2="104" stroke="var(--border-subtle)" stroke-width="0.8" />
  <line x1="111" y1="8" x2="111" y2="104" stroke="var(--border-subtle)" stroke-width="0.8" />
  <line x1="28" y1="40" x2="152" y2="40" stroke="var(--border-subtle)" stroke-width="0.8" />
  <line x1="28" y1="72" x2="152" y2="72" stroke="var(--border-subtle)" stroke-width="0.8" />
  <circle cx="66" cy="48" r="28" fill="none" stroke="var(--ink-secondary)" stroke-width="1.3" stroke-dasharray="3 2.5" />
  <circle cx="114" cy="62" r="26" fill="none" stroke="var(--accent)" stroke-width="1.4" stroke-dasharray="3 2.5" />
  <circle cx="66" cy="48" r="3" fill="var(--ink-secondary)" />
  <circle cx="114" cy="62" r="3" fill="var(--accent)" />
  <circle cx="91" cy="59" r="4.5" class="wt-correct" />
</svg>
`;

const DAYZIE_SVG = `
<svg viewBox="0 0 180 112" width="180" height="112" aria-hidden="true" class="game-thumb-svg">
  <rect x="20" y="14" width="140" height="84" rx="7" fill="var(--bg-paper)" stroke="var(--border-strong)" stroke-width="1.2" />
  <rect x="20" y="14" width="140" height="22" rx="7" fill="var(--accent)" />
  <text x="90" y="29" class="wt-letter-fill" font-size="11">JUL · 2021</text>
  <rect x="30" y="46" width="36" height="22" rx="4" class="wt-correct" />
  <rect x="72" y="46" width="36" height="22" rx="4" class="wt-present" />
  <rect x="114" y="46" width="36" height="22" rx="4" class="wt-correct" />
  <text x="48" y="61" class="wt-letter-fill" font-size="10">21 ✓</text>
  <text x="90" y="61" class="wt-letter-fill" font-size="10">14 ↑</text>
  <text x="132" y="61" class="wt-letter-fill" font-size="10">WED</text>
  <text x="90" y="87" text-anchor="middle" font-family="var(--font-mono)" font-size="10" fill="var(--ink-muted)">3,653 dates (2016–2025)</text>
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

const PIPS_SVG = `
<svg viewBox="0 0 180 112" width="180" height="112" aria-hidden="true" class="game-thumb-svg">
  <g transform="translate(22, 16)">
    <rect x="0" y="4" width="40" height="56" rx="5" fill="var(--bg-paper)" stroke="var(--border-strong)" stroke-width="1.3" />
    <rect x="48" y="0" width="40" height="56" rx="5" fill="var(--bg-paper)" stroke="var(--border-strong)" stroke-width="1.3" />
    <rect x="96" y="4" width="40" height="56" rx="5" fill="var(--bg-paper)" stroke="var(--border-strong)" stroke-width="1.3" />
    <text x="20" y="38" text-anchor="middle" font-family="var(--font-mono)" font-size="15" font-weight="700" fill="var(--ink-primary)">A♠</text>
    <text x="68" y="34" text-anchor="middle" font-family="var(--font-mono)" font-size="15" font-weight="700" fill="hsl(354, 66%, 50%)">K♥</text>
    <text x="116" y="38" text-anchor="middle" font-family="var(--font-mono)" font-size="15" font-weight="700" fill="hsl(354, 66%, 50%)">9♦</text>
  </g>
  <rect x="22" y="82" width="42" height="20" rx="4" class="wt-correct" />
  <rect x="69" y="82" width="42" height="20" rx="4" class="wt-present" />
  <rect x="116" y="82" width="42" height="20" rx="4" class="wt-absent" />
  <text x="43" y="96" class="wt-letter-fill" font-size="10">★ 1</text>
  <text x="90" y="96" class="wt-letter-fill" font-size="10">◆ 1</text>
  <text x="137" y="96" class="wt-letter-fill" font-size="10">Σ ▲</text>
</svg>
`;

/**
 * Central registry of all games served on games.davidrayfu.com.
 */
export const GAMES_CATALOG: GameEntry[] = [
  {
    id: 'wordle',
    title: 'Wordle',
    path: '/wordle/',
    category: 'word',
    categoryLabel: 'Word',
    description:
      'Guess the hidden five-letter English word in six tries. Includes daily puzzles, unlimited practice, and hard mode.',
    meta: ['2,244 words', 'Daily & Unlimited', 'Hard Mode'],
    thumbnailSvg: WORDLE_SVG,
    getStatus: () => readLiveDailyStatus('wordle', 6),
  },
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
    id: 'plink',
    title: 'Plink',
    path: '/plink/',
    category: 'puzzle',
    categoryLabel: 'Music',
    description:
      'Listen to the hidden 4-note melody in C Major and recreate it by ear using pitch-contour arrows and a live synth keyboard.',
    meta: ['4,088 motifs', 'Web Audio', 'Ear Training'],
    thumbnailSvg: PLINK_SVG,
    getStatus: () => readLiveDailyStatus('plink', 6),
  },
  {
    id: 'divvy',
    title: 'Divvy',
    path: '/divvy/',
    category: 'logic',
    categoryLabel: 'Number Theory',
    description:
      'Find the secret 4-digit integer (1000–9999) by probing prime factors via GCD(guess, target), ▲/▼ bounds, and digit matches.',
    meta: ['9,000 integers', 'GCD Clues', 'Prime Factors'],
    thumbnailSvg: DIVVY_SVG,
    getStatus: () => readLiveDailyStatus('divvy', 6),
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
    id: 'blip',
    title: 'Blip',
    path: '/blip/',
    category: 'puzzle',
    categoryLabel: 'Spatial',
    description:
      'Trilaterate the hidden (X, Y) coordinate on a 50×50 radar grid by intersecting rounded Euclidean distance rings.',
    meta: ['2,500 coords', '50×50 Grid', 'Trilateration'],
    thumbnailSvg: BLIP_SVG,
    getStatus: () => readLiveDailyStatus('blip', 6),
  },
  {
    id: 'dayzie',
    title: 'Dayzie',
    path: '/dayzie/',
    category: 'logic',
    categoryLabel: 'Calendar',
    description:
      'Pinpoint the hidden date across 2016–2025 using Year, Month, Day proximity arrows and Day-of-Week matches.',
    meta: ['3,653 dates', '2016–2025', 'Weekday Logic'],
    thumbnailSvg: DAYZIE_SVG,
    getStatus: () => readLiveDailyStatus('dayzie', 6),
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
    id: 'pips',
    title: 'Pips',
    path: '/pips/',
    category: 'logic',
    categoryLabel: 'Cards',
    description:
      'Deduce the hidden 3-card hand from a 32-card 7–A deck using exact/rank matches, suit overlap, value sum, and poker type.',
    meta: ['4,960 hands', '7–A Deck', 'Hand Logic'],
    thumbnailSvg: PIPS_SVG,
    getStatus: () => readLiveDailyStatus('pips', 6),
  },
];
