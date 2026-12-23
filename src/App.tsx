import { useEffect, useRef, useState } from 'react';
import { HUD } from './components/HUD';
import { PauseMenu } from './components/PauseMenu';
import { Game } from './engine/Game';
import './index.css';

function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [run, setRun] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const game = new Game(canvas);
    gameRef.current = game;
    return () => {
      game.stop();
      gameRef.current = null;
    };
  }, [run]);

  useEffect(() => {
    const game = gameRef.current;
    if (!game || paused) return;

    // Changing the canvas dimensions clears it. Keep the last frame while paused.
    const { canvas } = game;
    const resize = () => {
      if (canvas.width !== window.innerWidth) canvas.width = window.innerWidth;
      if (canvas.height !== window.innerHeight) canvas.height = window.innerHeight;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.repeat) return;
      event.preventDefault();
      game.pause();
      setPaused(true);
    };

    resize();
    game.start();
    window.addEventListener('resize', resize);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [paused, run]);

  const newRun = () => {
    setRun(id => id + 1);
    setPaused(false);
  };

  return (
    <>
      <canvas ref={canvasRef} />
      <HUD key={run} gameRef={gameRef} paused={paused} />
      {paused && <PauseMenu onResume={() => setPaused(false)} onNewRun={newRun} />}
    </>
  );
}

export default App;
