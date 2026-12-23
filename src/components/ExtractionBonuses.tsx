import { Check } from 'lucide-react';
import type { RunStats } from '../engine/EventBus';
import { BONUS_PERCENT, extractionPayout } from '../engine/Payout';
import './ExtractionBonuses.css';

export function ExtractionBonuses({ stats, paid = false }: { stats: RunStats; paid?: boolean }) {
  const { unseen, allCash } = extractionPayout(stats);
  const bonuses = [
    { name: 'Undetected', amount: unseen, lost: stats.timesSpotted > 0 },
    { name: 'All cash', amount: allCash, lost: false },
  ].filter(item => !paid || item.amount > 0);
  if (!bonuses.length || !stats.cashTotal) return null;

  return (
    <section className="extraction-bonuses" aria-label="Extraction bonuses">
      {!paid && <h2>Extraction bonuses</h2>}
      {bonuses.map(({ name, amount, lost }) => (
        <div className={amount ? 'earned' : lost ? 'lost' : ''} key={name}>
          <span>{name}</span>
          <strong>
            {amount > 0 && <Check size={14} aria-hidden="true" />}
            {lost ? 'Spotted' : amount > 0 ? `+$${amount.toLocaleString()}` : `+${BONUS_PERCENT}%`}
          </strong>
        </div>
      ))}
    </section>
  );
}
