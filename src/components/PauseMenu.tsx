import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Undo2 } from 'lucide-react';
import './PauseMenu.css';

interface PauseMenuProps {
  onResume: () => void;
  onNewRun: () => void;
}

export function PauseMenu({ onResume, onNewRun }: PauseMenuProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const fadeRef = useRef<Animation | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [closing, setClosing] = useState(false);

  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    dialog.showModal();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fade = dialog.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: reducedMotion ? 0 : 90,
      easing: 'ease-out',
      fill: 'both',
    });
    fadeRef.current = fade;
    return () => {
      fade.cancel();
      dialog.close();
    };
  }, []);

  useLayoutEffect(() => {
    backRef.current?.focus();
  }, [confirming]);

  const resume = () => {
    if (closing) return;

    // Reverse from the current opacity even when resuming during the fade-in.
    const fade = fadeRef.current;
    if (!fade?.currentTime) {
      onResume();
      return;
    }
    setClosing(true);
    fade.reverse();
    fade.onfinish = onResume;
  };

  const back = confirming ? () => setConfirming(false) : resume;

  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      // Handle Escape once, without also triggering the dialog's native cancel.
      event.preventDefault();
      if (!event.repeat && !closing) back();
    } else if (event.repeat && event.key !== 'Tab') {
      event.preventDefault();
    }
  });

  useLayoutEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="pause-menu"
      aria-labelledby="pause-title"
      aria-describedby={confirming ? 'pause-warning' : undefined}
      onClick={event => {
        if (event.target === event.currentTarget) resume();
      }}
      onCancel={event => {
        event.preventDefault();
        if (!closing) back();
      }}
    >
      <div className="pause-panel">
        <div className="pause-brand">Tac Force</div>
        <h1 id="pause-title">{confirming ? 'New Run?' : 'Paused'}</h1>
        {confirming && <p id="pause-warning">Your current run will be lost.</p>}
        <div className="pause-actions">
          {confirming && (
            <button className="pause-destructive" disabled={closing} onClick={onNewRun}>
              <RotateCcw aria-hidden="true" /> Start New Run
            </button>
          )}
          <button ref={backRef} className={confirming ? 'pause-back' : undefined} disabled={closing} onClick={back}>
            {confirming ? <Undo2 aria-hidden="true" /> : <Play aria-hidden="true" fill="currentColor" />}
            {confirming ? 'Cancel' : 'Resume'}
            <kbd aria-hidden="true">Esc</kbd>
          </button>
          {!confirming && (
            <button disabled={closing} onClick={() => setConfirming(true)}>
              <RotateCcw aria-hidden="true" /> New Run
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
