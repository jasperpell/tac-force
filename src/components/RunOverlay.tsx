import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, RotateCcw, Trophy, Undo2 } from 'lucide-react';
import { formatFloorTime } from '../engine/Records';
import type { RecordKey } from '../engine/Records';
import type { RunStats } from '../engine/EventBus';
import { extractionPayout } from '../engine/Payout';
import { ExtractionBonuses } from './ExtractionBonuses';
import { RunCodeBadge } from './RunCodeBadge';
import { RunSummary } from './RunSummary';
import { SaveRunPanel } from './SaveRunPanel';
import type { SaveActions } from './SaveRunPanel';
import { accuracyLabel } from '../engine/RunReport';
import './RunOverlay.css';

interface RunOverlayProps extends SaveActions {
  seed: number;
  outcome: 'dead' | 'extracted';
  stats: RunStats;
  previous?: readonly RunStats[];
  improved?: RecordKey[];
  recordsSaved?: boolean;
  onNextFloor: () => void;
  onNewRun: (seed?: number) => void;
}

const recordNames = { bank: 'Bank', deposit: 'Deposit', stealth: 'Sweep' };

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div>
      <div className="run-stat-label">{label}</div>
      <div className="run-stat-value">{value}</div>
    </div>
  );
}

function FloorSummary({
  stats, outcome, improved = [], recordsSaved = true, onReport,
}: Pick<RunOverlayProps, 'stats' | 'outcome' | 'improved' | 'recordsSaved'> & { onReport: () => void }) {
  const isExtracted = outcome === 'extracted';
  const payout = extractionPayout(stats);
  const deposit = payout.total > 0 ? `Deposited $${payout.total.toLocaleString()} this floor.` : 'Left without cash.';

  const kills = stats.enemiesSubdued ? stats.enemiesKilled : `${stats.enemiesKilled} / ${stats.enemiesTotal}`;

  return (
    <>
      <div className="run-header">
        <div className="run-brand">Floor {stats.floor}</div>
        <h1 id="run-title" className={outcome}>
          {isExtracted ? 'Extracted' : 'KIA'}
        </h1>
        <p className="run-subtitle">
          {isExtracted ? deposit : `Dropped $${stats.cashCollected.toLocaleString()} on Floor ${stats.floor}.`}
        </p>
        {!isExtracted && (
          <button className="report-link" onClick={onReport}>Run report</button>
        )}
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
          <Stat label="Loot" value={`$${stats.cashCollected.toLocaleString()} / $${stats.cashTotal.toLocaleString()}`} />
        </div>
        <div className="run-stat"><Stat label="Banked" value={`$${stats.bankedCash.toLocaleString()}`} /></div>
        <div className="run-stat">
          <Stat label="Kills" value={kills} />
          {!!stats.enemiesSubdued && <Stat label="Subdued" value={stats.enemiesSubdued} />}
        </div>
        <div className="run-stat"><Stat label="Time" value={formatFloorTime(Math.round(stats.runTime * 100))} /></div>
        <div className="run-stat"><Stat label="Accuracy" value={accuracyLabel(stats)} /></div>
        <div className="run-stat"><Stat label="Spotted" value={stats.timesSpotted} /></div>
      </div>
    </>
  );
}

export function RunOverlay({
  seed, outcome, stats, previous = [], improved, recordsSaved, onNextFloor, onNewRun, ...saveActions
}: RunOverlayProps) {
  const [view, setView] = useState<'floor' | 'report' | 'finished' | 'save' | 'saved'>('floor');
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
    return () => {
      fade.cancel();
      dialog.close();
    };
  }, []);

  useLayoutEffect(() => {
    primaryRef.current?.focus({ preventScroll: true });
    dialogRef.current?.scrollTo(0, 0);
  }, [view]);

  const isExtracted = outcome === 'extracted';
  return (
    <dialog
      ref={dialogRef}
      className="run-overlay"
      aria-labelledby="run-title"
      onCancel={event => {
        event.preventDefault();
        if (view === 'report') setView('floor');
        if (view === 'save') setView('report');
      }}
      onKeyDown={event => {
        if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
      }}
    >
      {view === 'save' || view === 'saved' ? (
        <SaveRunPanel
          {...saveActions}
          primaryRef={primaryRef}
          run={{ seed, cleared: [...previous, stats] }}
          saved={view === 'saved'}
          onSaved={() => setView('saved')}
          onCancel={() => setView('report')}
          onNewRun={() => onNewRun()}
        />
      ) : (
        <div className={view === 'floor' ? 'run-panel' : 'run-panel run-summary'}>
          {view === 'floor' ? (
            <FloorSummary
              stats={stats} outcome={outcome} improved={improved} recordsSaved={recordsSaved}
              onReport={() => setView('report')}
            />
          ) : (
            <RunSummary key={view} previous={previous} current={stats} outcome={outcome} finished={view === 'finished'} />
          )}
          <div className="run-actions">
            {view === 'report' ? (
              <>
                <button ref={primaryRef} className="run-primary" onClick={() => setView('floor')}>
                  <Undo2 aria-hidden="true" /> Back
                </button>
                {isExtracted && (
                  <>
                    <button className="suspend" onClick={() => setView('save')}>Save for later</button>
                    <button onClick={() => setView('finished')}>Finish run</button>
                  </>
                )}
              </>
            ) : isExtracted && view === 'floor' ? (
              <>
                <button ref={primaryRef} className="run-primary" onClick={onNextFloor}>
                  <ArrowRight aria-hidden="true" /> Next Floor
                </button>
                <button onClick={() => setView('report')}>Run report</button>
              </>
            ) : (
              <>
                <button ref={primaryRef} className="run-primary" onClick={() => onNewRun(seed)}>
                  <RotateCcw aria-hidden="true" /> Retry from Floor 1
                </button>
                <button onClick={() => onNewRun()}>New Run</button>
              </>
            )}
          </div>
          <RunCodeBadge seed={seed} />
        </div>
      )}
    </dialog>
  );
}
