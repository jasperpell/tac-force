import type { RunStats } from '../engine/EventBus';
import { formatFloorTime } from '../engine/Records';
import { accuracyLabel, summarizeRun } from '../engine/RunReport';
import './RunSummary.css';

interface RunSummaryProps {
  previous: readonly RunStats[];
  current: RunStats;
  outcome: 'dead' | 'extracted';
  finished: boolean;
}

export function RunSummary({ previous, current, outcome, finished }: RunSummaryProps) {
  const { totals, rows } = summarizeRun(previous, current, outcome);
  return (
    <>
      <div className="summary-overview">
        <div className="run-brand">
          {totals.cleared} {totals.cleared === 1 ? 'floor' : 'floors'} cleared
        </div>
        <h1 id="run-title">{finished ? 'Run complete' : 'Run report'}</h1>
        <p className="summary-bank">${totals.bankedCash.toLocaleString()} banked</p>
        <p className="run-subtitle">
          {outcome === 'dead'
            ? `Lost $${current.cashCollected.toLocaleString()} on Floor ${current.floor}.`
            : finished ? 'You made it out.' : 'Go back to continue, or finish here.'}
        </p>
        <dl className="summary-totals">
          <div><dt>Time</dt><dd>{formatFloorTime(Math.round(totals.time * 100))}</dd></div>
          <div><dt>Bonuses</dt><dd>${totals.bonuses.toLocaleString()}</dd></div>
          <div><dt>Sweeps</dt><dd>{totals.sweeps}</dd></div>
          <div><dt>Kills</dt><dd>{totals.kills}</dd></div>
          <div><dt>Accuracy</dt><dd>{accuracyLabel(totals)}</dd></div>
          <div><dt>Spotted</dt><dd>{totals.spotted}</dd></div>
          {totals.subdued > 0 && (
            <div className="summary-subdued"><dt>Guards subdued</dt><dd>{totals.subdued}</dd></div>
          )}
        </dl>
      </div>
      <div className="floor-history" tabIndex={0} role="region" aria-label="Floor history, latest first">
        <table>
          <thead>
            <tr><th>Floor</th><th>Result</th><th>Time</th><th>Deposit</th></tr>
          </thead>
          <tbody>
            {rows.map(({ stats, result, deposit }) => (
              <tr key={stats.floor} className={result === 'KIA' ? 'lost' : undefined}>
                <th scope="row">{String(stats.floor).padStart(2, '0')}</th>
                <td>{result}</td>
                <td>{formatFloorTime(Math.round(stats.runTime * 100))}</td>
                <td>${deposit.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
