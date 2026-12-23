import type { RunStats } from './EventBus';
import { extractionPayout } from './Payout';

export const recordKeys = ['bank', 'deposit', 'stealth'] as const;
export type RecordKey = typeof recordKeys[number];

interface Best {
  seed: number;
  floor: number;
  // Bank and deposit are dollars. Stealth is measured in hundredths of a second.
  value: number;
}

export type PersonalBests = Partial<Record<RecordKey, Best>>;

export function formatFloorTime(hundredths: number): string {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${Math.floor(hundredths / 6000)}:${pad(Math.floor(hundredths / 100) % 60)}.${pad(hundredths % 100)}`;
}

export function recordExtraction(previous: PersonalBests, stats: RunStats, seed: number) {
  const bests = { ...previous };
  const improved: RecordKey[] = [];
  const { total } = extractionPayout(stats);

  function consider(key: RecordKey, value: number) {
    if (!Number.isSafeInteger(value) || value <= 0) return;
    const last = bests[key];
    if (last && (key === 'stealth' ? last.value <= value : last.value >= value)) return;
    bests[key] = { seed, floor: stats.floor, value };
    improved.push(key);
  }

  if (total > 0) {
    consider('bank', stats.bankedCash);
    consider('deposit', total);
    if (stats.cashCollected === stats.cashTotal && stats.timesSpotted === 0) {
      consider('stealth', Math.round(stats.runTime * 100));
    }
  }
  return { bests, improved };
}

export const RECORDS_KEY = 'tac-force.records.v1';

export function loadRecords(): { bests: PersonalBests; saved: boolean } {
  const bests: PersonalBests = {};
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(RECORDS_KEY);
  } catch {
    return { bests, saved: false };
  }

  try {
    const data = JSON.parse(raw ?? 'null');
    for (const key of recordKeys) {
      const entry = data?.[key];
      if (!entry || typeof entry !== 'object') continue;
      const { seed, floor, value } = entry;
      if (Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff &&
          Number.isSafeInteger(floor) && floor > 0 && Number.isSafeInteger(value) && value > 0) {
        bests[key] = { seed, floor, value };
      }
    }
  } catch {
    // A malformed entry should never stop a new run.
  }
  return { bests, saved: true };
}

export function saveRecords(bests: PersonalBests): boolean {
  try {
    if (recordKeys.some(key => bests[key])) window.localStorage.setItem(RECORDS_KEY, JSON.stringify(bests));
    else window.localStorage.removeItem(RECORDS_KEY);
    return true;
  } catch {
    return false;
  }
}
