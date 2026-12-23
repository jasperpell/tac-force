import type { RunStats } from './EventBus';
import { extractionPayout } from './Payout';

export interface SavedRun {
  seed: number;
  cleared: readonly RunStats[];
}

export const SAVE_KEY = 'tac-force.suspended.v1';

function validFloor(value: unknown, floor: number, previousBank: number): value is RunStats {
  if (!value || typeof value !== 'object') return false;
  const stats = value as RunStats;
  const subdued = stats.enemiesSubdued === undefined ? 0 : stats.enemiesSubdued;
  const counts = [
    stats.cashCollected, stats.cashTotal, stats.bankedCash, stats.enemiesKilled, subdued,
    stats.enemiesTotal, stats.shotsFired, stats.shotsHit, stats.timesSpotted,
  ];
  return stats.floor === floor && counts.every(n => Number.isSafeInteger(n) && n >= 0) &&
    stats.cashCollected <= stats.cashTotal && stats.enemiesKilled + subdued <= stats.enemiesTotal &&
    stats.shotsHit <= stats.shotsFired && Number.isFinite(stats.runTime) && stats.runTime >= 0 &&
    stats.bankedCash === previousBank + extractionPayout(stats).total;
}

function parseSavedRun(raw: string | null): SavedRun | null {
  if (!raw) return null;
  try {
    const { seed, cleared } = JSON.parse(raw);
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff || !Array.isArray(cleared) || !cleared.length) {
      return null;
    }
    let bank = 0;
    for (const [i, stats] of cleared.entries()) {
      if (!validFloor(stats, i + 1, bank)) return null;
      bank = stats.bankedCash;
    }
    return { seed, cleared };
  } catch {
    return null;
  }
}

export function loadSavedRun(): SavedRun | null {
  try {
    return parseSavedRun(window.localStorage.getItem(SAVE_KEY));
  } catch {
    return null;
  }
}

/** Recheck the slot shown in the confirmation before replacing or consuming it. */
export function replaceSavedRun(expected: SavedRun | null, next: SavedRun | null): string | null {
  try {
    const storage = window.localStorage;
    const current = parseSavedRun(storage.getItem(SAVE_KEY));
    if (JSON.stringify(current) !== JSON.stringify(expected)) {
      return 'The saved run changed in another tab. Go back and check the save again.';
    }
    if (next) {
      const raw = JSON.stringify(next);
      if (!parseSavedRun(raw)) return 'Could not verify the floor history. Your run is still here.';
      storage.setItem(SAVE_KEY, raw);
    } else {
      storage.removeItem(SAVE_KEY);
    }
    return null;
  } catch {
    return 'Browser storage is unavailable or full. Your run is still here.';
  }
}
