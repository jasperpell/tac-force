import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RunStats } from '../EventBus';
import { formatFloorTime, loadRecords, recordExtraction, RECORDS_KEY, saveRecords } from '../Records';

const stats: RunStats = {
  floor: 2, bankedCash: 1000, cashCollected: 400, cashTotal: 400, timesSpotted: 0,
  enemiesKilled: 2, enemiesTotal: 14, shotsFired: 5, shotsHit: 3, runTime: 62.456,
};

afterEach(() => vi.unstubAllGlobals());

describe('Personal records', () => {
  it('separates the bank, this deposit with bonuses and the time to sweep this floor', () => {
    const { bests, improved } = recordExtraction({}, stats, 0);
    expect(improved).toEqual(['bank', 'deposit', 'stealth']);
    expect(bests).toEqual({
      bank: { seed: 0, floor: 2, value: 1000 },
      deposit: { seed: 0, floor: 2, value: 600 },
      stealth: { seed: 0, floor: 2, value: 6246 },
    });
    expect(formatFloorTime(bests.stealth!.value)).toBe('1:02.46');
    expect(formatFloorTime(6000)).toBe('1:00.00');
    expect(formatFloorTime(101)).toBe('0:01.01');
  });

  it('keeps the first run on ties and checks each record independently', () => {
    const { bests } = recordExtraction({}, stats, 7);
    expect(recordExtraction(bests, { ...stats, runTime: 62.459 }, 42)).toEqual({ bests, improved: [] });
    const next = recordExtraction(bests, { ...stats, floor: 3, bankedCash: 1600, runTime: 41.2 }, 42);
    expect(next.improved).toEqual(['bank', 'stealth']);
    expect(next.bests.deposit?.seed).toBe(7);
    expect(next.bests.stealth).toEqual({ seed: 42, floor: 3, value: 4120 });
    expect(bests.stealth?.seed).toBe(7);
    const larger = recordExtraction(next.bests, { ...stats, cashCollected: 800, cashTotal: 1000 }, 0);
    expect(larger.improved).toEqual(['deposit']);
    expect(larger.bests.deposit?.value).toBe(1000);
  });

  it('does not award empty exits and only times sweeps with all cash and no sightings', () => {
    expect(recordExtraction({}, { ...stats, cashCollected: 0, cashTotal: 0 }, 2).improved).toEqual([]);
    for (const changes of [{ cashCollected: 100 }, { timesSpotted: 1 }, { runTime: 0 }]) {
      expect(recordExtraction({}, { ...stats, ...changes }, 5).improved).toEqual(['bank', 'deposit']);
    }
  });

  it('round-trips and clears only the record entries', () => {
    const storage = new Map([['other', 'untouched']]);
    vi.stubGlobal('window', { localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, data: string) => storage.set(key, data),
      removeItem: (key: string) => storage.delete(key),
    } });
    const { bests } = recordExtraction({}, stats, 0xffffffff);
    expect(saveRecords(bests)).toBe(true);
    expect(loadRecords()).toEqual({ bests, saved: true });
    expect(saveRecords({})).toBe(true);
    expect(storage.has(RECORDS_KEY)).toBe(false);
    expect(storage.get('other')).toBe('untouched');
    expect(loadRecords().bests).toEqual({});
  });

  it('recovers valid records independently and survives unreadable data', () => {
    const valid = { seed: 0, floor: 1, value: 123 };
    const getItem = vi.fn(() => 'bad json');
    vi.stubGlobal('window', { localStorage: { getItem } });
    expect(loadRecords().bests).toEqual({});
    for (const change of [{ seed: -1 }, { seed: 2 ** 32 }, { floor: 0 }, { floor: 1.5 }, { value: '5' }, { value: -1 }]) {
      getItem.mockReturnValue(JSON.stringify({ deposit: { ...valid, ...change }, bank: valid, unknown: valid }));
      expect(loadRecords().bests).toEqual({ bank: valid });
    }
    vi.stubGlobal('window', { get localStorage() { throw new Error('Storage denied'); } });
    expect(loadRecords()).toEqual({ bests: {}, saved: false });
    expect(saveRecords({ bank: valid })).toBe(false);
    expect(saveRecords({})).toBe(false);
  });
});
