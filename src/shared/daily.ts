export interface DailyInfo {
  dayNumber: number;
  dateKey: string;
}

export function getDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyInfo(date = new Date()): DailyInfo {
  const epoch = new Date(2026, 0, 1);
  const today = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.floor((today.getTime() - epoch.getTime()) / 86_400_000);
  const dayNumber = Math.max(1, diffDays + 1);
  return { dayNumber, dateKey: getDateKey(today) };
}

export function getPreviousDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return getDateKey(new Date(y, m - 1, d - 1));
}

export function getTimeUntilNextDaily(now = new Date()): string {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const diffSec = Math.max(0, Math.floor((tomorrow.getTime() - now.getTime()) / 1000));
  const h = String(Math.floor(diffSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
  const s = String(diffSec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

/** Deterministic string hash (FNV-1a 32-bit). */
export function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** Deterministic PRNG (Mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Maps (gameId, dayNumber) to a non-repeating index in [0, total) via a
 * full-cycle affine permutation mod `total` so answers never repeat until
 * the entire answer space is exhausted.
 */
export function getDailyIndex(gameId: string, dayNumber: number, total: number): number {
  if (total <= 1) return 0;
  const h = hashString(gameId);
  const offset = h % total;
  // Pick a stride coprime to `total` near the golden ratio for well-dispersed daily picks
  let stride = Math.max(1, Math.floor(total * 0.6180339887) + ((h >>> 8) % Math.max(1, Math.floor(total / 7))));
  stride = stride % total || 1;
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  while (gcd(stride, total) !== 1) {
    stride = (stride + 1) % total || 1;
  }
  return (offset + Math.imul(dayNumber - 1, stride)) % total;
}
