import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RunStats } from '../EventBus';
import { loadSavedRun, replaceSavedRun, SAVE_KEY } from '../SavedRun';

const first: RunStats = {
  floor: 1, bankedCash: 1200, cashCollected: 800, cashTotal: 800, timesSpotted: 0,
  enemiesKilled: 1, enemiesTotal: 12, shotsFired: 6, shotsHit: 5, runTime: 124.85,
};
const second = { ...first, floor: 2, cashCollected: 0, timesSpotted: 2 };
const run = { seed: 0, cleared: [first, second] };

function browser() {
  const saves = new Map([['settings', 'preserve']]);
  const storage = {
    getItem: (key: string) => saves.get(key) ?? null,
    setItem: (key: string, raw: string) => saves.set(key, raw),
    removeItem: (key: string) => saves.delete(key),
  };
  vi.stubGlobal('window', { localStorage: storage });
  return storage;
}

afterEach(() => vi.unstubAllGlobals());

describe('Suspended runs', () => {
  it('restores a full history including empty exits, then consumes it once', () => {
    const storage = browser();
    expect(loadSavedRun()).toBeNull();
    expect(replaceSavedRun(null, run)).toBeNull();
    const saved = loadSavedRun();
    expect(saved).toEqual(run);
    expect(replaceSavedRun(saved, null)).toBeNull();
    expect(loadSavedRun()).toBeNull();
    expect(replaceSavedRun(saved, null)).toContain('changed');
    expect(storage.getItem('settings')).toBe('preserve');
  });

  it('does not consume or overwrite a different save made after confirmation opened', () => {
    browser();
    const other = { seed: 0xffffffff, cleared: [first] };
    expect(replaceSavedRun(null, run)).toBeNull();
    expect(replaceSavedRun(run, other)).toBeNull();
    expect(replaceSavedRun(run, null)).toContain('changed');
    expect(replaceSavedRun(null, run)).toContain('changed');
    expect(replaceSavedRun(run, run)).toContain('changed');
    expect(loadSavedRun()).toEqual(other);
  });

  it('rejects invalid history, impossible stats and a bank that disagrees with the payouts', () => {
    const storage = browser();
    storage.setItem(SAVE_KEY, 'bad json');
    expect(loadSavedRun()).toBeNull();
    for (const value of [null, {}, { ...run, seed: -1 }, { ...run, seed: 2 ** 32 },
      { ...run, cleared: [] }, { ...run, cleared: [first, first] }, { ...run, cleared: [second] },
      ...[
        { shotsFired: 2 }, { shotsHit: 0.1 }, { runTime: null }, { runTime: -1 }, { cashCollected: 900 },
        { enemiesSubdued: 12 }, { enemiesSubdued: '1' }, { enemiesSubdued: null }, { enemiesSubdued: -1 },
        { enemiesKilled: 13 }, { bankedCash: 0 }, { timesSpotted: 1 }, { cashTotal: '800' },
      ].map(change => ({ ...run, cleared: [{ ...first, ...change }] })),
    ]) {
      storage.setItem(SAVE_KEY, JSON.stringify(value));
      expect(loadSavedRun()).toBeNull();
    }
    expect(replaceSavedRun(null, run)).toBeNull();
    expect(replaceSavedRun(run, { ...run, cleared: [] })).toContain('verify');
    expect(loadSavedRun()).toEqual(run);
  });

  it('preserves a mixed history with restraints and older floors', () => {
    browser();
    const updated = { ...run, cleared: [first, { ...second, enemiesSubdued: 11 }] };
    expect(replaceSavedRun(null, updated)).toBeNull();
    expect(loadSavedRun()).toEqual(updated);
  });

  it('reports a storage failure without discarding an existing run', () => {
    const storage = browser();
    replaceSavedRun(null, run);
    storage.setItem = storage.removeItem = () => { throw new Error('Quota exceeded'); };
    expect(replaceSavedRun(run, { ...run, seed: 2 })).toContain('unavailable');
    expect(replaceSavedRun(run, null)).toContain('unavailable');
    expect(loadSavedRun()).toEqual(run);
    vi.stubGlobal('window', { get localStorage() { throw new Error('Storage blocked'); } });
    expect(loadSavedRun()).toBeNull();
    expect(replaceSavedRun(null, run)).toContain('unavailable');
  });
});
