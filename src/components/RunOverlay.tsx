import { useLayoutEffect, useRef } from 'react';
import { ArrowRight, RotateCcw, Trophy } from 'lucide-react';
import { formatFloorTime } from '../engine/Records';
import type { RecordKey } from '../engine/Records';
import type { RunStats } from '../engine/EventBus';
import { extractionPayout } from '../engine/Payout';
import { ExtractionBonuses } from './ExtractionBonuses';
import { RunCodeBadge } from './RunCodeBadge';
import './RunOverlay.css';

interface RunOverlayProps {
  seed: number;
  outcome: 'dead' | 'extracted';
  stats: RunStats;
  improved?: RecordKey[];
  recordsSaved?: boolean;
  onNextFloor: () => void;
  onNewRun: (seed?: number) => void;
}

const recordNames = { bank: 'Bank', deposit: 'Deposit', stealth: 'Sweep' };

export function RunOverlay({
  seed, outcome, stats, improved = [], recordsSaved = true, onNextFloor, onNewRun,
}: RunOverlayProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    dialog.showModal();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fade = dialog.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: reducedMotion ? 0 : 180,
      easing: 'ease-out',
      fill: 'both',
    });
    primaryRef.current?.focus();
    return () => {
      fade.cancel();
      dialog.close();
    };
  }, []);

  const isExtracted = outcome === 'extracted';
  const payout = extractionPayout(stats);
  const deposit = payout.total > 0 ? `Deposited $${payout.total.toLocaleString()} this floor.` : 'Left without cash.';
  const accuracy = stats.shotsFired > 0
    ? `${Math.round((stats.shotsHit / stats.shotsFired) * 100)}%`
    : 'No shots';

  return (
    <dialog
      ref={dialogRef}
      className="run-overlay"
      aria-labelledby="run-title"
      onCancel={event => event.preventDefault()}
    >
      <div className="run-panel">
        <div className="run-header">
          <div className="run-brand">Floor {stats.floor}</div>
          <h1 id="run-title" className={outcome}>
            {isExtracted ? 'Extracted' : 'KIA'}
          </h1>
          <p className="run-subtitle">
            {isExtracted ? deposit : `Dropped $${stats.cashCollected.toLocaleString()} on Floor ${stats.floor}.`}
          </p>
          {isExtracted && <ExtractionBonuses stats={stats} paid />}
          {isExtracted && improved.length > 0 && (
            <div className="new-records">
              <Trophy aria-hidden="true" />
              <span>
                New best{improved.length > 1 && 's'} · {improved.map(key => recordNames[key]).join(' · ')}
                {!recordsSaved && ' (this tab only)'}
              </span>
            </div>
          )}
        </div>
        <div className="run-stats">
          <div className="run-stat">
            <div className="run-stat-label">Loot</div>
            <div className="run-stat-value">
              ${stats.cashCollected.toLocaleString()} / ${stats.cashTotal.toLocaleString()}
            </div>
          </div>
          <div className="run-stat">
            <div className="run-stat-label">Banked</div>
            <div className="run-stat-value">${stats.bankedCash.toLocaleString()}</div>
          </div>
          <div className="run-stat">
            <div className="run-stat-label">Kills</div>
            <div className="run-stat-value">
              {stats.enemiesKilled} / {stats.enemiesTotal}
            </div>
          </div>
          <div className="run-stat">
            <div className="run-stat-label">Time</div>
            <div className="run-stat-value">{formatFloorTime(Math.round(stats.runTime * 100))}</div>
          </div>
          <div className="run-stat">
            <div className="run-stat-label">Accuracy</div>
            <div className="run-stat-value">{accuracy}</div>
          </div>
          <div className="run-stat">
            <div className="run-stat-label">Spotted</div>
            <div className="run-stat-value">{stats.timesSpotted}</div>
          </div>
        </div>

        <div className="run-actions">
          {isExtracted ? (
            <button ref={primaryRef} className="run-primary" onClick={onNextFloor}>
              <ArrowRight aria-hidden="true" /> Next Floor
            </button>
          ) : (
            <button ref={primaryRef} className="run-primary" onClick={() => onNewRun(seed)}>
              <RotateCcw aria-hidden="true" /> Retry from Floor 1
            </button>
          )}
          <button onClick={() => onNewRun()}>New Run</button>
        </div>
        <RunCodeBadge seed={seed} />
      </div>
    </dialog>
  );
}
