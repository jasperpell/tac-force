import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { HUD } from './components/HUD';
import { PauseMenu } from './components/PauseMenu';
import { RunOverlay } from './components/RunOverlay';
import { Game } from './engine/Game';
import { loadRecords, recordExtraction, RECORDS_KEY, saveRecords } from './engine/Records';
import type { RecordKey } from './engine/Records';
import { getFloorMap } from './engine/FloorMap';
import type { FloorMap } from './engine/FloorMap';
import type { Vector2 } from './engine/Vector2';
import { loadSavedRun, replaceSavedRun, SAVE_KEY } from './engine/SavedRun';
import type { SavedRun } from './engine/SavedRun';
import { loadSettings, saveSettings } from './engine/Settings';
import type { GameSettings } from './engine/Settings';
import { isMapShortcut, loadKeybindings, saveKeybindings } from './engine/Keybindings';
import type { Keybindings } from './engine/Keybindings';
import { eventBus } from './engine/EventBus';
import type { GameEventMap, RunStats } from './engine/EventBus';
import { formatRunCode, newRunSeed, parseRunCode } from './engine/RunCode';
import './index.css';

interface RunConfig extends SavedRun {
  id: number;
}

function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [runConfig, setRunConfig] = useState<RunConfig>(() => ({
    id: 0, cleared: [],
    seed: parseRunCode(new URLSearchParams(window.location.search).get('run')) ?? newRunSeed(),
  }));
  const [keys, setKeys] = useState(loadKeybindings);
  const [keysSaved, setKeysSaved] = useState(true);
  const changeKeys = (next: Keybindings) => {
    setKeys(next);
    setKeysSaved(saveKeybindings(next));
  };
  const [settings, setSettings] = useState(loadSettings);
  const [settingsSaved, setSettingsSaved] = useState(true);
  const changeSettings = (next: GameSettings) => {
    setSettings(next);
    setSettingsSaved(saveSettings(next));
  };
  const [pauseView, setPauseView] = useState<{ initial: 'pause' | 'map'; map: FloorMap; stats: RunStats } | null>(null);
  const paused = pauseView !== null;
  const [runEnd, setRunEnd] = useState<(GameEventMap['game:runEnded'] & { improved: RecordKey[] }) | null>(null);
  const [records, setRecords] = useState(loadRecords);
  const [savedRun, setSavedRun] = useState(loadSavedRun);
  const finish = useEffectEvent((data: GameEventMap['game:runEnded']) => {
    if (data.outcome === 'dead') {
      setRunEnd({ ...data, improved: [] });
      return;
    }
    const { bests, improved } = recordExtraction(records.bests, data.stats, runConfig.seed);
    if (improved.length) setRecords({ bests, saved: saveRecords(bests) });
    setRunEnd({ ...data, improved });
  });

  useEffect(() => {
    const syncProgress = (event: StorageEvent) => {
      if (event.key === null || event.key === RECORDS_KEY) setRecords(loadRecords());
      if (event.key === null || event.key === SAVE_KEY) setSavedRun(loadSavedRun());
    };
    window.addEventListener('storage', syncProgress);
    return () => window.removeEventListener('storage', syncProgress);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const game = new Game(canvas, {
      seed: runConfig.seed,
      floor: runConfig.cleared.length + 1,
      bankedCash: runConfig.cleared.at(-1)?.bankedCash ?? 0,
    });
    gameRef.current = game;
    const unbindEnd = eventBus.on('game:runEnded', data => finish(data));
    return () => {
      unbindEnd();
      game.stop();
      gameRef.current = null;
    };
  }, [runConfig]);

  useEffect(() => {
    if (gameRef.current) gameRef.current.inputManager.keys = keys;
  }, [keys, runConfig]);

  useEffect(() => {
    gameRef.current?.applySettings(settings);
  }, [settings, runConfig]);

  useEffect(() => {
    const game = gameRef.current;
    if (!game || paused || runEnd) return;

    // Changing the canvas dimensions clears it. Keep the last frame while paused.
    const resize = () => game.resize(window.innerWidth, window.innerHeight);
    const pause = (initial: 'pause' | 'map' = 'pause') => {
      if (game.runStatus !== 'playing') return;
      game.pause();
      setPauseView({ initial, map: getFloorMap(game), stats: game.getRunStats() });
    };
    const onBlur = () => pause();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.isComposing) return;
      const map = isMapShortcut(event, game.inputManager.keys);
      if (!map && event.key !== 'Escape') return;
      event.preventDefault();
      pause(map ? 'map' : 'pause');
    };
    const onVisibilityChange = () => {
      if (document.hidden) pause();
    };

    if (document.hidden) {
      pause();
      return;
    }
    resize();
    game.start();
    window.addEventListener('resize', resize);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [paused, runConfig, runEnd]);

  const changeWaypoint = (point: Vector2 | null) => {
    const game = gameRef.current;
    if (!game || !pauseView) return;
    game.setWaypoint(point);
    setPauseView({ ...pauseView, map: getFloorMap(game) });
  };

  const startRun = (code?: number, cleared: readonly RunStats[] = []) => {
    const seed = code ?? newRunSeed();
    const url = new URL(window.location.href);
    if (code === undefined) url.searchParams.delete('run');
    else url.searchParams.set('run', formatRunCode(code));
    if (url.href !== window.location.href) {
      try {
        history.replaceState(history.state, '', url);
      } catch {
        // A restricted history API must never interrupt a newly consumed save.
      }
    }
    setRunConfig(prev => ({ id: prev.id + 1, seed, cleared }));
    setRunEnd(null);
    setPauseView(null);
  };

  const updateSave = (expected: SavedRun | null, next: SavedRun | null) => {
    const error = replaceSavedRun(expected, next);
    setSavedRun(error ? loadSavedRun() : next);
    return error;
  };

  const resumeSaved = (run: SavedRun) => {
    const error = updateSave(run, null);
    if (!error) startRun(run.seed, run.cleared);
    return error;
  };

  const nextFloor = () => {
    if (runEnd?.outcome !== 'extracted') return;
    setRunConfig(prev => ({
      id: prev.id + 1,
      seed: prev.seed,
      cleared: [...prev.cleared, runEnd.stats],
    }));
    setRunEnd(null);
    setPauseView(null);
  };

  return (
    <>
      <canvas ref={canvasRef} />
      <HUD
        key={runConfig.id} gameRef={gameRef} paused={paused || runEnd !== null}
        hasSavedRun={!!savedRun} keys={keys}
      />
      {pauseView && !runEnd && (
        <PauseMenu
          seed={runConfig.seed}
          initial={pauseView.initial}
          map={pauseView.map}
          onWaypointChange={changeWaypoint}
          stats={pauseView.stats}
          records={records}
          onClearRecords={() => setRecords({ bests: {}, saved: saveRecords({}) })}
          keys={keys}
          keysSaved={keysSaved}
          onKeysChange={changeKeys}
          settings={settings}
          settingsSaved={settingsSaved}
          onSettingsChange={changeSettings}
          onResume={() => setPauseView(null)}
          onNewRun={startRun}
          savedRun={savedRun}
          onResumeSaved={resumeSaved}
          onDiscardSaved={run => updateSave(run, null)}
        />
      )}
      {runEnd && (
        <RunOverlay
          seed={runConfig.seed}
          outcome={runEnd.outcome}
          stats={runEnd.stats}
          previous={runConfig.cleared}
          improved={runEnd.improved}
          recordsSaved={records.saved}
          onNextFloor={nextFloor}
          onNewRun={startRun}
          savedRun={savedRun}
          onResumeSaved={resumeSaved}
          onSave={updateSave}
        />
      )}
    </>
  );
}

export default App;
