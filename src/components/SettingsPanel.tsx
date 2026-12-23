import { defaultSettings } from '../engine/Settings';
import type { GameSettings } from '../engine/Settings';
import './SettingsPanel.css';

interface SettingsProps {
  settings: GameSettings;
  saved: boolean;
  onChange: (next: GameSettings) => void;
}

export function SettingsPanel({ settings, saved, onChange }: SettingsProps) {
  return (
    <div className="game-settings">
      <label className="volume-setting">
        <span>Game volume</span>
        <span aria-hidden="true">{settings.volume}%</span>
        <input
          type="range"
          min="0"
          max="100"
          value={settings.volume}
          aria-valuetext={`${settings.volume}%`}
          onChange={event => onChange({ ...settings, volume: event.target.valueAsNumber })}
        />
      </label>
      <label>
        Mute audio
        <input
          type="checkbox"
          checked={settings.muted}
          onChange={event => onChange({ ...settings, muted: event.target.checked })}
        />
      </label>
      <label>
        Camera shake
        <input
          type="checkbox"
          checked={settings.cameraShake}
          onChange={event => onChange({ ...settings, cameraShake: event.target.checked })}
        />
      </label>
      <label>
        Dynamic reticle
        <input
          type="checkbox"
          checked={settings.dynamicReticle}
          onChange={event => onChange({ ...settings, dynamicReticle: event.target.checked })}
        />
      </label>
      <label>
        Reduce flashes
        <input
          type="checkbox"
          aria-describedby="flash-hint"
          checked={settings.reducedFlashes}
          onChange={event => onChange({ ...settings, reducedFlashes: event.target.checked })}
        />
      </label>
      <p id="flash-hint">Replace fog flashes with sound rings and turn off muzzle and damage flashes.</p>
      <button type="button" onClick={() => onChange(defaultSettings())}>Restore defaults</button>
      {!saved && <p role="status">Browser storage is unavailable. Changes apply until you leave this page.</p>}
    </div>
  );
}
