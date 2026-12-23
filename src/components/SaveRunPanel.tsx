import { useState } from 'react';
import type { Ref } from 'react';
import type { SavedRun } from '../engine/SavedRun';
import { formatRunCode } from '../engine/RunCode';
import { SavedRunDetails } from './SavedRunDetails';

export interface SaveActions {
  savedRun: SavedRun | null;
  onSave: (expected: SavedRun | null, run: SavedRun) => string | null;
  onResumeSaved: (run: SavedRun) => string | null;
}

interface SaveRunPanelProps extends SaveActions {
  primaryRef: Ref<HTMLButtonElement>;
  run: SavedRun;
  saved: boolean;
  onSaved: () => void;
  onCancel: () => void;
  onNewRun: () => void;
}

export function SaveRunPanel({
  primaryRef, run, saved, savedRun, onSave, onResumeSaved, onNewRun, onSaved, onCancel,
}: SaveRunPanelProps) {
  // Keep the exact slot the player was asked to replace even if another tab saves.
  const [existing] = useState(savedRun);
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    const message = onSave(existing, run);
    setError(message);
    if (!message) onSaved();
  };

  return (
    <div className="run-panel save-panel">
      <div className="run-brand">Tac Force</div>
      <h1 id="run-title">{saved ? 'Run saved' : existing ? 'Replace save?' : 'Save for later?'}</h1>
      <SavedRunDetails run={run} />
      {saved ? (
        <p>You can close this tab. Come back to this browser and choose Esc → Saved run to continue.</p>
      ) : (
        <>
          {existing && (
            <p className="save-error">
              This replaces {formatRunCode(existing.seed)} at Floor {existing.cleared.length + 1}
              {' '}with ${existing.cleared.at(-1)!.bankedCash.toLocaleString()} in the bank.
            </p>
          )}
          <p>Save in this browser and resume on the next floor. Continuing uses up the save.</p>
        </>
      )}
      {error && <p className="save-error" role="alert">{error}</p>}
      <div className="run-actions">
        {saved ? (
          <>
            <button ref={primaryRef} className="run-primary" onClick={() => setError(onResumeSaved(run))}>
              Continue now
            </button>
            <button onClick={onNewRun}>New Run</button>
          </>
        ) : (
          <>
            <button ref={primaryRef} className="run-primary" onClick={onCancel}>Cancel</button>
            <button onClick={save}>{existing ? 'Replace save' : 'Save run'}</button>
          </>
        )}
      </div>
    </div>
  );
}
