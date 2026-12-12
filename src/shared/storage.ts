import { getDailyInfo, getPreviousDateKey } from './daily';

export type GameMode = 'daily' | 'unlimited';
export type GameStatus = 'playing' | 'won' | 'lost';

export interface GameStats {
  played: number;
  won: number;
  currentStreak: number;
  maxStreak: number;
  distribution: number[];
  lastCompletedDateKey: string | null;
}

export interface LiveBadgeInfo {
  label: string;
  tone: 'ready' | 'progress' | 'won' | 'lost';
  streak: number;
}

export function statsKey(gameId: string): string {
  return `${gameId}-stats-v1`;
}

export function dailyBoardKey(gameId: string): string {
  return `${gameId}-daily-v1`;
}

export function unlimitedBoardKey(gameId: string): string {
  return `${gameId}-unlimited-v1`;
}

export function loadGameStats(gameId: string, maxGuesses = 6): GameStats {
  const empty: GameStats = {
    played: 0,
    won: 0,
    currentStreak: 0,
    maxStreak: 0,
    distribution: new Array<number>(maxGuesses).fill(0),
    lastCompletedDateKey: null,
  };
  try {
    const raw = localStorage.getItem(statsKey(gameId));
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<GameStats>;
    const dist =
      Array.isArray(parsed.distribution) && parsed.distribution.length === maxGuesses
        ? parsed.distribution.map((n) => Number(n) || 0)
        : empty.distribution;
    return {
      played: Number(parsed.played) || 0,
      won: Number(parsed.won) || 0,
      currentStreak: Number(parsed.currentStreak) || 0,
      maxStreak: Number(parsed.maxStreak) || 0,
      distribution: dist,
      lastCompletedDateKey:
        typeof parsed.lastCompletedDateKey === 'string' ? parsed.lastCompletedDateKey : null,
    };
  } catch {
    return empty;
  }
}

export function saveGameStats(gameId: string, stats: GameStats): void {
  try {
    localStorage.setItem(statsKey(gameId), JSON.stringify(stats));
  } catch {
    // ignore storage errors
  }
}

export function recordDailyStats(
  gameId: string,
  dateKey: string,
  won: boolean,
  tries: number,
  maxGuesses = 6
): GameStats {
  const stats = loadGameStats(gameId, maxGuesses);
  if (stats.lastCompletedDateKey === dateKey) return stats;

  stats.played += 1;
  if (won) {
    stats.won += 1;
    const yesterday = getPreviousDateKey(dateKey);
    stats.currentStreak =
      stats.lastCompletedDateKey === yesterday ? stats.currentStreak + 1 : 1;
    stats.maxStreak = Math.max(stats.maxStreak, stats.currentStreak);
    const idx = Math.min(Math.max(0, tries - 1), maxGuesses - 1);
    stats.distribution[idx] += 1;
  } else {
    stats.currentStreak = 0;
  }
  stats.lastCompletedDateKey = dateKey;
  saveGameStats(gameId, stats);
  return stats;
}

export function loadJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function saveJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage errors
  }
}

export function readLiveDailyStatus(gameId: string, maxGuesses = 6): LiveBadgeInfo {
  const { dayNumber, dateKey } = getDailyInfo();
  const stats = loadGameStats(gameId, maxGuesses);
  const saved = loadJson<{
    dateKey?: string;
    guesses?: unknown[];
    status?: GameStatus;
  }>(dailyBoardKey(gameId));

  if (saved && saved.dateKey === dateKey) {
    const count = Array.isArray(saved.guesses) ? saved.guesses.length : 0;
    if (saved.status === 'won') {
      return {
        label: `Daily #${dayNumber} · Solved ${count}/${maxGuesses}`,
        tone: 'won',
        streak: stats.currentStreak,
      };
    }
    if (saved.status === 'lost') {
      return {
        label: `Daily #${dayNumber} · X/${maxGuesses}`,
        tone: 'lost',
        streak: stats.currentStreak,
      };
    }
    if (count > 0) {
      return {
        label: `Daily #${dayNumber} · ${count}/${maxGuesses} tries`,
        tone: 'progress',
        streak: stats.currentStreak,
      };
    }
  }

  return {
    label: `Daily #${dayNumber} ready`,
    tone: 'ready',
    streak: stats.currentStreak,
  };
}
