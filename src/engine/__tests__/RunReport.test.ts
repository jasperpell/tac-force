import { describe, expect, it } from 'vitest';
import type { RunStats } from '../EventBus';
import { accuracyLabel, summarizeRun } from '../RunReport';

const sweep: RunStats = {
  floor: 1, cashCollected: 800, cashTotal: 800, timesSpotted: 0, bankedCash: 1200, runTime: 62.2,
  enemiesKilled: 1, enemiesTotal: 12, shotsHit: 5, shotsFired: 5,
};
const spotted: RunStats = {
  ...sweep, floor: 2, timesSpotted: 2, cashCollected: 500, cashTotal: 500,
  bankedCash: 1825, runTime: 20, enemiesKilled: 0, shotsHit: 0, shotsFired: 15,
};

describe('Run report', () => {
  it('totals only successful deposits and weights accuracy by shots across all floors', () => {
    const { totals, rows } = summarizeRun([sweep], spotted, 'extracted');
    expect(totals).toEqual({
      cleared: 2, sweeps: 1, bonuses: 525, bankedCash: 1825, kills: 1, subdued: 0,
      time: 82.2, shotsHit: 5, shotsFired: 20, spotted: 2,
    });
    expect(accuracyLabel(totals)).toBe('25%');
    expect(rows).toEqual([
      { stats: spotted, result: 'All cash', deposit: 625 },
      { stats: sweep, result: 'Sweep', deposit: 1200 },
    ]);
  });

  it('counts restraints separately, including a lost floor and saves made before restraints existed', () => {
    const failed = { ...sweep, floor: 3, enemiesSubdued: 3, bankedCash: 1825 };
    const { totals } = summarizeRun([sweep, { ...spotted, enemiesSubdued: 2 }], failed, 'dead');
    expect(totals).toMatchObject({ kills: 2, subdued: 5, cleared: 2 });
  });

  it('counts combat on the last floor without including lost loot or a prospective sweep', () => {
    const previous = [sweep, spotted];
    const failed = { ...sweep, floor: 3, bankedCash: 1825 };
    const { totals, rows } = summarizeRun(previous, failed, 'dead');
    expect(totals).toMatchObject({ cleared: 2, sweeps: 1, bonuses: 525, bankedCash: 1825, kills: 2 });
    expect(totals.time).toBeCloseTo(144.4);
    expect(rows[0]).toEqual({ stats: failed, result: 'KIA', deposit: 0 });
    expect(accuracyLabel(totals)).toBe('40%');
    expect(previous).toEqual([sweep, spotted]);
  });

  it('handles a quiet partial haul, an empty exit and a first-floor loss', () => {
    const partial = { ...sweep, shotsHit: 0, shotsFired: 0, enemiesKilled: 0, cashCollected: 200, bankedCash: 250 };
    const empty = { ...partial, floor: 2, cashCollected: 0 };
    const { totals, rows } = summarizeRun([partial], empty, 'extracted');
    expect(totals).toMatchObject({ cleared: 2, sweeps: 0, bonuses: 50, bankedCash: 250 });
    expect(accuracyLabel(totals)).toBe('No shots');
    expect(rows.map(row => row.result)).toEqual(['No loot', 'Unseen']);
    const loss = summarizeRun([], { ...partial, bankedCash: 0 }, 'dead');
    expect(loss.totals).toMatchObject({ cleared: 0, bankedCash: 0, bonuses: 0 });
    expect(accuracyLabel({ shotsFired: 6, shotsHit: 0 })).toBe('0%');
  });
});
