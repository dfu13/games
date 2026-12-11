import { ANSWERS, VALID_GUESSES } from './words';

export type TileState = 'empty' | 'tbd' | 'absent' | 'present' | 'correct';
export type GameStatus = 'playing' | 'won' | 'lost';
export type GameMode = 'daily' | 'unlimited';

export const WORD_LENGTH = 5;
export const MAX_GUESSES = 6;

export interface DailyPuzzle {
  dayNumber: number;
  dateKey: string;
  target: string;
}

export interface WordleStats {
  played: number;
  won: number;
  currentStreak: number;
  maxStreak: number;
  distribution: [number, number, number, number, number, number];
  lastCompletedDateKey: string | null;
}

export interface WordlePrefs {
  hardMode: boolean;
  highContrast: boolean;
}

export const WIN_MESSAGES = [
  'Genius!',
  'Magnificent!',
  'Impressive!',
  'Splendid!',
  'Great!',
  'Phew!',
] as const;

const STATE_PRIORITY: Record<TileState, number> = {
  empty: 0,
  tbd: 0,
  absent: 1,
  present: 2,
  correct: 3,
};

const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th'] as const;

export function getDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyPuzzle(date = new Date()): DailyPuzzle {
  const epoch = new Date(2026, 0, 1);
  const today = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.floor((today.getTime() - epoch.getTime()) / 86_400_000);
  const dayNumber = Math.max(1, diffDays + 1);
  const index = ((dayNumber - 1) % ANSWERS.length + ANSWERS.length) % ANSWERS.length;
  return {
    dayNumber,
    dateKey: getDateKey(today),
    target: ANSWERS[index],
  };
}

export function pickRandomAnswer(exclude?: string): string {
  if (ANSWERS.length <= 1) return ANSWERS[0];
  let pick = ANSWERS[Math.floor(Math.random() * ANSWERS.length)];
  while (pick === exclude) {
    pick = ANSWERS[Math.floor(Math.random() * ANSWERS.length)];
  }
  return pick;
}

export function isValidGuess(word: string): boolean {
  return word.length === WORD_LENGTH && VALID_GUESSES.has(word.toLowerCase());
}

/**
 * Standard two-pass Wordle evaluation so duplicate letters are scored accurately.
 */
export function evaluateGuess(guess: string, target: string): TileState[] {
  const result: TileState[] = new Array<TileState>(WORD_LENGTH).fill('absent');
  const remaining: Record<string, number> = {};

  for (let i = 0; i < WORD_LENGTH; i++) {
    if (guess[i] === target[i]) {
      result[i] = 'correct';
    } else {
      const ch = target[i];
      remaining[ch] = (remaining[ch] ?? 0) + 1;
    }
  }

  for (let i = 0; i < WORD_LENGTH; i++) {
    if (result[i] === 'correct') continue;
    const ch = guess[i];
    if ((remaining[ch] ?? 0) > 0) {
      result[i] = 'present';
      remaining[ch] -= 1;
    }
  }

  return result;
}

/**
 * Validates Hard Mode rules against all previously revealed hints.
 * Returns null if valid, or a user-facing error message if violated.
 */
export function validateHardMode(
  guess: string,
  previousGuesses: string[],
  target: string
): string | null {
  if (previousGuesses.length === 0) return null;

  const fixedPositions = new Map<number, string>();
  const minLetterCounts = new Map<string, number>();

  for (const prev of previousGuesses) {
    const evals = evaluateGuess(prev, target);
    const revealedCounts = new Map<string, number>();

    for (let i = 0; i < WORD_LENGTH; i++) {
      const ch = prev[i];
      if (evals[i] === 'correct') {
        fixedPositions.set(i, ch);
        revealedCounts.set(ch, (revealedCounts.get(ch) ?? 0) + 1);
      } else if (evals[i] === 'present') {
        revealedCounts.set(ch, (revealedCounts.get(ch) ?? 0) + 1);
      }
    }

    for (const [ch, count] of revealedCounts) {
      const existing = minLetterCounts.get(ch) ?? 0;
      if (count > existing) {
        minLetterCounts.set(ch, count);
      }
    }
  }

  for (let i = 0; i < WORD_LENGTH; i++) {
    const required = fixedPositions.get(i);
    if (required && guess[i] !== required) {
      return `${ORDINALS[i]} letter must be ${required.toUpperCase()}`;
    }
  }

  const guessCounts = new Map<string, number>();
  for (const ch of guess) {
    guessCounts.set(ch, (guessCounts.get(ch) ?? 0) + 1);
  }

  for (const [ch, minCount] of minLetterCounts) {
    const actual = guessCounts.get(ch) ?? 0;
    if (actual < minCount) {
      if (minCount === 1) {
        return `Guess must contain ${ch.toUpperCase()}`;
      }
      return `Guess must contain at least ${minCount} ${ch.toUpperCase()}’s`;
    }
  }

  return null;
}

export function computeKeyboardStates(
  guesses: string[],
  target: string
): Map<string, TileState> {
  const map = new Map<string, TileState>();
  for (const guess of guesses) {
    const evals = evaluateGuess(guess, target);
    for (let i = 0; i < WORD_LENGTH; i++) {
      const ch = guess[i];
      const next = evals[i];
      const prev = map.get(ch);
      if (!prev || STATE_PRIORITY[next] > STATE_PRIORITY[prev]) {
        map.set(ch, next);
      }
    }
  }
  return map;
}

export function getTimeUntilNextDaily(now = new Date()): string {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const diffSec = Math.max(0, Math.floor((tomorrow.getTime() - now.getTime()) / 1000));
  const h = String(Math.floor(diffSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
  const s = String(diffSec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function buildShareText(options: {
  mode: GameMode;
  dayNumber: number;
  guesses: string[];
  target: string;
  won: boolean;
  hardMode: boolean;
  highContrast: boolean;
}): string {
  const { mode, dayNumber, guesses, target, won, hardMode, highContrast } = options;
  const score = won ? `${guesses.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`;
  const star = hardMode ? '*' : '';
  const header =
    mode === 'daily'
      ? `Wordle #${dayNumber} ${score}${star}`
      : `Wordle (Practice) ${score}${star}`;

  const correctEmoji = highContrast ? '🟧' : '🟩';
  const presentEmoji = highContrast ? '🟦' : '🟨';
  const absentEmoji = '⬛';

  const rows = guesses.map((g) =>
    evaluateGuess(g, target)
      .map((s) => (s === 'correct' ? correctEmoji : s === 'present' ? presentEmoji : absentEmoji))
      .join('')
  );

  return `${header}\n\n${rows.join('\n')}\n\ngames.davidrayfu.com/wordle`;
}

export function getPreviousDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d - 1);
  return getDateKey(dt);
}
