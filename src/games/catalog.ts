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

/**
 * Computes today's Wordle puzzle number using the same epoch (2026-01-01 local time)
 * as the Wordle game so the index badge always matches the live Daily puzzle.
 */
function getWordleDailyInfo(): { dayNumber: number; dateKey: string } {
  const now = new Date();
  const epoch = new Date(2026, 0, 1);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.floor((today.getTime() - epoch.getTime()) / 86_400_000);
  const dayNumber = Math.max(1, diffDays + 1);
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const d = String(today.getDate()).padStart(2, '0');
  return { dayNumber, dateKey: `${y}-${m}-${d}` };
}

function getWordleLiveStatus(): GameLiveStatus {
  const { dayNumber, dateKey } = getWordleDailyInfo();
  let streak = 0;

  try {
    const rawStats = localStorage.getItem('wordle-stats-v1');
    if (rawStats) {
      const parsed = JSON.parse(rawStats) as { currentStreak?: number };
      if (typeof parsed.currentStreak === 'number') {
        streak = parsed.currentStreak;
      }
    }

    const rawDaily = localStorage.getItem('wordle-daily-v1');
    if (rawDaily) {
      const saved = JSON.parse(rawDaily) as {
        dateKey?: string;
        guesses?: string[];
        status?: 'playing' | 'won' | 'lost';
      };
      if (saved.dateKey === dateKey) {
        const count = Array.isArray(saved.guesses) ? saved.guesses.length : 0;
        if (saved.status === 'won') {
          return {
            label: `Daily #${dayNumber} · Solved ${count}/6`,
            tone: 'won',
            streak,
          };
        }
        if (saved.status === 'lost') {
          return {
            label: `Daily #${dayNumber} · X/6`,
            tone: 'lost',
            streak,
          };
        }
        if (count > 0) {
          return {
            label: `Daily #${dayNumber} · ${count}/6 guesses`,
            tone: 'progress',
            streak,
          };
        }
      }
    }
  } catch {
    // Ignore storage read errors
  }

  return {
    label: `Daily #${dayNumber} ready`,
    tone: 'ready',
    streak,
  };
}

const WORDLE_THUMBNAIL_SVG = `
<svg viewBox="0 0 180 112" width="180" height="112" aria-hidden="true" class="game-thumb-svg">
  <!-- Row 1: C R A N E -->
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
  <!-- Row 2: P R O S E -->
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
  <!-- Row 3: G R O V E (or empty typing row) -->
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

/**
 * Central registry of all games served on games.davidrayfu.com.
 * To add a new game:
 *  1. Add a `<slug>/index.html` entry point in `vite.config.ts`.
 *  2. Build the game under `src/games/<slug>/`.
 *  3. Append its entry here.
 */
export const GAMES_CATALOG: GameEntry[] = [
  {
    id: 'wordle',
    title: 'Wordle',
    path: '/wordle/',
    category: 'word',
    categoryLabel: 'Word',
    description:
      'Guess the hidden five-letter word in six tries. Play today’s daily puzzle or switch to unlimited practice.',
    meta: ['Daily & Unlimited', 'Hard Mode', 'Stats & Share'],
    thumbnailSvg: WORDLE_THUMBNAIL_SVG,
    getStatus: getWordleLiveStatus,
  },
];
