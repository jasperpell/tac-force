import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { FolderOpen, Keyboard, Map as MapIcon, Play, RotateCcw, Settings, Trophy, Undo2 } from 'lucide-react';
import type { SavedRun } from '../engine/SavedRun';
import { SavedRunDetails } from './SavedRunDetails';
import { RecordsPanel } from './RecordsPanel';
import type { PersonalBests } from '../engine/Records';
import { formatRunCode, parseRunCode } from '../engine/RunCode';
import { isMapShortcut, keyLabel, movementLabel } from '../engine/Keybindings';
import type { Keybindings } from '../engine/Keybindings';
import { KeybindingPanel } from './KeybindingPanel';
import { ExtractionBonuses } from './ExtractionBonuses';
import type { RunStats } from '../engine/EventBus';
import type { FloorMap } from '../engine/FloorMap';
import type { Vector2 } from '../engine/Vector2';
import { TacticalMap } from './TacticalMap';
import { SettingsPanel } from './SettingsPanel';
import type { GameSettings } from '../engine/Settings';
import { RunCodeBadge } from './RunCodeBadge';
import './PauseMenu.css';

const titles = {
  pause: 'Paused',
  map: 'Tactical map',
  confirm: 'New Run?',
  controls: 'Controls',
  bindings: 'Remap keys',
  settings: 'Settings',
  records: 'Records',
  load: 'Saved run',
  discard: 'Delete save?',
};

interface PauseMenuProps {
  seed: number;
  initial: 'pause' | 'map';
  map: FloorMap;
  onWaypointChange: (point: Vector2 | null) => void;
  stats: RunStats;
  records: { bests: PersonalBests; saved: boolean };
  onClearRecords: () => void;
  keys: Keybindings;
  keysSaved: boolean;
  onKeysChange: (keys: Keybindings) => void;
  settings: GameSettings;
  settingsSaved: boolean;
  onSettingsChange: (next: GameSettings) => void;
  savedRun: SavedRun | null;
  onResumeSaved: (run: SavedRun) => string | null;
  onDiscardSaved: (run: SavedRun) => string | null;
  onResume: () => void;
  onNewRun: (seed?: number) => void;
}

function Controls({ keys, onRemap }: { keys: Keybindings; onRemap: () => void }) {
  return (
    <div className="controls-guide">
      <p>
        Collect cash from low cabinets. Follow the green arrow to the exit and press <kbd>{keyLabel(keys.interact)}</kbd> to
        bank what you carry. You can leave at any time. A kill is never required.
      </p>
      <button className="controls-remap" onClick={onRemap}><Keyboard aria-hidden="true" /> Remap keys</button>
      <dl>
        <dt>{movementLabel(keys)}</dt><dd>Move</dd>
        <dt>Mouse</dt><dd>Turn and aim</dd>
        <dt>Right button</dt><dd>Hold to aim down sights and walk silently</dd>
        <dt>Left button</dt><dd>Hold for rifle fire, click for each pistol shot</dd>
        <dt>{keyLabel(keys.interact)}</dt><dd>Use doors, take cash or ammo, heal, or extract</dd>
        <dt>Hold {keyLabel(keys.interact)}</dt><dd>Stay close behind a guard outside combat to subdue them quietly</dd>
        <dt>{keyLabel(keys.decoy)}</dt><dd>Hold to aim a decoy, release to throw. Right-click to cancel. Two per floor.</dd>
        <dt>{keyLabel(keys.reload)}</dt><dd>Reload</dd>
        <dt>{keyLabel(keys.rifle)} / {keyLabel(keys.pistol)} / wheel</dt><dd>Switch weapons and cancel a reload</dd>
        <dt>{keyLabel(keys.map)}</dt><dd>View explored areas. Click a spot or supply to pin it, or focus the map and use arrow keys and Enter.</dd>
        <dt>{keyLabel(keys.debug)}</dt><dd>Toggle debug overlays</dd>
        <dt>Esc</dt><dd>Pause, go back, or resume</dd>
      </dl>
      <p>When <strong>In sight</strong> appears, break line of sight before the bar fills. <strong>Spotted</strong> costs the 25% undetected bonus. Taking all the cash still earns 25%.</p>
      <p>Dropped guns supply two magazines. Red crosses restore health. Footsteps, doors and shots can draw guards.</p>
    </div>
  );
}

