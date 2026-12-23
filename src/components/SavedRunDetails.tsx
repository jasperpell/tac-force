import { formatRunCode } from '../engine/RunCode';
import type { SavedRun } from '../engine/SavedRun';
import './SavedRunDetails.css';

export function SavedRunDetails({ run }: { run: SavedRun }) {
  const bank = run.cleared.at(-1)?.bankedCash ?? 0;
  return (
    <div className="saved-run-details">
      <span>Run {formatRunCode(run.seed)}</span>
      <strong>Floor {run.cleared.length + 1} · ${bank.toLocaleString()} banked</strong>
    </div>
  );
}
