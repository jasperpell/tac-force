import { useState } from 'react';
import { Check, Link2 } from 'lucide-react';
import { formatRunCode, runLink } from '../engine/RunCode';
import './RunCodeBadge.css';

export function RunCodeBadge({ seed }: { seed: number }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const code = formatRunCode(seed);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(runLink(window.location.href, seed));
      setStatus('copied');
    } catch {
      setStatus('manual');
    }
  }

  return (
    <div className="run-code">
      <span>Run code</span>
      <code>{code}</code>
      {status === 'manual' ? (
        <span role="status">Select the code to copy it</span>
      ) : (
        <button type="button" onClick={copyLink} aria-live="polite">
          {status === 'copied'
            ? <><Check aria-hidden="true" /> Copied</>
            : <><Link2 aria-hidden="true" /> Copy link</>}
        </button>
      )}
    </div>
  );
}
