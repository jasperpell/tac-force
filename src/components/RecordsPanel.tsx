import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { formatFloorTime, recordKeys } from '../engine/Records';
import type { PersonalBests, RecordKey } from '../engine/Records';
import { formatRunCode } from '../engine/RunCode';
import './RecordsPanel.css';

const labels = {
  bank: 'Highest bank',
  deposit: 'Biggest deposit',
  stealth: 'Fastest sweep',
};

function formatRecord(key: RecordKey, value: number) {
  if (key !== 'stealth') return '$' + value.toLocaleString();
  return formatFloorTime(value);
}

interface RecordsPanelProps {
  bests: PersonalBests;
  saved: boolean;
  onReplay: (seed: number) => void;
  onClear: () => void;
}

export function RecordsPanel({ bests, saved, onReplay, onClear }: RecordsPanelProps) {
  const [clearing, setClearing] = useState(false);
  const hasRecords = recordKeys.some(key => bests[key]);
  return (
    <div className="records-panel">
      <p>Extract with cash to set a record. For a sweep, take all the cash on one floor without being spotted.</p>
      <dl>
        {recordKeys.map(key => {
          const best = bests[key];
          return (
            <div key={key}>
              <dt>{labels[key]}</dt>
              <dd>
                <strong>{best ? formatRecord(key, best.value) : '—'}</strong>
                {best && (
                  <button
                    disabled={clearing}
                    aria-label={`Replay ${labels[key]} from Floor 1, code ${formatRunCode(best.seed)}`}
                    onClick={() => onReplay(best.seed)}
                  >
                    <RotateCcw aria-hidden="true" /> {formatRunCode(best.seed)} · Floor {best.floor}
                  </button>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      {!saved && <p role="status">Browser storage unavailable. Changes apply to this tab only.</p>}
      {hasRecords && (clearing ? (
        <div className="clear-records">
          <span>Erase all records in this browser?</span>
          <button onClick={() => setClearing(false)}>Keep records</button>
          <button className="erase-records" onClick={() => { onClear(); setClearing(false); }}>Erase records</button>
        </div>
      ) : (
        <div className="clear-records">
          <span>{saved ? 'Saved in this browser' : 'This tab only'}</span>
          <button onClick={() => setClearing(true)}>Clear records</button>
        </div>
      ))}
    </div>
  );
}
