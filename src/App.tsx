import { useEffect, useRef, useState } from 'react';
import { HUD } from './components/HUD';
import { PauseMenu } from './components/PauseMenu';
import { RunOverlay } from './components/RunOverlay';
import { Game } from './engine/Game';
import { eventBus } from './engine/EventBus';
import type { RunStats } from './engine/EventBus';
import { formatRunCode, newRunSeed, parseRunCode } from './engine/RunCode';
import './index.css';

interface RunConfig {
  id: number;
  seed: number;
  floor: number;
  bankedCash: number;
}

function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [runConfig, setRunConfig] = useState<RunConfig>(() => ({
    id: 0, floor: 1, bankedCash: 0,
    seed: parseRunCode(new URLSearchParams(window.location.search).get('run')) ?? newRunSeed(),
  }));
  const [paused, setPaused] = useState(false);
  const [runEnd, setRunEnd] = useState<{ outcome: 'dead' | 'extracted'; stats: RunStats } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const game = new Game(canvas, {
      seed: runConfig.seed,
      floor: runConfig.floor,
      bankedCash: runConfig.bankedCash,
    });
    gameRef.current = game;
    const unbindEnd = eventBus.on('game:runEnded', data => {
      setRunEnd(data);
    });
    return () => {
      unbindEnd();
      game.stop();
      gameRef.current = null;
    };
  }, [runConfig]);

  useEffect(() => {
    const game = gameRef.current;
    if (!game || paused || runEnd) return;

    // Changing the canvas dimensions clears it. Keep the last frame while paused.
    const resize = () => game.resize(window.innerWidth, window.innerHeight);
    const pause = () => {
      if (game.runStatus !== 'playing') return;
      game.pause();
      setPaused(true);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.repeat) return;
      event.preventDefault();
      pause();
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
    window.addEventListener('blur', pause);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', pause);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [paused, runConfig, runEnd]);

  const newRun = (code?: number) => {
    const seed = code ?? newRunSeed();
    const url = new URL(window.location.href);
    if (code === undefined) url.searchParams.delete('run');
    else url.searchParams.set('run', formatRunCode(code));
    if (url.href !== window.location.href) history.replaceState(history.state, '', url);
    setRunConfig(prev => ({ id: prev.id + 1, seed, floor: 1, bankedCash: 0 }));
    setRunEnd(null);
    setPaused(false);
  };

  const nextFloor = () => {
    setRunConfig(prev => ({
      id: prev.id + 1,
      seed: prev.seed,
      floor: prev.floor + 1,
      bankedCash: runEnd?.stats.bankedCash ?? prev.bankedCash,
    }));
    setRunEnd(null);
    setPaused(false);
  };

  return (
    <>
      <canvas ref={canvasRef} />
      <HUD key={runConfig.id} gameRef={gameRef} paused={paused || runEnd !== null} />
      {paused && !runEnd && (
        <PauseMenu seed={runConfig.seed} onResume={() => setPaused(false)} onNewRun={newRun} />
      )}
      {runEnd && (
        <RunOverlay
          seed={runConfig.seed}
          outcome={runEnd.outcome}
          stats={runEnd.stats}
          onNextFloor={nextFloor}
          onNewRun={newRun}
        />
      )}
    </>
  );
}

export default App;
