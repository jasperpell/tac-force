import type { RunStats } from './EventBus';

export const BONUS_PERCENT = 25;

/** Each bonus uses this floor's recovered cash. Earlier deposits never compound. */
export function extractionPayout(stats: Pick<RunStats, 'cashCollected' | 'cashTotal' | 'timesSpotted'>) {
  const { cashCollected, cashTotal, timesSpotted } = stats;
  const award = Math.floor(cashCollected * BONUS_PERCENT / 100);
  const unseen = timesSpotted === 0 ? award : 0;
  const allCash = cashTotal > 0 && cashCollected === cashTotal ? award : 0;
  const bonus = unseen + allCash;
  return { unseen, allCash, bonus, total: cashCollected + bonus };
}