export function PauseMenu({
  seed, initial, map, onWaypointChange, stats, records, onClearRecords, settings, settingsSaved,
  keys, keysSaved, onKeysChange, onSettingsChange, onResume, onNewRun, savedRun, onResumeSaved, onDiscardSaved,
}: PauseMenuProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const fadeRef = useRef<Animation | null>(null);
  const [screen, setScreen] = useState<keyof typeof titles>(initial);
  const [selectedSave, setSelectedSave] = useState<SavedRun | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const showingMap = screen === 'map';
  const returnToGame = screen === 'pause' || (showingMap && initial === 'map');
  const confirming = screen === 'confirm';
  const controls = screen === 'controls';
  const [closing, setClosing] = useState(false);
  const [code, setCode] = useState('');
  const [replaying, setReplaying] = useState(false);
  const confirmRun = (seed?: number) => {
    setReplaying(seed !== undefined);
    setCode(seed !== undefined ? formatRunCode(seed) : '');
    setScreen('confirm');
  };
  const requestedSeed = parseRunCode(code);
  const invalidCode = !!code.trim() && requestedSeed === null;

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
    backRef.current?.focus({ preventScroll: true });
    dialogRef.current?.scrollTo(0, 0);
  }, [screen]);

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

  const back = returnToGame ? resume : () => {
    setSaveError(null);
    if (screen === 'discard') setScreen('load');
    else if (screen === 'bindings') setScreen('controls');
    else setScreen(confirming && replaying ? 'records' : 'pause');
  };

  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.isComposing || event.defaultPrevented) return;
    const activatingButton = event.key === ' ' && event.target instanceof HTMLButtonElement;
    if (!activatingButton && isMapShortcut(event, keys) && (screen === 'pause' || showingMap)) {
      event.preventDefault();
      if (event.repeat || closing) return;
      if (showingMap) back();
      else setScreen('map');
    } else if (event.key === 'Escape') {
      // Handle Escape once, without also triggering the dialog's native cancel.
      event.preventDefault();
      if (!event.repeat && !closing) back();
    } else if (event.repeat && event.key !== 'Tab' && !(event.target instanceof HTMLInputElement)) {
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
      <div className={`pause-panel show-${screen}`}>
        {!showingMap && <div className="pause-brand">Tac Force</div>}
        <h1 id="pause-title">{titles[screen]}</h1>
        {screen === 'records' && (
          <RecordsPanel {...records} onReplay={confirmRun} onClear={onClearRecords} />
        )}
        {(screen === 'load' || screen === 'discard') && selectedSave && (
          <>
            <SavedRunDetails run={selectedSave} />
            <p>{screen === 'discard'
              ? 'This permanently removes the save from this browser. Your current run will continue.'
              : 'Continuing replaces your current run and uses up the save. You can save again after extracting.'}
            </p>
            {saveError && <p role="alert" className="save-error">{saveError}</p>}
          </>
        )}
        {screen === 'settings' && (
          <SettingsPanel settings={settings} saved={settingsSaved} onChange={onSettingsChange} />
        )}
        {screen === 'pause' && <ExtractionBonuses stats={stats} />}
        {showingMap && <TacticalMap map={map} onWaypointChange={onWaypointChange} />}
        {controls && <Controls keys={keys} onRemap={() => setScreen('bindings')} />}
        {screen === 'bindings' && (
          <KeybindingPanel keys={keys} saved={keysSaved} onChange={onKeysChange} />
        )}
        {confirming && (
          <>
            <p id="pause-warning">Your current run will be lost.</p>
            <label className="code-entry">
              Run code (optional)
              <input
                value={code}
                placeholder="Leave blank for a random run"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={invalidCode}
                aria-describedby="code-hint"
                onChange={event => setCode(event.target.value)}
              />
              <span id="code-hint">
                {invalidCode ? 'Use eight digits or letters A–F, like 7A01-2C45.' : 'Replay a layout from Floor 1 with an empty bank.'}
              </span>
            </label>
          </>
        )}
        <div className="pause-actions">
          {confirming && (
            <button
              className="pause-destructive"
              disabled={closing || invalidCode}
              onClick={() => onNewRun(requestedSeed ?? undefined)}
            >
              <RotateCcw aria-hidden="true" /> Start New Run
            </button>
          )}
          {screen === 'load' && selectedSave && (
            <>
              <button onClick={() => setSaveError(onResumeSaved(selectedSave))}>Continue saved run</button>
              <button className="pause-destructive" onClick={() => { setSaveError(null); setScreen('discard'); }}>
                Delete save
              </button>
            </>
          )}
          {screen === 'discard' && selectedSave && (
            <button
              className="pause-destructive"
              onClick={() => {
                const error = onDiscardSaved(selectedSave);
                if (error) setSaveError(error);
                else setScreen('pause');
              }}
            >Confirm delete</button>
          )}
          <button ref={backRef} className={screen === 'pause' ? undefined : 'pause-back'} disabled={closing} onClick={back}>
            {returnToGame ? <Play aria-hidden="true" fill="currentColor" /> : <Undo2 aria-hidden="true" />}
            {confirming || screen === 'discard' ? 'Cancel' : returnToGame ? 'Resume' : 'Back'}
            <kbd aria-hidden="true">Esc</kbd>
          </button>
          {screen === 'pause' && (
            <>
              <button disabled={closing} onClick={() => setScreen('map')}>
                <MapIcon aria-hidden="true" /> Tactical map
                <kbd aria-hidden="true">{keyLabel(keys.map)}</kbd>
              </button>
              <button disabled={closing} onClick={() => setScreen('controls')}>
                <Keyboard aria-hidden="true" /> Controls
              </button>
              <button disabled={closing} onClick={() => setScreen('settings')}>
                <Settings aria-hidden="true" /> Settings
              </button>
              <button disabled={closing} onClick={() => setScreen('records')}>
                <Trophy aria-hidden="true" /> Records
              </button>
              <button disabled={closing} onClick={() => confirmRun()}>
                <RotateCcw aria-hidden="true" /> New Run
              </button>
              {savedRun && (
                <button className="load-saved" disabled={closing} onClick={() => {
                  setSelectedSave(savedRun);
                  setSaveError(null);
                  setScreen('load');
                }}>
                  <FolderOpen aria-hidden="true" /> Saved run · Floor {savedRun.cleared.length + 1}
                </button>
              )}
            </>
          )}
        </div>
        {screen === 'pause' && <RunCodeBadge seed={seed} />}
      </div>
    </dialog>
  );
}
