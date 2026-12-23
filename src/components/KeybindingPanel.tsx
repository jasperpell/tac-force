import { useState } from 'react';
import type { KeyboardEvent } from 'react';
import { RotateCcw, Undo2 } from 'lucide-react';
import { ACTIONS, actionFor, bindingKey, DEFAULT_KEYS, keyLabel, rebind } from '../engine/Keybindings';
import type { Action, Keybindings } from '../engine/Keybindings';
import './KeybindingPanel.css';

const names: Record<Action, string> = {
  up: 'Move up', left: 'Move left', down: 'Move down', right: 'Move right',
  interact: 'Interact', decoy: 'Aim decoy', reload: 'Reload', map: 'Tactical map',
  rifle: 'Assault rifle', pistol: 'Pistol', debug: 'Debug view',
};

interface KeybindingPanelProps {
  keys: Keybindings;
  saved: boolean;
  onChange: (keys: Keybindings) => void;
}

export function KeybindingPanel({ keys, saved, onChange }: KeybindingPanelProps) {
  const [listening, setListening] = useState<Action | null>(null);
  const [message, setMessage] = useState('');
  const [previous, setPrevious] = useState<Keybindings | null>(null);
  const atDefaults = ACTIONS.every(action => keys[action] === DEFAULT_KEYS[action]);

  function change(next: Keybindings, status: string) {
    setPrevious(keys);
    setMessage(status);
    onChange(next);
  }

  function capture(event: KeyboardEvent<HTMLButtonElement>, action: Action) {
    if (listening !== action || event.key === 'Tab' || event.nativeEvent.isComposing) return;
    event.stopPropagation();
    if (event.ctrlKey || event.metaKey || event.altKey || event.key === 'Shift') return;
    event.preventDefault();
    if (event.repeat) return;
    if (event.key === 'Escape') {
      setListening(null);
      setMessage('Key unchanged.');
      return;
    }
    const key = bindingKey(event.key);
    if (!key) {
      setMessage('Use a letter, number, arrow key or Space.');
      return;
    }
    setListening(null);
    const other = actionFor(keys, key);
    if (other === action) {
      setMessage('Key unchanged.');
      return;
    }
    const next = rebind(keys, action, key);
    const status = `${names[action]} → ${keyLabel(key)}`;
    change(next, other ? `${status} · ${names[other]} → ${keyLabel(next[other])}` : status);
  }

  return (
    <div className="key-editor">
      <p>Select an action, then press a letter, number, arrow key or Space. Choosing a key already in use swaps the two actions.</p>
      <div className="binding-grid">
        {ACTIONS.map(action => (
          <button
            key={action}
            className={listening === action ? 'listening' : undefined}
            aria-pressed={listening === action}
            onClick={() => {
              setListening(listening === action ? null : action);
              setMessage('');
            }}
            onBlur={() => { if (listening === action) setListening(null); }}
            onKeyDown={event => capture(event, action)}
          >
            {names[action]}
            <kbd>{listening === action ? '…' : keyLabel(keys[action])}</kbd>
          </button>
        ))}
        <button disabled={atDefaults} onClick={() => change(DEFAULT_KEYS, 'Default keys restored.')}>
          <RotateCcw aria-hidden="true" /> Restore defaults
        </button>
      </div>
      <div className="binding-note">
        <span role="status">
          {listening ? `${names[listening]} · ${message || 'Press a key or Esc to cancel.'}` : message || 'Esc always pauses the game.'}
        </span>
        {previous && !listening && (
          <button onClick={() => {
            onChange(previous);
            setPrevious(null);
            setMessage('Last change undone.');
          }}><Undo2 aria-hidden="true" /> Undo</button>
        )}
      </div>
      {!saved && <p className="key-save-error" role="alert">Browser storage is unavailable. These keys apply until you reload.</p>}
    </div>
  );
}
