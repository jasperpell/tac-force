import type { RunStats } from './EventBus';
import { extractionPayout } from './Payout';

export function accuracyLabel({ shotsFired, shotsHit }: Pick<RunStats, 'shotsFired' | 'shotsHit'>): string {
  return shotsFired > 0 ? `${Math.round(shotsHit / shotsFired * 100)}%` : 'No shots';
}

export function summarizeRun(previous: readonly RunStats[], current: RunStats, outcome: 'dead' | 'extracted') {
  const totals = {
    cleared: 0, bankedCash: current.bankedCash, bonuses: 0, sweeps: 0,
    time: 0, kills: 0, subdued: 0, shotsHit: 0, shotsFired: 0, spotted: 0,
  };
  const rows = [...previous, current].map((stats, index) => {
    const lost = outcome === 'dead' && index === previous.length;
    totals.time += stats.runTime;
    totals.kills += stats.enemiesKilled;
    totals.subdued += stats.enemiesSubdued ?? 0;
    totals.shotsHit += stats.shotsHit;
    totals.shotsFired += stats.shotsFired;
    totals.spotted += stats.timesSpotted;

    // Combat and time on a failed floor count, its unbanked cash and bonuses do not.
    if (lost) return { stats, result: 'KIA', deposit: 0 };
    const payout = extractionPayout(stats);
    totals.cleared++;
    totals.bonuses += payout.bonus;
    let result = 'Extracted';
    if (!stats.cashCollected) result = 'No loot';
    else if (payout.unseen && payout.allCash) {
      totals.sweeps++;
      result = 'Sweep';
    } else if (payout.unseen) result = 'Unseen';
    else if (payout.allCash) result = 'All cash';
    return { stats, result, deposit: payout.total };
  });
  return { totals, rows: rows.reverse() };
}
